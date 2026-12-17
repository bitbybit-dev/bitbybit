import type * as Inputs from "../../../inputs";
import { vectorAt } from "../geometry/vectors";
import { checkedCage } from "./cage";
import { checkedIdList } from "./ids";
import { BOUNDARY_CORNER_VALENCE, BOUNDARY_REGULAR_VALENCE, INSIDE_REGULAR_VALENCE, NO_NEXT_POINT, QUAD_CORNERS } from "./subd.constants";
import { boundaryLoopAt, boundaryNextOf, cornerCountOf, edgeCountOf, faceCountOf, isBoundaryPoint, isEveryFaceQuad, valenceOf } from "./topology";
import type { CheckedCage, SubdInfo, SubdTopology } from "./subd-types";

type Point3 = Inputs.Base.Point3;

const isExtraordinary = (topology: SubdTopology, point: number): boolean => {
    const valence = valenceOf(topology, point);
    if (!isBoundaryPoint(topology, point)) {
        return valence !== INSIDE_REGULAR_VALENCE;
    }
    return valence !== BOUNDARY_REGULAR_VALENCE && valence !== BOUNDARY_CORNER_VALENCE;
};

const boundaryLoopsOf = (topology: SubdTopology): number[][] => {
    const next = boundaryNextOf(topology);
    const visited = new Uint8Array(topology.pointCount);
    const loops: number[][] = [];
    for (let start = 0; start < topology.pointCount; start++) {
        if (next[start] === NO_NEXT_POINT || visited[start] === 1) {
            continue;
        }
        const loop = boundaryLoopAt(next, start);
        loop.forEach((point) => {
            visited[point] = 1;
        });
        loops.push(loop);
    }
    return loops;
};

const budgetOf = (topology: SubdTopology): number => {
    let budget = 0;
    for (let point = 0; point < topology.pointCount; point++) {
        const regular = isBoundaryPoint(topology, point) ? BOUNDARY_REGULAR_VALENCE : INSIDE_REGULAR_VALENCE;
        budget += regular - valenceOf(topology, point);
    }
    for (let face = 0; face < faceCountOf(topology); face++) {
        budget += QUAD_CORNERS - cornerCountOf(topology, face);
    }
    return budget;
};

export const infoOf = (checked: CheckedCage): SubdInfo => {
    const { topology } = checked.level;
    const points = Array.from({ length: topology.pointCount }, (_, point) => point);
    const edgeCount = edgeCountOf(topology);
    const faceCount = faceCountOf(topology);
    const boundaryLoops = boundaryLoopsOf(topology).map((loop) => loop.map((point) => checked.pointIds[point]!));
    return {
        pointCount: topology.pointCount,
        edgeCount,
        faceCount,
        valences: points.map((point) => valenceOf(topology, point)),
        extraordinaryPoints: points.filter((point) => isExtraordinary(topology, point)).map((point) => checked.pointIds[point]!),
        boundaryLoops,
        closed: boundaryLoops.length === 0,
        quadsOnly: isEveryFaceQuad(topology),
        eulerCharacteristic: topology.pointCount - edgeCount + faceCount,
        budget: budgetOf(topology),
    };
};

export const subdInfo = (cage: unknown): SubdInfo => infoOf(checkedCage(cage, "cage."));

export const subdControlNet = (cage: unknown): Inputs.Base.Polyline3[] => {
    const checked = checkedCage(cage, "cage.");
    const { topology } = checked.level;
    return Array.from({ length: faceCountOf(topology) }, (_, face) => ({
        points: Array.from(topology.faceCorners.subarray(topology.faceStart[face], topology.faceStart[face + 1]), (point) => vectorAt(checked.positions, point)),
        isClosed: true,
    }));
};

export const subdPointIds = (cage: unknown): string[] => [...checkedCage(cage, "cage.").pointIds];

export const subdFaceIds = (cage: unknown): string[] => [...checkedCage(cage, "cage.").faceIds];

export const subdPointsOf = (cage: unknown, ids: unknown): Point3[] => {
    const checked = checkedCage(cage, "cage.");
    return checkedIdList(ids, checked.pointIndex, "point", "ids", "ids").map((point) => vectorAt(checked.positions, point));
};
