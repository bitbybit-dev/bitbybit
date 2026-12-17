import { InputError } from "../../../kernel-calls";
import { counted } from "../text/wording";
import { groupsOf, joinRoots, separateRoots } from "./joined-groups";
import { INFINITE_SHARPNESS, LEAST_FACE_CORNERS, NO_EDGE, NO_FACE, NO_NEXT_POINT, NOT_A_CORNER, QUAD_CORNERS } from "./subd.constants";
import type { FaceLoops, IndexedCrease, SubdLevel, SubdTopology } from "./subd-types";

const NOT_VISITED = -1;

const compressedLists = (count: number, owners: ArrayLike<number>, values: ArrayLike<number>): [Int32Array, Int32Array] => {
    const start = new Int32Array(count + 1);
    for (let at = 0; at < owners.length; at++) {
        start[owners[at]! + 1]!++;
    }
    for (let owner = 0; owner < count; owner++) {
        start[owner + 1]! += start[owner]!;
    }
    const filled = start.slice(0, count);
    const listed = new Int32Array(owners.length);
    for (let at = 0; at < owners.length; at++) {
        listed[filled[owners[at]!]!++] = values[at]!;
    }
    return [start, listed];
};

export const faceLoopsOf = (faces: readonly (readonly number[])[]): FaceLoops => {
    const faceStart = new Int32Array(faces.length + 1);
    faces.forEach((face, at) => {
        faceStart[at + 1] = faceStart[at]! + face.length;
    });
    const faceCorners = new Int32Array(faceStart[faces.length]!);
    faces.forEach((face, at) => faceCorners.set(face, faceStart[at]));
    return { faceStart, faceCorners };
};

export const checkedFaceLoops = (faces: unknown, pointCount: number, name: string, property: string): FaceLoops => {
    if (!Array.isArray(faces) || faces.length === 0) {
        throw new InputError(`\`${name}\` holds no faces; a cage needs at least one.`, property);
    }
    const lastSeenIn = new Int32Array(pointCount).fill(NOT_VISITED);
    faces.forEach((face: unknown, at) => {
        if (!Array.isArray(face) || face.length < LEAST_FACE_CORNERS) {
            const held = Array.isArray(face) ? face.length : 0;
            throw new InputError(`\`${name}[${at}]\` holds ${counted(held, "point")}; a face needs at least ${LEAST_FACE_CORNERS}.`, property);
        }
        face.forEach((corner: unknown, slot) => {
            if (typeof corner !== "number" || !Number.isInteger(corner) || corner < 0 || corner >= pointCount) {
                throw new InputError(`\`${name}[${at}][${slot}]\` is ${String(corner)}; it must be a whole number from 0 to ${pointCount - 1}, the position of a point.`, property);
            }
            if (lastSeenIn[corner] === at) {
                throw new InputError(`\`${name}[${at}]\` visits point ${corner} twice; a face visits each of its points once.`, property);
            }
            lastSeenIn[corner] = at;
        });
    });
    return faceLoopsOf(faces as number[][]);
};

export const topologyOf = (pointCount: number, loops: FaceLoops, name = "faces", property = name): SubdTopology => {
    const { faceStart, faceCorners } = loops;
    const faceCount = faceStart.length - 1;
    const sideEdges = new Int32Array(faceCorners.length);
    const edgeIds = new Map<number, number>();
    const ends: number[] = [];
    const faces: number[] = [];
    for (let face = 0; face < faceCount; face++) {
        const first = faceStart[face]!;
        const last = faceStart[face + 1]! - 1;
        for (let slot = first; slot <= last; slot++) {
            const a = faceCorners[slot]!;
            const b = faceCorners[slot === last ? first : slot + 1]!;
            const key = a < b ? a * pointCount + b : b * pointCount + a;
            const known = edgeIds.get(key);
            if (known === undefined) {
                const edge = faces.length / 2;
                edgeIds.set(key, edge);
                ends.push(a, b);
                faces.push(face, NO_FACE);
                sideEdges[slot] = edge;
                continue;
            }
            const firstFace = faces[known * 2]!;
            if (faces[known * 2 + 1] !== NO_FACE) {
                throw new InputError(`\`${name}[${face}]\` is a third face on the edge between points ${a} and ${b}, after \`${name}[${firstFace}]\` and \`${name}[${faces[known * 2 + 1]!}]\`; an edge joins at most two faces.`, property);
            }
            if (ends[known * 2] === a) {
                throw new InputError(`\`${name}[${face}]\` runs from point ${a} to point ${b} as \`${name}[${firstFace}]\` does; faces that share an edge run along it in opposite directions, so the cage has one outside.`, property);
            }
            faces[known * 2 + 1] = face;
            sideEdges[slot] = known;
        }
    }
    const edgeEnds = Int32Array.from(ends);
    const [pointEdgeStart, pointEdges] = compressedLists(pointCount, edgeEnds, Int32Array.from({ length: edgeEnds.length }, (_, at) => at >> 1));
    const [pointFaceStart, pointFaces] = compressedLists(pointCount, faceCorners, slotFacesOf(loops));
    return { pointCount, faceStart, faceCorners, sideEdges, edgeEnds, edgeFaces: Int32Array.from(faces), pointEdgeStart, pointEdges, pointFaceStart, pointFaces };
};

export const slotFacesOf = (loops: FaceLoops): Int32Array => {
    const { faceStart, faceCorners } = loops;
    const faces = new Int32Array(faceCorners.length);
    for (let face = 0; face < faceStart.length - 1; face++) {
        faces.fill(face, faceStart[face], faceStart[face + 1]);
    }
    return faces;
};

export const edgeCountOf = (topology: SubdTopology): number => topology.edgeEnds.length / 2;

export const faceCountOf = (topology: SubdTopology): number => topology.faceStart.length - 1;

export const cornerCountOf = (topology: SubdTopology, face: number): number => topology.faceStart[face + 1]! - topology.faceStart[face]!;

export const isEveryFaceQuad = (topology: SubdTopology): boolean => {
    for (let face = 0; face < faceCountOf(topology); face++) {
        if (cornerCountOf(topology, face) !== QUAD_CORNERS) {
            return false;
        }
    }
    return true;
};

export const isBoundaryEdge = (topology: SubdTopology, edge: number): boolean => topology.edgeFaces[edge * 2 + 1] === NO_FACE;

export const otherEnd = (topology: SubdTopology, edge: number, point: number): number => {
    const a = topology.edgeEnds[edge * 2]!;
    return a === point ? topology.edgeEnds[edge * 2 + 1]! : a;
};

export const valenceOf = (topology: SubdTopology, point: number): number => topology.pointEdgeStart[point + 1]! - topology.pointEdgeStart[point]!;

export const faceCountAt = (topology: SubdTopology, point: number): number => topology.pointFaceStart[point + 1]! - topology.pointFaceStart[point]!;

export const cornersOf = (topology: SubdTopology, face: number): number[] => Array.from(topology.faceCorners.subarray(topology.faceStart[face], topology.faceStart[face + 1]));

export const cornerIndexOf = (topology: SubdTopology, face: number, point: number): number => {
    for (let index = topology.faceStart[face]!; index < topology.faceStart[face + 1]!; index++) {
        if (topology.faceCorners[index] === point) {
            return index;
        }
    }
    return NOT_A_CORNER;
};

export const slotOf = (topology: SubdTopology, face: number, point: number): number => cornerIndexOf(topology, face, point) - topology.faceStart[face]!;

export const isBoundaryPoint = (topology: SubdTopology, point: number): boolean => faceCountAt(topology, point) < valenceOf(topology, point);

export const edgeBetween = (topology: SubdTopology, a: number, b: number): number => {
    for (let at = topology.pointEdgeStart[a]!; at < topology.pointEdgeStart[a + 1]!; at++) {
        const edge = topology.pointEdges[at]!;
        if (otherEnd(topology, edge, a) === b) {
            return edge;
        }
    }
    return NO_EDGE;
};

export const fansAt = (topology: SubdTopology, point: number, kept: (face: number) => boolean): number[][] => {
    const around = Array.from(topology.pointFaces.subarray(topology.pointFaceStart[point], topology.pointFaceStart[point + 1])).filter(kept);
    const roots = separateRoots(around.length);
    for (let at = topology.pointEdgeStart[point]!; at < topology.pointEdgeStart[point + 1]!; at++) {
        const edge = topology.pointEdges[at]!;
        const first = around.indexOf(topology.edgeFaces[edge * 2]!);
        const second = around.indexOf(topology.edgeFaces[edge * 2 + 1]!);
        if (first >= 0 && second >= 0) {
            joinRoots(roots, first, second);
        }
    }
    return groupsOf(roots, around.keys()).map((group) => group.map((at) => around[at]!));
};

const everyFace = (): boolean => true;

export const fanCount = (topology: SubdTopology, point: number): number => fansAt(topology, point, everyFace).length;

export const boundaryNextOf = (topology: SubdTopology): Int32Array => {
    const next = new Int32Array(topology.pointCount).fill(NO_NEXT_POINT);
    for (let edge = 0; edge < edgeCountOf(topology); edge++) {
        if (isBoundaryEdge(topology, edge)) {
            next[topology.edgeEnds[edge * 2]!] = topology.edgeEnds[edge * 2 + 1]!;
        }
    }
    return next;
};

export const boundaryLoopAt = (next: Int32Array, start: number): number[] => {
    const loop: number[] = [];
    for (let at = start; loop.length === 0 || at !== start; at = next[at]!) {
        loop.push(at);
    }
    return loop;
};

export const checkedFans = (topology: SubdTopology, pointsName: string, property: string): void => {
    for (let point = 0; point < topology.pointCount; point++) {
        if (faceCountAt(topology, point) === 0) {
            throw new InputError(`\`${pointsName}[${point}]\` belongs to no face; every point of a cage is a point of a face.`, property);
        }
        const fans = fanCount(topology, point);
        if (fans > 1) {
            throw new InputError(`The faces around \`${pointsName}[${point}]\` make ${fans} separate fans that meet only at that point; the cage must be one surface around each of its points.`, property);
        }
    }
};

export const heldPoints = (topology: SubdTopology, held: ArrayLike<number>): Uint8Array => Uint8Array.from({ length: topology.pointCount }, (_, point) => (held[point] === 1 || faceCountAt(topology, point) === 1 ? 1 : 0));

export const sharpnessOf = (given: number): number => (given >= INFINITE_SHARPNESS ? Number.POSITIVE_INFINITY : given);

export const levelOf = (topology: SubdTopology, creases: readonly IndexedCrease[], corners: readonly number[]): SubdLevel => {
    const sharpness = Float64Array.from({ length: edgeCountOf(topology) }, (_, edge) => (isBoundaryEdge(topology, edge) ? Number.POSITIVE_INFINITY : 0));
    creases.forEach(({ a, b, sharpness: given }) => {
        const edge = edgeBetween(topology, a, b);
        sharpness[edge] = Math.max(sharpness[edge]!, sharpnessOf(given));
    });
    const explicit = new Uint8Array(topology.pointCount);
    corners.forEach((corner) => {
        explicit[corner] = 1;
    });
    return { topology, sharpness, held: heldPoints(topology, explicit) };
};
