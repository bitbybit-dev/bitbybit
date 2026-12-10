import { callByPath, isRecord } from "@bitbybit-dev/base";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { sheetHistoriesOf } from "../fabrication/sheet-metal/sheet-histories";
import { framesOf, parsedRecord } from "../fabrication/sheet-metal/sheet-records";
import type { SheetRecord } from "../../api/models/sheet-metal/sheet-record";
import { release } from "../base/release";
import type { DesignOutcome } from "./cache";
import { bodyOf, contextOf, faceCount, faceSignatures, oneOutline } from "./helpers";
import type { NamedSource } from "./names";
import { carryNames } from "./names";
import { cleanedUp, cleanedUpOnError, DesignProblem, pointer } from "./problems";
import { resolveEdges, resolveFaces } from "./references";
import { NOT_A_SHEET } from "./sheet-kinds";
import { rimsByCommand, sheetFaceNames, wallsByCommand } from "./sheet-names";
import type { ChosenCorners, DrawnOutline, Prepared, SheetBody, SheetFeature, SheetPart, SheetStartFeature, TabSide, Values } from "./sheet-types";
import type { BodyState, DesignPlan, DesignRun, SketchState } from "./state";
import { bodyKey, sketchKey } from "./state";
import { directionOf, numberOf, pointOf, textOf } from "./values";


/** The settings a sheet records, which a start feature takes from the document, its gauge and itself. */
export const SHEET_SETTINGS = ["thickness", "bendRadius", "kFactor", "bendTable", "relief", "reliefWidth", "reliefDepth", "cornerRelief", "cornerReliefSize", "minimumFlange", "minimumRadius"];

/** The fields of a sheet feature that are words, passed to the API as they are written. */
export const SHEET_WORDS = ["side", "method", "lengthReference", "position", "taperFrom", "relief", "cornerRelief", "startCornerRelief", "endCornerRelief", "style", "fixed", "kind", "gives"];

const SHAPED = new Set(["id", "type", "name", "suppressed", "extras", "extensions", "body", "edges", "edge", "face", "ends", "line", "to", "across", "profiles", "path", "outline", "gauge", "points", "positions", "bendTable", "corners"]);

/** Where along its edge a corner named by an edge reference is taken. */
export const EDGE_MIDDLE = 0.5;

/** The key of a round-corners call's edges under which the edges its corners' references took are traced. */
export const CORNER_EDGES = "corners";

const WORDS = new Set(SHEET_WORDS);

const PARALLEL_TOLERANCE = 1e-9;

const PARALLEL = 1 - PARALLEL_TOLERANCE;

const ON_PLANE = 1e-6;

function valueOf(key: string, value: unknown, path: string, run: DesignRun): unknown {
    if (WORDS.has(key) || typeof value === "boolean") {
        return value;
    }
    if (key === "direction" && typeof value === "string") {
        return value;
    }
    if (key === "direction" || key === "along") {
        return directionOf(value, run.parameters, path);
    }
    if (key === "profile" && Array.isArray(value)) {
        return value.map((segment: Record<string, unknown>, index) => numbersIn(segment, pointer(path, index), run));
    }
    return numberOf(value, run.parameters, path);
}

function numbersIn(entries: Readonly<Record<string, unknown>>, path: string, run: DesignRun): Values {
    return Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined).map(([key, value]) => [key, WORDS.has(key) ? value : numberOf(value, run.parameters, pointer(path, key))]));
}

function settingValue(key: string, value: unknown, path: string, run: DesignRun): unknown {
    if (key === "bendTable" && Array.isArray(value)) {
        return value.map((row: Record<string, unknown>, index) => numbersIn(row, pointer(path, index), run));
    }
    return valueOf(key, value, path, run);
}

function ownInputs(feature: SheetFeature, path: string, run: DesignRun, leftOut: readonly string[] = []): Values {
    return Object.fromEntries(Object.entries(feature)
        .filter(([key, value]) => value !== undefined && !SHAPED.has(key) && !leftOut.includes(key) && !(key === "profile" && typeof value === "string"))
        .map(([key, value]) => [key, settingValue(key, value, pointer(path, key), run)]));
}

interface Gauge {
    readonly id: string;
    readonly index: number;
    readonly sheet: Models.OCCT.DesignSheetSettings;
}

/** The material a start feature names as its gauge, refused when it is no material or holds no sheet settings. */
export function gaugeOf(feature: Pick<SheetStartFeature, "gauge">, path: string, run: Pick<DesignRun, "materials" | "parameters">): Gauge | undefined {
    if (feature.gauge === undefined) {
        return undefined;
    }
    const at = pointer(path, "gauge");
    const id = textOf(feature.gauge, run.parameters, at);
    const index = run.materials.findIndex(material => material.id === id);
    const sheet = run.materials[index]?.sheet;
    if (index < 0) {
        throw new DesignProblem(at, `${JSON.stringify(id)} is not a material of this document`);
    }
    if (sheet === undefined) {
        throw new DesignProblem(at, `the material "${id}" has no sheet settings, so it is no gauge: give it a sheet block`);
    }
    return { id, index, sheet };
}

/** The entries of a document object by name, or none for one left out. */
export function entriesOf(value: object | undefined): Readonly<Values> {
    return value === undefined ? {} : Object.fromEntries(Object.entries(value));
}

function startSettings(feature: SheetStartFeature, gauge: Gauge | undefined, path: string, run: DesignRun): Values {
    const layers: [Readonly<Values>, string][] = [
        [entriesOf(feature), path],
        [entriesOf(gauge?.sheet), pointer("/materials", gauge?.index ?? 0, "sheet")],
        [entriesOf(run.sheetDefaults), "/sheet"],
    ];
    const settings: Values = {};
    SHEET_SETTINGS.forEach(key => {
        const layer = layers.find(([values]) => values[key] !== undefined);
        if (layer !== undefined) {
            settings[key] = settingValue(key, layer[0][key], pointer(layer[1], key), run);
        }
    });
    return settings;
}

function partOf(body: BodyState, record: SheetRecord): SheetPart {
    return { shape: body.shape, record: body.sheet!.record, roles: {}, frames: framesOf(record) };
}

function sheetBody(name: string, path: string, run: DesignRun): SheetBody {
    const body = bodyOf(name, run);
    const record = body.sheet === undefined ? undefined : parsedRecord(body.sheet.record);
    if (body.sheet === undefined || record === undefined) {
        throw new DesignProblem(path, `"${name}" ${NOT_A_SHEET}`);
    }
    return { body, record, part: partOf(body, record) };
}

function insideFaces(record: SheetRecord): Set<number> {
    return new Set(record.regions.flatMap(region => region.faces.inside));
}

function oneFace(reference: Models.OCCT.DesignFaceReference, body: BodyState, path: string, run: DesignRun): number {
    const found = resolveFaces(reference, contextOf(body, run), path);
    if (found.length !== 1) {
        throw new DesignProblem(path, `one face is needed here, and the reference finds ${found.length}: give it a count of 1, a from or a filter`);
    }
    return found[0]!;
}

function insideFaceNamed(reference: Models.OCCT.DesignFaceReference, body: BodyState, record: SheetRecord, path: string, run: DesignRun): number {
    const face = oneFace(reference, body, path, run);
    if (!insideFaces(record).has(face)) {
        throw new DesignProblem(path, "the face is not a region's inside face: name one by its role inside, as { \"of\": \"<feature>\", \"role\": \"inside\", \"from\": \"<region>\" }");
    }
    return face;
}

function tabSide(feature: Models.OCCT.DesignSheetTabFeature, sheet: SheetBody, path: string, run: DesignRun): TabSide {
    const at = pointer(path, "face");
    const face = oneFace(feature.face, sheet.body, at, run);
    if (insideFaces(sheet.record).has(face)) {
        return { face };
    }
    const signatures = faceSignatures(sheet.body.shape, run);
    const region = sheet.record.regions.find(each => each.faces.outside.includes(face));
    const inside = region?.faces.inside.reduce<number | undefined>((largest, index) => largest === undefined || signatures[index]!.area > signatures[largest]!.area ? index : largest, undefined);
    if (inside === undefined) {
        throw new DesignProblem(at, "the face is not a region's inside or outside face: name one by its role, as { \"of\": \"<feature>\", \"role\": \"inside\", \"from\": \"<region>\" }");
    }
    const vector = run.base.vector;
    const outside = signatures[face]!;
    const normal = vector.normalized({ vector: outside.normal });
    const frame = sketchOf(feature.profile, run).frame;
    const drawnOnOutside = normal !== undefined
        && Math.abs(vector.dot({ first: normal, second: frame.normal })) >= PARALLEL
        && Math.abs(vector.dot({ first: vector.sub({ first: frame.origin, second: outside.centre }), second: normal })) <= ON_PLANE;
    if (!drawnOnOutside) {
        return { face: inside };
    }
    const depth = vector.dot({ first: vector.sub({ first: signatures[inside]!.centre, second: outside.centre }), second: normal });
    return { face: inside, shift: vector.mul({ vector: normal, scalar: depth }) as Inputs.Base.Vector3 };
}

function insideFaceOf(faces: readonly number[][], record: SheetRecord, path: string, what: string): number {
    const inside = insideFaces(record);
    const shared = [...inside].filter(face => faces.every(beside => beside.includes(face)));
    if (shared.length !== 1) {
        throw new DesignProblem(path, `${what} ${shared.length === 0 ? "no one" : shared.length} region inside face${shared.length === 0 ? "" : "s"}: name ${faces.length === 1 ? "an edge" : "edges"} of one region's inside face`);
    }
    return shared[0]!;
}

function insideFaceOfEdges(edges: readonly number[], body: BodyState, record: SheetRecord, path: string, run: DesignRun): number {
    const beside = edges.map(edge => run.occt.select.faces.ofEdges({ shape: body.shape, indexes: [edge] }));
    return insideFaceOf(beside, record, path, edges.length === 1 ? "the edge lies on" : "the edges lie on");
}

function insideFaceBeside(face: number, body: BodyState, record: SheetRecord, path: string, run: DesignRun): number {
    return insideFaceOf([run.occt.select.faces.adjacentTo({ shape: body.shape, indexes: [face] })], record, path, "the end face lies beside");
}

function edgesOf(reference: Models.OCCT.DesignEdgeReference, body: BodyState, path: string, run: DesignRun): number[] {
    return resolveEdges(reference, contextOf(body, run), path);
}

function oneEdge(reference: Models.OCCT.DesignEdgeReference, body: BodyState, path: string, run: DesignRun): number {
    const edges = edgesOf(reference, body, path, run);
    if (edges.length !== 1) {
        throw new DesignProblem(path, `one edge is needed here, and the reference finds ${edges.length}`);
    }
    return edges[0]!;
}

function bendAcross(reference: Models.OCCT.DesignFaceReference, body: BodyState, record: SheetRecord, path: string, run: DesignRun): string {
    const faces = resolveFaces(reference, contextOf(body, run), path);
    const bends = record.bends.filter(bend => faces.some(face => [...bend.faces.inner, ...bend.faces.outer, ...bend.faces.ends].includes(face)));
    if (bends.length !== 1) {
        throw new DesignProblem(path, bends.length === 0 ? "the faces belong to no bend: name a bend's faces, as { \"of\": \"<feature>\", \"role\": \"bend\" }" : `the faces belong to ${bends.length} bends (${bends.map(bend => bend.id).join(", ")}): name one, with its name as from`);
    }
    return bends[0]!.id;
}

function lineOf(line: readonly Models.OCCT.DesignPoint[], path: string, run: DesignRun): Values {
    return { from: pointOf(line[0], run.parameters, pointer(path, 0)), to: pointOf(line[1], run.parameters, pointer(path, 1)) };
}

function sketchOf(id: string, run: DesignRun): SketchState {
    return run.sketches.get(id)!;
}

function drawnFace(id: string, path: string, run: DesignRun): TopoDS_Shape {
    const sketch = oneOutline(id, path, run);
    if (run.occ.CountSubShapes(sketch.shape, run.occ.TopAbs_ShapeEnum.FACE, false) === 0) {
        throw new DesignProblem(path, `the sketch "${id}" draws no face: close its outline`);
    }
    return sketch.shape;
}

class Picks {
    private readonly owned: TopoDS_Shape[] = [];

    constructor(private readonly run: DesignRun) {}

    face(shape: TopoDS_Shape, index: number): TopoDS_Shape {
        return this.kept(this.run.occt.shapes.face.getFace({ shape, index }));
    }

    edge(shape: TopoDS_Shape, index: number): TopoDS_Shape {
        return this.kept(this.run.occt.shapes.edge.getEdge({ shape, index }));
    }

    wires(shape: TopoDS_Shape): TopoDS_Shape[] {
        return this.run.occt.shapes.wire.getWires({ shape }).map(wire => this.kept(wire));
    }

    moved(shape: TopoDS_Shape, translation: Inputs.Base.Vector3): TopoDS_Shape {
        return this.kept(this.run.occt.transforms.translate({ shape, translation }));
    }

    outline(sketch: SketchState): TopoDS_Shape {
        if (this.run.occ.CountSubShapes(sketch.shape, this.run.occ.TopAbs_ShapeEnum.FACE, false) === 0) {
            return sketch.shape;
        }
        return this.kept(this.run.occt.shapes.wire.getWire({ shape: sketch.shape, index: 0 }));
    }

    releaseAll(): void {
        this.owned.forEach(release);
    }

    private kept<T extends TopoDS_Shape>(shape: T): T {
        this.owned.push(shape);
        return shape;
    }
}


function calledApi(feature: SheetFeature, prepared: Prepared, run: DesignRun): SheetPart {
    const inputs = { ...prepared.inputs, ...(feature.type === "sheetTab" || feature.type === "sheetRoundCorners" ? {} : { name: feature.id }) };
    return callByPath(run.occt, `fabrication.sheetMetal.${prepared.method}`, inputs) as SheetPart;
}

function traced(prepared: Prepared, path: string, run: DesignRun): void {
    const values = Object.fromEntries(Object.entries(prepared.inputs).filter(([, value]) => !isShapeValue(value)));
    run.trace?.set(path, { sheet: { method: prepared.method, inputs: values, faces: prepared.faces, edges: prepared.edges, gauge: prepared.gauge, ...(prepared.profileShift === undefined ? {} : { profileShift: prepared.profileShift }) } });
}

function isShapeValue(value: unknown): boolean {
    if (Array.isArray(value)) {
        return value.some(isShapeValue);
    }
    return isRecord(value) && (typeof Reflect.get(value, "IsNull") === "function" || "record" in value);
}

function startPrepared(feature: SheetStartFeature, path: string, run: DesignRun, picks: Picks): Prepared {
    const gauge = gaugeOf(feature, path, run);
    const settings = startSettings(feature, gauge, path, run);
    const own = ownInputs(feature, path, run, SHEET_SETTINGS);
    const shared = { faces: {}, edges: {}, sources: [], ...(gauge === undefined ? {} : { gauge: gauge.index }) };
    switch (feature.type) {
        case "sheetPlate":
            return { ...shared, method: "plate", inputs: { face: drawnFace(feature.profile, pointer(path, "profile"), run), ...settings, ...own }, walls: sketchOf(feature.profile, run) };
        case "sheetContour": {
            const sketch = oneOutline(feature.profile, pointer(path, "profile"), run);
            const direction = feature.direction === undefined ? sketch.normal : own["direction"];
            return { ...shared, method: "contour", inputs: { profile: picks.outline(sketch), ...settings, ...own, direction } };
        }
        case "sheetLoft": {
            const [first, second] = feature.profiles.map((id, index) => picks.outline(oneOutline(id, pointer(path, "profiles", index), run)));
            return { ...shared, method: "loft", inputs: { first, second, ...settings, ...own } };
        }
        case "sheetSweep":
            return { ...shared, method: "sweep", inputs: { profile: picks.outline(oneOutline(feature.profile, pointer(path, "profile"), run)), path: picks.outline(oneOutline(feature.path, pointer(path, "path"), run)), ...settings, ...own } };
    }
}

function outlineOf(sketch: SketchState, picks: Picks, run: DesignRun): DrawnOutline {
    const wire = picks.outline(sketch);
    const along = run.occt.shapes.edge.getEdgesAlongWire({ shape: wire });
    const drawn = cleanedUpOnError(() => run.occt.shapes.edge.getEdges({ shape: sketch.shape }), () => along.forEach(release));
    return cleanedUp(() => {
        const commands = along.map(edge => {
            const index = drawn.findIndex(each => each.IsSame(edge));
            return index < 0 ? undefined : sketch.commands[index];
        });
        return { wire, commands };
    }, () => [...along, ...drawn].forEach(release));
}

function cornersOf(corners: readonly (Models.OCCT.DesignPoint | Models.OCCT.DesignEdgeReference)[], body: BodyState, path: string, run: DesignRun, picks: Picks): ChosenCorners {
    const located = corners.map((corner, index) => {
        const at = pointer(path, index);
        if (Array.isArray(corner)) {
            return { point: pointOf(corner, run.parameters, at), edges: [] };
        }
        const edges = edgesOf(corner, body, at, run);
        return { point: run.occt.shapes.edge.pointOnEdgeAtParam({ shape: picks.edge(body.shape, edges[0]!), param: EDGE_MIDDLE }), edges };
    });
    return { points: located.map(each => each.point), edges: located.flatMap(each => each.edges) };
}

function changePrepared(feature: Exclude<SheetFeature, SheetStartFeature>, path: string, run: DesignRun, picks: Picks): Prepared {
    const { body, record, part } = sheetBody(feature.body, pointer(path, "body"), run);
    const own = ownInputs(feature, path, run);
    const sources = [{ names: body.names, history: 0 }];
    const inside = (index: number): TopoDS_Shape => picks.face(body.shape, index);
    switch (feature.type) {
        case "sheetFlange": {
            const at = pointer(path, "edges");
            const edges = edgesOf(feature.edges, body, at, run);
            const face = insideFaceOfEdges(edges, body, record, at, run);
            if (edges.length === 1) {
                const drawn = feature.outline === undefined ? undefined : outlineOf(oneOutline(feature.outline, pointer(path, "outline"), run), picks, run);
                const outline = drawn === undefined ? {} : { outline: drawn.wire };
                const rims = drawn === undefined ? {} : { rims: drawn.commands };
                return { method: "flange", inputs: { part, insideFace: inside(face), edge: picks.edge(body.shape, edges[0]!), ...own, ...outline }, faces: { insideFace: face }, edges: { edge: edges[0]! }, sources, ...rims };
            }
            return { method: "flanges", inputs: { part, insideFace: inside(face), edges: edges.map(edge => picks.edge(body.shape, edge)), ...own }, faces: { insideFace: face }, edges: { edges }, sources };
        }
        case "sheetHem": {
            const at = pointer(path, "edge");
            const edge = oneEdge(feature.edge, body, at, run);
            const face = insideFaceOfEdges([edge], body, record, at, run);
            return { method: "hem", inputs: { part, insideFace: inside(face), edge: picks.edge(body.shape, edge), ...own }, faces: { insideFace: face }, edges: { edge }, sources };
        }
        case "sheetBend":
        case "sheetLance": {
            const face = insideFaceNamed(feature.face, body, record, pointer(path, "face"), run);
            const method = feature.type === "sheetBend" ? "bend" : "lance";
            return { method, inputs: { part, insideFace: inside(face), ...lineOf(feature.line, pointer(path, "line"), run), ...own }, faces: { insideFace: face }, edges: {}, sources };
        }
        case "sheetJoin":
            return joinPrepared(feature, path, run, picks, { body, record, part }, own);
        case "sheetCloseCorner": {
            const ends = feature.ends.map((reference, index) => oneFace(reference, body, pointer(path, "ends", index), run));
            const insides = ends.map((end, index) => insideFaceBeside(end, body, record, pointer(path, "ends", index), run));
            return {
                method: "closeCorner",
                inputs: { part, firstInsideFace: inside(insides[0]!), firstEndFace: picks.face(body.shape, ends[0]!), secondInsideFace: inside(insides[1]!), secondEndFace: picks.face(body.shape, ends[1]!), ...own },
                faces: { firstInsideFace: insides[0]!, firstEndFace: ends[0]!, secondInsideFace: insides[1]!, secondEndFace: ends[1]! },
                edges: {},
                sources,
            };
        }
        case "sheetRip": {
            if (feature.edge !== undefined) {
                const edge = oneEdge(feature.edge, body, pointer(path, "edge"), run);
                return { method: "ripEdge", inputs: { part, edge: picks.edge(body.shape, edge), ...own }, faces: {}, edges: { edge }, sources };
            }
            const face = insideFaceNamed(feature.face!, body, record, pointer(path, "face"), run);
            return { method: "rip", inputs: { part, insideFace: inside(face), ...lineOf(feature.line!, pointer(path, "line"), run), ...own }, faces: { insideFace: face }, edges: {}, sources };
        }
        case "sheetTab": {
            const { face, shift } = tabSide(feature, { body, record, part }, path, run);
            const drawn = drawnFace(feature.profile, pointer(path, "profile"), run);
            const tab = shift === undefined ? drawn : picks.moved(drawn, shift);
            return { method: "tab", inputs: { part, insideFace: inside(face), tab }, faces: { insideFace: face }, edges: {}, sources, ...(shift === undefined ? {} : { profileShift: shift }) };
        }
        case "sheetCut": {
            const face = oneFace(feature.face, body, pointer(path, "face"), run);
            return { method: "cut", inputs: { part, face: picks.face(body.shape, face), profiles: picks.wires(sketchOf(feature.profile, run).shape), ...own }, faces: { face }, edges: {}, sources };
        }
        case "sheetRoundCorners": {
            const face = insideFaceNamed(feature.face, body, record, pointer(path, "face"), run);
            const chosen = feature.corners === undefined ? undefined : cornersOf(feature.corners, body, pointer(path, "corners"), run, picks);
            const corners = chosen === undefined ? {} : { at: chosen.points };
            return { method: "roundCorners", inputs: { part, insideFace: inside(face), ...own, ...corners }, faces: { insideFace: face }, edges: chosen === undefined ? {} : { [CORNER_EDGES]: [...chosen.edges] }, sources };
        }
        case "sheetForm": {
            const face = oneFace(feature.face, body, pointer(path, "face"), run);
            const points = feature.points === undefined ? {} : { points: feature.points.map((point, index) => pointOf(point, run.parameters, pointer(path, "points", index))) };
            const curves = feature.profile === undefined ? {} : { curves: picks.wires(sketchOf(feature.profile, run).shape) };
            return { method: "form", inputs: { part, face: picks.face(body.shape, face), ...own, ...points, ...curves }, faces: { face }, edges: {}, sources };
        }
        case "sheetGusset": {
            const across = bendAcross(feature.across, body, record, pointer(path, "across"), run);
            const positions = feature.positions.map((position, index) => numberOf(position, run.parameters, pointer(path, "positions", index)));
            return { method: "gusset", inputs: { part, across, positions, ...own }, faces: {}, edges: {}, sources };
        }
    }
}

function joinPrepared(feature: Models.OCCT.DesignSheetJoinFeature, path: string, run: DesignRun, picks: Picks, first: SheetBody, own: Values): Prepared {
    const second = sheetBody(feature.to.body, pointer(path, "to", "body"), run);
    const firstEdge = oneEdge(feature.edge, first.body, pointer(path, "edge"), run);
    const secondEdge = oneEdge(feature.to.edge, second.body, pointer(path, "to", "edge"), run);
    const firstFace = insideFaceOfEdges([firstEdge], first.body, first.record, pointer(path, "edge"), run);
    const secondFace = insideFaceOfEdges([secondEdge], second.body, second.record, pointer(path, "to", "edge"), run);
    return {
        method: "join",
        inputs: {
            first: first.part, firstInsideFace: picks.face(first.body.shape, firstFace), firstEdge: picks.edge(first.body.shape, firstEdge),
            second: second.part, secondInsideFace: picks.face(second.body.shape, secondFace), secondEdge: picks.edge(second.body.shape, secondEdge),
            ...own,
        },
        faces: { firstInsideFace: firstFace, secondInsideFace: secondFace },
        edges: { firstEdge, secondEdge },
        sources: [{ names: first.body.names, history: 0 }, { names: second.body.names, history: 1 }],
    };
}

function givenNames(feature: string, prepared: Prepared, part: SheetPart, history: Models.OCCT.ShapeHistory | undefined): Map<number, string[]> {
    if (prepared.walls !== undefined) {
        return wallsByCommand(feature, history, prepared.walls.commands);
    }
    return prepared.rims === undefined ? new Map<number, string[]>() : rimsByCommand(feature, part.roles, prepared.rims);
}

function sheetMade(feature: SheetFeature, path: string, run: DesignRun): DesignOutcome {
    const picks = new Picks(run);
    const call = cleanedUp(() => {
        const prepared = feature.type === "sheetPlate" || feature.type === "sheetContour" || feature.type === "sheetLoft" || feature.type === "sheetSweep"
            ? startPrepared(feature, path, run, picks)
            : changePrepared(feature, path, run, picks);
        traced(prepared, path, run);
        return { prepared, part: calledApi(feature, prepared, run) };
    }, () => picks.releaseAll());
    const shape = call.part.shape;
    return cleanedUpOnError(() => {
        const histories = sheetHistoriesOf(shape)!;
        const sources: NamedSource[] = call.prepared.sources.map(source => ({ names: source.names, history: histories[source.history]! }));
        const given = givenNames(feature.id, call.prepared, call.part, histories[0]);
        const names = sheetFaceNames(feature.id, faceCount(shape, run), call.part.record, call.part.roles, sources, given);
        return { kind: "body", shape, names, sheet: { record: call.part.record } };
    }, () => release(shape));
}

function readsOf(feature: SheetFeature): string[] {
    switch (feature.type) {
        case "sheetPlate":
        case "sheetContour":
            return [sketchKey(feature.profile)];
        case "sheetLoft":
            return [...new Set(feature.profiles)].map(sketchKey);
        case "sheetSweep":
            return [...new Set([feature.profile, feature.path])].map(sketchKey);
        case "sheetJoin":
            return [bodyKey(feature.body), bodyKey(feature.to.body)];
        case "sheetFlange":
            return [bodyKey(feature.body), ...(feature.outline === undefined ? [] : [sketchKey(feature.outline)])];
        case "sheetTab":
        case "sheetCut":
            return [bodyKey(feature.body), sketchKey(feature.profile)];
        case "sheetForm":
            return [bodyKey(feature.body), ...(feature.profile === undefined ? [] : [sketchKey(feature.profile)])];
        default:
            return [bodyKey(feature.body)];
    }
}

function inheritedBy(feature: SheetFeature, path: string, run: DesignRun): unknown {
    if (feature.type !== "sheetPlate" && feature.type !== "sheetContour" && feature.type !== "sheetLoft" && feature.type !== "sheetSweep") {
        return undefined;
    }
    const gauge = gaugeOf(feature, path, run);
    return run.sheetDefaults === undefined && gauge === undefined ? undefined : { sheet: run.sheetDefaults, gauge: gauge?.sheet };
}

/** Makes a sheet feature by its `occt.fabrication.sheetMetal` call, naming the faces by the record, the API's roles and the history. */
export function sheetPlan(feature: SheetFeature, path: string, run: DesignRun): DesignPlan {
    const inherited = inheritedBy(feature, path, run);
    return { reads: readsOf(feature), ...(inherited === undefined ? {} : { inherited }), make: () => sheetMade(feature, path, run) };
}

/**
 * A sheet body moved, turned or mirrored by `transformation` with its record, as
 * `occt.fabrication.sheetMetal.transform` does, its faces keeping their names through its history.
 */
export function movedSheet(body: BodyState, transformation: Inputs.Base.TransformMatrix | Inputs.Base.TransformMatrixes, run: DesignRun): DesignOutcome {
    const record = parsedRecord(body.sheet!.record)!;
    const part = run.occt.fabrication.sheetMetal.transform({ part: partOf(body, record), transformation });
    return cleanedUpOnError(() => {
        const names = carryNames(faceCount(part.shape, run), [{ names: body.names, history: sheetHistoriesOf(part.shape)![0]! }], new Map());
        return { kind: "body", shape: part.shape, names, sheet: { record: part.record } };
    }, () => release(part.shape));
}

/** What a sheet part is as sheet metal, read from its record. */
export function builtSheetOf(record: string, gauge: string | undefined): Models.OCCT.DesignBuiltSheet | undefined {
    const parsed = parsedRecord(record);
    if (parsed === undefined) {
        return undefined;
    }
    return { record, thickness: parsed.thickness, bends: parsed.bends.length, ...(gauge === undefined ? {} : { gauge }) };
}
