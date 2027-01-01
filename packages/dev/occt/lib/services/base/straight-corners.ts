import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type { EdgeEnds, EdgeSample, PathTurn, StraightCorner, WireCorner } from "./straight-corners-types";
import type { PathCorners, PathStart } from "./swept-pipes-types";
import { released } from "./release";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { distance3, dot3, length3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";

type Point3 = Inputs.Base.Point3;
type Vector3 = Inputs.Base.Vector3;

const STRAIGHT_TOLERANCE = 1e-9;
const SAME_POINT_TOLERANCE = 1e-7;
const LEAST_CORNER_ANGLE = 0.01;
const MOST_SLIGHT_TURN = 0.09;
const MOST_UNFELT_TURN = 0.02;

export function sampleEdge(occ: BitbybitOcctModule, edge: TopoDS_Edge, param: number, sign: number): EdgeSample {
    const evaluated = occ.EvaluateEdgeCurve(edge, param);
    const point = evaluated.Point;
    const tangent = evaluated.Tangent;
    const sample: EdgeSample = {
        point: [point.X(), point.Y(), point.Z()] as Point3,
        direction: [tangent.X() * sign, tangent.Y() * sign, tangent.Z() * sign] as Vector3,
    };
    point.delete();
    tangent.delete();
    evaluated.delete();
    return sample;
}

function endsOf(occ: BitbybitOcctModule, edge: TopoDS_Edge): EdgeEnds {
    const { First, Last } = occ.BRep_Tool_GetEdgeParameters(edge);
    const reversed = edge.Orientation() === occ.TopAbs_Orientation.REVERSED;
    const sign = reversed ? -1 : 1;
    const first = sampleEdge(occ, edge, First, sign);
    const last = sampleEdge(occ, edge, Last, sign);
    return reversed
        ? { start: last.point, startDirection: last.direction, end: first.point, endDirection: first.direction }
        : { start: first.point, startDirection: first.direction, end: last.point, endDirection: last.direction };
}

function shareTurned(incoming: Vector3, outgoing: Vector3): number {
    const length = length3(incoming) * length3(outgoing);
    return length === 0 ? 1 : 1 - dot3(incoming, outgoing) / length;
}

function cornersOf(occ: BitbybitOcctModule, wire: TopoDS_Wire): WireCorner[] {
    const edges = occ.EdgesAlongWire(wire);
    const ends = released(edges, () => edges.map(edge => endsOf(occ, edge)));
    const corners = wire.Closed() ? ends : ends.slice(0, -1);
    return corners.map((into, index) => {
        const out = ends[(index + 1) % ends.length]!;
        const room = Math.min(distance3(into.start, into.end), distance3(out.start, out.end));
        return { index, point: into.end, turned: shareTurned(into.endDirection, out.startDirection), room };
    });
}

export function startOfPath(occ: BitbybitOcctModule, path: TopoDS_Wire): PathStart {
    const edges = occ.EdgesAlongWire(path);
    const { start, startDirection } = released(edges, () => endsOf(occ, edges[0]!));
    return { point: start, direction: startDirection };
}

export function straightCorners(occ: BitbybitOcctModule, wire: TopoDS_Wire): StraightCorner[] {
    return cornersOf(occ, wire).filter(({ turned }) => turned < STRAIGHT_TOLERANCE).map(({ index, point }) => ({ index, point }));
}

export function turnsAlong(occ: BitbybitOcctModule, wire: TopoDS_Wire): PathTurn[] {
    return cornersOf(occ, wire).map(({ turned, room }) => ({ turn: Math.acos(clamped(1 - turned, -1, 1)), room }));
}

function sumOf(turns: readonly number[]): number {
    return turns.reduce((sum, turn) => sum + turn, 0);
}

export function hasCorners(occ: BitbybitOcctModule, wire: TopoDS_Wire): boolean {
    return turnsAlong(occ, wire).some(({ turn }) => turn > LEAST_CORNER_ANGLE);
}

export function cornersOfPath(occ: BitbybitOcctModule, path: TopoDS_Wire): PathCorners {
    const turns = turnsAlong(occ, path).map(({ turn }) => turn);
    const kinks = turns.filter(turn => turn <= LEAST_CORNER_ANGLE);
    const hasUnfeltKinks = sumOf(kinks) <= MOST_UNFELT_TURN;
    const hasCorner = kinks.length < turns.length;
    return { isSmooth: !hasCorner && hasUnfeltKinks, isSlight: sumOf(turns) <= MOST_SLIGHT_TURN, canMitre: hasCorner && hasUnfeltKinks };
}

export function isStraightCorner(straight: readonly StraightCorner[], point: Point3): boolean {
    return straight.some(({ point: each }) => length3(subtract3(each, point)) < SAME_POINT_TOLERANCE);
}

export function withoutStraightCorners(radii: readonly number[], straight: readonly StraightCorner[]): number[] {
    const skipped = new Set(straight.map(corner => corner.index));
    return radii.map((radius, corner) => skipped.has(corner) ? 0 : radius);
}
