import { InputError } from "../../../kernel-calls";
import { draftOfCage, finishedCage, refusal, tagLike } from "./draft";
import { checkedEdgeList } from "./guards";
import { groupsOf, joinRoots, separateRoots } from "./joined-groups";
import { LEAST_FACE_CORNERS, NO_NEXT_POINT, PASSING_POINT_FACES } from "./subd.constants";
import { boundaryLoopAt, edgeBetween, edgeCountOf, faceCountOf, isBoundaryEdge } from "./topology";
import type { CageDraft, CheckedCage, EditRequest, SubdCage, SubdCrease } from "./subd-types";

const DISSOLVE: EditRequest = { request: "Dissolving `edges`", property: "edges" };
const joinedOutline = (checked: CheckedCage, group: readonly number[], dissolved: Uint8Array, next: Int32Array): number[] => {
    const topology = checked.level.topology;
    const starts: number[] = [];
    group.forEach((face) => {
        const first = topology.faceStart[face]!;
        const count = topology.faceStart[face + 1]! - first;
        for (let corner = 0; corner < count; corner++) {
            if (dissolved[topology.sideEdges[first + corner]!] === 1) {
                continue;
            }
            const from = topology.faceCorners[first + corner]!;
            if (next[from] !== NO_NEXT_POINT) {
                throw refusal(DISSOLVE, `join the faces around "${checked.faceIds[group[0]!]!}" into one that passes "${checked.pointIds[from]!}" twice; dissolve the edges that meet there too, or fewer`);
            }
            next[from] = topology.faceCorners[first + ((corner + 1) % count)]!;
            starts.push(from);
        }
    });
    if (starts.length === 0) {
        throw refusal(DISSOLVE, `join the faces around "${checked.faceIds[group[0]!]!}" into one with no edge around it`);
    }
    const outline = boundaryLoopAt(next, starts[0]!);
    starts.forEach((point) => {
        next[point] = NO_NEXT_POINT;
    });
    if (outline.length !== starts.length) {
        throw refusal(DISSOLVE, `join the faces around "${checked.faceIds[group[0]!]!}" into one with a hole in it; a face has one outline`);
    }
    return outline;
};

const passingPoints = (faces: readonly (readonly number[])[], candidates: ReadonlySet<number>): Set<number> => {
    const facesAt = new Map<number, number>();
    const neighbours = new Map<number, Set<number>>();
    const narrow = new Set<number>();
    faces.forEach((corners) => corners.forEach((point, at) => {
        if (!candidates.has(point)) {
            return;
        }
        facesAt.set(point, (facesAt.get(point) ?? 0) + 1);
        const around = neighbours.get(point) ?? new Set<number>();
        around.add(corners[(at + 1) % corners.length]!).add(corners[(at + corners.length - 1) % corners.length]!);
        neighbours.set(point, around);
        if (corners.length <= LEAST_FACE_CORNERS) {
            narrow.add(point);
        }
    }));
    return new Set([...facesAt].filter(([point, count]) => count === PASSING_POINT_FACES && neighbours.get(point)!.size === PASSING_POINT_FACES && !narrow.has(point)).map(([point]) => point));
};

const bridgedCreases = (checked: CheckedCage, draft: CageDraft, faces: readonly (readonly number[])[], removed: ReadonlySet<number>): SubdCrease[] => {
    const keyOf = (a: number, b: number): number => edgeBetween(checked.level.topology, a, b);
    const sharpness = new Map(draft.creases.map((crease) => [keyOf(checked.pointIndex.get(crease.a)!, checked.pointIndex.get(crease.b)!), crease.sharpness]));
    const bridged: SubdCrease[] = [];
    faces.forEach((corners) => corners.forEach((point, at) => {
        const after = (at + 1) % corners.length;
        if (removed.has(point) || !removed.has(corners[after]!)) {
            return;
        }
        let least = Number.POSITIVE_INFINITY;
        let step = at;
        do {
            const reach = (step + 1) % corners.length;
            least = Math.min(least, sharpness.get(keyOf(corners[step]!, corners[reach]!)) ?? Number.NaN);
            step = reach;
        } while (removed.has(corners[step]!));
        if (!Number.isNaN(least)) {
            bridged.push({ a: checked.pointIds[point]!, b: checked.pointIds[corners[step]!]!, sharpness: least });
        }
    }));
    return bridged;
};

export const subdDissolveEdges = (cage: unknown, edges: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const topology = checked.level.topology;
    const chosen = checkedEdgeList(edges, checked, "edges");
    const dissolved = new Uint8Array(edgeCountOf(topology));
    const roots = separateRoots(faceCountOf(topology));
    chosen.forEach(({ edge }, at) => {
        if (isBoundaryEdge(topology, edge)) {
            throw new InputError(`\`edges[${at}]\` lies on an open boundary, with one face beside it; dissolving an edge joins the two faces beside it.`, "edges");
        }
        dissolved[edge] = 1;
        joinRoots(roots, topology.edgeFaces[edge * 2]!, topology.edgeFaces[edge * 2 + 1]!);
    });
    const groups = groupsOf(roots, draft.faces.keys());
    const next = new Int32Array(topology.pointCount).fill(NO_NEXT_POINT);
    const joined = groups.map((group) => (group.length === 1 ? draft.faces[group[0]!]! : joinedOutline(checked, group, dissolved, next)));
    groups.forEach((group) => group.slice(1).forEach((face) => {
        tagLike(draft.tags, draft.faceIds[face]!, draft.faceIds[group[0]!]!);
    }));
    const removed = passingPoints(joined, new Set(chosen.flatMap(({ a, b }) => [a, b])));
    return finishedCage({
        ...draft,
        faces: joined.map((corners) => corners.filter((point) => !removed.has(point))),
        faceIds: groups.map((group) => draft.faceIds[group[0]!]!),
        creases: [...draft.creases, ...bridgedCreases(checked, draft, joined, removed)],
    }, DISSOLVE);
};
