import { hashOfBytes, InputError } from "../../../kernel-calls";
import { rowCountOf, sparseRowsInto, sparseRowsProduct } from "../geometry/sparse-rows";
import { vertexNormalsInto } from "../mesh/mesh-normals";
import { isWholeNumberWithin } from "../geometry/input-checks";
import { checkedCage } from "./cage";
import { limitRules, quadTriangles } from "./limit";
import { COORDINATES_3D, MAX_MAP_POINTS, MAX_SUBD_LEVEL, SIGNATURE_RADIX } from "./subd.constants";
import { checkedLevels, composedSubdivision } from "./subdivide";
import { edgeBetween, edgeCountOf, faceCountOf, slotFacesOf } from "./topology";
import type { CheckedCage, SubdLevel, SubdMap, SubdTopology } from "./subd-types";

const BYTES_PER_VALUE = 8;
const TRIANGLE_CORNERS = 3;
const TRIANGLES_PER_QUAD = 2;
const NORMALS_AND_POSITIONS = 2;

const topologySignature = (level: SubdLevel): string => {
    const { topology, sharpness, held } = level;
    const sections: ArrayLike<number>[] = [[topology.pointCount, faceCountOf(topology)], topology.faceStart, topology.faceCorners, sharpness, held];
    const bytes = new DataView(new ArrayBuffer(sections.reduce((sum, section) => sum + section.length, 0) * BYTES_PER_VALUE));
    let written = 0;
    sections.forEach((section) => {
        for (let at = 0; at < section.length; at++) {
            bytes.setFloat64(written, section[at]!, true);
            written += BYTES_PER_VALUE;
        }
    });
    return hashOfBytes(new Uint8Array(bytes.buffer)).toString(SIGNATURE_RADIX);
};

export const subdSignature = (cage: unknown): string => topologySignature(checkedCage(cage, "cage.").level);

const triangleFacesOf = (cage: SubdTopology, parents: readonly SubdTopology[]): number[] => {
    const cageFaces = Array.from({ length: faceCountOf(cage) }, (_, face) => face);
    const owners = parents.reduce((faces: ArrayLike<number>, topology) => Array.from(slotFacesOf(topology), (face) => faces[face]!), cageFaces);
    return Array.from({ length: owners.length * TRIANGLES_PER_QUAD }, (_, triangle) => owners[Math.floor(triangle / TRIANGLES_PER_QUAD)]!);
};

const refinedLine = (topology: SubdTopology, line: readonly number[]): number[] =>
    line.flatMap((point, at) => (at === line.length - 1 ? [point] : [point, topology.pointCount + edgeBetween(topology, point, line[at + 1]!)]));

const edgeLinesOf = (cage: SubdTopology, parents: readonly SubdTopology[]): number[][] => {
    const cageLines = Array.from({ length: edgeCountOf(cage) }, (_, edge) => {
        const ends = [cage.edgeEnds[edge * 2]!, cage.edgeEnds[edge * 2 + 1]!];
        return [Math.min(...ends), Math.max(...ends)];
    });
    return parents.reduce((lines, topology) => lines.map((line) => refinedLine(topology, line)), cageLines);
};

const compiledSubdMap = (checked: CheckedCage, levels: number): SubdMap => {
    const pointCount = checked.level.topology.pointCount;
    const composed = composedSubdivision(checked.level, levels);
    const rows = sparseRowsProduct(limitRules(composed.level), composed.rows, pointCount);
    return {
        signature: topologySignature(checked.level),
        level: levels,
        pointCount,
        limitPointCount: rowCountOf(rows),
        rowStart: Array.from(rows.rowStart),
        column: Array.from(rows.column),
        weight: Array.from(rows.weight),
        triangles: quadTriangles(composed.level.topology),
        triangleFaces: triangleFacesOf(checked.level.topology, composed.parents),
        edgeLines: edgeLinesOf(checked.level.topology, composed.parents),
    };
};

export const subdMap = (cage: unknown, levels: number): SubdMap => {
    const checked = checkedCage(cage, "cage.");
    checkedLevels(checked.level.topology, levels, MAX_MAP_POINTS, "level");
    return compiledSubdMap(checked, levels);
};

const isList = (value: unknown, length: number): boolean => Array.isArray(value) && value.length === length;

const mapIssue = (fields: Record<string, unknown>): string | undefined => {
    const { pointCount, limitPointCount, rowStart, column } = fields;
    if (typeof fields["signature"] !== "string" || !isWholeNumberWithin(fields["level"], 1, MAX_SUBD_LEVEL)) {
        return "has no signature or no level";
    }
    if (!isWholeNumberWithin(pointCount, 1, MAX_MAP_POINTS) || !isWholeNumberWithin(limitPointCount, pointCount, MAX_MAP_POINTS)) {
        return "does not say how many points it reads and gives";
    }
    if (!isList(rowStart, limitPointCount + 1) || !Array.isArray(column) || !isList(fields["weight"], column.length) || (rowStart as unknown[])[limitPointCount] !== column.length) {
        return "has rows that do not fit its point counts";
    }
    const triangles = fields["triangles"];
    return Array.isArray(triangles) && triangles.length % TRIANGLE_CORNERS === 0 ? undefined : "has no list of triangles";
};

const checkedSubdMap = (map: unknown): SubdMap => {
    const issue = map === null || typeof map !== "object" || Array.isArray(map) ? "is not an object" : mapIssue(map as Record<string, unknown>);
    if (issue !== undefined) {
        throw new InputError(`\`map\` ${issue}; use a map \`subd.limit.compile\` gives.`, "map");
    }
    return map as SubdMap;
};

export const subdMapInto = <T extends Float32Array | Float64Array>(map: SubdMap, points: ArrayLike<number>, output: T): T => {
    const normals = map.limitPointCount * COORDINATES_3D;
    sparseRowsInto(map, points, output);
    vertexNormalsInto(output.subarray(0, normals), map.triangles, output.subarray(normals));
    return output;
};

export const subdMapEvaluated = (map: unknown, points: ArrayLike<number>, output: Float32Array | Float64Array | undefined): Float32Array | Float64Array => {
    const checked = checkedSubdMap(map);
    const needed = checked.pointCount * COORDINATES_3D;
    if (points === null || typeof points !== "object" || points.length < needed) {
        throw new InputError(`\`points\` must hold the ${needed} numbers of the map's cage points, x, y and z of each.`, "points");
    }
    const length = checked.limitPointCount * COORDINATES_3D * NORMALS_AND_POSITIONS;
    if (output !== undefined && output.length < length) {
        throw new InputError(`\`output\` holds ${output.length} numbers; the map's positions and normals need ${length}.`, "output");
    }
    return subdMapInto(checked, points, output ?? new Float64Array(length));
};
