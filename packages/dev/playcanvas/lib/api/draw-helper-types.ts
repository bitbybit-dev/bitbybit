import type * as pc from "playcanvas";
import type * as Inputs from "./inputs";

export type InstancedPointsEntity = pc.Entity & { instanceBuffer?: pc.VertexBuffer; pointIndices?: number[] };

export type PointsLook = { colours: string[]; opacity: number; size: number };

export interface PointInDrawing {
    position: Inputs.Base.Point3;
    index: number;
}

export interface SegmentedLinePositions {
    positions: number[];
    segmentCounts: number[];
}
