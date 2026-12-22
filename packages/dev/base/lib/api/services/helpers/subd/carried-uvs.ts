import type * as Inputs from "../../../inputs";
import { clamped, interpolated } from "../geometry/scalars";
import { distance3, dot3, subtract3, vectorAt } from "../geometry/vectors";
import { COORDINATES_2D, HALF, NOT_A_CORNER } from "./subd.constants";
import { cornerIndexOf, faceCountOf, facesAround } from "./topology";
import type { CageDraft, CheckedCage, CornerUv, DraftUvs, PointLineage, SubdTopology, SubdUvs } from "./subd-types";

type Point2 = Inputs.Base.Point2;
type Point3 = Inputs.Base.Point3;

const FIRST_FACE = 0;

const pointLineageOf = (draft: CageDraft, checked: CheckedCage, id: string): PointLineage => {
    const own = checked.pointIndex.get(id);
    return draft.pointOrigins.get(id) ?? (own === undefined ? { kind: "unknown" } : { kind: "point", point: own });
};

const basePointsOf = (lineage: PointLineage): number[] => {
    if (lineage.kind === "point") {
        return [lineage.point];
    }
    return lineage.kind === "edge" ? [lineage.a, lineage.b] : [];
};

const sharedCount = (topology: SubdTopology, face: number, base: ReadonlySet<number>): number => {
    let shared = 0;
    for (let slot = topology.faceStart[face]!; slot < topology.faceStart[face + 1]!; slot++) {
        shared += base.has(topology.faceCorners[slot]!) ? 1 : 0;
    }
    return shared;
};

const chosenFace = (topology: SubdTopology, candidates: Iterable<number>, parent: number | undefined, base: ReadonlySet<number>): number | undefined => {
    let chosen: number | undefined;
    let most = -1;
    for (const face of candidates) {
        const shared = sharedCount(topology, face, base);
        if (shared > most || (shared === most && face === parent)) {
            chosen = face;
            most = shared;
        }
    }
    return chosen;
};

const sourceUv = (uvs: DraftUvs, face: number, point: number): CornerUv => {
    const index = uvs.source.corners[cornerIndexOf(uvs.checked.level.topology, face, point)]!;
    return { key: `s${index}`, uv: [uvs.source.coordinates[index * COORDINATES_2D]!, uvs.source.coordinates[index * COORDINATES_2D + 1]!] };
};

const uvByValue = (uv: Point2): CornerUv => ({ key: `v${uv[0]},${uv[1]}`, uv });

export const ownCornerUv = (uvs: DraftUvs, face: number, point: number, joinsEqual: boolean): CornerUv => {
    const own = sourceUv(uvs, face, point);
    return joinsEqual ? uvByValue(own.uv) : own;
};

const nearestCornerUv = (uvs: DraftUvs, face: number, at: Point3): CornerUv => {
    const { topology } = uvs.checked.level;
    let nearest = topology.faceCorners[topology.faceStart[face]!]!;
    for (let slot = topology.faceStart[face]! + 1; slot < topology.faceStart[face + 1]!; slot++) {
        const corner = topology.faceCorners[slot]!;
        if (distance3(vectorAt(uvs.checked.positions, corner), at) < distance3(vectorAt(uvs.checked.positions, nearest), at)) {
            nearest = corner;
        }
    }
    return sourceUv(uvs, face, nearest);
};

const pointUv = (uvs: DraftUvs, point: number, parent: number, base: ReadonlySet<number>, at: Point3): CornerUv => {
    const { topology } = uvs.checked.level;
    const face = chosenFace(topology, facesAround(topology, point), parent, base);
    return face === undefined ? nearestCornerUv(uvs, parent, at) : sourceUv(uvs, face, point);
};

const edgeShare = (positions: Float64Array, a: number, b: number, at: Point3): number => {
    const start = vectorAt(positions, a);
    const along = subtract3(vectorAt(positions, b), start);
    const squared = dot3(along, along);
    return squared > 0 ? clamped(dot3(subtract3(at, start), along) / squared, 0, 1) : HALF;
};

const edgeUv = (uvs: DraftUvs, a: number, b: number, parent: number, base: ReadonlySet<number>, at: Point3): CornerUv => {
    const { topology } = uvs.checked.level;
    const share = edgeShare(uvs.checked.positions, a, b, at);
    const face = chosenFace(topology, [...facesAround(topology, a)].filter((around) => cornerIndexOf(topology, around, b) !== NOT_A_CORNER), parent, base);
    if (face === undefined) {
        return pointUv(uvs, share > HALF ? b : a, parent, base, at);
    }
    const start = sourceUv(uvs, face, a).uv;
    const end = sourceUv(uvs, face, b).uv;
    return uvByValue([interpolated(start[0], end[0], share), interpolated(start[1], end[1], share)]);
};

const keepsTopology = (draft: CageDraft, checked: CheckedCage): boolean => {
    const { topology } = checked.level;
    if (draft.pointIds.length !== checked.pointIds.length || draft.faces.length !== faceCountOf(topology) || draft.pointIds.some((id, point) => id !== checked.pointIds[point])) {
        return false;
    }
    return draft.faces.every((corners, face) => {
        const start = topology.faceStart[face]!;
        return corners.length === topology.faceStart[face + 1]! - start && corners.every((point, corner) => point === topology.faceCorners[start + corner]);
    });
};

const carriedCorners = (draft: CageDraft, uvs: DraftUvs): CornerUv[][] => {
    const { topology } = uvs.checked.level;
    const lineages = draft.pointIds.map((id) => pointLineageOf(draft, uvs.checked, id));
    return draft.faces.map((corners, face) => {
        const base = new Set(corners.flatMap((point) => basePointsOf(lineages[point]!)));
        const around = [...new Set([...base].flatMap((point) => [...facesAround(topology, point)]))].sort((one, other) => one - other);
        const parent = draft.faceOrigins.get(draft.faceIds[face]!) ?? uvs.checked.faceIndex.get(draft.faceIds[face]!) ?? chosenFace(topology, around, undefined, base) ?? FIRST_FACE;
        return corners.map((point) => {
            const lineage = lineages[point]!;
            const at = draft.points[point]!;
            if (lineage.kind === "point") {
                return pointUv(uvs, lineage.point, parent, base, at);
            }
            return lineage.kind === "edge" ? edgeUv(uvs, lineage.a, lineage.b, parent, base, at) : nearestCornerUv(uvs, parent, at);
        });
    });
};

export const writtenUvs = (faces: readonly (readonly number[])[], pointCount: number, corners: readonly (readonly CornerUv[])[]): SubdUvs => {
    const indexOfKey = new Map<string, number>();
    const coordinates: Point2[] = [];
    const owners: number[] = [];
    const uvFaces = faces.map((points, face) => points.map((point, corner) => {
        const { key, uv } = corners[face]![corner]!;
        const pointKey = `${point}:${key}`;
        const known = indexOfKey.get(pointKey);
        if (known !== undefined) {
            return known;
        }
        indexOfKey.set(pointKey, coordinates.length);
        coordinates.push([uv[0], uv[1]]);
        owners.push(point);
        return coordinates.length - 1;
    }));
    if (coordinates.length !== pointCount) {
        return { coordinates, faces: uvFaces };
    }
    const perPoint: Point2[] = new Array<Point2>(pointCount);
    owners.forEach((point, index) => {
        perPoint[point] = coordinates[index]!;
    });
    return { coordinates: perPoint };
};

export const carriedUvs = (draft: CageDraft): SubdUvs | undefined => {
    const { uvs } = draft;
    if (uvs === undefined) {
        return undefined;
    }
    if (uvs.edited !== undefined) {
        return writtenUvs(draft.faces, draft.points.length, uvs.edited);
    }
    return keepsTopology(draft, uvs.checked) ? uvs.given : writtenUvs(draft.faces, draft.points.length, carriedCorners(draft, uvs));
};
