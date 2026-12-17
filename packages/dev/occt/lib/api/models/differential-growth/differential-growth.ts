/**
 * Why a differential growth run ended: `steps`, it ran all its steps; `length`, the curve reached its
 * length; `nodes`, it holds the most points a curve may; `budget`, it did the most work a run may;
 * `settled`, it stopped growing.
 */
export type DifferentialGrowthStop = "steps" | "length" | "nodes" | "budget" | "settled";

/**
 * What `patterns.differentialGrowth.curveWithReport` grew.
 */
export interface DifferentialGrowthReport {
    /**
     * The steps the growth ran.
     */
    steps: number;
    /**
     * Why it ended.
     */
    stopped: DifferentialGrowthStop;
    /**
     * The points the curve passes through.
     */
    nodes: number;
    /**
     * Whether the curve is closed: grown from a vertex or a closed start.
     */
    closed: boolean;
    /**
     * The curve's length, in model units.
     */
    length: number;
    /**
     * Whether a stretch of the curve was drawn as straight segments, though `bspline` was asked,
     * because it had too little room for a smooth curve.
     */
    straightened: boolean;
    /**
     * The least distance between two pieces of the curve more than twice the spacing apart along it,
     * in model units; twice the spacing when none comes nearer.
     */
    smallestGap: number;
}

/**
 * The curve `patterns.differentialGrowth.curveWithReport` grew, with its report.
 */
export interface ShapeWithDifferentialGrowthReport<T> {
    /**
     * The grown curve as one wire.
     */
    shape: T;
    /**
     * What was grown.
     */
    report: DifferentialGrowthReport;
}
