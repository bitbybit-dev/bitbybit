import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import type { RackPart } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import { faceOfLoops } from "./loop-face";
import { nestedLoops } from "./loop-nesting";
import type { DesignOutcome } from "./cache";
import { unpairedProfile } from "../base/filled-profiles";
import { madeFromEach, release, releasedOnError } from "../base/release";
import type { FaceNames, NamedSource } from "./names";
import { carryNames, give, nameOf } from "./names";
import { resolveEdgePicks } from "./references";
import type { DesignPlan, DesignRun, SketchPointState, SketchState } from "./state";
import { bodyKey, sketchKey } from "./state";
import { cleanedUp, cleanedUpOnError, DesignProblem, pointer } from "./problems";
import { directionOf, numberOf, pointOf } from "./values";
import { circleRadiusOf, commandOf, pairOf, startOf } from "./pen-values";
import { drawnWhereConstrained } from "./solved-sketch";
import type { ProfileHistory } from "./helpers";
import { bodyOf, contextOf, faceCount, faceFrame, idlePiecesNote, idleToolNote, leftNoFace, notedBoolean, NOTHING_LEFT_NOTE, oneOutline, ownerOf, planeFrame, profileNames, raised, sketchAxes } from "./helpers";
import { tripleOf, unitVector } from "./placement";
import { FULL_TURN, HALF } from "./constants";
import { drawnGear, drawnRack, isGear, isRack } from "./gear-loop";
import type { DrawnLoop } from "./loop-types";
import { extrudeExtent } from "./extrude-extent";
import type { ExtrudeExtent, Farther } from "./extrude-extent-types";
import { endsAtAFace, stoppingBodyOf, sweptToAFace } from "./extrude-ending";
import { fusedPieces } from "./fused-pieces";
import type { IdlePieces, NamedShape, Outline, ProfileTurn, SketchShape, Sweeping } from "./steps-types";
import { movedSheet } from "./sheet-features";
import { checkedJoin } from "./join-checks";
import type { CheckedJoin } from "./join-checks-types";

type Join = Models.OCCT.DesignJoin;

function frameOf(on: Models.OCCT.DesignSketchPlacement, host: string | undefined, path: string, run: DesignRun): Inputs.Base.Frame {
    if ("plane" in on) {
        return planeFrame(on, path, run);
    }
    if ("frame" in on) {
        const framePath = pointer(path, "frame");
        return {
            origin: pointOf(on.frame.origin, run.parameters, pointer(framePath, "origin")),
            normal: directionOf(on.frame.normal, run.parameters, pointer(framePath, "normal")),
            direction: directionOf(on.frame.direction, run.parameters, pointer(framePath, "direction")),
        };
    }
    return raised(faceFrame(on.face, on.origin, on.direction, bodyOf(host!, run), path, "face", run), on.offset, path, run);
}

type Loop = Models.OCCT.DesignLoop;

function isCircle(command: Models.OCCT.DesignPenCommand): command is Models.OCCT.DesignCircleCommand {
    return command.type === "circle";
}

function isLoopByItself(command: Models.OCCT.DesignPenCommand): boolean {
    return isCircle(command) || isGear(command) || isRack(command);
}

function drawnLoop(loop: Loop, frame: Inputs.Base.Frame, path: string, run: DesignRun): DrawnLoop {
    const first = loop.pen[0]!;
    if (isCircle(first)) {
        const at = pointer(path, "pen", 0);
        const radius = circleRadiusOf(first, at, run.parameters);
        const squared = sketchAxes(frame, path, run);
        const x = numberOf(first.centre[0], run.parameters, pointer(at, "centre", 0));
        const y = numberOf(first.centre[1], run.parameters, pointer(at, "centre", 1));
        const center = run.base.frame.pointToWorld({ frame: squared, point: [x, y, 0] });
        return { wire: run.occt.shapes.wire.createCircleWire({ radius, center, direction: squared.normal }), segments: [{ command: 0, edges: [0] }] };
    }
    if (isGear(first)) {
        return drawnGear(first, frame, pointer(path, "pen", 0), run);
    }
    if (isRack(first)) {
        return drawnRack(first, frame, pointer(path, "pen", 0), run);
    }
    const commands = loop.pen.map((command, index) => commandOf(command, pointer(path, "pen", index), run.parameters));
    const start = startOf(loop, path, run.parameters);
    const drawn = run.occt.sketch.penWithSegments({ commands, start, frame, makeFace: false });
    return { wire: drawn.shape, segments: drawn.segments };
}

function anticlockwise(face: TopoDS_Shape, normal: Inputs.Base.Vector3, run: DesignRun): boolean {
    const facing = run.occt.analysis.signatures({ shape: face }).faces[0]!.normal;
    return run.base.vector.dot({ first: facing, second: normal }) > 0;
}

function validFace(wires: TopoDS_Shape[], path: string, run: DesignRun): TopoDS_Shape {
    const face = faceOfLoops(wires, path, run);
    if (!run.occt.shapeFix.isValid({ shape: face })) {
        release(face);
        throw new DesignProblem(pointer(path, "loops"), "the loops make no valid face: they cross or touch");
    }
    return face;
}

function nestedFaces(drawn: readonly DrawnLoop[], normal: Inputs.Base.Vector3, path: string, run: DesignRun, owned: TopoDS_Shape[]): TopoDS_Shape {
    const plain = drawn.map(loop => {
        const face = run.occt.shapes.face.createFaceFromWire({ shape: loop.wire, planar: true });
        owned.push(face);
        return face;
    });
    const nested = nestedLoops(drawn.map(loop => loop.wire), plain, path, run);
    const holes = new Set(nested.flatMap(outline => outline.holes));
    const oriented = drawn.map((loop, index) => {
        if (anticlockwise(plain[index]!, normal, run) !== holes.has(index)) {
            return loop.wire;
        }
        const reversed = run.occt.shapes.wire.reversedWire({ shape: loop.wire });
        owned.push(reversed);
        return reversed;
    });
    const faces = madeFromEach(nested, ({ outline, holes: inner }) => validFace([outline, ...inner].map(index => oriented[index]!), path, run));
    if (faces.length === 1) {
        return faces[0]!;
    }
    owned.push(...faces);
    return run.occt.shapes.compound.makeCompound({ shapes: faces });
}

function loopsSketch(feature: Models.OCCT.DesignSketchFeature, loops: readonly Loop[], frame: Inputs.Base.Frame, path: string, run: DesignRun): SketchShape {
    const normal = unitVector(frame.normal, path, run.base);
    const pathOf = (index: number): string => feature.loops === undefined ? path : pointer(path, "loops", index);
    const drawn: ReturnType<typeof drawnLoop>[] = [];
    const owned: TopoDS_Shape[] = [];
    try {
        loops.forEach((loop, index) => {
            const made = drawnLoop(loop, frame, pathOf(index), run);
            drawn.push(made);
            owned.push(made.wire);
        });
        const nameOfCommand = (loop: number, command: number, part?: RackPart): string | undefined => {
            const id = loops[loop]!.pen[command]?.id;
            return id === undefined || id === "" ? undefined : `${feature.id}.${id}${part === undefined ? "" : `.${part}`}`;
        };
        if (feature.face === false) {
            const wire = drawn[0]!.wire;
            owned.splice(0, 1);
            const commands: (string | undefined)[] = [];
            drawn[0]!.segments.forEach(segment => segment.edges.forEach(edge => {
                commands[edge] = nameOfCommand(0, segment.command, segment.part);
            }));
            return { shape: wire, commands, normal, frame };
        }
        const face = nestedFaces(drawn, normal, path, run, owned);
        const faceEdges = releasedOnError([face], () => run.occt.shapes.edge.getEdges({ shape: face }));
        owned.push(...faceEdges);
        const commands: (string | undefined)[] = faceEdges.map(() => undefined);
        drawn.forEach((loop, index) => {
            const wireEdges = run.occt.shapes.edge.getEdges({ shape: loop.wire });
            owned.push(...wireEdges);
            loop.segments.forEach(segment => segment.edges.forEach(edge => {
                const found = faceEdges.findIndex(faceEdge => faceEdge.IsSame(wireEdges[edge]!));
                if (found >= 0) {
                    commands[found] = nameOfCommand(index, segment.command, segment.part);
                }
            }));
        });
        return { shape: face, commands, normal, frame };
    } finally {
        owned.forEach(release);
    }
}

function pointsOf({ points = [] }: Models.OCCT.DesignSketchFeature, frame: Inputs.Base.Frame, path: string, run: DesignRun): SketchPointState[] {
    if (points.length === 0) {
        return [];
    }
    const axes = sketchAxes(frame, path, run);
    return points.map(({ id, at: written }, index) => {
        const at = pairOf(written, pointer(path, "points", index, "at"), run.parameters);
        return { id, at, position: run.base.frame.pointToWorld({ frame: axes, point: [...at, 0] }) };
    });
}

function sketchShape(feature: Models.OCCT.DesignSketchFeature, frame: Inputs.Base.Frame, path: string, run: DesignRun): SketchShape {
    const pen = feature.pen ?? [];
    run.trace?.set(path, { frame });
    if (feature.loops === undefined && pen.length === 0) {
        run.trace?.set(path, { frame, face: false });
        return { shape: run.occt.shapes.compound.makeCompound({ shapes: [] }), commands: [], normal: unitVector(frame.normal, path, run.base), frame };
    }
    if (feature.loops !== undefined || pen.some(isLoopByItself)) {
        run.trace?.set(path, { frame, face: feature.face !== false });
        return loopsSketch(feature, feature.loops ?? [{ ...(feature.start === undefined ? {} : { start: feature.start }), pen }], frame, path, run);
    }
    const commands = pen.map((command, index) => commandOf(command, pointer(path, "pen", index), run.parameters));
    const start = startOf(feature, path, run.parameters);
    const outline = run.occt.sketch.penWithSegments({ commands, start, frame, makeFace: false });
    const face = cleanedUpOnError(() => feature.face !== false && run.occt.shapes.wire.isWireClosed({ shape: outline.shape }), () => release(outline.shape));
    const drawn = face ? cleanedUp(() => run.occt.sketch.penWithSegments({ commands, start, frame, makeFace: true }), () => release(outline.shape)) : outline;
    run.trace?.set(path, { frame, face });
    const byEdge: (string | undefined)[] = Array.from({ length: Math.max(0, ...drawn.segments.flatMap(segment => segment.edges.map(edge => edge + 1))) }, () => undefined);
    drawn.segments.forEach(segment => {
        const id = pen[segment.command]?.id;
        segment.edges.forEach(edge => {
            byEdge[edge] = id === undefined || id === "" ? undefined : `${feature.id}.${id}`;
        });
    });
    return { shape: drawn.shape, commands: byEdge, normal: unitVector(frame.normal, path, run.base), frame };
}

/** Draws a sketch on its plane, frame or face, where its constraints want it; its edges remember the command that drew each. */
export function sketchPlan(written: Models.OCCT.DesignSketchFeature, path: string, run: DesignRun): DesignPlan {
    const on = written.on;
    const host = "face" in on ? ownerOf(on.face.of, pointer(path, "on", "face", "of"), run) : undefined;
    return {
        reads: host === undefined ? [] : [bodyKey(host)],
        make: () => {
            const feature = drawnWhereConstrained(written, path, run);
            const frame = frameOf(on, host, pointer(path, "on"), run);
            const points = pointsOf(feature, frame, path, run);
            return { kind: "sketch", ...sketchShape(feature, frame, path, run), points };
        },
    };
}

function sweptNames(feature: string, shape: TopoDS_Shape, history: Models.OCCT.ShapeHistory, commands: readonly (string | undefined)[], run: DesignRun): FaceNames {
    return carryNames(faceCount(shape, run), [], profileNames(feature, [{ history, commands }]));
}

function outlineOf(sketch: SketchState, run: DesignRun): Outline {
    if (run.occ.CountSubShapes(sketch.shape, run.occ.TopAbs_ShapeEnum.FACE, false) === 0) {
        return { wire: sketch.shape, owned: false };
    }
    return { wire: run.occt.shapes.wire.getWire({ shape: sketch.shape, index: 0 }), owned: true };
}

function withOutline<T>(sketch: SketchState, run: DesignRun, use: (wire: TopoDS_Shape) => T): T {
    const outline = outlineOf(sketch, run);
    try {
        return use(outline.wire);
    } finally {
        if (outline.owned) {
            release(outline.wire);
        }
    }
}

function holdsACorner(tool: TopoDS_Shape, body: TopoDS_Shape, run: DesignRun): boolean {
    const points = run.occt.shapes.vertex.getVerticesAsPoints({ shape: body });
    return run.occt.shapes.solid.filterSolidPoints({ shape: tool, points, keepIn: true, keepOn: true, keepOut: false, keepUnknown: false }).length > 0;
}

function idlePieces(join: "cut" | "add", tool: TopoDS_Shape, body: TopoDS_Shape, history: Models.OCCT.ShapeHistory, run: DesignRun): IdlePieces {
    const pieces = run.occt.shapes.solid.getSolids({ shape: tool });
    try {
        let from = 0;
        const idle = pieces.filter(piece => {
            const start = from;
            from += faceCount(piece, run);
            return history.faces.slice(start, from).every(images => images.length === 0) && (join === "add" || !holdsACorner(piece, body, run));
        });
        return { idle: idle.length, pieces: pieces.length };
    } finally {
        pieces.forEach(release);
    }
}

function noteIdlePieces(join: Join, result: CheckedJoin, body: TopoDS_Shape, tool: TopoDS_Shape, run: DesignRun): void {
    if (faceCount(result.shape, run) === 0) {
        run.notes.push(NOTHING_LEFT_NOTE);
        return;
    }
    if (join === "intersect") {
        return;
    }
    if (result.isIdle) {
        run.notes.push(idleToolNote(join, undefined));
        return;
    }
    const { idle, pieces } = idlePieces(join, tool, body, result.histories[1]!, run);
    if (pieces < 2) {
        noteIdleTools(join, result, body, [tool], [undefined], run);
    } else if (idle > 0) {
        run.notes.push(idle === pieces ? idleToolNote(join, undefined) : idlePiecesNote(join, idle, pieces));
    }
}

export function idleTools(join: Join, result: Models.OCCT.ShapeWithHistories<TopoDS_Shape>, body: TopoDS_Shape, tools: readonly TopoDS_Shape[], run: DesignRun): number[] {
    if (join === "intersect" || faceCount(result.shape, run) === 0) {
        return [];
    }
    return tools.flatMap((tool, index) => leftNoFace(result.histories[index + 1]!) && (join === "add" || !holdsACorner(tool, body, run)) ? [index] : []);
}

function noteIdleTools(join: Join, result: Models.OCCT.ShapeWithHistories<TopoDS_Shape>, body: TopoDS_Shape, tools: readonly TopoDS_Shape[], names: readonly (string | undefined)[], run: DesignRun): void {
    run.notes.push(...idleTools(join, result, body, tools, run).map(index => idleToolNote(join, names[index])));
}

function combinedQuietly(join: Join, shape: TopoDS_Shape, tools: TopoDS_Shape[], run: DesignRun, keepEdges = false): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
    switch (join) {
        case "cut":
            return run.occt.booleans.differenceWithHistory({ shape, shapes: tools, keepEdges, strategy: Inputs.OCCT.booleanStrategyEnum.inGroups });
        case "intersect":
            return run.occt.booleans.intersectionWithHistory({ shapes: [shape, ...tools], keepEdges });
        default:
            return run.occt.booleans.unionWithHistory({ shapes: [shape, ...tools], keepEdges, strategy: Inputs.OCCT.booleanStrategyEnum.inGroups });
    }
}

export function combined(join: Join, shape: TopoDS_Shape, tools: TopoDS_Shape[], run: DesignRun): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
    return notedBoolean(combinedQuietly(join, shape, tools, run), run);
}

/** Starts a body of `tool` when the feature names no body, or joins `tool` to the one it names as its `join` says, carrying both shapes' names and the cage a subd feature read. */
export function joined(feature: Pick<Sweeping, "body" | "join">, tool: TopoDS_Shape, toolNames: FaceNames, path: string, run: DesignRun, cage?: Models.OCCT.DesignBuiltCage): DesignOutcome {
    const listed = cage === undefined ? {} : { cage };
    if (feature.body === undefined) {
        return { kind: "body", shape: tool, names: toolNames, ...listed };
    }
    const body = bodyOf(feature.body, run);
    try {
        const join = feature.join ?? "add";
        const result = join === "intersect"
            ? { ...combined(join, body.shape, [tool], run), isIdle: false }
            : notedBoolean(checkedJoin(join, body.shape, tool, keepEdges => combinedQuietly(join, body.shape, [tool], run, keepEdges), path, run), run);
        return releasedOnError([result.shape], () => {
            noteIdlePieces(join, result, body.shape, tool, run);
            const sources: NamedSource[] = [{ names: body.names, history: result.histories[0]! }, { names: toolNames, history: result.histories[1]! }];
            return { kind: "body", shape: result.shape, names: carryNames(faceCount(result.shape, run), sources, new Map()), ...listed };
        });
    } finally {
        release(tool);
    }
}

function prismOf(feature: Models.OCCT.DesignExtrudeFeature, sketch: SketchState, { along, before, length }: ExtrudeExtent, run: DesignRun): NamedShape {
    const scaled = (scalar: number): Inputs.Base.Vector3 => tripleOf(run.base.vector.mul({ vector: along, scalar }));
    const profile = before === 0 ? sketch.shape : run.occt.transforms.translate({ shape: sketch.shape, translation: scaled(-before) });
    try {
        const { shape, history } = run.occt.operations.extrudeWithHistory({ shape: profile, direction: scaled(length) });
        return releasedOnError([shape], () => ({ shape, names: sweptNames(feature.id, shape, history, sketch.commands, run) }));
    } finally {
        if (before !== 0) {
            release(profile);
        }
    }
}

function extruded(feature: Models.OCCT.DesignExtrudeFeature, path: string, run: DesignRun, farther?: Farther): NamedShape {
    const sketch = run.sketches.get(feature.profile)!;
    const swept = endsAtAFace(feature)
        ? sweptToAFace(feature, sketch, path, run, extent => prismOf(feature, sketch, extent, run))
        : prismOf(feature, sketch, extrudeExtent(feature, sketch, path, run, farther), run);
    const prism = releasedOnError([swept.shape], () => fusedPieces(swept.shape, swept.names, path, run));
    if (prism.shared > 0) {
        release(prism.shape);
        throw new DesignProblem(pointer(path, "profile"), `outlines of the sketch "${feature.profile}" cross each other: draw them as one outline`);
    }
    return prism;
}

function turnOf(feature: Models.OCCT.DesignRevolveFeature, path: string, run: DesignRun): ProfileTurn {
    const angle = feature.angle === undefined ? FULL_TURN : numberOf(feature.angle, run.parameters, pointer(path, "angle"));
    if (angle === 0 || Math.abs(angle) > FULL_TURN) {
        throw new DesignProblem(pointer(path, "angle"), `the angle is not 0 and at most ${FULL_TURN} either way, not ${angle}`);
    }
    if (feature.symmetric === true) {
        return { before: HALF * angle, angle };
    }
    if (feature.secondAngle === undefined) {
        return { before: 0, angle };
    }
    const second = numberOf(feature.secondAngle, run.parameters, pointer(path, "secondAngle"));
    if (second <= 0 || Math.abs(angle) + second > FULL_TURN) {
        throw new DesignProblem(pointer(path, "secondAngle"), `the second angle is above 0 and at most a whole turn together with the first, not ${second}: it turns the other way from the first by itself`);
    }
    const before = Math.sign(angle) * second;
    return { before, angle: angle + before };
}

function revolved(feature: Models.OCCT.DesignRevolveFeature, path: string, run: DesignRun): NamedShape {
    const sketch = run.sketches.get(feature.profile)!;
    const origin = pointOf(feature.axis.origin, run.parameters, pointer(path, "axis", "origin"));
    const direction = directionOf(feature.axis.direction, run.parameters, pointer(path, "axis", "direction"));
    const { before, angle } = turnOf(feature, path, run);
    const atOrigin = origin.every(coordinate => coordinate === 0);
    const owned: TopoDS_Shape[] = [];
    const own = (shape: TopoDS_Shape): TopoDS_Shape => {
        owned.push(shape);
        return shape;
    };
    return cleanedUp(() => {
        const moved = atOrigin ? sketch.shape : own(run.occt.transforms.translate({ shape: sketch.shape, translation: tripleOf(run.base.vector.neg({ vector: origin })) }));
        const profile = before === 0 ? moved : own(run.occt.transforms.rotate({ shape: moved, axis: direction, angle: -before }));
        const made = run.occt.operations.revolveWithHistory({ shape: profile, angle, direction, copy: false });
        const shape = atOrigin ? made.shape : run.occt.transforms.translate({ shape: own(made.shape), translation: origin });
        return releasedOnError([shape], () => fusedPieces(shape, sweptNames(feature.id, shape, made.history, sketch.commands, run), path, run));
    }, () => owned.forEach(release));
}

function fusedOutlines(feature: Sweeping, profiles: readonly SketchState[], { shape, histories }: Models.OCCT.ShapeWithHistories<TopoDS_Shape>, path: string, run: DesignRun): NamedShape {
    const drawn = profiles.map((profile, index): ProfileHistory => ({ history: histories[index]!, commands: profile.commands }));
    return releasedOnError([shape], () => fusedPieces(shape, carryNames(faceCount(shape, run), [], profileNames(feature.id, drawn)), path, run));
}

function swept(feature: Models.OCCT.DesignSweepFeature, at: string, run: DesignRun): NamedShape {
    const profile = run.sketches.get(feature.profile)!;
    const path = oneOutline(feature.path, pointer(at, "path"), run);
    const made = notedBoolean(withOutline(path, run, spine => run.occt.operations.pipeWithHistory({ shape: spine, shapes: [profile.shape] })), run);
    return fusedOutlines(feature, [profile], made, at, run);
}

function pairedProfiles({ profiles }: Models.OCCT.DesignLoftFeature, path: string, run: DesignRun): SketchState[] {
    const sketches = profiles.map(id => run.sketches.get(id)!);
    const odd = unpairedProfile(run.och, sketches.map(({ shape }) => shape), "byPlace");
    if (odd !== undefined) {
        throw new DesignProblem(pointer(path, "profiles", odd), `the sketch "${profiles[odd]!}" has not as many holes or separate outlines as "${profiles[0]!}": draw the same number of them in every sketch of the loft`);
    }
    return sketches;
}

function lofted(feature: Models.OCCT.DesignLoftFeature, path: string, run: DesignRun): NamedShape {
    const profiles = pairedProfiles(feature, path, run);
    const made = notedBoolean(run.occt.operations.loftWithHistory({ shapes: profiles.map(({ shape }) => shape), makeSolid: feature.solid !== false }), run);
    return fusedOutlines(feature, profiles, made, path, run);
}

export function sketchesOf(feature: Sweeping): string[] {
    return [...new Set(feature.type === "loft" ? feature.profiles : feature.type === "sweep" ? [feature.profile, feature.path] : [feature.profile])];
}

export function sweptShape(feature: Sweeping, path: string, run: DesignRun, farther?: Farther): NamedShape {
    switch (feature.type) {
        case "extrude":
            return extruded(feature, path, run, farther);
        case "revolve":
            return revolved(feature, path, run);
        case "sweep":
            return swept(feature, path, run);
        default:
            return lofted(feature, path, run);
    }
}

/** Extrudes, revolves, sweeps or lofts sketches into a new body, or into the body it names. */
export function sweepPlan(feature: Sweeping, path: string, run: DesignRun): DesignPlan {
    const bodies = [feature.body, feature.type === "extrude" ? stoppingBodyOf(feature, path, run) : undefined].filter(body => body !== undefined);
    return {
        reads: [...sketchesOf(feature).map(sketchKey), ...[...new Set(bodies)].map(bodyKey)],
        make: () => {
            const { shape, names } = sweptShape(feature, path, run);
            return joined(feature, shape, names, path, run);
        },
    };
}

function booleaned(feature: Models.OCCT.DesignBooleanFeature, run: DesignRun): DesignOutcome {
    const items = [feature.body, ...feature.tools].map(name => bodyOf(name, run));
    const join: Join = feature.operation === "difference" ? "cut" : feature.operation === "intersection" ? "intersect" : "add";
    const result = combined(join, items[0]!.shape, items.slice(1).map(item => item.shape), run);
    noteIdleTools(join, result, items[0]!.shape, items.slice(1).map(item => item.shape), feature.tools, run);
    const sources = items.map((item, index): NamedSource => ({ names: item.names, history: result.histories[index]! }));
    return { kind: "body", shape: result.shape, names: carryNames(faceCount(result.shape, run), sources, new Map(), nameOf(feature.id, "new")) };
}

function rounded(feature: Models.OCCT.DesignFilletFeature | Models.OCCT.DesignChamferFeature, path: string, run: DesignRun): DesignOutcome {
    const body = bodyOf(feature.body, run);
    const indexes = resolveEdgePicks(feature.edges, contextOf(body, run), pointer(path, "edges"));
    run.trace?.set(path, { indexes });
    const made = feature.type === "fillet"
        ? run.occt.fillets.filletEdgesWithHistory({ shape: body.shape, radius: numberOf(feature.radius, run.parameters, pointer(path, "radius")), indexes })
        : run.occt.fillets.chamferEdgesWithHistory({ shape: body.shape, distance: numberOf(feature.distance, run.parameters, pointer(path, "distance")), indexes });
    const given = new Map<number, string[]>();
    const role = feature.type === "fillet" ? "round" : "bevel";
    [...made.history.facesFromEdges, ...made.history.facesFromVertices].forEach(faces => give(given, faces, nameOf(feature.id, role)));
    return { kind: "body", shape: made.shape, names: carryNames(faceCount(made.shape, run), [{ names: body.names, history: made.history }], given) };
}

function transformed(feature: Models.OCCT.DesignTransformFeature, path: string, run: DesignRun): DesignOutcome {
    const body = bodyOf(feature.body, run);
    const point = (value: Models.OCCT.DesignPoint | undefined, key: string): Inputs.Base.Point3 => value === undefined ? [0, 0, 0] : pointOf(value, run.parameters, pointer(path, key));
    const [x, y, z] = point(feature.rotate, "rotate");
    const center = point(feature.pivot, "pivot");
    const matrices = run.base.transforms;
    const transformation = [
        ...matrices.rotationCenterX({ center, angle: x }),
        ...matrices.rotationCenterY({ center, angle: y }),
        ...matrices.rotationCenterZ({ center, angle: z }),
        ...matrices.translationXYZ({ translation: point(feature.translate, "translate") }),
    ];
    if (body.sheet !== undefined) {
        return movedSheet(body, transformation, run);
    }
    const shape = run.occt.transforms.transformByMatrix({ shape: body.shape, transformation });
    return { kind: "body", shape, names: body.names.map(list => [...list]) };
}

type BodyChange = Models.OCCT.DesignBooleanFeature | Models.OCCT.DesignFilletFeature | Models.OCCT.DesignChamferFeature | Models.OCCT.DesignTransformFeature;

/** Changes the body a boolean, fillet, chamfer or transform names. */
export function bodyPlan(feature: BodyChange, path: string, run: DesignRun): DesignPlan {
    switch (feature.type) {
        case "boolean":
            return { reads: [feature.body, ...feature.tools].map(bodyKey), make: () => booleaned(feature, run) };
        case "fillet":
        case "chamfer":
            return { reads: [bodyKey(feature.body)], make: () => rounded(feature, path, run) };
        case "transform":
            return { reads: [bodyKey(feature.body)], make: () => transformed(feature, path, run) };
    }
}
