import { InputError } from "../../../kernel-calls";
import { draftOfCage, finishedCage, tagLike } from "./draft";
import { checkedWithin } from "../geometry/input-checks";
import { checkedEdge } from "./guards";
import { edgePointsOf, splitCreases, withInserted } from "./cuts";
import { derivedId, idAllocator } from "./ids";
import { otherFaceOf } from "./regions";
import { BOUNDARY_REGULAR_VALENCE, INSIDE_REGULAR_VALENCE, LOOP_FACE_MARK, NO_FACE, QUAD_CORNERS } from "./subd.constants";
import { edgeBetween, isBoundaryEdge, isBoundaryPoint, otherEnd, valenceOf } from "./topology";
import type { EdgeWalk, EditRequest, OrientedEdge, SubdCage, SubdTopology } from "./subd-types";

const INSERT_LOOP: EditRequest = { request: "Inserting a loop across `edge`", property: "edge" };

const reversedEdge = (edge: OrientedEdge): OrientedEdge => ({ a: edge.b, b: edge.a, edge: edge.edge });

const oriented = (topology: SubdTopology, edge: number, from: number): OrientedEdge => ({ a: from, b: otherEnd(topology, edge, from), edge });

const opposite = (topology: SubdTopology, face: number, across: OrientedEdge): OrientedEdge | undefined => {
    const first = topology.faceStart[face]!;
    if (topology.faceStart[face + 1]! - first !== QUAD_CORNERS) {
        return undefined;
    }
    const cornerAt = (corner: number): number => topology.faceCorners[first + (corner % QUAD_CORNERS)]!;
    for (let corner = 0; corner < QUAD_CORNERS; corner++) {
        const slot = first + ((corner + 2) % QUAD_CORNERS);
        if (cornerAt(corner) === across.a && cornerAt(corner + 1) === across.b) {
            return { a: cornerAt(corner + QUAD_CORNERS - 1), b: cornerAt(corner + 2), edge: topology.sideEdges[slot]! };
        }
        if (cornerAt(corner) === across.b && cornerAt(corner + 1) === across.a) {
            return { a: cornerAt(corner + 2), b: cornerAt(corner + QUAD_CORNERS - 1), edge: topology.sideEdges[slot]! };
        }
    }
    return undefined;
};

const ringStep = (topology: SubdTopology, start: OrientedEdge, face: number, seenFaces: Set<number>, seenEdges: Set<number>): EdgeWalk => {
    const edges: OrientedEdge[] = [];
    const faces: number[] = [];
    let current = start;
    let next = face;
    while (next !== NO_FACE) {
        if (seenFaces.has(next)) {
            return { edges, faces, closed: false, revisits: true };
        }
        const across = opposite(topology, next, current);
        if (across === undefined) {
            break;
        }
        seenFaces.add(next);
        if (across.edge === start.edge) {
            return { edges, faces: [...faces, next], closed: true, revisits: false };
        }
        if (seenEdges.has(across.edge)) {
            return { edges, faces, closed: false, revisits: true };
        }
        seenEdges.add(across.edge);
        faces.push(next);
        edges.push(across);
        current = across;
        next = otherFaceOf(topology, across.edge, next);
    }
    return { edges, faces, closed: false, revisits: false };
};

export const ringWalk = (topology: SubdTopology, start: OrientedEdge): EdgeWalk => {
    const seenFaces = new Set<number>();
    const seenEdges = new Set<number>([start.edge]);
    const forward = ringStep(topology, start, topology.edgeFaces[start.edge * 2]!, seenFaces, seenEdges);
    if (forward.closed) {
        return { edges: [start, ...forward.edges], faces: forward.faces, closed: true, revisits: false };
    }
    const backward = ringStep(topology, start, topology.edgeFaces[start.edge * 2 + 1]!, seenFaces, seenEdges);
    return {
        edges: [...backward.edges.reverse(), start, ...forward.edges],
        faces: [...backward.faces.reverse(), ...forward.faces],
        closed: false,
        revisits: forward.revisits || backward.revisits,
    };
};

const facesOfEdge = (topology: SubdTopology, edge: number): [number, number] => [topology.edgeFaces[edge * 2]!, topology.edgeFaces[edge * 2 + 1]!];

const loopNext = (topology: SubdTopology, arriving: OrientedEdge): OrientedEdge | undefined => {
    const point = arriving.b;
    const valence = valenceOf(topology, point);
    const from = topology.pointEdgeStart[point]!;
    const to = topology.pointEdgeStart[point + 1]!;
    if (!isBoundaryPoint(topology, point) && valence === INSIDE_REGULAR_VALENCE) {
        const beside = facesOfEdge(topology, arriving.edge);
        for (let at = from; at < to; at++) {
            const edge = topology.pointEdges[at]!;
            const [first, second] = facesOfEdge(topology, edge);
            if (!beside.includes(first) && !beside.includes(second)) {
                return oriented(topology, edge, point);
            }
        }
        return undefined;
    }
    if (isBoundaryEdge(topology, arriving.edge) && valence === BOUNDARY_REGULAR_VALENCE) {
        for (let at = from; at < to; at++) {
            const edge = topology.pointEdges[at]!;
            if (edge !== arriving.edge && isBoundaryEdge(topology, edge)) {
                return oriented(topology, edge, point);
            }
        }
    }
    return undefined;
};

const loopStep = (topology: SubdTopology, start: OrientedEdge, seenPoints: Set<number>): EdgeWalk => {
    const edges: OrientedEdge[] = [];
    let current = start;
    for (let next = loopNext(topology, current); next !== undefined; next = loopNext(topology, current)) {
        if (next.b === start.a) {
            return { edges: [...edges, next], faces: [], closed: true, revisits: false };
        }
        if (seenPoints.has(next.b)) {
            return { edges, faces: [], closed: false, revisits: true };
        }
        seenPoints.add(next.b);
        edges.push(next);
        current = next;
    }
    return { edges, faces: [], closed: false, revisits: false };
};

export const loopWalk = (topology: SubdTopology, start: OrientedEdge): EdgeWalk => {
    const seenPoints = new Set<number>([start.a, start.b]);
    const forward = loopStep(topology, start, seenPoints);
    if (forward.closed) {
        return { edges: [start, ...forward.edges], faces: [], closed: true, revisits: false };
    }
    const backward = loopStep(topology, reversedEdge(start), seenPoints);
    return { edges: [...backward.edges.reverse().map(reversedEdge), start, ...forward.edges], faces: [], closed: false, revisits: forward.revisits || backward.revisits };
};

const splitQuad = (corners: readonly number[], before: OrientedEdge, middles: readonly [number, number]): [number[], number[]] => {
    const at = corners.findIndex((corner, slot) => (corner === before.a && corners[(slot + 1) % QUAD_CORNERS] === before.b) || (corner === before.b && corners[(slot + 1) % QUAD_CORNERS] === before.a));
    const x = corners[at]!;
    const y = corners[(at + 1) % QUAD_CORNERS]!;
    const c = corners[(at + 2) % QUAD_CORNERS]!;
    const d = corners[(at + QUAD_CORNERS - 1) % QUAD_CORNERS]!;
    const [first, second] = middles;
    const xSide = [x, first, second, d];
    const ySide = [first, y, c, second];
    return x === before.a ? [xSide, ySide] : [ySide, xSide];
};

export const subdInsertEdgeLoop = (cage: unknown, edge: unknown, ratio: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const start = checkedEdge(edge, checked, "edge", "edge");
    const share = checkedWithin(ratio, "ratio", { above: 0, below: 1 });
    const topology = checked.level.topology;
    const walk = ringWalk(topology, start);
    if (walk.faces.length === 0) {
        throw new InputError("`edge` has no four-sided face beside it; a loop runs across four-sided faces.", "edge");
    }
    if (walk.revisits) {
        throw new InputError("`edge` starts a ring of four-sided faces that comes back across itself; a loop crosses each face once.", "edge");
    }
    const { points, pointIds, middles, splitIds } = edgePointsOf(checked, draft, walk.edges, share);
    const count = walk.edges.length;
    const halves = new Map<number, [number[], number[]]>();
    walk.faces.forEach((face, at) => {
        const before = walk.edges[at]!;
        const after = walk.edges[(at + 1) % count]!;
        halves.set(face, splitQuad(draft.faces[face]!, before, [middles.get(before.edge)!, middles.get(after.edge)!]));
    });
    const edgeOf = (a: number, b: number): number => edgeBetween(topology, a, b);
    const faces: number[][] = [];
    const faceIds: string[] = [];
    const extra: [number[], string][] = [];
    const nextFaceId = idAllocator(draft.faceIds);
    draft.faces.forEach((corners, face) => {
        const split = halves.get(face);
        faceIds.push(draft.faceIds[face]!);
        if (split === undefined) {
            faces.push(withInserted(corners, middles, edgeOf));
            return;
        }
        faces.push(split[0]);
        const id = nextFaceId(derivedId(draft.faceIds[face]!, LOOP_FACE_MARK));
        extra.push([split[1], id]);
        tagLike(draft.tags, draft.faceIds[face]!, id);
    });
    const edgeOfIds = (a: string, b: string): number => edgeOf(checked.pointIndex.get(a)!, checked.pointIndex.get(b)!);
    return finishedCage({
        ...draft,
        points,
        pointIds,
        faces: [...faces, ...extra.map(([corners]) => corners)],
        faceIds: [...faceIds, ...extra.map(([, id]) => id)],
        creases: splitCreases(draft.creases, splitIds, edgeOfIds),
    }, INSERT_LOOP);
};
