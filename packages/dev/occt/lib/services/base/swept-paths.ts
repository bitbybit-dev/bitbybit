import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type { KernelHistory } from "./history";
import { kernelObjects, released } from "./release";
import type { KernelObjects } from "./release-types";
import { SameShapes } from "./same-shapes";
import type { WireInPieces } from "./swept-paths-types";
import type { PipeResult } from "./swept-pipes-types";
import { length3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";

type Point3 = Inputs.Base.Point3;

const HALF_TURN = Math.PI;
const TWO_HALVES = 2;
const LONGEST_PIECE = HALF_TURN / 2;
const ANGLE_TOLERANCE = 1e-6;
const SAME_POINT_TOLERANCE = 1e-7;

function turnedBy(occ: BitbybitOcctModule, edge: TopoDS_Edge): number {
    if (occ.GetEdgeCurveType(edge) !== occ.GeomAbs_CurveType.Circle) {
        return 0;
    }
    const { First, Last } = occ.BRep_Tool_GetEdgeParameters(edge);
    return Last - First;
}

function shortArcsIn(occ: BitbybitOcctModule, edge: TopoDS_Edge): number {
    const turned = turnedBy(occ, edge);
    return turned > HALF_TURN - ANGLE_TOLERANCE ? Math.ceil(turned / LONGEST_PIECE - ANGLE_TOLERANCE) : 1;
}

function cutInto(occ: BitbybitOcctModule, own: KernelObjects["own"], edge: TopoDS_Edge, count: number): TopoDS_Edge[] {
    const { First, Last } = occ.BRep_Tool_GetEdgeParameters(edge);
    const at = (piece: number): number => First + (Last - First) * piece / count;
    const pieces = Array.from({ length: count }, (_, piece) => own(occ.TrimEdgeToParams(edge, at(piece), at(piece + 1))));
    return edge.Orientation() === occ.TopAbs_Orientation.REVERSED ? pieces.reverse().map(piece => own(occ.CastToEdge(own(piece.Reversed())))) : pieces;
}

function wireInPieces(occ: BitbybitOcctModule, own: KernelObjects["own"], wire: TopoDS_Wire, countOf: (edge: TopoDS_Edge) => number): WireInPieces | undefined {
    const edges = occ.EdgesAlongWire(wire).map(own);
    const counts = edges.map(countOf);
    if (counts.every(count => count === 1)) {
        return undefined;
    }
    const cut = edges.flatMap((edge, index) => counts[index] === 1 ? [edge] : cutInto(occ, own, edge, counts[index]!));
    const joined = own(new occ.BRepBuilderAPI_MakeWire());
    cut.forEach(piece => joined.AddEdge(piece));
    if (!joined.IsDone()) {
        return undefined;
    }
    const inPieces = own(joined.Wire());
    if (occ.CountSubShapes(inPieces, occ.TopAbs_ShapeEnum.EDGE, false) !== cut.length) {
        return undefined;
    }
    const startOf = (index: number): number => counts.slice(0, index).reduce((sum, count) => sum + count, 0);
    return { wire: inPieces, edges, pieces: counts.map((count, index) => Array.from({ length: count }, (_, piece) => startOf(index) + piece)) };
}

export function longArcsCut(occ: BitbybitOcctModule, own: KernelObjects["own"], path: TopoDS_Wire): WireInPieces | undefined {
    return wireInPieces(occ, own, path, edge => shortArcsIn(occ, edge));
}

export function inHalves(occ: BitbybitOcctModule, own: KernelObjects["own"], outline: TopoDS_Wire): WireInPieces | undefined {
    return wireInPieces(occ, own, outline, () => TWO_HALVES);
}

function pointsOf(occ: BitbybitOcctModule, shape: TopoDS_Shape): Point3[] {
    const vertices = occ.VerticesOf(shape, false);
    return released(vertices, () => vertices.map(vertex => {
        const point = occ.BRep_Tool_Pnt(vertex);
        return released([point], (): Point3 => [point.X(), point.Y(), point.Z()]);
    }));
}

function gathered(lists: readonly Int32Array[], indexes: readonly number[]): Int32Array {
    return Int32Array.from(new Set(indexes.flatMap(index => [...lists[index]!]))).sort();
}

function historyOfWhole(occ: BitbybitOcctModule, whole: TopoDS_Shape, { wire, edges, pieces }: WireInPieces, ofPieces: KernelHistory): KernelHistory {
    const { own, releaseAll } = kernelObjects();
    try {
        const along = new SameShapes(occ, edges);
        const piecesOf = occ.EdgesOf(whole, true).map(edge => pieces[along.indexOf(own(edge)) ?? edges.length] ?? []);
        const ends = pointsOf(occ, wire);
        const endsAt = pointsOf(occ, whole).map(point => ends.flatMap((end, index) => length3(subtract3(end, point)) < SAME_POINT_TOLERANCE ? [index] : []));
        const byEdge = (lists: readonly Int32Array[]): Int32Array[] => piecesOf.map(each => gathered(lists, each));
        const byVertex = (lists: readonly Int32Array[]): Int32Array[] => endsAt.map(each => gathered(lists, each));
        return {
            ...ofPieces,
            edges: byEdge(ofPieces.edges),
            facesFromEdges: byEdge(ofPieces.facesFromEdges),
            facesFromVertices: byVertex(ofPieces.facesFromVertices),
            edgesFromVertices: byVertex(ofPieces.edgesFromVertices),
        };
    } finally {
        releaseAll();
    }
}

export function isPartOf(occ: BitbybitOcctModule, input: TopoDS_Shape, whole: TopoDS_Shape): boolean {
    const { own, releaseAll } = kernelObjects();
    try {
        const edges = new SameShapes(occ, occ.EdgesOf(whole, true).map(own));
        return occ.EdgesOf(input, true).map(own).some(edge => edges.indexOf(edge) !== undefined);
    } finally {
        releaseAll();
    }
}

export function readWhole(occ: BitbybitOcctModule, pipe: PipeResult, whole: TopoDS_Shape, pieces: WireInPieces): PipeResult {
    return { ...pipe, historyOf: input => isPartOf(occ, input, whole) ? historyOfWhole(occ, input, pieces, pipe.historyOf(pieces.wire)) : pipe.historyOf(input) };
}
