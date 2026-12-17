import { otherFaceOf } from "./regions";
import { creasedEdgesAt } from "./rules";
import { CREASE_EDGES, CREASE_SECTOR_ANGLE, DART_SECTOR_ANGLE, INSIDE_REGULAR_VALENCE, LAST_QUAD_CORNER, LEAST_SMOOTHED_SECTOR_FACES, LEAST_SMOOTHED_VALENCE, NO_FACE, QUAD_CORNERS } from "./subd.constants";
import { edgeBetween, isBoundaryEdge, slotOf, valenceOf } from "./topology";
import type { CornerSmoothing, PointFan, SideSlot, SubdLevel, SubdTopology } from "./subd-types";

const DART_EDGES = 1;

const axisEdgesOf = (topology: SubdTopology, face: number, point: number): [number, number] => {
    const start = topology.faceStart[face]!;
    const slot = slotOf(topology, face, point);
    const after = topology.faceCorners[start + ((slot + 1) % QUAD_CORNERS)]!;
    const before = topology.faceCorners[start + ((slot + LAST_QUAD_CORNER) % QUAD_CORNERS)]!;
    return [edgeBetween(topology, point, after), edgeBetween(topology, point, before)];
};

const fanAround = (topology: SubdTopology, point: number, startEdges: ReadonlySet<number>): PointFan => {
    const around = Array.from(topology.pointFaces.subarray(topology.pointFaceStart[point], topology.pointFaceStart[point + 1]));
    const start = around.find((face) => startEdges.has(axisEdgesOf(topology, face, point)[0])) ?? around[0]!;
    const sectors: SideSlot[] = [];
    const edges = [axisEdgesOf(topology, start, point)[0]];
    let face = start;
    do {
        sectors.push({ face, slot: slotOf(topology, face, point) });
        const before = axisEdgesOf(topology, face, point)[1];
        edges.push(before);
        face = isBoundaryEdge(topology, before) ? NO_FACE : otherFaceOf(topology, before, face);
    } while (face !== NO_FACE && face !== start);
    return { sectors, edges };
};

const runsBetween = (fan: PointFan, sharp: ReadonlySet<number>): SideSlot[][] => {
    const runs: SideSlot[][] = [[]];
    fan.sectors.forEach((sector, at) => {
        if (at > 0 && sharp.has(fan.edges[at]!)) {
            runs.push([]);
        }
        runs[runs.length - 1]!.push(sector);
    });
    return runs;
};

const smoothingsAt = (level: SubdLevel, point: number, levelsLater: number): CornerSmoothing[] => {
    if (level.held[point] === 1) {
        return [];
    }
    const { topology } = level;
    const sharp = new Set(creasedEdgesAt(level, point, levelsLater));
    const fan = fanAround(topology, point, sharp);
    if (sharp.size === 0) {
        const valence = valenceOf(topology, point);
        return valence === INSIDE_REGULAR_VALENCE || valence < LEAST_SMOOTHED_VALENCE ? [] : [{ kind: "ring", sectors: fan.sectors }];
    }
    if (sharp.size === DART_EDGES) {
        return fan.sectors.length < LEAST_SMOOTHED_VALENCE ? [] : [{ kind: "sector", sectors: fan.sectors, angle: DART_SECTOR_ANGLE, endsHeld: false }];
    }
    if (sharp.size === CREASE_EDGES) {
        return runsBetween(fan, sharp).filter((run) => run.length >= LEAST_SMOOTHED_SECTOR_FACES).map((sectors) => ({ kind: "sector", sectors, angle: CREASE_SECTOR_ANGLE, endsHeld: true }));
    }
    return [];
};

export const cornerSmoothingsOf = (level: SubdLevel, levelsLater: number): CornerSmoothing[] => Array.from({ length: level.topology.pointCount }, (_, point) => smoothingsAt(level, point, levelsLater)).flat();
