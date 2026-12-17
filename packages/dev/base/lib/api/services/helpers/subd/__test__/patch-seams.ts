import type * as Inputs from "../../../../inputs";
import { nearestWithin } from "../../geometry/nearest";
import { dot3, length3, subtract3, vectorAt } from "../../geometry/vectors";
import { surfaceNormalAt, surfacePointAt } from "../../nurbs/surface-operations";
import { subdPointsAt } from "../address";
import { checkedCage } from "../cage";
import { subdFromRings } from "../create";
import { limitMeshOf } from "../limit";
import { subdNurbsPatches } from "../patches";
import { INFINITE_SHARPNESS } from "../subd.constants";
import type { LimitMesh, SubdCage } from "../subd-types";

type Point3 = Inputs.Base.Point3;
type Seam = Inputs.Base.NurbsSeam;
type Side = Seam["side"];

const SIDE_SAMPLES = [0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95, 0.99];
const SIDE_CORNERS: Record<Side, readonly [number, number]> = { vStart: [0, 1], uEnd: [1, 2], vEnd: [2, 3], uStart: [3, 0] };
const LEAST_CORNER_SHARP_EDGES = 3;
const LIMIT_LEVELS = 6;
const NEAREST_REACH = 1;

const onSide = (side: Side, t: number): [number, number] => {
    const places: Record<Side, [number, number]> = { vStart: [t, 0], uEnd: [1, t], vEnd: [1 - t, 1], uStart: [0, 1 - t] };
    return places[side];
};

const edgeKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

export const seamGaps = (patches: Inputs.Base.SubdPatches, seams: readonly Seam[]): [number, number] => {
    let gap = 0;
    let turn = 0;
    seams.forEach((seam) => SIDE_SAMPLES.forEach((t) => {
        const [u, v] = onSide(seam.side, t);
        const [otherU, otherV] = onSide(seam.otherSide, 1 - t);
        const first = patches.patches[seam.patch]!;
        const second = patches.patches[seam.otherPatch]!;
        gap = Math.max(gap, length3(subtract3(surfacePointAt(first, u, v), surfacePointAt(second, otherU, otherV))));
        turn = Math.max(turn, 1 - dot3(surfaceNormalAt(first, u, v), surfaceNormalAt(second, otherU, otherV)));
    }));
    return [gap, turn];
};

export const worstSeamGaps = (patches: Inputs.Base.SubdPatches): [number, number] => seamGaps(patches, patches.seams);

const sharpEdgesOf = (cage: SubdCage): Set<string> => {
    const idOf = (at: number): string => cage.pointIds?.[at] ?? `p${at}`;
    const byId = new Map(cage.points.map((_, at) => [idOf(at), at]));
    const uses = new Map<string, number>();
    cage.faces.forEach((face) => face.forEach((point, slot) => {
        const key = edgeKey(point, face[(slot + 1) % face.length]!);
        uses.set(key, (uses.get(key) ?? 0) + 1);
    }));
    const sharp = new Set([...uses].filter(([, count]) => count === 1).map(([key]) => key));
    (cage.creases ?? []).filter((crease) => crease.sharpness >= INFINITE_SHARPNESS).forEach((crease) => sharp.add(edgeKey(byId.get(crease.a)!, byId.get(crease.b)!)));
    return sharp;
};

const cornerPointsOf = (cage: SubdCage, sharp: ReadonlySet<string>): Set<number> => {
    const idOf = (at: number): string => cage.pointIds?.[at] ?? `p${at}`;
    const faceCounts = new Array<number>(cage.points.length).fill(0);
    cage.faces.forEach((face) => face.forEach((point) => {
        faceCounts[point]! += 1;
    }));
    const sharpCounts = new Array<number>(cage.points.length).fill(0);
    sharp.forEach((key) => key.split("-").forEach((end) => {
        sharpCounts[Number(end)]! += 1;
    }));
    const marked = new Set(cage.corners ?? []);
    return new Set(cage.points.map((_, at) => at).filter((at) => marked.has(idOf(at)) || faceCounts[at] === 1 || sharpCounts[at]! >= LEAST_CORNER_SHARP_EDGES));
};

const seamEnds = (cage: SubdCage, seam: Seam): [number, number] => {
    const face = cage.faces[seam.patch]!;
    const [from, to] = SIDE_CORNERS[seam.side];
    return [face[from]!, face[to]!];
};

export const smoothSeamsOf = (cage: SubdCage, seams: readonly Seam[]): Seam[] => {
    const sharp = sharpEdgesOf(cage);
    const corners = cornerPointsOf(cage, sharp);
    return seams.filter((seam) => {
        const [a, b] = seamEnds(cage, seam);
        return !sharp.has(edgeKey(a, b)) && !corners.has(a) && !corners.has(b);
    });
};

export const seamsAt = (cage: SubdCage, seams: readonly Seam[], point: number): Seam[] => seams.filter((seam) => seamEnds(cage, seam).includes(point));

export const sharpSeamsOf = (cage: SubdCage, seams: readonly Seam[]): Seam[] => {
    const sharp = sharpEdgesOf(cage);
    return seams.filter((seam) => sharp.has(edgeKey(...seamEnds(cage, seam))));
};

export const fanCage = (sectors: number): SubdCage => {
    const points: Point3[] = [[0, 0, 0.2]];
    for (let at = 0; at < sectors; at++) {
        const angle = (2 * Math.PI * at) / sectors + 0.3 * Math.cos(2.3 * at);
        const radius = 1 + 0.3 * Math.sin(1.7 * at);
        const between = angle + Math.PI / sectors;
        points.push([radius * Math.cos(angle), radius * Math.sin(angle), 0.4 * Math.sin(3.1 * at)], [2 * Math.cos(between), 2 * Math.sin(between), 0.3 * Math.cos(1.3 * at)]);
    }
    return { points, faces: Array.from({ length: sectors }, (_, at) => [0, 1 + 2 * at, 2 + 2 * at, 1 + 2 * ((at + 1) % sectors)]) };
};

export const prismCage = (corners: number, wobble = 0): SubdCage => {
    const ring = (height: number): Point3[] => Array.from({ length: corners }, (_, at) => {
        const radius = 1 + wobble * Math.sin(1.7 * at + height);
        const angle = (2 * Math.PI * at) / corners + wobble * Math.cos(2.3 * at);
        return [radius * Math.cos(angle), height + wobble * Math.sin(3.1 * at), radius * Math.sin(angle)];
    });
    return subdFromRings([ring(0), ring(1)], true, true);
};

export const borderFanCage = (faces: number): SubdCage => {
    const angles = Array.from({ length: faces + 1 }, (_, at) => (Math.PI * at) / faces + (at % faces === 0 ? 0 : 0.15 * Math.sin(2.3 * at)));
    const points: Point3[] = [[0, 0, 0.2]];
    angles.forEach((angle, at) => {
        const radius = 1 + 0.3 * Math.sin(1.7 * at);
        points.push([radius * Math.cos(angle), radius * Math.sin(angle), 0.4 * Math.sin(3.1 * at)]);
        if (at < faces) {
            const between = (angle + angles[at + 1]!) / 2;
            points.push([2 * Math.cos(between), 2 * Math.sin(between), 0.3 * Math.cos(1.3 * at)]);
        }
    });
    return { points, faces: Array.from({ length: faces }, (_, at) => [0, 1 + 2 * at, 2 + 2 * at, 3 + 2 * at]) };
};

const FINE_STEPS = Array.from({ length: 17 }, (_, at) => at / 16);

export const farthestFromLimit = (cage: SubdCage, continuity: string, levels: number | undefined): number => {
    const result = subdNurbsPatches(cage, continuity, levels);
    const addresses = result.quadIds.flatMap((face) => FINE_STEPS.flatMap((u) => FINE_STEPS.map((v) => ({ face, u, v }))));
    const limit = subdPointsAt(cage, addresses, LIMIT_LEVELS);
    return Math.max(...addresses.map((address, at) => length3(subtract3(surfacePointAt(result.patches[result.quadIds.indexOf(address.face)]!, address.u, address.v), limit[at]!))));
};

const offLimitSurface = (limit: LimitMesh, point: Point3, nearest: number | undefined): number => {
    if (nearest === undefined) {
        return Infinity;
    }
    const normal = vectorAt(limit.normals, nearest);
    return Math.abs(dot3(subtract3(point, vectorAt(limit.positions, nearest)), normal)) / length3(normal);
};

export const farthestFromLimitSurface = (cage: SubdCage, continuity: string, levels: number | undefined): number => {
    const result = subdNurbsPatches(cage, continuity, levels);
    const limit = limitMeshOf(checkedCage(cage, "cage."), LIMIT_LEVELS);
    const limitPoints = Array.from({ length: limit.level.topology.pointCount }, (_, at) => vectorAt(limit.positions, at));
    const samples = result.patches.flatMap((patch) => FINE_STEPS.flatMap((u) => FINE_STEPS.map((v) => surfacePointAt(patch, u, v))));
    const nearest = nearestWithin(samples, limitPoints, NEAREST_REACH, 0);
    return Math.max(...samples.map((sample, at) => offLimitSurface(limit, sample, nearest[at]?.members[0])));
};
