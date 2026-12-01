import type { Base, OCCT } from "../../inputs";
import type { VoronoiCell2d, VoronoiCell3d, VoronoiCellBase, VoronoiPiece, VoronoiReport } from "./voronoi";

/**
 * One piece `patterns.voronoi.frames3d` built: a flat frame, the face between two cells or between a
 * cell and the solid's boundary with its window, or with a `wall` one cell's hollow solid.
 */
export interface VoronoiFramePiece extends VoronoiPiece {
    /**
     * For a flat frame with `shrink` `scale`, the scale its window was made with: the setting, or the
     * mean of its cells' sizes after the rule that keeps a face whole or caps it at 0.999.
     */
    scale?: number;
    /**
     * For a flat frame with `shrink` `inset`, the inset its window was made with: the setting, or the
     * mean of its cells' sizes.
     */
    inset?: number;
    /**
     * For a flat frame, whether it has a window; a face too small for one, or closed by its size, stays
     * whole. Left out with a `wall`.
     */
    window?: boolean;
    /**
     * With a `wall`, whether the cell is hollow; a cell its wall would leave nothing of stays solid.
     */
    hollow?: boolean;
    /**
     * With a `wall`, how many windows the cell opens.
     */
    windows?: number;
    /**
     * With a `wall`, how many of the cell's windows were closed: a face too small for its window at
     * either end, or one whose neighbour stayed solid.
     */
    closedWindows?: number;
}

/**
 * What `patterns.voronoi.frames3d` built for each seed's cell and each frame or hollow cell.
 */
export interface VoronoiFramesReport extends VoronoiReport<VoronoiCell3d> {
    /**
     * One entry a child of the compound, in order: a frame, or with a `wall` a cell.
     */
    pieces: VoronoiFramePiece[];
}

/**
 * One piece `patterns.voronoi.beams2d` or `patterns.voronoi.beams3d` built: a beam or the sphere at a
 * node.
 */
export interface VoronoiBeamPiece extends VoronoiPiece {
    /**
     * For a beam, its position in the report's `struts`; left out for a sphere.
     */
    strut?: number;
    /**
     * For a sphere, its node's position in the report's `nodes`; left out for a beam.
     */
    node?: number;
    /**
     * The beam's or the sphere's radius.
     */
    radius: number;
}

/**
 * The beams as plain data, ready for analysis or a lattice of another kind: the nodes, the struts
 * between them and their radii.
 */
export interface VoronoiBeamGraph {
    /**
     * Every end of a beam once, ends that coincide joined into one node.
     */
    nodes: Base.Point3[];
    /**
     * One pair of node positions a beam, from its edge's start to its end.
     */
    struts: [number, number][];
    /**
     * One radius a beam, in the order of `struts`.
     */
    radii: number[];
    /**
     * One radius a node, in the order of `nodes`: its sphere's, or its widest beam's.
     */
    nodeRadii: number[];
}

/**
 * What `patterns.voronoi.beams2d` or `patterns.voronoi.beams3d` built for each seed's cell and each
 * beam and sphere, with the beams as a graph.
 */
export interface VoronoiBeamsReport<C extends VoronoiCellBase> extends VoronoiReport<C>, VoronoiBeamGraph {
    /**
     * One entry a child of the compound: the beams first, then the spheres.
     */
    pieces: VoronoiBeamPiece[];
    /**
     * How many curved pieces of a face's boundary, such as the arcs of a hole, got no beam.
     */
    skippedCurves: number;
}

/**
 * What `patterns.voronoi.beams2d` built in a face, with each cell's area.
 */
export type VoronoiBeamsReport2d = VoronoiBeamsReport<VoronoiCell2d>;

/**
 * What `patterns.voronoi.beams3d` built in a solid, with each cell's volume.
 */
export type VoronoiBeamsReport3d = VoronoiBeamsReport<VoronoiCell3d>;

/**
 * What became of a cell's void in `patterns.voronoi.foam`: `made`; `closed`, its size of 0.001 or less
 * or a shrink that left nothing; `notInside`, a cell not wholly inside a solid that is not convex;
 * `tooClose`, a void nearer the solid's outside than the skin; `noCell`, its seed has no built cell.
 */
export type VoronoiVoidFate = "made" | "closed" | "notInside" | "tooClose" | "noCell";

/**
 * One seed's cell in a foam, with its void.
 */
export interface VoronoiFoamCell extends VoronoiCell3d {
    /**
     * The void's exact volume, or null when the cell has none.
     */
    void: number | null;
    /**
     * Whether the void was made, and why not.
     */
    voidFate: VoronoiVoidFate;
    /**
     * With `shrink` `scale`, the scale the void was made with; left out for a cell with no void.
     */
    scale?: number;
    /**
     * With `shrink` `inset`, the inset the void was made with; left out for a cell with no void.
     */
    inset?: number;
    /**
     * How many windows the cell's void opens; 0 without `windows`.
     */
    windows: number;
}

/**
 * What `patterns.voronoi.foam` made of each seed's cell, the skin it kept and the windows it opened.
 */
export interface VoronoiFoamReport extends VoronoiReport<VoronoiFoamCell> {
    /**
     * The distance every void keeps from the solid's outside.
     */
    skin: number;
    /**
     * How many windows join two voids.
     */
    windows: number;
    /**
     * How many windows open a void through the solid's own faces.
     */
    wallWindows: number;
}

/**
 * The frames `patterns.voronoi.frames3dWithReport` built, with their report.
 */
export interface ShapeWithVoronoiFramesReport<T> {
    /**
     * The compound of the frames, or with a `wall` of the hollow cells.
     */
    shape: T;
    /**
     * What was built for each seed and frame.
     */
    report: VoronoiFramesReport;
}

/**
 * The beams `patterns.voronoi.beams2dWithReport` built in a face, with their report and graph.
 */
export interface ShapeWithVoronoiBeamsReport2d<T> {
    /**
     * The compound of the beams and spheres, or of the edges with `build` `graph`.
     */
    shape: T;
    /**
     * What was built for each seed, beam and sphere, and the beams as a graph.
     */
    report: VoronoiBeamsReport2d;
}

/**
 * The beams `patterns.voronoi.beams3dWithReport` built in a solid, with their report and graph.
 */
export interface ShapeWithVoronoiBeamsReport3d<T> {
    /**
     * The compound of the beams and spheres, or of the edges with `build` `graph`.
     */
    shape: T;
    /**
     * What was built for each seed, beam and sphere, and the beams as a graph.
     */
    report: VoronoiBeamsReport3d;
}

/**
 * The foam `patterns.voronoi.foamWithReport` made, with its report.
 */
export interface ShapeWithVoronoiFoamReport<T> {
    /**
     * The one solid, its voids as inner shells, those joined through windows one shell a group.
     */
    shape: T;
    /**
     * What became of each seed's cell and void, the skin kept and the windows opened.
     */
    report: VoronoiFoamReport;
}

/**
 * An affector `patterns.voronoi.affector` made: a shape whose nearness grades seeds, sizes, weights or
 * factors through `patterns.voronoi.field` and the seed methods.
 */
export interface VoronoiAffector<T> {
    /**
     * The shape whose nearness counts.
     */
    shape: T;
    /**
     * How far its influence reaches, in model units.
     */
    radius: number;
    /**
     * Its influence at the shape itself, from 0 to 1.
     */
    strength: number;
    /**
     * How its influence falls from `strength` to 0 at `radius`.
     */
    falloff: OCCT.voronoiFalloffEnum;
    /**
     * How its shape is measured.
     */
    mode: OCCT.voronoiAffectorModeEnum;
}
