import { copyPoint } from "../nurbs/refine";
import { cornerQuadId } from "./ids";
import { COORDINATES_3D, LAST_QUAD_CORNER, NOT_A_CORNER, QUAD_CORNERS } from "./subd.constants";
import { subdividedPositions } from "./subdivide";
import { cornerCountOf, cornerIndexOf, edgeBetween, edgeCountOf, faceCountOf, isBoundaryEdge, isEveryFaceQuad, slotOf } from "./topology";
import type { CheckedCage, CoarseQuadIds, CoarseQuads, FineGrid, FineLevels, GridSide, SideSlot, SubdLevel, SubdTopology } from "./subd-types";

const RING = 1;

export const quadLevelOf = (topology: SubdTopology): number => (isEveryFaceQuad(topology) ? 0 : 1);

export const coarseQuadIdsOf = (topology: SubdTopology, cageFaceIds: readonly string[]): CoarseQuadIds => {
    if (isEveryFaceQuad(topology)) {
        return { faceIds: [...cageFaceIds], quadIds: [...cageFaceIds] };
    }
    const faceIds: string[] = [];
    const quadIds: string[] = [];
    for (let face = 0; face < faceCountOf(topology); face++) {
        const id = cageFaceIds[face]!;
        for (let corner = 0; corner < cornerCountOf(topology, face); corner++) {
            faceIds.push(id);
            quadIds.push(cornerQuadId(id, corner));
        }
    }
    return { faceIds, quadIds };
};

export const coarseQuadsOf = (checked: CheckedCage, ids: CoarseQuadIds): CoarseQuads => {
    const fromLevel = quadLevelOf(checked.level.topology);
    const reached = fromLevel === 0 ? { level: checked.level, positions: checked.positions } : subdividedPositions(checked.level, checked.positions, fromLevel);
    return { level: reached.level, positions: reached.positions, ...ids, fromLevel };
};

export const finerLevels = (level: SubdLevel, positions: Float64Array, steps: number): FineLevels => {
    const levels: SubdLevel[] = [level];
    let current = { level, positions };
    for (let step = 0; step < steps; step++) {
        current = subdividedPositions(current.level, current.positions, 1);
        levels.push(current.level);
    }
    return { levels, positions: current.positions };
};

const refinedGrid = (topology: SubdTopology, grid: FineGrid): FineGrid => {
    const { span } = grid;
    const size = span + 1;
    const next = span * 2;
    const nextSize = next + 1;
    const edgePointStart = topology.pointCount;
    const facePointStart = edgePointStart + edgeCountOf(topology);
    const pointAt = (i: number, j: number): number => grid.points[i * size + j]!;
    const points = new Int32Array(nextSize * nextSize);
    const cells = new Int32Array(next * next);
    for (let i = 0; i <= span; i++) {
        for (let j = 0; j <= span; j++) {
            points[2 * i * nextSize + 2 * j] = pointAt(i, j);
            if (i < span) {
                points[(2 * i + 1) * nextSize + 2 * j] = edgePointStart + edgeBetween(topology, pointAt(i, j), pointAt(i + 1, j));
            }
            if (j < span) {
                points[2 * i * nextSize + 2 * j + 1] = edgePointStart + edgeBetween(topology, pointAt(i, j), pointAt(i, j + 1));
            }
        }
    }
    for (let i = 0; i < span; i++) {
        for (let j = 0; j < span; j++) {
            const face = grid.cells[i * span + j]!;
            points[(2 * i + 1) * nextSize + 2 * j + 1] = facePointStart + face;
            for (let di = 0; di <= 1; di++) {
                for (let dj = 0; dj <= 1; dj++) {
                    cells[(2 * i + di) * next + 2 * j + dj] = cornerIndexOf(topology, face, pointAt(i + di, j + dj));
                }
            }
        }
    }
    return { span: next, points, cells };
};

export const fineGridOf = (levels: readonly SubdLevel[], face: number): FineGrid => {
    const { topology } = levels[0]!;
    const first = topology.faceStart[face]!;
    const cornerAt = (slot: number): number => topology.faceCorners[first + slot]!;
    let grid: FineGrid = { span: 1, points: Int32Array.of(cornerAt(0), cornerAt(LAST_QUAD_CORNER), cornerAt(1), cornerAt(2)), cells: Int32Array.of(face) };
    for (let at = 0; at + 1 < levels.length; at++) {
        grid = refinedGrid(levels[at]!.topology, grid);
    }
    return grid;
};

const acrossPoint = (topology: SubdTopology, edge: number, from: number, along: number, inner: number): number => {
    const first = topology.edgeFaces[edge * 2]!;
    const face = cornerIndexOf(topology, first, inner) === NOT_A_CORNER ? first : topology.edgeFaces[edge * 2 + 1]!;
    const slot = slotOf(topology, face, from);
    const start = topology.faceStart[face]!;
    const after = topology.faceCorners[start + ((slot + 1) % QUAD_CORNERS)]!;
    return after === along ? topology.faceCorners[start + ((slot + LAST_QUAD_CORNER) % QUAD_CORNERS)]! : after;
};

const ghostPointInto = (into: Float64Array, slot: number, from: Float64Array, point: number, inner: number): void => {
    for (let axis = 0; axis < COORDINATES_3D; axis++) {
        into[slot * COORDINATES_3D + axis] = 2 * from[point * COORDINATES_3D + axis]! - from[inner * COORDINATES_3D + axis]!;
    }
};

const gridSides = (span: number): GridSide[] => [
    { start: [0, 0], along: [1, 0], inward: [0, 1] },
    { start: [span, 0], along: [0, 1], inward: [-1, 0] },
    { start: [0, span], along: [1, 0], inward: [0, -1] },
    { start: [0, 0], along: [0, 1], inward: [1, 0] },
];

const fillSideInto = (level: SubdLevel, positions: Float64Array, grid: FineGrid, side: GridSide, control: Float64Array): void => {
    const { topology } = level;
    const { span } = grid;
    const size = span + 1;
    const ringSize = span + RING + RING + 1;
    const pointAt = (i: number, j: number): number => grid.points[i * size + j]!;
    for (let step = 0; step <= span; step++) {
        const i = side.start[0] + step * side.along[0];
        const j = side.start[1] + step * side.along[1];
        const towards = step < span ? 1 : -1;
        const point = pointAt(i, j);
        const along = pointAt(i + towards * side.along[0], j + towards * side.along[1]);
        const inner = pointAt(i + side.inward[0], j + side.inward[1]);
        const slot = (i - side.inward[0] + RING) * ringSize + (j - side.inward[1] + RING);
        const edge = edgeBetween(topology, point, along);
        if (isBoundaryEdge(topology, edge) || level.sharpness[edge]! > 0) {
            ghostPointInto(control, slot, positions, point, inner);
        } else {
            copyPoint(positions, acrossPoint(topology, edge, point, along, inner), control, slot, COORDINATES_3D);
        }
    }
};

export const controlGridOf = (level: SubdLevel, positions: Float64Array, grid: FineGrid): Float64Array => {
    const { span } = grid;
    const size = span + 1;
    const ringSize = span + RING + RING + 1;
    const control = new Float64Array(ringSize * ringSize * COORDINATES_3D);
    for (let i = 0; i <= span; i++) {
        for (let j = 0; j <= span; j++) {
            copyPoint(positions, grid.points[i * size + j]!, control, (i + RING) * ringSize + j + RING, COORDINATES_3D);
        }
    }
    gridSides(span).forEach((side) => fillSideInto(level, positions, grid, side, control));
    const corners: readonly (readonly [number, number])[] = [[0, 0], [span, 0], [span, span], [0, span]];
    corners.forEach(([i, j]) => {
        const ringI = i === 0 ? 0 : ringSize - 1;
        const ringJ = j === 0 ? 0 : ringSize - 1;
        copyPoint(positions, grid.points[i * size + j]!, control, ringI * ringSize + ringJ, COORDINATES_3D);
    });
    return control;
};

export const sectorsAround = (topology: SubdTopology, point: number): SideSlot[] => {
    const start = topology.pointFaces[topology.pointFaceStart[point]!]!;
    const sectors: SideSlot[] = [];
    let face = start;
    do {
        const slot = slotOf(topology, face, point);
        sectors.push({ face, slot });
        const before = topology.faceCorners[topology.faceStart[face]! + ((slot + LAST_QUAD_CORNER) % QUAD_CORNERS)]!;
        const edge = edgeBetween(topology, point, before);
        face = topology.edgeFaces[edge * 2] === face ? topology.edgeFaces[edge * 2 + 1]! : topology.edgeFaces[edge * 2]!;
    } while (face !== start);
    return sectors;
};
