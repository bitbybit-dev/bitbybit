import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { unitOf } from "../geometry/frame-axes";
import { checkedNumber, checkedUnitDirection } from "../geometry/input-checks";
import { miterOffset } from "../geometry/paths";
import { add3, cross3, scale3, subtract3 } from "../geometry/vectors";
import { draftOfCage, finishedCage, withTagged } from "./draft";
import { checkedEdgeList, checkedOptionalTag } from "./guards";
import { derivedId, idAllocator } from "./ids";
import { faceNormalOf } from "./regions";
import { EDGE_FACE_MARK, EXTRUDED_POINT_MARK } from "./subd.constants";
import { isBoundaryEdge } from "./topology";
import type { CheckedCage, EditRequest, OrientedEdge, PointLineage, SideSlot, SubdCage } from "./subd-types";

type Vector3 = Inputs.Base.Vector3;

const EXTRUDE_EDGES: EditRequest = { request: "Extruding `edges`", property: "edges" };

const borderSlot = (checked: CheckedCage, edge: OrientedEdge, at: number): SideSlot => {
    const topology = checked.level.topology;
    if (!isBoundaryEdge(topology, edge.edge)) {
        throw new InputError(`\`edges[${at}]\` lies between two faces; only an edge on an open boundary is extruded.`, "edges");
    }
    const face = topology.edgeFaces[edge.edge * 2]!;
    const first = topology.faceStart[face]!;
    let slot = 0;
    while (topology.sideEdges[first + slot] !== edge.edge) {
        slot++;
    }
    return { face, slot };
};

export const subdExtrudeEdges = (cage: unknown, edges: unknown, distance: unknown, direction: unknown, tag: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const chosen = checkedEdgeList(edges, checked, "edges");
    const along = checkedNumber(distance, "distance");
    const unit = direction === undefined ? undefined : checkedUnitDirection(direction, "direction");
    const named = checkedOptionalTag(tag, "tag");
    const slots = chosen.map((edge, at) => borderSlot(checked, edge, at));
    const runs = slots.map(({ face, slot }) => {
        const corners = draft.faces[face]!;
        return [corners[slot]!, corners[(slot + 1) % corners.length]!] as const;
    });
    const outward = new Map<number, Vector3[]>();
    runs.forEach(([from, to], at) => {
        const out = unitOf(cross3(subtract3(draft.points[to]!, draft.points[from]!), faceNormalOf(checked.positions, checked.level.topology, slots[at]!.face)));
        [from, to].forEach((point) => outward.set(point, out === undefined ? outward.get(point) ?? [] : [...(outward.get(point) ?? []), out]));
    });
    const points = [...draft.points];
    const pointIds = [...draft.pointIds];
    const nextPointId = idAllocator(pointIds);
    const pointOrigins = new Map<string, PointLineage>();
    const copyOf = new Map<number, number>();
    outward.forEach((sides, point) => {
        const offset = unit === undefined ? miterOffset(sides, along) : scale3(unit, along);
        if (offset === undefined) {
            throw new InputError(`\`direction\` is left out, and the edges at "${checked.pointIds[point]!}" have no length to find an outward direction from; give a direction.`, "direction");
        }
        copyOf.set(point, points.length);
        points.push(add3(draft.points[point]!, offset));
        const id = nextPointId(derivedId(checked.pointIds[point]!, EXTRUDED_POINT_MARK));
        pointIds.push(id);
        pointOrigins.set(id, { kind: "point", point });
    });
    const nextFaceId = idAllocator(draft.faceIds);
    const made = runs.map(([from, to]) => [to, from, copyOf.get(from)!, copyOf.get(to)!]);
    const ids = slots.map(({ face, slot }) => nextFaceId(derivedId(draft.faceIds[face]!, `${EDGE_FACE_MARK}${slot}`)));
    return finishedCage({
        ...draft,
        points,
        pointIds,
        faces: [...draft.faces, ...made],
        faceIds: [...draft.faceIds, ...ids],
        pointOrigins,
        faceOrigins: new Map(ids.map((id, at) => [id, slots[at]!.face])),
        tags: withTagged(draft.tags, named, ids),
    }, EXTRUDE_EDGES);
};
