import { sparseRowsBuilder } from "../geometry/sparse-rows";
import type { CompressedRows, SparseRowsBuilder } from "../geometry/sparse-rows";
import { CREASE_CENTER_SHARE, CREASE_EDGES, CREASE_NEIGHBOR_SHARE, HALF, SHARPNESS_LOST_PER_LEVEL, SMOOTH_EDGE_SHARE } from "./subd.constants";
import { edgeCountOf, faceCountOf, otherEnd, valenceOf } from "./topology";
import type { PointMasks, SubdLevel, SubdTopology } from "./subd-types";

export const childSharpness = (sharpness: number): number => Math.max(0, sharpness - SHARPNESS_LOST_PER_LEVEL);

export const creasedEdgesAt = (level: SubdLevel, point: number, levelsLater = 0): number[] => {
    const { topology, sharpness } = level;
    const creased: number[] = [];
    for (let at = topology.pointEdgeStart[point]!; at < topology.pointEdgeStart[point + 1]!; at++) {
        const edge = topology.pointEdges[at]!;
        if (sharpness[edge]! > levelsLater * SHARPNESS_LOST_PER_LEVEL) {
            creased.push(edge);
        }
    }
    return creased;
};

const pointSharpness = (level: SubdLevel, creased: readonly number[]): number => creased.reduce((sum, edge) => sum + level.sharpness[edge]!, 0) / creased.length;

const creasedShareOf = (level: SubdLevel, creased: readonly number[]): number => (creased.length < CREASE_EDGES ? 0 : Math.min(pointSharpness(level, creased), 1));

export const sharpShareOf = (level: SubdLevel, point: number): number => (level.held[point] === 1 ? 1 : creasedShareOf(level, creasedEdgesAt(level, point)));

const addFacePoint = (rows: SparseRowsBuilder, topology: SubdTopology, face: number, share: number): void => {
    const from = topology.faceStart[face]!;
    const to = topology.faceStart[face + 1]!;
    const each = share / (to - from);
    for (let slot = from; slot < to; slot++) {
        rows.add(topology.faceCorners[slot]!, each);
    }
};

const addMidpoint = (rows: SparseRowsBuilder, topology: SubdTopology, edge: number, share: number): void => {
    rows.add(topology.edgeEnds[edge * 2]!, share * HALF);
    rows.add(topology.edgeEnds[edge * 2 + 1]!, share * HALF);
};

const addSmoothEdgePoint = (rows: SparseRowsBuilder, topology: SubdTopology, edge: number, share: number): void => {
    const quarter = share * SMOOTH_EDGE_SHARE;
    rows.add(topology.edgeEnds[edge * 2]!, quarter);
    rows.add(topology.edgeEnds[edge * 2 + 1]!, quarter);
    addFacePoint(rows, topology, topology.edgeFaces[edge * 2]!, quarter);
    addFacePoint(rows, topology, topology.edgeFaces[edge * 2 + 1]!, quarter);
};

const addEdgePoint = (rows: SparseRowsBuilder, level: SubdLevel, edge: number): void => {
    const sharpness = level.sharpness[edge]!;
    if (sharpness >= 1) {
        addMidpoint(rows, level.topology, edge, 1);
    } else if (sharpness <= 0) {
        addSmoothEdgePoint(rows, level.topology, edge, 1);
    } else {
        addSmoothEdgePoint(rows, level.topology, edge, 1 - sharpness);
        addMidpoint(rows, level.topology, edge, sharpness);
    }
};

const addSmoothVertexPoint = (rows: SparseRowsBuilder, topology: SubdTopology, point: number, share: number): void => {
    const valence = valenceOf(topology, point);
    const ring = share / (valence * valence);
    rows.add(point, (share * (valence - 2)) / valence);
    for (let at = topology.pointEdgeStart[point]!; at < topology.pointEdgeStart[point + 1]!; at++) {
        rows.add(otherEnd(topology, topology.pointEdges[at]!, point), ring);
    }
    for (let at = topology.pointFaceStart[point]!; at < topology.pointFaceStart[point + 1]!; at++) {
        addFacePoint(rows, topology, topology.pointFaces[at]!, ring);
    }
};

const addSharpPoint = (rows: SparseRowsBuilder, topology: SubdTopology, point: number, creased: readonly number[], share: number, masks: PointMasks): void => {
    if (creased.length !== CREASE_EDGES) {
        rows.add(point, share);
        return;
    }
    rows.add(otherEnd(topology, creased[0]!, point), share * masks.creaseNeighborShare);
    rows.add(point, share * masks.creaseCenterShare);
    rows.add(otherEnd(topology, creased[1]!, point), share * masks.creaseNeighborShare);
};

export const addPointRule = (rows: SparseRowsBuilder, level: SubdLevel, point: number, masks: PointMasks): void => {
    if (level.held[point] === 1) {
        rows.add(point, 1);
        return;
    }
    const creased = creasedEdgesAt(level, point);
    const sharp = creasedShareOf(level, creased);
    if (sharp < 1) {
        masks.addSmooth(rows, level.topology, point, 1 - sharp);
    }
    if (sharp > 0) {
        addSharpPoint(rows, level.topology, point, creased, sharp, masks);
    }
};

const SUBDIVIDED_POINT: PointMasks = { addSmooth: addSmoothVertexPoint, creaseCenterShare: CREASE_CENTER_SHARE, creaseNeighborShare: CREASE_NEIGHBOR_SHARE };

export const subdivisionRules = (level: SubdLevel): CompressedRows => {
    const { topology } = level;
    const rows = sparseRowsBuilder();
    for (let point = 0; point < topology.pointCount; point++) {
        addPointRule(rows, level, point, SUBDIVIDED_POINT);
        rows.endRow();
    }
    for (let edge = 0; edge < edgeCountOf(topology); edge++) {
        addEdgePoint(rows, level, edge);
        rows.endRow();
    }
    for (let face = 0; face < faceCountOf(topology); face++) {
        addFacePoint(rows, topology, face, 1);
        rows.endRow();
    }
    return rows.rows();
};
