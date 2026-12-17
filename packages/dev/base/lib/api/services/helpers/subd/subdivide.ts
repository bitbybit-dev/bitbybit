import { InputError } from "../../../kernel-calls";
import { checkedWhole } from "../geometry/input-checks";
import { identityRows, rowCountOf, sparseRowsInto, sparseRowsProduct } from "../geometry/sparse-rows";
import { childSharpness, subdivisionRules } from "./rules";
import { COORDINATES_3D, MAX_SUBD_LEVEL, NO_EDGE, QUAD_CORNERS } from "./subd.constants";
import { edgeCountOf, faceCountOf, heldPoints, topologyOf } from "./topology";
import type { ComposedRows, FaceLoops, SubdLevel, SubdTopology, SubdividedPoints } from "./subd-types";

const childFaceLoops = (topology: SubdTopology): FaceLoops => {
    const pointCount = topology.pointCount;
    const edgeCount = edgeCountOf(topology);
    const sides = topology.faceCorners.length;
    const faceStart = Int32Array.from({ length: sides + 1 }, (_, face) => face * QUAD_CORNERS);
    const faceCorners = new Int32Array(sides * QUAD_CORNERS);
    for (let face = 0; face < faceCountOf(topology); face++) {
        const first = topology.faceStart[face]!;
        const last = topology.faceStart[face + 1]! - 1;
        for (let slot = first; slot <= last; slot++) {
            const before = slot === first ? last : slot - 1;
            faceCorners.set([topology.faceCorners[slot]!, pointCount + topology.sideEdges[slot]!, pointCount + edgeCount + face, pointCount + topology.sideEdges[before]!], slot * QUAD_CORNERS);
        }
    }
    return { faceStart, faceCorners };
};

const parentEdgeOf = (parent: SubdTopology, a: number, b: number): number => {
    const vertex = Math.min(a, b);
    const edge = Math.max(a, b) - parent.pointCount;
    return vertex < parent.pointCount && edge < edgeCountOf(parent) ? edge : NO_EDGE;
};

export const childLevel = (level: SubdLevel): SubdLevel => {
    const parent = level.topology;
    const topology = topologyOf(parent.pointCount + edgeCountOf(parent) + faceCountOf(parent), childFaceLoops(parent));
    const sharpness = Float64Array.from({ length: edgeCountOf(topology) }, (_, edge) => {
        const from = parentEdgeOf(parent, topology.edgeEnds[edge * 2]!, topology.edgeEnds[edge * 2 + 1]!);
        return from === NO_EDGE ? 0 : childSharpness(level.sharpness[from]!);
    });
    const explicit = Uint8Array.from({ length: topology.pointCount }, (_, point) => (point < parent.pointCount ? level.held[point]! : 0));
    return { topology, sharpness, held: heldPoints(topology, explicit) };
};

export const pointCountAt = (topology: SubdTopology, levels: number): number => {
    let points = topology.pointCount;
    let edges = edgeCountOf(topology);
    let faces = faceCountOf(topology);
    let sides = topology.faceCorners.length;
    for (let step = 0; step < levels; step++) {
        const next = points + edges + faces;
        edges = 2 * edges + sides;
        faces = sides;
        sides = faces * QUAD_CORNERS;
        points = next;
    }
    return points;
};

export const checkedLevels = (topology: SubdTopology, levels: number, most: number, property: string): void => {
    checkedWhole(levels, property, 1, MAX_SUBD_LEVEL);
    const points = pointCountAt(topology, levels);
    if (points > most) {
        throw new InputError(`\`${property}\` is ${levels}, which makes ${points} points from this cage; at most ${most} are made, so choose a lower level.`, property);
    }
};

export const subdividedPositions = (level: SubdLevel, positions: Float64Array, levels: number): SubdividedPoints => {
    let current = level;
    let points = positions;
    for (let step = 0; step < levels; step++) {
        const rules = subdivisionRules(current);
        points = sparseRowsInto(rules, points, new Float64Array(rowCountOf(rules) * COORDINATES_3D));
        current = childLevel(current);
    }
    return { level: current, positions: points };
};

export const composedSubdivision = (level: SubdLevel, levels: number): ComposedRows => {
    const columnCount = level.topology.pointCount;
    const parents: SubdTopology[] = [];
    let current = level;
    let rows = identityRows(columnCount);
    for (let step = 0; step < levels; step++) {
        rows = sparseRowsProduct(subdivisionRules(current), rows, columnCount);
        parents.push(current.topology);
        current = childLevel(current);
    }
    return { level: current, rows, parents };
};
