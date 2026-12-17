import type { Base } from "../../inputs";

/**
 * Which side of a reaction-diffusion pattern's outlines a result took: `high`, where its value is
 * above the level, or `low`, the rest.
 */
export type ReactionDiffusionPhase = "high" | "low";

/**
 * What every `patterns.reactionDiffusion` report says about the simulation it ran.
 */
export interface ReactionDiffusionRun {
    /**
     * The steps the simulation ran.
     */
    steps: number;
    /**
     * The value the outlines were traced at: the one given, or the middle of the face's values.
     */
    level: number;
    /**
     * The value 2 percent of the way up the face's values, sorted, so a few extreme points do not move it.
     */
    lowest: number;
    /**
     * The value 98 percent of the way up the face's values, sorted.
     */
    highest: number;
    /**
     * The distance between neighboring grid points, in model units, finer for a smaller spacing.
     */
    step: number;
    /**
     * The grid points in a row.
     */
    columns: number;
    /**
     * The rows of the grid.
     */
    rows: number;
    /**
     * The grid points inside the face, which take part in the simulation.
     */
    insideCells: number;
}

/**
 * What `patterns.reactionDiffusion.field` ran, with where its grid lies. Grid point (column, row) lies
 * `minU + step x column` along the plane's direction from its origin, and `minV + step x row` along
 * the normal crossed with that direction.
 */
export interface ReactionDiffusionFieldReport extends ReactionDiffusionRun {
    /**
     * The plane the grid lies in: its `origin`, from which the grid is measured, its unit `normal`,
     * the way the face faces, and the unit `direction` the grid's columns run along.
     */
    plane: Base.Frame;
    /**
     * The first grid point's coordinate along the plane's direction, in model units.
     */
    minU: number;
    /**
     * The first grid point's coordinate across it, along the normal crossed with the direction, in
     * model units.
     */
    minV: number;
}

/**
 * The values of a reaction-diffusion pattern on the square grid `patterns.reactionDiffusion.field` laid
 * over a face, row by row from the first, each row from its first column.
 */
export interface ReactionDiffusionGrid {
    /**
     * The pattern's value at each grid point, from 0 to 1, and 0 outside the face.
     */
    values: number[];
    /**
     * Whether each grid point lies inside the face.
     */
    inside: boolean[];
    /**
     * The run and where the grid lies.
     */
    report: ReactionDiffusionFieldReport;
}

/**
 * How many outlines a `patterns.reactionDiffusion` method traced, besides the run.
 */
export interface ReactionDiffusionOutlines extends ReactionDiffusionRun {
    /**
     * The outlines traced at the level.
     */
    loops: number;
    /**
     * The outlines smaller than `minimumArea`, or than a hundredth of a grid cell, left out with every
     * outline inside them.
     */
    tinyLoops: number;
    /**
     * The outlines with a stretch drawn as straight segments, though `bspline` was asked, because it
     * had too little room for a curve.
     */
    straightened: number;
    /**
     * The outlines (for regions, the regions) no wire could be made of; 0 on a run that went well.
     */
    failed: number;
}

/**
 * What `patterns.reactionDiffusion.contoursWithReport` traced.
 */
export interface ReactionDiffusionContoursReport extends ReactionDiffusionOutlines {
    /**
     * The least distance between two outlines, in model units; the spacing when none comes nearer.
     */
    smallestGap: number;
}

/**
 * What `patterns.reactionDiffusion.regionsWithReport` made.
 */
export interface ReactionDiffusionRegionsReport extends ReactionDiffusionOutlines {
    /**
     * The side of the outlines that became faces.
     */
    phase: ReactionDiffusionPhase;
    /**
     * The faces made, one a region.
     */
    regions: number;
}

/**
 * What `patterns.reactionDiffusion.perforateWithReport` cut.
 */
export interface ReactionDiffusionPerforationReport extends ReactionDiffusionOutlines {
    /**
     * The side of the outlines that was cut out.
     */
    phase: ReactionDiffusionPhase;
    /**
     * The holes cut.
     */
    holes: number;
    /**
     * The holes left out for coming closer than `minimumWeb` to a larger hole.
     */
    droppedForWeb: number;
    /**
     * The holes left out because they ran around a hole of the face, or as circles came closer than
     * `margin` to its edges or had their center outside it.
     */
    droppedForMargin: number;
    /**
     * The regions of the other side inside the holes cut, which fall out with them.
     */
    islandsLost: number;
    /**
     * With a hole cut, the least hole's area, in square model units.
     */
    smallestHole?: number;
    /**
     * With a hole cut, the least distance from a hole to the face's edges, in model units.
     */
    smallestMargin?: number;
    /**
     * With two holes or more, the least width of material between two holes, in model units; the
     * spacing when none comes nearer.
     */
    narrowestWeb?: number;
}

/**
 * The wires `patterns.reactionDiffusion.contoursWithReport` traced, with its report.
 */
export interface ShapeWithReactionDiffusionContoursReport<T> {
    /**
     * The compound of the closed wires.
     */
    shape: T;
    /**
     * What was traced.
     */
    report: ReactionDiffusionContoursReport;
}

/**
 * The faces `patterns.reactionDiffusion.regionsWithReport` made, with its report.
 */
export interface ShapeWithReactionDiffusionRegionsReport<T> {
    /**
     * The compound of the faces.
     */
    shape: T;
    /**
     * What was made.
     */
    report: ReactionDiffusionRegionsReport;
}

/**
 * The face `patterns.reactionDiffusion.perforateWithReport` perforated, with its report.
 */
export interface ShapeWithReactionDiffusionPerforationReport<T> {
    /**
     * The face with its holes.
     */
    shape: T;
    /**
     * What was cut.
     */
    report: ReactionDiffusionPerforationReport;
}
