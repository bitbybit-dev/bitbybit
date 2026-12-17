import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { isRecord } from "@bitbybit-dev/base";
import type { RackPart } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import { faceOfLoops } from "./loop-face";
import { nestedLoops } from "./loop-nesting";
import type { DesignOutcome } from "./cache";
import { madeFromEach, release, releasedOnError } from "../base/release";
import type { FaceNames, NamedSource } from "./names";
import { carryNames, copyNames, give, nameOf } from "./names";
import { resolveEdges } from "./references";
import type { BodyState, DesignPlan, DesignRun, SketchState } from "./state";
import { bodyKey, sketchKey } from "./state";
import { cleanedUp, cleanedUpOnError, DesignProblem, pointer } from "./problems";
import type { DesignValues } from "./values";
import { MAX_PATTERN_COUNT, countOf, directionOf, numberOf, pointOf } from "./values";
import type { ProfileHistory } from "./helpers";
import { bodyOf, contextOf, faceCount, faceFrame, idleToolNote, leftNoFace, notedBoolean, oneOutline, ownerOf, profileNames } from "./helpers";
import { squaredFrame, tripleOf, unitVector } from "./placement";
import { DESIGN_SKETCH_PLANES, FULL_TURN } from "./constants";
import { drawnGear, drawnRack, isGear, isRack } from "./gear-loop";
import type { DrawnLoop } from "./loop-types";
import type { Outline } from "./steps-types";
import { movedSheet } from "./sheet-features";
import { checkedJoin } from "./join-checks";

type Join = Models.OCCT.DesignJoin;

function evaluatedIn(value: unknown, path: string, parameters: DesignValues): unknown {
    if (typeof value === "number" || typeof value === "string") {
        return numberOf(value, parameters, path);
    }
    if (Array.isArray(value)) {
        return value.map((inner, index) => evaluatedIn(inner, pointer(path, index), parameters));
    }
    if (isRecord(value)) {
        return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, evaluatedIn(inner, pointer(path, key), parameters)]));
    }
    return value;
}

function commandOf(command: Models.OCCT.DesignPenCommand, path: string, parameters: DesignValues): Models.OCCT.SketchCommand {
    const { type, id, ...rest } = command;
    return { type, ...(id === undefined ? {} : { id }), ...(evaluatedIn(rest, path, parameters) as Record<string, unknown>) } as Models.OCCT.SketchCommand;
}

function frameOf(on: Models.OCCT.DesignSketchPlacement, host: string | undefined, path: string, run: DesignRun): Inputs.Base.Frame {
    if ("plane" in on) {
        const offset = on.offset === undefined ? 0 : numberOf(on.offset, run.parameters, pointer(path, "offset"));
        const plane = DESIGN_SKETCH_PLANES[on.plane];
        return { origin: tripleOf(run.base.vector.mul({ vector: [...plane.normal], scalar: offset })), normal: [...plane.normal], direction: [...plane.direction] };
    }
    if ("frame" in on) {
        const framePath = pointer(path, "frame");
        return {
            origin: pointOf(on.frame.origin, run.parameters, pointer(framePath, "origin")),
            normal: directionOf(on.frame.normal, run.parameters, pointer(framePath, "normal")),
            direction: directionOf(on.frame.direction, run.parameters, pointer(framePath, "direction")),
        };
    }
    return faceFrame(on.face, on.origin, on.direction, bodyOf(host!, run), path, "face", run);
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
        const radius = numberOf(first.radius, run.parameters, pointer(at, "radius"));
        if (!(radius > 0)) {
            throw new DesignProblem(pointer(at, "radius"), "a circle's radius is more than 0");
        }
        const squared = squaredFrame(frame.origin, frame.normal, frame.direction, run.base);
        if (squared === undefined) {
            throw new DesignProblem(path, "the sketch's direction runs along its normal");
        }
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
    const start: Inputs.Base.Point2 | undefined = loop.start === undefined ? undefined : [numberOf(loop.start[0], run.parameters, pointer(path, "start", 0)), numberOf(loop.start[1], run.parameters, pointer(path, "start", 1))];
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

function loopsSketch(feature: Models.OCCT.DesignSketchFeature, loops: readonly Loop[], frame: Inputs.Base.Frame, path: string, run: DesignRun): DesignOutcome {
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
            return { kind: "sketch", shape: wire, commands, normal, frame };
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
        return { kind: "sketch", shape: face, commands, normal, frame };
    } finally {
        owned.forEach(release);
    }
}

/** Draws a sketch on its plane, frame or face; its edges remember the command that drew each. */
export function sketchPlan(feature: Models.OCCT.DesignSketchFeature, path: string, run: DesignRun): DesignPlan {
    const on = feature.on;
    const host = "face" in on ? ownerOf(on.face.of, pointer(path, "on", "face", "of"), run) : undefined;
    const pen = feature.pen ?? [];
    return {
        reads: host === undefined ? [] : [bodyKey(host)],
        make: () => {
            const frame = frameOf(on, host, pointer(path, "on"), run);
            run.trace?.set(path, { frame });
            if (feature.loops === undefined && pen.length === 0) {
                run.trace?.set(path, { frame, face: false });
                return { kind: "sketch", shape: run.occt.shapes.compound.makeCompound({ shapes: [] }), commands: [], normal: unitVector(frame.normal, path, run.base), frame };
            }
            if (feature.loops !== undefined || pen.some(isLoopByItself)) {
                run.trace?.set(path, { frame, face: feature.face !== false });
                return loopsSketch(feature, feature.loops ?? [{ ...(feature.start === undefined ? {} : { start: feature.start }), pen }], frame, path, run);
            }
            const commands = pen.map((command, index) => commandOf(command, pointer(path, "pen", index), run.parameters));
            const start: Inputs.Base.Point2 | undefined = feature.start === undefined
                ? undefined
                : [numberOf(feature.start[0], run.parameters, pointer(path, "start", 0)), numberOf(feature.start[1], run.parameters, pointer(path, "start", 1))];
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
            return { kind: "sketch", shape: drawn.shape, commands: byEdge, normal: unitVector(frame.normal, path, run.base), frame };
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

export function withOutlines<T>(sketches: SketchState[], run: DesignRun, use: (wires: TopoDS_Shape[]) => T): T {
    const outlines = sketches.map(sketch => outlineOf(sketch, run));
    try {
        return use(outlines.map(outline => outline.wire));
    } finally {
        outlines.filter(outline => outline.owned).forEach(outline => release(outline.wire));
    }
}

function holdsACorner(tool: TopoDS_Shape, body: TopoDS_Shape, run: DesignRun): boolean {
    const points = run.occt.shapes.vertex.getVerticesAsPoints({ shape: body });
    return run.occt.shapes.solid.filterSolidPoints({ shape: tool, points, keepIn: true, keepOn: true, keepOut: false, keepUnknown: false }).length > 0;
}

function noteIdleTools(join: Join, result: Models.OCCT.ShapeWithHistories<TopoDS_Shape>, body: TopoDS_Shape, tools: readonly TopoDS_Shape[], names: readonly (string | undefined)[], run: DesignRun): void {
    if (join === "intersect" || faceCount(result.shape, run) === 0) {
        return;
    }
    tools.forEach((tool, index) => {
        if (leftNoFace(result.histories[index + 1]!) && (join === "add" || !holdsACorner(tool, body, run))) {
            run.notes.push(idleToolNote(join, names[index]));
        }
    });
}

function combinedQuietly(join: Join, shape: TopoDS_Shape, tools: TopoDS_Shape[], run: DesignRun): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
    switch (join) {
        case "cut":
            return run.occt.booleans.differenceWithHistory({ shape, shapes: tools, strategy: Inputs.OCCT.booleanStrategyEnum.inGroups });
        case "intersect":
            return run.occt.booleans.intersectionWithHistory({ shapes: [shape, ...tools] });
        default:
            return run.occt.booleans.unionWithHistory({ shapes: [shape, ...tools], strategy: Inputs.OCCT.booleanStrategyEnum.inGroups });
    }
}

export function combined(join: Join, shape: TopoDS_Shape, tools: TopoDS_Shape[], run: DesignRun): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
    return notedBoolean(combinedQuietly(join, shape, tools, run), run);
}

type Sweeping = Models.OCCT.DesignExtrudeFeature | Models.OCCT.DesignRevolveFeature | Models.OCCT.DesignSweepFeature | Models.OCCT.DesignLoftFeature;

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
            ? combined(join, body.shape, [tool], run)
            : notedBoolean(checkedJoin(join, body.shape, tool, () => combinedQuietly(join, body.shape, [tool], run), path, run), run);
        noteIdleTools(join, result, body.shape, [tool], [undefined], run);
        const sources: NamedSource[] = [{ names: body.names, history: result.histories[0]! }, { names: toolNames, history: result.histories[1]! }];
        return releasedOnError([result.shape], () => ({ kind: "body", shape: result.shape, names: carryNames(faceCount(result.shape, run), sources, new Map()), ...listed }));
    } finally {
        release(tool);
    }
}

function extruded(feature: Models.OCCT.DesignExtrudeFeature, path: string, run: DesignRun): DesignOutcome {
    const sketch = oneOutline(feature.profile, pointer(path, "profile"), run);
    const distance = numberOf(feature.distance, run.parameters, pointer(path, "distance"));
    if (distance === 0) {
        throw new DesignProblem(pointer(path, "distance"), "the distance is 0");
    }
    const along = feature.direction === undefined ? sketch.normal : unitVector(directionOf(feature.direction, run.parameters, pointer(path, "direction")), pointer(path, "direction"), run.base);
    const made = run.occt.operations.extrudeWithHistory({ shape: sketch.shape, direction: tripleOf(run.base.vector.mul({ vector: along, scalar: distance })) });
    const names = releasedOnError([made.shape], () => sweptNames(feature.id, made.shape, made.history, sketch.commands, run));
    return joined(feature, made.shape, names, path, run);
}

function revolved(feature: Models.OCCT.DesignRevolveFeature, path: string, run: DesignRun): DesignOutcome {
    const sketch = oneOutline(feature.profile, pointer(path, "profile"), run);
    const origin = pointOf(feature.axis.origin, run.parameters, pointer(path, "axis", "origin"));
    const direction = directionOf(feature.axis.direction, run.parameters, pointer(path, "axis", "direction"));
    const angle = feature.angle === undefined ? FULL_TURN : numberOf(feature.angle, run.parameters, pointer(path, "angle"));
    if (angle === 0 || Math.abs(angle) > FULL_TURN) {
        throw new DesignProblem(pointer(path, "angle"), `the angle is not 0 and at most ${FULL_TURN} either way, not ${angle}`);
    }
    const atOrigin = origin.every(coordinate => coordinate === 0);
    const moved = atOrigin ? sketch.shape : run.occt.transforms.translate({ shape: sketch.shape, translation: tripleOf(run.base.vector.neg({ vector: origin })) });
    try {
        const made = run.occt.operations.revolveWithHistory({ shape: moved, angle, direction, copy: false });
        let shape = made.shape;
        if (!atOrigin) {
            try {
                shape = run.occt.transforms.translate({ shape: made.shape, translation: origin });
            } finally {
                release(made.shape);
            }
        }
        const names = releasedOnError([shape], () => sweptNames(feature.id, shape, made.history, sketch.commands, run));
        return joined(feature, shape, names, path, run);
    } finally {
        if (!atOrigin) {
            release(moved);
        }
    }
}

function swept(feature: Models.OCCT.DesignSweepFeature, at: string, run: DesignRun): DesignOutcome {
    const profile = oneOutline(feature.profile, pointer(at, "profile"), run);
    const path = oneOutline(feature.path, pointer(at, "path"), run);
    const made = withOutlines([path, profile], run, ([spine, outline]) => run.occt.operations.pipeWithHistory({ shape: spine!, shapes: [outline!] }));
    const names = carryNames(faceCount(made.shape, run), [], profileNames(feature.id, [{ history: made.histories[0]!, commands: profile.commands }]));
    return joined(feature, made.shape, names, at, run);
}

function lofted(feature: Models.OCCT.DesignLoftFeature, path: string, run: DesignRun): DesignOutcome {
    const profiles = feature.profiles.map((id, index) => oneOutline(id, pointer(path, "profiles", index), run));
    const made = withOutlines(profiles, run, wires => run.occt.operations.loftWithHistory({ shapes: wires, makeSolid: feature.solid !== false }));
    const histories = profiles.map((profile, index): ProfileHistory => ({ history: made.histories[index]!, commands: profile.commands }));
    return joined(feature, made.shape, carryNames(faceCount(made.shape, run), [], profileNames(feature.id, histories)), path, run);
}

function sweepReads(feature: Sweeping): string[] {
    const sketches = feature.type === "loft" ? feature.profiles : feature.type === "sweep" ? [feature.profile, feature.path] : [feature.profile];
    return [...new Set(sketches)].map(sketchKey).concat(feature.body === undefined ? [] : [bodyKey(feature.body)]);
}

/** Extrudes, revolves, sweeps or lofts sketches into a new body, or into the body it names. */
export function sweepPlan(feature: Sweeping, path: string, run: DesignRun): DesignPlan {
    return {
        reads: sweepReads(feature),
        make: () => {
            switch (feature.type) {
                case "extrude":
                    return extruded(feature, path, run);
                case "revolve":
                    return revolved(feature, path, run);
                case "sweep":
                    return swept(feature, path, run);
                default:
                    return lofted(feature, path, run);
            }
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
    const indexes = resolveEdges(feature.edges, contextOf(body, run), pointer(path, "edges"));
    run.trace?.set(path, { indexes });
    const made = feature.type === "fillet"
        ? run.occt.fillets.filletEdgesWithHistory({ shape: body.shape, radius: numberOf(feature.radius, run.parameters, pointer(path, "radius")), indexes })
        : run.occt.fillets.chamferEdgesWithHistory({ shape: body.shape, distance: numberOf(feature.distance, run.parameters, pointer(path, "distance")), indexes });
    const given = new Map<number, string[]>();
    const role = feature.type === "fillet" ? "round" : "bevel";
    [...made.history.facesFromEdges, ...made.history.facesFromVertices].forEach(faces => give(given, faces, nameOf(feature.id, role)));
    return { kind: "body", shape: made.shape, names: carryNames(faceCount(made.shape, run), [{ names: body.names, history: made.history }], given) };
}

function copiesOf(count: number, copy: (index: number) => TopoDS_Shape): TopoDS_Shape[] {
    const copies: TopoDS_Shape[] = [];
    try {
        for (let index = 1; index < count; index++) {
            copies.push(copy(index));
        }
        return copies;
    } catch (error) {
        copies.forEach(release);
        throw error;
    }
}

function fusedWithCopies(feature: string, body: BodyState, copies: TopoDS_Shape[], run: DesignRun): DesignOutcome {
    try {
        const result = notedBoolean(run.occt.booleans.unionWithHistory({ shapes: [body.shape, ...copies], strategy: Inputs.OCCT.booleanStrategyEnum.inGroups }), run);
        const sources: NamedSource[] = [
            { names: body.names, history: result.histories[0]! },
            ...copies.map((_, index): NamedSource => ({ names: copyNames(body.names, feature, index + 1), history: result.histories[index + 1]! })),
        ];
        return releasedOnError([result.shape], () => ({ kind: "body", shape: result.shape, names: carryNames(faceCount(result.shape, run), sources, new Map()) }));
    } finally {
        copies.forEach(release);
    }
}

function linearPattern(feature: Models.OCCT.DesignLinearPatternFeature, path: string, run: DesignRun): DesignOutcome {
    const body = bodyOf(feature.body, run);
    const count = countOf(feature.count, run.parameters, pointer(path, "count"), 2, MAX_PATTERN_COUNT);
    const spacing = numberOf(feature.spacing, run.parameters, pointer(path, "spacing"));
    const along = unitVector(directionOf(feature.direction, run.parameters, pointer(path, "direction")), pointer(path, "direction"), run.base);
    const copies = copiesOf(count, index => run.occt.transforms.translate({ shape: body.shape, translation: tripleOf(run.base.vector.mul({ vector: along, scalar: spacing * index })) }));
    return fusedWithCopies(feature.id, body, copies, run);
}

function polarPattern(feature: Models.OCCT.DesignPolarPatternFeature, path: string, run: DesignRun): DesignOutcome {
    const body = bodyOf(feature.body, run);
    const count = countOf(feature.count, run.parameters, pointer(path, "count"), 2, MAX_PATTERN_COUNT);
    const center = pointOf(feature.axis.origin, run.parameters, pointer(path, "axis", "origin"));
    const axis = directionOf(feature.axis.direction, run.parameters, pointer(path, "axis", "direction"));
    const angle = feature.angle === undefined ? FULL_TURN : numberOf(feature.angle, run.parameters, pointer(path, "angle"));
    if (angle === 0 || Math.abs(angle) > FULL_TURN) {
        throw new DesignProblem(pointer(path, "angle"), `the angle is not 0 and at most ${FULL_TURN} either way, not ${angle}`);
    }
    const step = Math.abs(angle) === FULL_TURN ? angle / count : angle / (count - 1);
    const copies = copiesOf(count, index => run.occt.transforms.rotateAroundCenter({ shape: body.shape, angle: step * index, center, axis }));
    return fusedWithCopies(feature.id, body, copies, run);
}

function mirrored(feature: Models.OCCT.DesignMirrorFeature, path: string, run: DesignRun): DesignOutcome {
    const body = bodyOf(feature.body, run);
    const origin = pointOf(feature.plane.origin, run.parameters, pointer(path, "plane", "origin"));
    const normal = directionOf(feature.plane.normal, run.parameters, pointer(path, "plane", "normal"));
    if (feature.keepOriginal === false && body.sheet !== undefined) {
        const moved = movedSheet(body, run.base.transforms.stretchDirFromCenter({ center: origin, direction: normal, scale: -1 }), run);
        return moved.kind === "body" ? { ...moved, names: copyNames(moved.names, feature.id, 1) } : moved;
    }
    const image = run.occt.transforms.mirrorAlongNormal({ shape: body.shape, origin, normal });
    if (feature.keepOriginal === false) {
        return { kind: "body", shape: image, names: copyNames(body.names, feature.id, 1) };
    }
    return fusedWithCopies(feature.id, body, [image], run);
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

type BodyChange = Models.OCCT.DesignBooleanFeature | Models.OCCT.DesignFilletFeature | Models.OCCT.DesignChamferFeature
    | Models.OCCT.DesignLinearPatternFeature | Models.OCCT.DesignPolarPatternFeature | Models.OCCT.DesignMirrorFeature
    | Models.OCCT.DesignTransformFeature;

/** Changes the body a boolean, fillet, chamfer, pattern, mirror or transform names. */
export function bodyPlan(feature: BodyChange, path: string, run: DesignRun): DesignPlan {
    switch (feature.type) {
        case "boolean":
            return { reads: [feature.body, ...feature.tools].map(bodyKey), make: () => booleaned(feature, run) };
        case "fillet":
        case "chamfer":
            return { reads: [bodyKey(feature.body)], make: () => rounded(feature, path, run) };
        case "linearPattern":
            return { reads: [bodyKey(feature.body)], make: () => linearPattern(feature, path, run) };
        case "polarPattern":
            return { reads: [bodyKey(feature.body)], make: () => polarPattern(feature, path, run) };
        case "mirror":
            return { reads: [bodyKey(feature.body)], make: () => mirrored(feature, path, run) };
        case "transform":
            return { reads: [bodyKey(feature.body)], make: () => transformed(feature, path, run) };
    }
}
