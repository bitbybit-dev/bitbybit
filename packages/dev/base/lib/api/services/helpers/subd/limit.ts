import type * as Inputs from "../../../inputs";
import { rowCountOf, sparseRowsBuilder, sparseRowsInto } from "../geometry/sparse-rows";
import type { CompressedRows, SparseRowsBuilder } from "../geometry/sparse-rows";
import { vectorAt } from "../geometry/vectors";
import { vertexNormalsInto } from "../mesh/mesh-normals";
import { checkedCage } from "./cage";
import { cagePointsOf, uvCageOf } from "./cage-uvs";
import { addPointRule } from "./rules";
import { COORDINATES_2D, COORDINATES_3D, LIMIT_CREASE_CENTER_SHARE, LIMIT_CREASE_NEIGHBOR_SHARE, LIMIT_EDGE_WEIGHT, LIMIT_VALENCE_OFFSET, MAX_LIMIT_POINTS, QUAD_CORNERS } from "./subd.constants";
import { checkedLevels, subdividedPositions } from "./subdivide";
import { faceCountOf, otherEnd, slotOf, valenceOf } from "./topology";
import type { CheckedCage, LimitMesh, PointMasks, SubdLevel, SubdTopology, SubdividedPoints } from "./subd-types";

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

const LIMIT_POINT: PointMasks = { addSmooth: addSmoothLimit, creaseCenterShare: LIMIT_CREASE_CENTER_SHARE, creaseNeighborShare: LIMIT_CREASE_NEIGHBOR_SHARE };

export const limitRules = (level: SubdLevel): CompressedRows => {
    const rows = sparseRowsBuilder();
    for (let point = 0; point < level.topology.pointCount; point++) {
        addPointRule(rows, level, point, LIMIT_POINT);
        rows.endRow();
    }
    return rows.rows();
};

export const limitPositionsOf = (cage: SubdividedPoints, levels: number): SubdividedPoints => {
    const subdivided = subdividedPositions(cage.level, cage.positions, levels);
    const rules = limitRules(subdivided.level);
    return { level: subdivided.level, positions: sparseRowsInto(rules, subdivided.positions, new Float64Array(rowCountOf(rules) * COORDINATES_3D)) };
};

export const limitMeshOf = (cage: SubdividedPoints, levels: number): LimitMesh => {
    const { level, positions } = limitPositionsOf(cage, levels);
    const triangles = quadTriangles(level.topology);
    return { level, positions, normals: vertexNormalsInto(positions, triangles, new Float64Array(positions.length)), triangles };
};

export const uvLimitOf = (checked: CheckedCage, levels: number): SubdividedPoints | undefined => {
    if (checked.uvs === undefined) {
        return undefined;
    }
    const uvCage = uvCageOf(checked, checked.uvs);
    checkedLevels(uvCage.level.topology, levels, MAX_LIMIT_POINTS, "level");
    return limitPositionsOf(uvCage, levels);
};

const rowsAt = (values: Float64Array, width: number, rows: Int32Array): number[] => {
    const gathered = new Array<number>(rows.length * width);
    rows.forEach((row, at) => {
        for (let part = 0; part < width; part++) {
            gathered[at * width + part] = values[row * width + part]!;
        }
    });
    return gathered;
};

const planeCoordinates = (positions: Float64Array): number[] => Array.from({ length: (positions.length / COORDINATES_3D) * COORDINATES_2D }, (_, at) => positions[Math.floor(at / COORDINATES_2D) * COORDINATES_3D + (at % COORDINATES_2D)]!);

const meshWithUvs = (mesh: LimitMesh, uvLimit: SubdividedPoints): Inputs.Base.IndexedMesh => {
    const points = cagePointsOf(uvLimit.level.topology, mesh.level.topology);
    return {
        positions: rowsAt(mesh.positions, COORDINATES_3D, points),
        indices: quadTriangles(uvLimit.level.topology),
        normals: rowsAt(mesh.normals, COORDINATES_3D, points),
        uvs: planeCoordinates(uvLimit.positions),
    };
};

export const checkedForLimit = (cage: unknown, levels: number): CheckedCage => {
    const checked = checkedCage(cage, "cage.");
    checkedLevels(checked.level.topology, levels, MAX_LIMIT_POINTS, "level");
    return checked;
};

const atCagePoints = (checked: CheckedCage, values: Float64Array): Vector3[] => Array.from({ length: checked.level.topology.pointCount }, (_, point) => vectorAt(values, point));

export const subdToMesh = (cage: unknown, levels: number): Inputs.Base.IndexedMesh => {
    const checked = checkedForLimit(cage, levels);
    const mesh = limitMeshOf(checked, levels);
    const uvLimit = uvLimitOf(checked, levels);
    if (uvLimit !== undefined) {
        return meshWithUvs(mesh, uvLimit);
    }
    return { positions: Array.from(mesh.positions), indices: [...mesh.triangles], normals: Array.from(mesh.normals) };
};

export const subdLimitPoints = (cage: unknown, levels: number): Point3[] => {
    const checked = checkedForLimit(cage, levels);
    return atCagePoints(checked, limitPositionsOf(checked, levels).positions);
};

export const subdLimitNormals = (cage: unknown, levels: number): Vector3[] => {
    const checked = checkedForLimit(cage, levels);
    return atCagePoints(checked, limitMeshOf(checked, levels).normals);
};
