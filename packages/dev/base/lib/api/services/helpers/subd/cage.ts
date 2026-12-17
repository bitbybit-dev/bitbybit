import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { isTriple, unitOf } from "../geometry/frame-axes";
import { checkedNumber, checkedPoints } from "../geometry/input-checks";
import { counted } from "../text/wording";
import { checkedIdList, checkedIds, checkedTags, generatedIds, indexOfIds, shownId } from "./ids";
import { COORDINATES_3D, FACE_ID_PREFIX, INFINITE_SHARPNESS, MAX_CAGE_POINTS, NO_EDGE, POINT_ID_PREFIX } from "./subd.constants";
import { checkedFaceLoops, checkedFans, edgeBetween, levelOf, topologyOf } from "./topology";
import type { CheckedCage, IndexedCrease, SubdCage, SubdCrease, SubdSymmetry, SubdTopology } from "./subd-types";

type Point3 = Inputs.Base.Point3;

const nameOf = (prefix: string, field: string): string => `${prefix}${field}`;

const propertyOf = (prefix: string, field: string): string => (prefix === "" ? field : prefix.slice(0, -1));

export const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

const checkedPositions = (points: unknown, name: string, property: string): Float64Array => {
    if (!Array.isArray(points) || points.length === 0 || points.length > MAX_CAGE_POINTS) {
        const held = Array.isArray(points) ? points.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "point")}; a cage holds from 1 to ${MAX_CAGE_POINTS}.`, property);
    }
    const positions = new Float64Array(points.length * COORDINATES_3D);
    checkedPoints(points, property, name).forEach((point, at) => positions.set(point, at * COORDINATES_3D));
    return positions;
};

const checkedCrease = (crease: unknown, at: number, pointIndex: ReadonlyMap<string, number>, topology: SubdTopology, names: readonly [string, string]): IndexedCrease => {
    const [name, property] = names;
    if (!isRecord(crease)) {
        throw new InputError(`\`${name}[${at}]\` is not a crease: an object with \`a\`, \`b\` and \`sharpness\`.`, property);
    }
    const [a, b] = (["a", "b"] as const).map((end) => {
        const id = crease[end];
        const found = typeof id === "string" ? pointIndex.get(id) : undefined;
        if (found === undefined) {
            throw new InputError(`\`${name}[${at}].${end}\` is ${shownId(id)}, which names no point of the cage.`, property);
        }
        return found;
    }) as [number, number];
    if (edgeBetween(topology, a, b) === NO_EDGE) {
        throw new InputError(`\`${name}[${at}]\` joins "${String(crease["a"])}" and "${String(crease["b"])}", which share no edge.`, property);
    }
    const sharpness = checkedNumber(crease["sharpness"], property, 0, INFINITE_SHARPNESS, `${name}[${at}].sharpness`);
    return { a, b, sharpness };
};

const checkedCreases = (creases: unknown, pointIndex: ReadonlyMap<string, number>, topology: SubdTopology, name: string, property: string): IndexedCrease[] => {
    if (creases === undefined) {
        return [];
    }
    if (!Array.isArray(creases)) {
        throw new InputError(`\`${name}\` is not a list of creases.`, property);
    }
    const firstOnEdge = new Map<number, number>();
    return creases.map((crease: unknown, at) => {
        const checked = checkedCrease(crease, at, pointIndex, topology, [name, property]);
        const edge = edgeBetween(topology, checked.a, checked.b);
        const earlier = firstOnEdge.get(edge);
        if (earlier !== undefined) {
            throw new InputError(`\`${name}[${at}]\` creases the edge \`${name}[${earlier}]\` creases; each edge is listed once.`, property);
        }
        firstOnEdge.set(edge, at);
        return checked;
    });
};

export const checkedSymmetry = (symmetry: unknown, name: string, property: string): void => {
    if (symmetry === undefined) {
        return;
    }
    if (!isRecord(symmetry) || !isTriple(symmetry["origin"]) || !isTriple(symmetry["normal"])) {
        throw new InputError(`\`${name}\` is not a plane: an \`origin\` and a \`normal\`, three finite numbers each.`, property);
    }
    if (unitOf(symmetry["normal"]) === undefined) {
        throw new InputError(`\`${name}.normal\` has no length; a plane's normal must point somewhere.`, property);
    }
};

export const checkedCage = (cage: unknown, prefix: string): CheckedCage => {
    if (prefix !== "" && !isRecord(cage)) {
        throw new InputError(`\`${prefix.slice(0, -1)}\` is not a subdivision cage: an object with \`points\` and \`faces\`.`, prefix.slice(0, -1));
    }
    const fields = cage as Record<string, unknown>;
    const positions = checkedPositions(fields["points"], nameOf(prefix, "points"), propertyOf(prefix, "points"));
    const pointCount = positions.length / COORDINATES_3D;
    const facesName = nameOf(prefix, "faces");
    const loops = checkedFaceLoops(fields["faces"], pointCount, facesName, propertyOf(prefix, "faces"));
    const topology = topologyOf(pointCount, loops, facesName, propertyOf(prefix, "faces"));
    checkedFans(topology, nameOf(prefix, "points"), propertyOf(prefix, "faces"));
    const pointIds = checkedIds(fields["pointIds"], pointCount, POINT_ID_PREFIX, nameOf(prefix, "pointIds"), propertyOf(prefix, "pointIds"));
    const faceIds = checkedIds(fields["faceIds"], loops.faceStart.length - 1, FACE_ID_PREFIX, nameOf(prefix, "faceIds"), propertyOf(prefix, "faceIds"));
    const pointIndex = indexOfIds(pointIds);
    const faceIndex = indexOfIds(faceIds);
    const creases = checkedCreases(fields["creases"], pointIndex, topology, nameOf(prefix, "creases"), propertyOf(prefix, "creases"));
    const corners = fields["corners"] === undefined ? [] : checkedIdList(fields["corners"], pointIndex, "point", nameOf(prefix, "corners"), propertyOf(prefix, "corners"));
    checkedTags(fields["tags"], faceIndex, nameOf(prefix, "tags"), propertyOf(prefix, "tags"));
    checkedSymmetry(fields["symmetry"], nameOf(prefix, "symmetry"), propertyOf(prefix, "symmetry"));
    return { level: levelOf(topology, creases, corners), positions, pointIds, faceIds, pointIndex, faceIndex };
};

const copiedPoint = (point: readonly number[]): Point3 => [point[0]!, point[1]!, point[2]!];

const copiedCrease = (crease: SubdCrease): SubdCrease => ({ a: crease.a, b: crease.b, sharpness: crease.sharpness });

const copiedSymmetry = (symmetry: SubdSymmetry): SubdSymmetry => ({ origin: copiedPoint(symmetry.origin), normal: copiedPoint(symmetry.normal) });

export const copiedCage = (cage: SubdCage, checked: CheckedCage): SubdCage => {
    const copy: SubdCage = {
        points: cage.points.map(copiedPoint),
        faces: cage.faces.map((face) => [...face]),
        pointIds: [...checked.pointIds],
        faceIds: [...checked.faceIds],
    };
    if (cage.creases !== undefined) {
        copy.creases = cage.creases.map(copiedCrease);
    }
    if (cage.corners !== undefined) {
        copy.corners = [...cage.corners];
    }
    if (cage.tags !== undefined) {
        copy.tags = Object.fromEntries(Object.entries(cage.tags).map(([tag, ids]) => [tag, [...ids]]));
    }
    if (cage.symmetry !== undefined) {
        copy.symmetry = copiedSymmetry(cage.symmetry);
    }
    return copy;
};

export const cageOfParts = (points: readonly (readonly number[])[], faces: readonly (readonly number[])[]): SubdCage => ({
    points: points.map(copiedPoint),
    faces: faces.map((face) => [...face]),
    pointIds: generatedIds(POINT_ID_PREFIX, points.length),
    faceIds: generatedIds(FACE_ID_PREFIX, faces.length),
});
