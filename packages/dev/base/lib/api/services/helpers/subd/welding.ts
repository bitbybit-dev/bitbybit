import { InputError } from "../../../kernel-calls";
import { uniqueVectors } from "../geometry/vector-grid";
import { average3 } from "../geometry/vectors";
import { ownCornerUv } from "./carried-uvs";
import { draftOfCage, finishedCage } from "./draft";
import { checkedWithin } from "../geometry/input-checks";
import { checkedEdgeList, checkedFaceList, checkedPointList } from "./guards";
import { checkedIdList } from "./ids";
import { groupsOf, joinRoots, separateRoots } from "../geometry/joined-groups";
import { LEAST_FACE_CORNERS } from "./subd.constants";
import type { CageDraft, CheckedCage, DraftUvs, EditRequest, KeptFace, SubdCage } from "./subd-types";

const WELD: EditRequest = { request: "Welding the points", property: "ids" };
const MERGE: EditRequest = { request: "Merging `ids`", property: "ids" };
const COLLAPSE: EditRequest = { request: "Collapsing `edges`", property: "edges" };
const DELETE: EditRequest = { request: "Deleting `faces`", property: "faces" };
const LEAST_MERGED_POINTS = 2;

const withoutRepeats = (corners: readonly number[], target: readonly number[]): number[] => corners.filter((corner, at) => target[corner] !== target[corners[(at + corners.length - 1) % corners.length]!]);

const keptFaces = (draft: CageDraft, target: readonly number[]): KeptFace[] => draft.faces.map((corners, face): KeptFace => ({ face, corners: withoutRepeats(corners, target) })).filter(({ corners }) => corners.length >= LEAST_FACE_CORNERS);

const joinedDraft = (checked: CheckedCage, draft: CageDraft, target: readonly number[]): CageDraft => {
    const kept = keptFaces(draft, target);
    const renamed = (id: string): string => draft.pointIds[target[checked.pointIndex.get(id)!]!]!;
    return {
        ...draft,
        faces: kept.map(({ corners }) => corners.map((corner) => target[corner]!)),
        faceIds: kept.map(({ face }) => draft.faceIds[face]!),
        creases: draft.creases.map((crease) => ({ a: renamed(crease.a), b: renamed(crease.b), sharpness: crease.sharpness })),
        corners: draft.corners.map(renamed),
    };
};

const weldedUvs = (draft: CageDraft, target: readonly number[]): DraftUvs | undefined => {
    const { uvs } = draft;
    const joined = new Set(target.filter((kept, point) => kept !== point));
    if (uvs === undefined || joined.size === 0) {
        return uvs;
    }
    return { ...uvs, edited: keptFaces(draft, target).map(({ face, corners }) => corners.map((corner) => ownCornerUv(uvs, face, corner, joined.has(target[corner]!)))) };
};

const mergedGroups = (checked: CheckedCage, draft: CageDraft, groups: readonly (readonly number[])[], request: EditRequest): SubdCage => {
    const target = draft.points.map((_, point) => point);
    const points = [...draft.points];
    groups.forEach((group) => {
        const kept = group[0]!;
        group.forEach((point) => {
            target[point] = kept;
        });
        points[kept] = average3(group.map((point) => draft.points[point]!));
    });
    return finishedCage(joinedDraft(checked, { ...draft, points }, target), request);
};

export const subdWeldPoints = (cage: unknown, ids: unknown, tolerance: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const candidates = checkedPointList(ids, checked, "ids").sort((x, y) => x - y);
    const within = checkedWithin(tolerance, "tolerance", { above: 0 });
    const { indexes } = uniqueVectors(candidates.map((point) => [...draft.points[point]!]), within);
    const target = draft.points.map((_, point) => point);
    const keptPoints: number[] = [];
    candidates.forEach((point, at) => {
        const group = indexes[at]!;
        if (group === keptPoints.length) {
            keptPoints.push(point);
        }
        target[point] = keptPoints[group]!;
    });
    return finishedCage({ ...joinedDraft(checked, draft, target), uvs: weldedUvs(draft, target) }, WELD);
};

export const subdMergePoints = (cage: unknown, ids: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const chosen = checkedIdList(ids, checked.pointIndex, "point", "ids", "ids");
    if (chosen.length < LEAST_MERGED_POINTS) {
        throw new InputError(`\`ids\` names ${chosen.length === 0 ? "no point" : "one point"}; merging joins at least ${LEAST_MERGED_POINTS}.`, "ids");
    }
    return mergedGroups(checked, draft, [chosen], MERGE);
};

export const subdCollapseEdges = (cage: unknown, edges: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const chosen = checkedEdgeList(edges, checked, "edges");
    const roots = separateRoots(draft.points.length);
    const ends = new Set<number>();
    chosen.forEach(({ a, b }) => {
        ends.add(a).add(b);
        joinRoots(roots, a, b);
    });
    return mergedGroups(checked, draft, groupsOf(roots, ends), COLLAPSE);
};

export const subdDeleteFaces = (cage: unknown, faces: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const removed = new Set(checkedFaceList(faces, checked, "faces"));
    const keep = (_: unknown, face: number): boolean => !removed.has(face);
    return finishedCage({ ...draft, faces: draft.faces.filter(keep), faceIds: draft.faceIds.filter(keep) }, DELETE);
};
