import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { counted } from "../text/wording";
import { joinRoots, rootOf, separateRoots } from "./joined-groups";
import { COORDINATES_2D, COORDINATES_3D, NO_SLOT, NOT_NUMBERED } from "./subd.constants";
import { edgeCountOf, faceCountOf, heldPoints, isBoundaryEdge, topologyOf } from "./topology";
import type { CheckedCage, CheckedUvs, FaceLoops, SubdTopology, SubdUvs, SubdividedPoints } from "./subd-types";

type Point2 = Inputs.Base.Point2;

const isCoordinate = (value: unknown): value is Point2 => Array.isArray(value) && value.length === COORDINATES_2D && value.every((part) => typeof part === "number" && Number.isFinite(part));

const coordinatesOf = (list: unknown[], name: string, property: string): Float64Array => {
    const coordinates = new Float64Array(list.length * COORDINATES_2D);
    list.forEach((pair, at) => {
        if (!isCoordinate(pair)) {
            throw new InputError(`\`${name}[${at}]\` is not a coordinate: it needs two finite numbers.`, property);
        }
        coordinates.set(pair, at * COORDINATES_2D);
    });
    return coordinates;
};

const coordinatesPerPoint = (list: unknown, pointCount: number, name: string, property: string): Float64Array => {
    if (!Array.isArray(list) || list.length !== pointCount) {
        const held = Array.isArray(list) ? list.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "coordinate")}; without faces of its own it needs one per point of the cage, ${pointCount}.`, property);
    }
    return coordinatesOf(list, name, property);
};

const coordinatesForCorners = (list: unknown, cornerCount: number, name: string, property: string): Float64Array => {
    if (!Array.isArray(list) || list.length === 0 || list.length > cornerCount) {
        const held = Array.isArray(list) ? list.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "coordinate")}; the cage's faces have ${counted(cornerCount, "corner")}, so it takes from 1 to ${cornerCount}.`, property);
    }
    return coordinatesOf(list, name, property);
};

const checkedUvFaces = (faces: unknown, loops: FaceLoops, coordinateCount: number, name: string, property: string): Int32Array => {
    const faceCount = loops.faceStart.length - 1;
    if (!Array.isArray(faces) || faces.length !== faceCount) {
        const held = Array.isArray(faces) ? faces.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "face")}; it needs one per face of the cage, ${faceCount}.`, property);
    }
    const corners = new Int32Array(loops.faceCorners.length);
    faces.forEach((face: unknown, at) => {
        const start = loops.faceStart[at]!;
        const size = loops.faceStart[at + 1]! - start;
        if (!Array.isArray(face) || face.length !== size) {
            const held = Array.isArray(face) ? face.length : 0;
            throw new InputError(`\`${name}[${at}]\` holds ${counted(held, "corner")}; face ${at} of the cage has ${size}.`, property);
        }
        face.forEach((coordinate: unknown, slot) => {
            if (typeof coordinate !== "number" || !Number.isInteger(coordinate) || coordinate < 0 || coordinate >= coordinateCount) {
                throw new InputError(`\`${name}[${at}][${slot}]\` is ${String(coordinate)}; it must be a whole number from 0 to ${coordinateCount - 1}, the position of a coordinate.`, property);
            }
            corners[start + slot] = coordinate;
        });
    });
    return corners;
};

export const checkedUvs = (uvs: unknown, loops: FaceLoops, pointCount: number, name: string, property: string): CheckedUvs | undefined => {
    if (uvs === undefined) {
        return undefined;
    }
    if (uvs === null || typeof uvs !== "object" || Array.isArray(uvs)) {
        throw new InputError(`\`${name}\` is not texture coordinates: an object with \`coordinates\` and, where the texture has seams, \`faces\`.`, property);
    }
    const fields = uvs as Record<string, unknown>;
    if (fields["faces"] === undefined) {
        return { coordinates: coordinatesPerPoint(fields["coordinates"], pointCount, `${name}.coordinates`, property), corners: loops.faceCorners.slice() };
    }
    const coordinates = coordinatesForCorners(fields["coordinates"], loops.faceCorners.length, `${name}.coordinates`, property);
    return { coordinates, corners: checkedUvFaces(fields["faces"], loops, coordinates.length / COORDINATES_2D, `${name}.faces`, property) };
};

export const copiedUvs = (uvs: SubdUvs): SubdUvs => {
    const copy: SubdUvs = { coordinates: uvs.coordinates.map(([u, v]) => [u, v]) };
    if (uvs.faces !== undefined) {
        copy.faces = uvs.faces.map((face) => [...face]);
    }
    return copy;
};

const nextSlotsOf = (topology: SubdTopology): Int32Array => {
    const next = new Int32Array(topology.faceCorners.length);
    for (let face = 0; face < faceCountOf(topology); face++) {
        const first = topology.faceStart[face]!;
        const last = topology.faceStart[face + 1]! - 1;
        for (let slot = first; slot < last; slot++) {
            next[slot] = slot + 1;
        }
        next[last] = first;
    }
    return next;
};

const edgeSidesOf = (topology: SubdTopology): Int32Array => {
    const sides = new Int32Array(edgeCountOf(topology) * 2).fill(NO_SLOT);
    topology.sideEdges.forEach((edge, slot) => {
        sides[sides[edge * 2] === NO_SLOT ? edge * 2 : edge * 2 + 1] = slot;
    });
    return sides;
};

const joinedCorners = (topology: SubdTopology, corners: Int32Array): Int32Array => {
    const roots = separateRoots(topology.faceCorners.length);
    const next = nextSlotsOf(topology);
    const sides = edgeSidesOf(topology);
    for (let edge = 0; edge < edgeCountOf(topology); edge++) {
        const one = sides[edge * 2]!;
        const other = sides[edge * 2 + 1]!;
        if (other !== NO_SLOT && corners[one] === corners[next[other]!] && corners[next[one]!] === corners[other]) {
            joinRoots(roots, one, next[other]!);
            joinRoots(roots, next[one]!, other);
        }
    }
    return roots;
};

const numberedGroups = (roots: Int32Array, topology: SubdTopology): [Int32Array, number] => {
    const numbers = new Int32Array(roots.length).fill(NOT_NUMBERED);
    const claimed = new Uint8Array(topology.pointCount);
    const points = new Int32Array(roots.length);
    let count = topology.pointCount;
    for (let slot = 0; slot < roots.length; slot++) {
        const root = rootOf(roots, slot);
        if (numbers[root] === NOT_NUMBERED) {
            const point = topology.faceCorners[slot]!;
            if (claimed[point] === 0) {
                claimed[point] = 1;
                numbers[root] = point;
            } else {
                numbers[root] = count;
                count += 1;
            }
        }
        points[slot] = numbers[root]!;
    }
    return [points, count];
};

export const uvCageOf = (checked: CheckedCage, uvs: CheckedUvs): SubdividedPoints => {
    const { topology, sharpness, held } = checked.level;
    const [corners, count] = numberedGroups(joinedCorners(topology, uvs.corners), topology);
    const uvTopology = topologyOf(count, { faceStart: topology.faceStart, faceCorners: corners });
    const positions = new Float64Array(count * COORDINATES_3D);
    const explicit = new Uint8Array(count);
    corners.forEach((point, slot) => {
        const coordinate = uvs.corners[slot]! * COORDINATES_2D;
        positions.set(uvs.coordinates.subarray(coordinate, coordinate + COORDINATES_2D), point * COORDINATES_3D);
        explicit[point] = held[topology.faceCorners[slot]!]!;
    });
    const uvSharpness = new Float64Array(edgeCountOf(uvTopology));
    uvTopology.sideEdges.forEach((edge, slot) => {
        uvSharpness[edge] = isBoundaryEdge(uvTopology, edge) ? Number.POSITIVE_INFINITY : sharpness[topology.sideEdges[slot]!]!;
    });
    return { level: { topology: uvTopology, sharpness: uvSharpness, held: heldPoints(uvTopology, explicit) }, positions };
};

export const cagePointsOf = (uvTopology: SubdTopology, topology: SubdTopology): Int32Array => {
    const points = new Int32Array(uvTopology.pointCount);
    uvTopology.faceCorners.forEach((point, slot) => {
        points[point] = topology.faceCorners[slot]!;
    });
    return points;
};
