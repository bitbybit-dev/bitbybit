import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { DtoRegistry } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { give, giveByCommand, nameOf } from "./names";
import { DesignProblem, pointer } from "./problems";
import { DESIGN_SKETCH_PLANES } from "./constants";
import type { DesignPlanePlacement, FacePlace } from "./hole-types";
import { release } from "../base/release";
import { isKeptNotValid } from "../base/booleans.service";
import type { ResolveContext } from "./references";
import { resolveEdges, resolveEdgesWithFaces, resolveFaces } from "./references";
import type { BodyState, DesignRun, SketchState } from "./state";
import { directionOf, numberOf, pointOf } from "./values";
import { designFrameOf, squaredFrame, tripleOf, unitVector } from "./placement";

const UNITS_OF_LENGTH: readonly Inputs.Base.unitOfLengthEnum[] = Object.values(Inputs.Base.unitOfLengthEnum);

export function unitOfDocument(document: Pick<Models.OCCT.DesignPartDocument, "units">): Inputs.Base.unitOfLengthEnum {
    const stated = document.units?.length;
    return UNITS_OF_LENGTH.find(unit => unit.valueOf() === stated) ?? Inputs.Base.unitOfLengthEnum.millimetre;
}

export function takesLengthUnit(registry: DtoRegistry, operation: string): boolean {
    const values = registry[operation]?.constraints?.["unit"]?.values ?? [];
    return values.length === UNITS_OF_LENGTH.length && UNITS_OF_LENGTH.every(each => values.includes(each));
}

export function faceCount(shape: TopoDS_Shape, run: DesignRun): number {
    return run.occ.CountSubShapes(shape, run.occ.TopAbs_ShapeEnum.FACE, false);
}

export function oneOutline(id: string, path: string, run: DesignRun, instead = ""): SketchState {
    const sketch = run.sketches.get(id)!;
    const outlines = faceCount(sketch.shape, run);
    if (outlines > 1) {
        throw new DesignProblem(path, `the sketch "${id}" draws ${outlines} separate outlines and this feature takes one: draw the others in sketches of their own${instead}`);
    }
    return sketch;
}

export const KEPT_NOT_VALID_NOTE = "its boolean came back not valid, and no rebuild of it was; the body is kept as it came, and a feature built on it may fail";

export const UNREAD_SKETCH_NOTE = "only suppressed features read it, so it was not drawn";

export const IDLE_CUT_NOTE = "its tool removed nothing from the body: the tool does not reach it, or lies wholly in a hole";
export const IDLE_ADD_NOTE = "its tool added nothing to the body: the tool lies wholly inside it";
export const NOTHING_LEFT_NOTE = "it leaves nothing of the body: a cut took all of it, or an intersection missed it";

function idleSomeNote(join: Models.OCCT.DesignJoin, some: string, one: string): string {
    return `${some} ${join === "cut" ? `removed nothing from the body: such a ${one} does not reach it, or lies wholly in a hole` : `added nothing to the body: such a ${one} lies wholly inside it`}`;
}

export function idlePiecesNote(join: Models.OCCT.DesignJoin, idle: number, pieces: number): string {
    return idleSomeNote(join, `${idle} of its tool's ${pieces} pieces`, "piece");
}

export function idleCopiesNote(join: Models.OCCT.DesignJoin, idle: number, copies: number): string {
    return idleSomeNote(join, `${idle} of its ${copies} copies`, "copy");
}

export function idleToolNote(join: Models.OCCT.DesignJoin, tool: string | undefined): string {
    const note = join === "cut" ? IDLE_CUT_NOTE : IDLE_ADD_NOTE;
    return tool === undefined ? note : note.replace("its tool", `the tool "${tool}"`);
}

export function leftNoFace(history: Models.OCCT.ShapeHistory): boolean {
    return history.faces.every(images => images.length === 0);
}

export function notedBoolean<T extends Models.OCCT.ShapeWithHistories<TopoDS_Shape> | Models.OCCT.ShapeWithHistory<TopoDS_Shape>>(made: T, run: DesignRun): T {
    if (isKeptNotValid(made.shape)) {
        run.notes.push(KEPT_NOT_VALID_NOTE);
    }
    return made;
}

export function contextOf(body: BodyState, run: DesignRun): ResolveContext {
    return { shape: body.shape, names: body.names, occt: run.occt, occ: run.occ, base: run.base, suppressed: run.suppressed, rebinding: run.rebinding, parameters: run.parameters, answers: run.cache.answersOf(body.hash) };
}

export function bodyOf(name: string, run: DesignRun): BodyState {
    return run.bodies.get(name)!;
}

export function oneFaceOf(reference: Models.OCCT.DesignFaceReference, body: BodyState, path: string, run: DesignRun): number {
    const found = resolveFaces(reference, contextOf(body, run), path);
    if (found.length !== 1) {
        throw new DesignProblem(path, `one face is needed here, and the reference finds ${found.length}: narrow it with a from, a copy or a filter`);
    }
    return found[0]!;
}

export function ownerOf(feature: string, path: string, run: DesignRun): string {
    const owner = run.owners.get(feature);
    if (owner === undefined) {
        throw new DesignProblem(path, `"${feature}" made no faces of a body`);
    }
    return owner;
}

const signaturesByShape = new WeakMap<TopoDS_Shape, Models.OCCT.ShapeSignatures["faces"]>();

/** The signatures of a body's faces, worked out once per shape however many frames are placed on it. */
export function faceSignatures(shape: TopoDS_Shape, run: DesignRun): Models.OCCT.ShapeSignatures["faces"] {
    let faces = signaturesByShape.get(shape);
    if (faces === undefined) {
        faces = run.occt.analysis.signatures({ shape }).faces;
        signaturesByShape.set(shape, faces);
    }
    return faces;
}

const SQUARE_TOLERANCE = 1e-9;

const SQUARE = 1 - SQUARE_TOLERANCE;

const DISTINCT_SHARE_OF_SIZE = 1e-7;

const ALONG_SINE = 1e-9;


/**
 * The frame on the one flat face `reference` names on `body`, as CAD tools place a sketch on a face:
 * its outward normal; its origin where `origin`, or the document's origin when it is left out, meets
 * the face's plane square on, so it stays on the face wherever a parameter moves the face; and its x
 * axis along `direction` laid into the face. A face square to a world axis may leave the direction
 * out: X on a face facing along Y or Z, Y on one facing along X. Any other face needs one, since no
 * default turns smoothly with every face. `faceKey` is the property of `path` the reference sits under.
 */
export function faceFrame(reference: Models.OCCT.DesignFaceReference, origin: Models.OCCT.DesignPoint | undefined, direction: Models.OCCT.DesignPoint | undefined, body: BodyState, path: string, faceKey: string, run: DesignRun): Inputs.Base.Frame {
    const facePath = pointer(path, faceKey);
    const { signature } = planeOfFaces(resolveFaces(reference, contextOf(body, run), facePath), body, facePath, run);
    if (signature.type !== Inputs.OCCT.surfaceTypeEnum.plane) {
        throw new DesignProblem(facePath, `a flat face is needed here, and this one is a ${signature.type}`);
    }
    const normal = tripleOf(unitVector(signature.normal, facePath, run.base).map(component => component + 0));
    const point = origin === undefined ? [0, 0, 0] : pointOf(origin, run.parameters, pointer(path, "origin"));
    const height = run.base.vector.dot({ first: run.base.vector.sub({ first: point, second: signature.centre }), second: normal });
    const placed = tripleOf(run.base.vector.sub({ first: point, second: run.base.vector.mul({ vector: normal, scalar: height }) }));
    if (direction === undefined) {
        return { origin: placed, normal, direction: defaultDirection(normal, path) };
    }
    const squared = squaredFrame(placed, normal, directionOf(direction, run.parameters, pointer(path, "direction")), run.base);
    if (squared === undefined) {
        throw new DesignProblem(pointer(path, "direction"), "the direction runs along the face's normal");
    }
    return { origin: placed, normal, direction: squared.direction };
}

export function raised(frame: Inputs.Base.Frame, offset: Models.OCCT.DesignNumber | undefined, path: string, run: DesignRun): Inputs.Base.Frame {
    const scalar = offset === undefined ? 0 : numberOf(offset, run.parameters, pointer(path, "offset"));
    return { ...frame, origin: tripleOf(run.base.vector.add({ first: frame.origin, second: run.base.vector.mul({ vector: frame.normal, scalar }) })) };
}

export function planeFrame({ plane, offset }: DesignPlanePlacement, path: string, run: DesignRun): Inputs.Base.Frame {
    const { normal, direction } = DESIGN_SKETCH_PLANES[plane];
    return raised({ origin: [0, 0, 0], normal: [...normal], direction: [...direction] }, offset, path, run);
}

export function sketchAxes({ origin, normal, direction }: Inputs.Base.Frame, path: string, run: DesignRun): Inputs.Base.Frame {
    const squared = squaredFrame(origin, normal, direction, run.base);
    if (squared === undefined) {
        throw new DesignProblem(path, "the sketch's direction runs along its normal");
    }
    return squared;
}

export function startFrame(on: Models.OCCT.DesignHolePlacement, place: FacePlace, body: BodyState, path: string, run: DesignRun): Inputs.Base.Frame {
    const at = pointer(path, "on");
    if ("plane" in on) {
        return planeFrame(on, at, run);
    }
    if ("frame" in on) {
        const { origin, normal, direction } = designFrameOf(on.frame, run.parameters, pointer(at, "frame"), run.base);
        return squaredFrame(origin, normal, direction, run.base)!;
    }
    if ("sketch" in on) {
        return sketchAxes(run.sketches.get(on.sketch)!.frame, at, run);
    }
    return faceFrame(on, place.origin, place.direction, body, path, "on", run);
}

interface FoundFace {
    index: number;
    signature: Models.OCCT.FaceSignature;
}

function oneFace(reference: Models.OCCT.DesignFaceReference, body: BodyState, path: string, run: DesignRun): FoundFace {
    return planeOfFaces(resolveFaces(reference, contextOf(body, run), path), body, path, run);
}

function inPlaneOf(plane: Models.OCCT.FaceSignature, other: Models.OCCT.FaceSignature, run: DesignRun): boolean {
    if (other.type !== Inputs.OCCT.surfaceTypeEnum.plane) {
        return false;
    }
    const vector = run.base.vector;
    const normal = vector.normalized({ vector: plane.normal });
    const otherNormal = vector.normalized({ vector: other.normal });
    if (normal === undefined || otherNormal === undefined || vector.dot({ first: normal, second: otherNormal }) < SQUARE) {
        return false;
    }
    const size = Math.max(vector.dist({ first: plane.box.min, second: plane.box.max }), vector.dist({ first: other.box.min, second: other.box.max }));
    return Math.abs(vector.dot({ first: vector.sub({ first: other.centre, second: plane.centre }), second: normal })) <= DISTINCT_SHARE_OF_SIZE * size;
}

/** Whether the flat face `reference` names on `body` still lies where `frame` was laid on it, looking the same way. */
export function isStillAt(frame: Inputs.Base.Frame, reference: Models.OCCT.DesignFaceReference, body: BodyState, path: string, run: DesignRun): boolean {
    try {
        const { signature } = oneFace(reference, body, path, { ...run, rebinding: { mode: "never", entries: [] } });
        return inPlaneOf({ ...signature, centre: frame.origin, normal: frame.normal }, signature, run);
    } catch (problem) {
        if (problem instanceof DesignProblem) {
            return false;
        }
        throw problem;
    }
}

export function planeOfFaces(faces: number[], body: BodyState, path: string, run: DesignRun): FoundFace {
    const signatures = faceSignatures(body.shape, run);
    const first = faces[0] === undefined ? undefined : signatures[faces[0]];
    if (first === undefined || (faces.length > 1 && (first.type !== Inputs.OCCT.surfaceTypeEnum.plane || !faces.every(index => inPlaneOf(first, signatures[index]!, run))))) {
        throw new DesignProblem(path, faces.length > 1
            ? `one face is needed here, or faces in one plane, and the reference finds ${faces.length} that are not`
            : `one face is needed here, and the reference finds ${faces.length}`);
    }
    return { index: faces[0]!, signature: first };
}

function crossingOf(index: number, plane: Models.OCCT.FaceSignature, body: BodyState, path: string, run: DesignRun): Inputs.Base.Point3 {
    const signature = faceSignatures(body.shape, run)[index]!;
    const face = run.occt.shapes.face.getFace({ shape: body.shape, index });
    const owned: TopoDS_Shape[] = [face];
    let centres: Inputs.Base.Point3[];
    try {
        const edges = run.occt.shapes.edge.getEdges({ shape: face });
        owned.push(...edges);
        centres = edges.filter(edge => run.occt.analysis.curves.curveType({ shape: edge }) === Inputs.OCCT.curveTypeEnum.circle).map(edge => run.occt.shapes.edge.getCircularEdgeCenterPoint({ shape: edge }));
    } finally {
        owned.forEach(release);
    }
    const vector = run.base.vector;
    const size = vector.dist({ first: signature.box.min, second: signature.box.max });
    const first = centres[0];
    const second = centres.find(centre => first !== undefined && vector.dist({ first, second: centre }) > DISTINCT_SHARE_OF_SIZE * size);
    if (first === undefined || second === undefined) {
        throw new DesignProblem(path, "the face is not bounded by circles at two places along its axis, so its axis cannot be told");
    }
    const along = unitVector(vector.sub({ first: second, second: first }), path, run.base);
    const normal = unitVector(plane.normal, path, run.base);
    if (Math.abs(vector.dot({ first: along, second: normal })) < ALONG_SINE) {
        throw new DesignProblem(path, "the axis runs along the face it should cross");
    }
    const distance = vector.dot({ first: normal, second: vector.sub({ first: plane.centre, second: first }) }) / vector.dot({ first: normal, second: along });
    return tripleOf(vector.add({ first, second: vector.mul({ vector: along, scalar: distance }) }));
}

/**
 * Where the axis of the cylindrical faces `reference` names crosses the plane of the flat face `on`
 * names. A hole's wall name also marks its counterbore, countersink and tip, so the faces found may
 * be several: those that are cylinders must share one axis, and other faces are passed over.
 */
export function axisCrossing(reference: Models.OCCT.DesignFaceReference, on: Models.OCCT.DesignFaceReference, body: BodyState, path: string, onPath: string, run: DesignRun): Inputs.Base.Point3 {
    const plane = oneFace(on, body, onPath, run).signature;
    const found = resolveFaces(reference, contextOf(body, run), path);
    const signatures = faceSignatures(body.shape, run);
    const cylinders = found.filter(index => signatures[index]!.type === Inputs.OCCT.surfaceTypeEnum.cylinder);
    if (cylinders.length === 0) {
        throw new DesignProblem(path, found.length === 1 ? `a cylindrical face is needed here, and this one is a ${signatures[found[0]!]!.type}` : "a cylindrical face is needed here, and the reference finds none");
    }
    const crossings = cylinders.map(index => crossingOf(index, plane, body, path, run));
    const size = run.base.vector.dist({ first: signatures[cylinders[0]!]!.box.min, second: signatures[cylinders[0]!]!.box.max });
    if (crossings.some(crossing => run.base.vector.dist({ first: crossings[0]!, second: crossing }) > DISTINCT_SHARE_OF_SIZE * size)) {
        throw new DesignProblem(path, "the cylindrical faces the reference finds are not on one axis");
    }
    return crossings[0]!;
}

/** The centre of the one circular edge `reference` names on `body`. */
export function circleCentre(reference: Models.OCCT.DesignEdgeReference, body: BodyState, path: string, run: DesignRun): Inputs.Base.Point3 {
    const edges = resolveEdges(reference, contextOf(body, run), path);
    if (edges.length !== 1) {
        throw new DesignProblem(path, `one edge is needed here, and the reference finds ${edges.length}`);
    }
    const edge = run.occt.shapes.edge.getEdge({ shape: body.shape, index: edges[0]! });
    try {
        if (run.occt.analysis.curves.curveType({ shape: edge }) !== Inputs.OCCT.curveTypeEnum.circle) {
            throw new DesignProblem(path, "a circular edge is needed here");
        }
        const centre = run.occt.shapes.edge.getCircularEdgeCenterPoint({ shape: edge });
        return [centre[0], centre[1], centre[2]];
    } finally {
        release(edge);
    }
}

/**
 * The frame halfway along the one edge `reference` names on `body`: its origin there, its x axis
 * along the edge, and its normal the normal there of the face of the reference's first set that the
 * edge lies on.
 */
export function edgeFrame(reference: Models.OCCT.DesignEdgeReference, body: BodyState, path: string, run: DesignRun): Inputs.Base.Frame {
    const found = resolveEdgesWithFaces(reference, contextOf(body, run), path);
    if (found.edges.length !== 1) {
        throw new DesignProblem(path, `one edge is needed here, and the reference finds ${found.edges.length}`);
    }
    const index = found.edges[0]!;
    const faceIndex = found.first.length === 1 ? found.first[0]! : found.first.find(face => run.occt.select.edges.between({ shape: body.shape, indexes: [face], otherIndexes: found.second }).includes(index))!;
    const edge = run.occt.shapes.edge.getEdge({ shape: body.shape, index });
    try {
        const half = run.occt.shapes.edge.getEdgeLength({ shape: edge }) / 2;
        const origin = tripleOf(run.occt.shapes.edge.pointOnEdgeAtLength({ shape: edge, length: half }));
        const along = run.occt.shapes.edge.tangentOnEdgeAtLength({ shape: edge, length: half });
        const reversed = run.occt.shapes.shape.getOrientation({ shape: edge }) === Inputs.OCCT.topAbsOrientationEnum.reversed;
        const direction = tripleOf(reversed ? run.base.vector.neg({ vector: along }) : along);
        const face = run.occt.shapes.face.getFace({ shape: body.shape, index: faceIndex });
        try {
            const normal = tripleOf(run.occt.shapes.face.frameNearestPoint({ shape: face, point: origin }).normal);
            const frame = squaredFrame(origin, normal, direction, run.base);
            if (frame === undefined) {
                throw new DesignProblem(path, "the edge runs along the normal of its face");
            }
            return frame;
        } finally {
            release(face);
        }
    } finally {
        release(edge);
    }
}

/**
 * The frame a connector names: on its flat face `on`, with its origin from `origin`, from where the
 * axis of the cylindrical face `axis` crosses the face, or from the centre of the circular edge
 * `centre`, each met with the face square on.
 */
export function connectorFrame(connector: Models.OCCT.DesignConnector, body: BodyState, path: string, run: DesignRun): Inputs.Base.Frame {
    const origin = connector.axis !== undefined
        ? axisCrossing(connector.axis, connector.on, body, pointer(path, "axis"), pointer(path, "on"), run)
        : connector.centre !== undefined ? circleCentre(connector.centre, body, pointer(path, "centre"), run) : connector.origin;
    return faceFrame(connector.on, origin, connector.direction, body, path, "on", run);
}

function placeNearest(faces: readonly number[], point: Inputs.Base.Point3, body: BodyState, run: DesignRun): number[] {
    const nearest = faces.map(index => {
        const face = run.occt.shapes.face.getFace({ shape: body.shape, index });
        try {
            return run.occt.shapes.face.frameNearestPoint({ shape: face, point });
        } finally {
            release(face);
        }
    }).reduce((best, frame) => run.base.point.distance({ startPoint: frame.origin, endPoint: point }) < run.base.point.distance({ startPoint: best.origin, endPoint: point }) ? frame : best);
    return [...tripleOf(nearest.origin), ...tripleOf(nearest.normal)];
}

/**
 * The frame a decal sits in: where the faces it is laid on come nearest its `origin`, the document's
 * origin when it is left out, facing out of the face there, with its x axis along `direction` laid
 * into the face, or along the world axis a connector takes on a face square to one.
 */
export function decalFrame(decal: Models.OCCT.DesignDecal, faces: readonly number[], body: BodyState, path: string, run: DesignRun): Inputs.Base.Frame {
    const point: Inputs.Base.Point3 = decal.origin === undefined ? [0, 0, 0] : pointOf(decal.origin, run.parameters, pointer(path, "origin"));
    const [originX, originY, originZ, normalX, normalY, normalZ] = run.cache.answersOf(body.hash)(["placeNearest", faces, point], () => placeNearest(faces, point, body, run)) as [number, number, number, number, number, number];
    const origin: Inputs.Base.Point3 = [originX, originY, originZ];
    const normal: Inputs.Base.Vector3 = [normalX, normalY, normalZ];
    const direction = decal.direction === undefined ? defaultDirection(normal, path) : directionOf(decal.direction, run.parameters, pointer(path, "direction"));
    const frame = squaredFrame(origin, normal, direction, run.base);
    if (frame === undefined) {
        throw new DesignProblem(pointer(path, "direction"), "the direction runs along the face's normal where the decal sits");
    }
    return frame;
}

/**
 * The x axis a frame on a flat face takes when no direction is given: X on a face whose unit normal
 * runs along Y or Z, Y on one along X, and none for a face that is not square to a world axis, which
 * needs a direction given.
 */
export function faceDefaultDirection(normal: readonly [number, number, number]): [number, number, number] | undefined {
    if (Math.abs(normal[1]) >= SQUARE || Math.abs(normal[2]) >= SQUARE) {
        return [1, 0, 0];
    }
    return Math.abs(normal[0]) >= SQUARE ? [0, 1, 0] : undefined;
}

function defaultDirection(normal: Inputs.Base.Vector3, path: string): Inputs.Base.Vector3 {
    const direction = faceDefaultDirection(normal);
    if (direction === undefined) {
        throw new DesignProblem(pointer(path, "direction"), "the face is not square to a world axis, so its frame needs a direction");
    }
    return direction;
}

export interface ProfileHistory {
    history: Models.OCCT.ShapeHistory;
    commands: readonly (string | undefined)[];
}

/**
 * The names a sweep, loft, boss or pocket gives the faces it made: `start` where the first profile
 * starts it, `end` where the last ends it, and `side` along each profile edge, with the sketch
 * command that drew the edge.
 */
export function profileNames(feature: string, profiles: readonly ProfileHistory[]): Map<number, string[]> {
    const given = new Map<number, string[]>();
    give(given, profiles[0]!.history.firstFaces, nameOf(feature, "start"));
    give(given, profiles[profiles.length - 1]!.history.lastFaces, nameOf(feature, "end"));
    for (const { history, commands } of profiles) {
        history.facesFromEdges.forEach((faces, edge) => {
            giveByCommand(given, faces, feature, "side", commands[edge]);
        });
    }
    return given;
}
