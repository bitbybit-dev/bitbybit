import type * as Models from "../../api/models";
import type * as Inputs from "../../api/inputs";
import { squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { occtDtoRegistry } from "../../api/dto-registry";
import { NO_SHAPE_BEFORE, SAME_DIRECTION } from "./constants";
import { featureCheck } from "./document-check";
import { contextOf } from "./helpers";
import { MeasuredShape, nearFor, sameBody } from "./measured-shape";
import { edgesOnBody, faceOnBody, facesOnBody, openedOnBody, planeOnBody } from "./rebuild-picks";
import type { BodyStart, BrokenBody, HistoryPick, HistoryStep, MadeBody, MadeFeature, MadeSoFar, MadeSteps, RebuildAsk, RebuildContext } from "./rebuild-types";
import type { DesignPicked } from "./reference-for";
import { namesFor } from "./reference-for";
import { repeatsFeatures } from "./repeats";
import type { GrowingRun } from "./runner";
import { growingRun } from "./runner";
import { holdsWhereDrawn } from "./solved-sketch";
import type { BodyState } from "./state";
import { bodyKey } from "./state";

type Feature = Models.OCCT.DesignFeature;
type FaceReference = Models.OCCT.DesignFaceReference;
type EdgeReference = Models.OCCT.DesignEdgeReference;

const NOTHING_MADE: MadeSoFar = { starts: [], features: [], steps: new Map(), lost: new Set(), freed: new Set() };
const LOST_SOURCES = "a sketch, a face or a body it uses is of a step that was not kept";
const TAKEN_NAME = "a body made later has the name of something it was made of";
const OTHER_BODY = "its features change another body than its own";
const LOST_EDGES = "the edges it takes are not on the rebuilt body";
const NO_EDGES = "it takes no edge where two faces meet at an angle";
const LOST_ORIGINALS = "a step it repeats is part of the shape the features start from";
const PASSED_OVER_ORIGINALS = "a step it repeats was passed over";
const LOST_FACE = "the face it ends at is not on the rebuilt body";
const LOST_OPENINGS = "the faces it opens are not on the rebuilt body";
const PLACE_IN_THE_DOCUMENT = /^\/features\/\d+(?:\/|: )/;

export function bodyOf(step: HistoryStep, history: RebuildAsk["history"]): string {
    return step.body ?? history.body;
}

export function toolsOf(feature: Feature): string[] {
    return feature.type === "boolean" && Array.isArray(feature.tools) ? feature.tools : [];
}

function isNamedForItself({ body, owner }: BodyStart): boolean {
    return body === owner;
}

function unplaced(message: string): string {
    return message.replace(PLACE_IN_THE_DOCUMENT, "");
}

export class RebuiltFeatures {
    readonly broken: BrokenBody | undefined;
    private readonly ids: string[] = [];
    private readonly lost: Set<string>;
    private readonly freed: Set<string>;
    private readonly growing: GrowingRun;
    private readonly check: ReturnType<typeof featureCheck>;
    private readonly measured = new Map<string, MeasuredShape>();
    private made: MadeSteps;
    private before: MadeSteps;
    private bodiesBefore: ReadonlyMap<string, BodyState> = new Map();
    private changed: string;
    private step = 0;

    constructor(private readonly ask: RebuildAsk, private readonly used: Set<string>, private readonly context: RebuildContext, sofar: MadeSoFar = NOTHING_MADE) {
        this.changed = ask.history.body;
        const starts = [...sofar.starts.filter(isNamedForItself), ...sofar.starts.filter(start => !isNamedForItself(start))];
        this.made = { starts, features: sofar.features, steps: sofar.steps };
        this.before = this.made;
        this.lost = new Set(sofar.lost);
        this.freed = new Set(sofar.freed);
        const beginning = starts.map(({ body, asset }): Feature => ({ id: body, type: "import", asset: asset.id, format: "brep-binary" }));
        const document: Models.OCCT.DesignPartDocument = { schemaVersion: 1, units: { length: context.unit }, up: "z", parameters: context.parameters, features: beginning, assets: starts.map(({ asset }) => asset) };
        this.check = featureCheck(document, occtDtoRegistry);
        this.growing = growingRun(document, {
            occt: context.occt, occ: context.occ, och: context.och, base: context.base, cache: context.cache, used,
            assets: Object.fromEntries(starts.map(({ asset, data }) => [asset.id, data])), digests: new Map(starts.map(({ asset }) => [asset.id, asset.sha256!])),
        });
        this.broken = this.replayed(beginning.map((feature, index) => ({ feature, owner: starts[index]!.owner })), feature => this.ran(feature)) ?? this.replayed(sofar.features, feature => this.tried(feature));
    }

    get result(): MadeBody {
        const features = this.made.features.map(({ feature }) => feature);
        const picked = new Set(this.ask.history.steps.flatMap(({ picks = [] }) => picks.map(({ feature }) => feature)));
        const namesOf = (isNamed: (feature: Feature) => boolean): string[] => features.filter(isNamed).map(({ id, name = id }) => name);
        return {
            body: this.ask.history.body,
            features,
            starts: this.made.starts.map(({ body, shape }) => ({ body, shape })),
            unconstrained: namesOf(({ id }) => this.freed.has(id)),
            unattached: namesOf(feature => picked.has(feature.id) && "on" in feature && "frame" in feature.on),
            steps: this.made.steps.size,
        };
    }

    lacks(body: string): boolean {
        return this.lost.has(body);
    }

    isStoredShapeAlone(body: string): boolean {
        return this.made.starts.some(({ owner }) => owner === body) && !this.made.features.some(({ owner }) => owner === body);
    }

    without(body: string): RebuiltFeatures {
        return this.with({ ...this.ownedBy(owner => owner !== body), lost: this.lostBut(body) });
    }

    startedAgain(body: string, start: BodyStart | undefined): RebuiltFeatures {
        const { starts, ...others } = this.ownedBy(owner => owner !== body);
        return this.with(start === undefined ? { starts, ...others, lost: new Set([...this.lost, body]) } : { starts: [...starts, start], ...others, lost: this.lostBut(body) });
    }

    withoutStep(): RebuiltFeatures {
        const { starts, features, steps } = this.before;
        const added = this.made.features.slice(features.length);
        return this.with({ starts, features: added.every(({ feature }) => feature.type === "sketch") ? [...features, ...added] : features, steps });
    }

    only(body: string): RebuiltFeatures {
        return this.with(this.ownedBy(owner => owner === body));
    }

    get body(): MeasuredShape | undefined {
        return this.measuredBody(this.changed);
    }

    measuredBody(body: string): MeasuredShape | undefined {
        const shape = this.growing.run.bodies.get(body)?.shape;
        const known = this.measured.get(body);
        if (known?.shape === shape) {
            return known;
        }
        known?.release();
        this.measured.delete(body);
        if (shape === undefined) {
            return undefined;
        }
        const measured = new MeasuredShape(shape, this.context);
        this.measured.set(body, measured);
        return measured;
    }

    turnTo(step: HistoryStep, index: number): void {
        this.changed = bodyOf(step, this.ask.history);
        this.before = this.made;
        this.bodiesBefore = new Map(this.growing.run.bodies);
        this.step = index;
    }

    problemOf(step: HistoryStep): string | undefined {
        for (const given of step.features!) {
            const feature = given.type === "sketch" ? this.asItHolds(given) : given;
            const pick = step.picks?.find(({ feature: id }) => id === feature.id);
            const problem = pick === undefined ? this.added(feature) : this.madeWith(feature, pick);
            if (problem !== undefined) {
                return problem;
            }
        }
        return this.changesAnother() ? OTHER_BODY : undefined;
    }

    keepStep(step: HistoryStep, index: number): void {
        this.made = { ...this.made, steps: new Map([...this.made.steps, [index, bodyOf(step, this.ask.history)]]) };
    }

    isRight(body: string, before: number): boolean {
        const stored = this.ask.stored.after(this.stepOf(body, before));
        const made = this.measuredBody(body);
        return made === undefined || stored === undefined ? made === stored : this.isStoredShapeAlone(body) || sameBody(made, stored);
    }

    coloured(groups: RebuildAsk["coloured"], stored: MeasuredShape): FaceReference[][] | undefined {
        this.changed = this.ask.history.body;
        const body = this.body!;
        const references = groups.map(group => {
            const faces = facesOnBody(group, stored, body);
            return faces === undefined ? undefined : this.facesNamed(faces);
        });
        return references.every(group => group !== undefined) ? references : undefined;
    }

    release(): void {
        this.measured.forEach(measured => measured.release());
        this.measured.clear();
    }

    private with(sofar: Partial<MadeSoFar>): RebuiltFeatures {
        this.release();
        return new RebuiltFeatures(this.ask, this.used, this.context, { ...this.made, lost: this.lost, freed: this.freed, ...sofar });
    }

    private lostBut(body: string): Set<string> {
        return new Set([...this.lost].filter(other => other !== body));
    }

    private ownedBy(isWanted: (owner: string) => boolean): MadeSteps {
        const { starts, features, steps } = this.made;
        return { starts: starts.filter(({ owner }) => isWanted(owner)), features: features.filter(({ owner }) => isWanted(owner)), steps: new Map([...steps].filter(([, owner]) => isWanted(owner))) };
    }

    private replayed(features: readonly MadeFeature[], replay: (feature: Feature) => string | undefined): BrokenBody | undefined {
        for (const { feature, owner } of features) {
            this.changed = owner;
            const isTaken = this.ids.includes(feature.id);
            if (isTaken || replay(feature) !== undefined) {
                const step = Math.max(...[...this.made.steps].filter(([, changed]) => changed === owner).map(([index]) => index));
                return { body: owner, ...step < 0 ? {} : { step }, reason: isTaken ? TAKEN_NAME : LOST_SOURCES };
            }
            this.ids.push(feature.id);
        }
        return undefined;
    }

    private changesAnother(): boolean {
        const { bodies } = this.growing.run;
        const { starts, features } = this.made;
        return [...this.bodiesBefore].some(([name, before]) => {
            const owner = starts.find(({ body }) => body === name)?.owner ?? features.find(({ feature }) => feature.id === name)?.owner;
            return owner !== this.changed && bodies.get(name) !== before;
        });
    }

    private putBack(before: BodyState | undefined): void {
        if (this.growing.run.failed.has(bodyKey(this.changed))) {
            this.restore(before);
        }
    }

    private restore(before: BodyState | undefined): void {
        const { run } = this.growing;
        if (before !== undefined) {
            run.failed.delete(bodyKey(this.changed));
            run.bodies.set(this.changed, before);
        }
    }

    private get state(): BodyState | undefined {
        return this.growing.run.bodies.get(this.changed);
    }

    private asItHolds(sketch: Models.OCCT.DesignSketchFeature): Models.OCCT.DesignSketchFeature {
        const { constraints = [], ...drawn } = sketch;
        if (constraints.length === 0 || (this.problemIn(sketch) === undefined && holdsWhereDrawn(sketch, this.growing.run.parameters, size => nearFor(size, this.context)))) {
            return sketch;
        }
        this.freed.add(sketch.id);
        return drawn;
    }

    private added(feature: Feature): string | undefined {
        const problem = this.tried(feature);
        if (problem === undefined) {
            this.keep(feature);
        }
        return problem;
    }

    private tried(feature: Feature): string | undefined {
        return this.problemOfOriginals(feature) ?? this.problemIn(feature) ?? this.ran(feature);
    }

    private problemOfOriginals(feature: Feature): string | undefined {
        if (!repeatsFeatures(feature) || !Array.isArray(feature.features)) {
            return undefined;
        }
        const { steps } = this.ask.history;
        const gone = feature.features
            .filter(id => !this.made.features.some(({ feature: { id: made } }) => made === id))
            .map(id => steps.findIndex(({ features = [] }) => features.some(given => given.id === id)))
            .filter(step => step >= 0 && step < this.step);
        return gone.length === 0 ? undefined : gone.some(step => step <= this.startStep) ? LOST_ORIGINALS : PASSED_OVER_ORIGINALS;
    }

    private get startStep(): number {
        return this.made.starts.find(({ body, owner }) => body === this.changed && owner === this.changed)?.step ?? -1;
    }

    private stepOf(body: string, before: number): number {
        return this.ask.history.steps.slice(0, before).map(step => bodyOf(step, this.ask.history)).lastIndexOf(body);
    }

    private keep(feature: Feature): void {
        const { starts, features, steps } = this.handedOver(toolsOf(feature));
        this.made = { starts, features: [...features, { feature, owner: this.changed }], steps };
        this.ids.push(feature.id);
    }

    private handedOver(tools: readonly string[]): MadeSteps {
        if (tools.length === 0) {
            return this.made;
        }
        const { starts, features, steps } = this.made;
        const ownerOf = (owner: string): string => tools.includes(owner) ? this.changed : owner;
        return {
            starts: starts.map(start => ({ ...start, owner: ownerOf(start.owner) })),
            features: features.map(made => ({ ...made, owner: ownerOf(made.owner) })),
            steps: new Map([...steps].map(([index, owner]) => [index, ownerOf(owner)])),
        };
    }

    private kept(feature: Feature): undefined {
        this.keep(feature);
    }

    private problemIn(feature: Feature): string | undefined {
        const issue = this.check(feature, this.ids.length);
        return issue === undefined ? undefined : unplaced(`${issue.path}: ${issue.message}`);
    }

    private ran(feature: Feature): string | undefined {
        const report = this.growing.add(feature, this.ids.length);
        return report.status === "ok" || report.status === "suppressed" ? undefined : report.messages.map(unplaced).join("; ");
    }

    private madeWith(feature: Feature, pick: HistoryPick): string | undefined {
        const stored = this.ask.stored.after(pick.step ?? this.stepOf(this.changed, this.step));
        switch (feature.type) {
            case "sketch":
                return this.drawn(feature, stored === undefined ? undefined : this.faceUnder(pick, stored), pick.offset);
            case "fillet":
            case "chamfer":
                return stored === undefined ? NO_SHAPE_BEFORE : this.rounded(feature, pick, stored);
            case "extrude":
                return stored === undefined ? NO_SHAPE_BEFORE : this.ended(feature, pick, stored);
            case "shell":
                return stored === undefined ? NO_SHAPE_BEFORE : this.hollowed(feature, pick, stored);
            case "hole":
                return this.drilled(feature, stored === undefined ? undefined : this.faceUnder(pick, stored));
            default:
                return `a ${feature.type} takes no picks`;
        }
    }

    private faceUnder(pick: HistoryPick, stored: MeasuredShape): FaceReference | undefined {
        const body = this.body;
        const [picked] = pick.faces ?? [];
        const face = body === undefined || picked === undefined ? undefined : planeOnBody(picked, stored, body);
        const named = face === undefined ? undefined : this.named<FaceReference>({ kind: "faces", indexes: [face] });
        return typeof named === "string" ? undefined : named?.[0];
    }

    private drawn(sketch: Models.OCCT.DesignSketchFeature, face: FaceReference | undefined, offset: Models.OCCT.DesignNumber | undefined): string | undefined {
        const problem = this.tried(sketch);
        if (problem !== undefined) {
            return problem;
        }
        const { on } = sketch;
        const wanted = this.frameOf(sketch.id);
        if (face === undefined || wanted === undefined || !("frame" in on)) {
            this.keep(sketch);
            return undefined;
        }
        const attached: Models.OCCT.DesignSketchFeature = { ...sketch, on: { face, ...offset === undefined ? {} : { offset }, origin: on.frame.origin, direction: on.frame.direction } };
        if (this.tried(attached) === undefined && this.isSameFrame(this.frameOf(sketch.id)!, wanted)) {
            this.keep(attached);
            return undefined;
        }
        return this.added(sketch);
    }

    private frameOf(sketch: string): Inputs.Base.Frame | undefined {
        return this.growing.run.sketches.get(sketch)?.frame;
    }

    private isSameFrame(first: Inputs.Base.Frame, second: Inputs.Base.Frame): boolean {
        const [one, other] = [squareFrame(first.origin, first.normal, first.direction), squareFrame(second.origin, second.normal, second.direction)];
        return typeof one !== "string" && typeof other !== "string"
            && distance3(one.origin, other.origin) <= this.body!.near
            && distance3(one.z, other.z) <= SAME_DIRECTION;
    }

    private rounded(feature: Models.OCCT.DesignFilletFeature | Models.OCCT.DesignChamferFeature, pick: HistoryPick, stored: MeasuredShape): string | undefined {
        const body = this.body;
        const edges = body === undefined ? undefined : edgesOnBody(pick, stored, body, this.context);
        if (edges === undefined || edges.length === 0) {
            return edges === undefined ? LOST_EDGES : NO_EDGES;
        }
        const named = this.named<EdgeReference>({ kind: "edges", indexes: edges });
        return typeof named === "string" ? named : this.added({ ...feature, edges: named.length === 1 ? named[0]! : named });
    }

    private ended(extrude: Models.OCCT.DesignExtrudeFeature, { faces: [picked] = [] }: HistoryPick, stored: MeasuredShape): string | undefined {
        const body = this.body;
        const face = body === undefined || picked === undefined ? undefined : faceOnBody(picked, stored, body);
        const named = face === undefined ? LOST_FACE : this.named<FaceReference>({ kind: "faces", indexes: [face] });
        if (typeof named === "string") {
            return named;
        }
        const before = this.state;
        const ending: Models.OCCT.DesignExtrudeFeature = { ...extrude, until: named[0]! };
        const problem = this.added(ending);
        if (problem === undefined) {
            return undefined;
        }
        this.putBack(before);
        return this.added({ ...ending, flip: ending.flip !== true }) === undefined ? undefined : problem;
    }

    private hollowed(shell: Models.OCCT.DesignShellFeature, { faces = [] }: HistoryPick, stored: MeasuredShape): string | undefined {
        const body = this.body;
        const opened = body === undefined || faces.length === 0 ? undefined : openedOnBody(faces, stored, body);
        const named = opened === undefined ? LOST_OPENINGS : this.named<FaceReference>({ kind: "faces", indexes: opened });
        return typeof named === "string" ? named : this.added({ ...shell, open: named.length === 1 ? named[0]! : named });
    }

    private drilled(hole: Models.OCCT.DesignHoleFeature, face: FaceReference | undefined): string | undefined {
        const before = this.state;
        const { on } = hole;
        const problem = this.tried(hole);
        if (problem !== undefined || face === undefined || !("frame" in on)) {
            return problem ?? this.kept(hole);
        }
        const attached: Models.OCCT.DesignHoleFeature = { ...hole, on: face, origin: on.frame.origin, direction: on.frame.direction };
        const inFrame = new MeasuredShape(this.state!.shape, this.context);
        try {
            this.restore(before);
            if (this.tried(attached) === undefined && this.body !== undefined && sameBody(this.body, inFrame)) {
                return this.kept(attached);
            }
        } finally {
            inFrame.release();
        }
        this.restore(before);
        return this.added(hole);
    }

    private facesNamed(faces: number[]): FaceReference[] | undefined {
        const named = this.named<FaceReference>({ kind: "faces", indexes: faces });
        return typeof named === "string" ? undefined : named;
    }

    private named<R extends FaceReference | EdgeReference>(picked: DesignPicked): R[] | string {
        const order = new Map(this.ids.map((id, position) => [id, position]));
        const found = namesFor(picked, contextOf(this.state!, this.growing.run), order);
        return (found.reference === undefined ? found.references ?? found.refused! : [found.reference]) as R[] | string;
    }
}
