import { InputError } from "../../../kernel-calls";
import { isTriple } from "../geometry/frame-axes";
import { counted } from "../text/wording";
import { checkedCage, copiedCage } from "./cage";
import { carriedUvs } from "./carried-uvs";
import { indexOfIds, tagIdsOf } from "./ids";
import { LEAST_FACE_CORNERS, MAX_CAGE_POINTS, NO_EDGE } from "./subd.constants";
import { edgeBetween, faceLoopsOf, fanCount, topologyOf } from "./topology";
import type { CageDraft, CheckedCage, EditRequest, SubdCage, SubdCrease, SubdTopology } from "./subd-types";

const NOT_KEPT = -1;

export const draftOfCage = (cage: unknown): [CheckedCage, CageDraft] => {
    const checked = checkedCage(cage, "cage.");
    const copy = copiedCage(cage as SubdCage, checked);
    return [checked, {
        points: copy.points,
        faces: copy.faces,
        pointIds: copy.pointIds!,
        faceIds: copy.faceIds!,
        creases: copy.creases ?? [],
        corners: copy.corners ?? [],
        tags: copy.tags,
        symmetry: copy.symmetry,
        pointOrigins: new Map(),
        faceOrigins: new Map(),
        uvs: checked.uvs === undefined || copy.uvs === undefined ? undefined : { checked, source: checked.uvs, given: copy.uvs },
    }];
};

export const refusal = (request: EditRequest, issue: string): InputError => new InputError(`${request.request} would ${issue}.`, request.property);

export const withTagged = (tags: Record<string, string[]> | undefined, tag: string | undefined, faceIds: readonly string[]): Record<string, string[]> | undefined => {
    if (tag === undefined || faceIds.length === 0) {
        return tags;
    }
    return { ...tags, [tag]: [...(tagIdsOf(tags, tag) ?? []), ...faceIds] };
};

export const tagLike = (tags: Record<string, string[]> | undefined, model: string, face: string): void => {
    Object.values(tags ?? {}).forEach((ids) => {
        if (ids.includes(model) && !ids.includes(face)) {
            ids.push(face);
        }
    });
};

const withoutLoosePoints = (draft: CageDraft): CageDraft => {
    const renumbered = new Int32Array(draft.points.length).fill(NOT_KEPT);
    draft.faces.forEach((face) => face.forEach((point) => {
        renumbered[point] = 0;
    }));
    if (!renumbered.includes(NOT_KEPT)) {
        return draft;
    }
    const kept = draft.points.flatMap((_, point) => (renumbered[point] === NOT_KEPT ? [] : [point]));
    kept.forEach((point, at) => {
        renumbered[point] = at;
    });
    return {
        ...draft,
        points: kept.map((point) => draft.points[point]!),
        pointIds: kept.map((point) => draft.pointIds[point]!),
        faces: draft.faces.map((face) => face.map((point) => renumbered[point]!)),
    };
};

const sizeIssue = (draft: CageDraft): string | undefined => {
    if (draft.faces.length === 0) {
        return "leave no face; a cage keeps at least one";
    }
    if (draft.points.length > MAX_CAGE_POINTS) {
        return `make ${counted(draft.points.length, "point")}; a cage holds at most ${MAX_CAGE_POINTS}`;
    }
    const misplaced = draft.points.findIndex((point) => !isTriple(point));
    return misplaced < 0 ? undefined : `place "${draft.pointIds[misplaced]!}" where it is not three finite numbers`;
};

const cornerIssue = (draft: CageDraft): string | undefined => {
    for (let face = 0; face < draft.faces.length; face++) {
        const corners = draft.faces[face]!;
        if (corners.length < LEAST_FACE_CORNERS) {
            return `leave face "${draft.faceIds[face]!}" with ${counted(corners.length, "point")}; a face needs at least ${LEAST_FACE_CORNERS}`;
        }
        if (new Set(corners).size !== corners.length) {
            const twice = corners.find((corner, at) => corners.indexOf(corner) !== at)!;
            return `make face "${draft.faceIds[face]!}" visit "${draft.pointIds[twice]!}" twice; a face visits each of its points once`;
        }
    }
    return undefined;
};

const edgeIssue = (draft: CageDraft): string | undefined => {
    const count = draft.points.length;
    const runs = new Map<number, number>();
    for (let face = 0; face < draft.faces.length; face++) {
        const corners = draft.faces[face]!;
        for (let slot = 0; slot < corners.length; slot++) {
            const a = corners[slot]!;
            const b = corners[(slot + 1) % corners.length]!;
            const earlier = runs.get(a * count + b);
            if (earlier !== undefined) {
                return `make faces "${draft.faceIds[earlier]!}" and "${draft.faceIds[face]!}" run the same way from "${draft.pointIds[a]!}" to "${draft.pointIds[b]!}"; faces that share an edge run along it in opposite directions, so an edge joins at most two`;
            }
            runs.set(a * count + b, face);
        }
    }
    return undefined;
};

const fanIssue = (draft: CageDraft, topology: SubdTopology): string | undefined => {
    for (let point = 0; point < topology.pointCount; point++) {
        const fans = fanCount(topology, point);
        if (fans > 1) {
            return `leave the faces around "${draft.pointIds[point]!}" in ${fans} separate fans that meet only at that point; the cage must be one surface around each of its points`;
        }
    }
    return undefined;
};

const carriedCreases = (creases: readonly SubdCrease[], topology: SubdTopology, pointIndex: ReadonlyMap<string, number>): SubdCrease[] => {
    const creased = new Set<number>();
    return creases.filter((crease) => {
        const a = pointIndex.get(crease.a);
        const b = pointIndex.get(crease.b);
        const edge = a === undefined || b === undefined ? NO_EDGE : edgeBetween(topology, a, b);
        if (edge === NO_EDGE || creased.has(edge)) {
            return false;
        }
        creased.add(edge);
        return true;
    });
};

const presentOnce = (ids: readonly string[], index: ReadonlyMap<string, number>): string[] => [...new Set(ids)].filter((id) => index.has(id));

const cageOfDraft = (draft: CageDraft, topology: SubdTopology, pointIndex: ReadonlyMap<string, number>, faceIndex: ReadonlyMap<string, number>): SubdCage => {
    const cage: SubdCage = { points: draft.points, faces: draft.faces, pointIds: draft.pointIds, faceIds: draft.faceIds };
    const creases = carriedCreases(draft.creases, topology, pointIndex);
    const corners = presentOnce(draft.corners, pointIndex);
    if (creases.length > 0) {
        cage.creases = creases;
    }
    if (corners.length > 0) {
        cage.corners = corners;
    }
    if (draft.tags !== undefined) {
        cage.tags = Object.fromEntries(Object.entries(draft.tags).map(([tag, ids]) => [tag, presentOnce(ids, faceIndex)]));
    }
    if (draft.symmetry !== undefined) {
        cage.symmetry = draft.symmetry;
    }
    const uvs = carriedUvs(draft);
    if (uvs !== undefined) {
        cage.uvs = uvs;
    }
    return cage;
};

export const finishedOnSameFaces = (checked: CheckedCage, draft: CageDraft, request: EditRequest): SubdCage => {
    const issue = sizeIssue(draft);
    if (issue !== undefined) {
        throw refusal(request, issue);
    }
    return cageOfDraft(draft, checked.level.topology, checked.pointIndex, checked.faceIndex);
};

export const finishedCage = (draft: CageDraft, request: EditRequest): SubdCage => {
    const compact = withoutLoosePoints(draft);
    const issue = sizeIssue(compact) ?? cornerIssue(compact) ?? edgeIssue(compact);
    if (issue !== undefined) {
        throw refusal(request, issue);
    }
    const topology = topologyOf(compact.points.length, faceLoopsOf(compact.faces));
    const fans = fanIssue(compact, topology);
    if (fans !== undefined) {
        throw refusal(request, fans);
    }
    return cageOfDraft(compact, topology, indexOfIds(compact.pointIds), indexOfIds(compact.faceIds));
};
