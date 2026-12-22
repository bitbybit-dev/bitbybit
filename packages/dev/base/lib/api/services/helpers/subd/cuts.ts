import { InputError } from "../../../kernel-calls";
import { between3 } from "../geometry/vectors";
import { checkedWithin } from "../geometry/input-checks";
import { draftOfCage, finishedCage, tagLike } from "./draft";
import { checkedEdgeList, checkedPointId, creaseEdge } from "./guards";
import { derivedId, edgePointId, idAllocator } from "./ids";
import { SPLIT_FACE_MARK } from "./subd.constants";
import { edgeBetween } from "./topology";
import type { CageDraft, CheckedCage, EdgePoints, EditRequest, OrientedEdge, PointLineage, SubdCage, SubdCrease } from "./subd-types";

const SPLIT_EDGES: EditRequest = { request: "Splitting `edges`", property: "edges" };
const CONNECT: EditRequest = { request: "Connecting `ids`", property: "ids" };

export const edgePointsOf = (checked: CheckedCage, draft: CageDraft, edges: readonly OrientedEdge[], share: number): EdgePoints => {
    const points = [...draft.points];
    const pointIds = [...draft.pointIds];
    const nextPointId = idAllocator(pointIds);
    const pointOrigins = new Map<string, PointLineage>();
    const middles = new Map<number, number>();
    const splitIds = new Map<number, string>();
    edges.forEach((edge) => {
        middles.set(edge.edge, points.length);
        points.push(between3(draft.points[edge.a]!, draft.points[edge.b]!, share));
        const id = nextPointId(edgePointId(checked.pointIds[edge.a]!, checked.pointIds[edge.b]!));
        pointIds.push(id);
        pointOrigins.set(id, { kind: "edge", a: edge.a, b: edge.b });
        splitIds.set(edge.edge, id);
    });
    return { points, pointIds, pointOrigins, middles, splitIds };
};

export const withInserted = (corners: readonly number[], inserts: ReadonlyMap<number, number>, edgeOf: (a: number, b: number) => number): number[] => corners.flatMap((corner, slot) => {
    const middle = inserts.get(edgeOf(corner, corners[(slot + 1) % corners.length]!));
    return middle === undefined ? [corner] : [corner, middle];
});

export const splitCreases = (checked: CheckedCage, creases: readonly SubdCrease[], splits: ReadonlyMap<number, string>): SubdCrease[] => creases.flatMap((crease) => {
    const middle = splits.get(creaseEdge(checked, crease));
    return middle === undefined ? [crease] : [{ a: crease.a, b: middle, sharpness: crease.sharpness }, { a: middle, b: crease.b, sharpness: crease.sharpness }];
});

export const subdSplitEdges = (cage: unknown, edges: unknown, ratio: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const chosen = checkedEdgeList(edges, checked, "edges");
    const share = checkedWithin(ratio, "ratio", { above: 0, below: 1 });
    const { points, pointIds, pointOrigins, middles, splitIds } = edgePointsOf(checked, draft, chosen, share);
    const edgeOf = (a: number, b: number): number => edgeBetween(checked.level.topology, a, b);
    return finishedCage({
        ...draft,
        points,
        pointIds,
        pointOrigins,
        faces: draft.faces.map((corners) => withInserted(corners, middles, edgeOf)),
        creases: splitCreases(checked, draft.creases, splitIds),
    }, SPLIT_EDGES);
};

const placesIn = (corners: readonly number[], from: number, to: number): [number, number] | undefined => {
    const start = corners.indexOf(from);
    const end = corners.indexOf(to);
    return start < 0 || end < 0 ? undefined : [start, end];
};

const areNeighbours = (corners: readonly number[], [start, end]: readonly [number, number]): boolean => {
    const apart = Math.abs(start - end);
    return apart === 1 || apart === corners.length - 1;
};

const runBetween = (corners: readonly number[], from: number, to: number): number[] => {
    const length = ((to - from + corners.length) % corners.length) + 1;
    return Array.from({ length }, (_, step) => corners[(from + step) % corners.length]!);
};

const pathOf = (ids: unknown, checked: CheckedCage): number[] => {
    if (!Array.isArray(ids) || ids.length < 2) {
        throw new InputError("`ids` is not a list of at least two point ids.", "ids");
    }
    return ids.map((id: unknown, at) => checkedPointId(id, checked, `ids[${at}]`, "ids"));
};

export const subdConnectPoints = (cage: unknown, ids: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const path = pathOf(ids, checked);
    const faces = draft.faces.map((corners) => [...corners]);
    const faceIds = [...draft.faceIds];
    const nextFaceId = idAllocator(faceIds);
    const faceOrigins = new Map<string, number>();
    for (let step = 1; step < path.length; step++) {
        const from = path[step - 1]!;
        const to = path[step]!;
        if (from === to) {
            throw new InputError(`\`ids[${step}]\` names "${checked.pointIds[to]!}" again, right after itself; each step of a cut joins two points.`, "ids");
        }
        const across = (corners: readonly number[], apart: boolean): boolean => {
            const places = placesIn(corners, from, to);
            return places !== undefined && areNeighbours(corners, places) !== apart;
        };
        const face = faces.findIndex((corners) => across(corners, true));
        if (face < 0) {
            if (faces.some((corners) => across(corners, false))) {
                continue;
            }
            throw new InputError(`\`ids[${step - 1}]\` and \`ids[${step}]\`, "${checked.pointIds[from]!}" and "${checked.pointIds[to]!}", share no face; each step of a cut runs across one face.`, "ids");
        }
        const corners = faces[face]!;
        const [start, end] = placesIn(corners, from, to)!;
        const id = nextFaceId(derivedId(faceIds[face]!, SPLIT_FACE_MARK));
        faces[face] = runBetween(corners, start, end);
        faces.push(runBetween(corners, end, start));
        faceIds.push(id);
        faceOrigins.set(id, faceOrigins.get(faceIds[face]!) ?? face);
        tagLike(draft.tags, faceIds[face]!, id);
    }
    return finishedCage({ ...draft, faces, faceIds, faceOrigins }, CONNECT);
};
