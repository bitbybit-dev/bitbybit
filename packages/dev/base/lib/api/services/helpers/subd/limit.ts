import type * as Inputs from "../../../inputs";
import { rowCountOf, sparseRowsBuilder, sparseRowsInto } from "../geometry/sparse-rows";
import type { CompressedRows, SparseRowsBuilder } from "../geometry/sparse-rows";
import { vectorAt } from "../geometry/vectors";
import { vertexNormalsInto } from "../mesh/mesh-normals";
import { checkedCage } from "./cage";
import { creasedEdgesAt, pointSharpness } from "./rules";
import { COORDINATES_3D, CREASE_EDGES, LIMIT_CREASE_CENTER_SHARE, LIMIT_CREASE_NEIGHBOR_SHARE, LIMIT_EDGE_WEIGHT, LIMIT_VALENCE_OFFSET, MAX_LIMIT_POINTS, QUAD_CORNERS } from "./subd.constants";
import { checkedLevels, subdividedPositions } from "./subdivide";
import { faceCountOf, otherEnd, slotOf, valenceOf } from "./topology";
import type { CheckedCage, LimitMesh, SubdLevel, SubdTopology } from "./subd-types";

type Point3 = Inputs.Base.Point3;
type Vector3 = Inputs.Base.Vector3;

const OPPOSITE_CORNER = 2;

export const quadTriangles = (topology: SubdTopology): number[] => {
    const triangles: number[] = [];
    for (let face = 0; face < faceCountOf(topology); face++) {
        const at = topology.faceStart[face]!;
        const [a, b, c, d] = [topology.faceCorners[at]!, topology.faceCorners[at + 1]!, topology.faceCorners[at + 2]!, topology.faceCorners[at + QUAD_CORNERS - 1]!];
        triangles.push(a, b, c, a, c, d);
    }
    return triangles;
};

const oppositeCornerOf = (topology: SubdTopology, face: number, point: number): number => topology.faceCorners[topology.faceStart[face]! + ((slotOf(topology, face, point) + OPPOSITE_CORNER) % QUAD_CORNERS)]!;

const addSmoothLimit = (rows: SparseRowsBuilder, topology: SubdTopology, point: number, share: number): void => {
    const valence = valenceOf(topology, point);
    const scale = share / (valence * (valence + LIMIT_VALENCE_OFFSET));
    rows.add(point, valence * valence * scale);
    for (let at = topology.pointEdgeStart[point]!; at < topology.pointEdgeStart[point + 1]!; at++) {
        rows.add(otherEnd(topology, topology.pointEdges[at]!, point), LIMIT_EDGE_WEIGHT * scale);
    }
    for (let at = topology.pointFaceStart[point]!; at < topology.pointFaceStart[point + 1]!; at++) {
        rows.add(oppositeCornerOf(topology, topology.pointFaces[at]!, point), scale);
    }
};

const addSharpLimit = (rows: SparseRowsBuilder, topology: SubdTopology, point: number, creased: readonly number[], share: number): void => {
    if (creased.length !== CREASE_EDGES) {
        rows.add(point, share);
        return;
    }
    rows.add(otherEnd(topology, creased[0]!, point), share * LIMIT_CREASE_NEIGHBOR_SHARE);
    rows.add(point, share * LIMIT_CREASE_CENTER_SHARE);
    rows.add(otherEnd(topology, creased[1]!, point), share * LIMIT_CREASE_NEIGHBOR_SHARE);
};

const addLimitPoint = (rows: SparseRowsBuilder, level: SubdLevel, point: number): void => {
    if (level.held[point] === 1) {
        rows.add(point, 1);
        return;
    }
    const creased = creasedEdgesAt(level, point);
    if (creased.length < CREASE_EDGES) {
        addSmoothLimit(rows, level.topology, point, 1);
        return;
    }
    const sharpness = Math.min(pointSharpness(level, creased), 1);
    if (sharpness < 1) {
        addSmoothLimit(rows, level.topology, point, 1 - sharpness);
    }
    addSharpLimit(rows, level.topology, point, creased, sharpness);
};

export const limitRules = (level: SubdLevel): CompressedRows => {
    const rows = sparseRowsBuilder();
    for (let point = 0; point < level.topology.pointCount; point++) {
        addLimitPoint(rows, level, point);
        rows.endRow();
    }
    return rows.rows();
};

export const limitMeshOf = (checked: CheckedCage, levels: number): LimitMesh => {
    const subdivided = subdividedPositions(checked.level, checked.positions, levels);
    const rules = limitRules(subdivided.level);
    const positions = sparseRowsInto(rules, subdivided.positions, new Float64Array(rowCountOf(rules) * COORDINATES_3D));
    const triangles = quadTriangles(subdivided.level.topology);
    return { level: subdivided.level, positions, normals: vertexNormalsInto(positions, triangles, new Float64Array(positions.length)), triangles };
};

const checkedLimitMesh = (cage: unknown, levels: number): [CheckedCage, LimitMesh] => {
    const checked = checkedCage(cage, "cage.");
    checkedLevels(checked.level.topology, levels, MAX_LIMIT_POINTS, "level");
    return [checked, limitMeshOf(checked, levels)];
};

export const subdToMesh = (cage: unknown, levels: number): Inputs.Base.IndexedMesh => {
    const [, mesh] = checkedLimitMesh(cage, levels);
    return { positions: Array.from(mesh.positions), indices: [...mesh.triangles], normals: Array.from(mesh.normals) };
};

export const subdLimitPoints = (cage: unknown, levels: number): Point3[] => {
    const [checked, mesh] = checkedLimitMesh(cage, levels);
    return Array.from({ length: checked.level.topology.pointCount }, (_, point) => vectorAt(mesh.positions, point));
};

export const subdLimitNormals = (cage: unknown, levels: number): Vector3[] => {
    const [checked, mesh] = checkedLimitMesh(cage, levels);
    return Array.from({ length: checked.level.topology.pointCount }, (_, point) => vectorAt(mesh.normals, point));
};
