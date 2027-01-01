import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";
import type { FlatProfile } from "./flat-profile-types";
import type { NearestOnEdge } from "./profile-along-path-types";
import { released } from "./release";
import { sampleEdge } from "./straight-corners";
import { dot3, length3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";

const SAME_DISTANCE_TOLERANCE = 1e-7;
const IN_PLANE_TOLERANCE = 1e-6;
const FORWARD = 1;

function nearestOn(occ: BitbybitOcctModule, edge: TopoDS_Edge, point: Base.Point3): NearestOnEdge {
    const { distance, parameter } = occ.ClosestPointsOnCurve(edge, point)[0]!;
    return { distance, direction: sampleEdge(occ, edge, parameter, FORWARD).direction };
}

export function liesAlongPath(occ: BitbybitOcctModule, path: TopoDS_Wire, { origin, normal }: FlatProfile): boolean {
    const edges = occ.EdgesAlongWire(path);
    const nearest = released(edges, () => edges.map(edge => nearestOn(occ, edge, origin)));
    const reach = Math.min(...nearest.map(({ distance }) => distance)) + SAME_DISTANCE_TOLERANCE;
    return nearest.filter(({ distance }) => distance <= reach).every(({ direction }) => Math.abs(dot3(direction, normal)) <= IN_PLANE_TOLERANCE * length3(direction));
}
