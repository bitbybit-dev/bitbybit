import type { Base } from "../../inputs";

/**
 * What became of a seed: `built`, its cell was made; `empty`, its cell holds no part of the face or
 * solid, as a seed far outweighed by its neighbours has none; `merged`, it was too close to an
 * earlier seed and merged into it; `dropped`, it lay outside and was dropped.
 */
export type VoronoiCellState = "built" | "empty" | "merged" | "dropped";

/**
 * Where a built cell lies against the face or solid: `inside`, cut to it exactly, with no boolean;
 * `crossing`, across its boundary, and cut to it by a boolean; `outside`, wholly beyond it.
 */
export type VoronoiCellPlacement = "inside" | "outside" | "crossing";

/**
 * What became of a seed's hole in `patterns.voronoi.perforate`: `made`; `consumed`, the scale or inset left
 * nothing of it, or its factor of 0.001 or less kept the cell closed; `tooClose`, it would have come
 * closer than the margin to the face's outline or its own holes; `noCell`, its seed has no built cell.
 */
export type VoronoiHoleFate = "made" | "consumed" | "tooClose" | "noCell";

/**
 * One piece of the shape a `voronoi` method made: a child of the compound, in order, or a hole of a
 * perforated face, in the order of its seeds.
 */
export interface VoronoiPiece {
    /**
     * The seeds whose cells the piece belongs to or lies between, as positions in the seed list: the
     * one cell of a face, solid or hole; the cells either side of an edge or face; every cell round an
     * edge in space; or the seeds a Delaunay edge or triangle joins.
     */
    seeds: number[];
    /**
     * The walls the piece lies on: the face's edges, numbered as `shapes.edge.getEdges` numbers them,
     * or the solid's faces, numbered as `shapes.face.getFaces` numbers them. Empty for a piece inside.
     */
    walls: number[];
}

/**
 * One seed's cell, as every `voronoi` report gives it.
 */
export interface VoronoiCellBase {
    /**
     * The seed's position in the seed list.
     */
    seed: number;
    /**
     * What became of the seed.
     */
    state: VoronoiCellState;
    /**
     * For a merged seed, the position of the seed it was merged into; left out otherwise.
     */
    mergedInto?: number;
    /**
     * For a built cell, where it lies against the face or solid; left out otherwise.
     */
    placement?: VoronoiCellPlacement;
    /**
     * For a built cell, its centroid; left out otherwise.
     */
    centroid?: Base.Point3;
    /**
     * The positions in the report's `pieces` of every piece the seed belongs to.
     */
    pieces: number[];
}

/**
 * One seed's cell in a face.
 */
export interface VoronoiCell2d extends VoronoiCellBase {
    /**
     * The cell's area, 0 for a cell not built. `patterns.voronoi.cells2d` gives it inside the face; the Delaunay
     * and perforation reports give a crossing cell's area before the face cuts it.
     */
    area: number;
}

/**
 * One seed's cell in a solid.
 */
export interface VoronoiCell3d extends VoronoiCellBase {
    /**
     * The cell's volume inside the solid, 0 for a cell not built.
     */
    volume: number;
}

/**
 * What became of one seed's hole.
 */
export interface VoronoiHole {
    /**
     * Whether the hole was made, and why not.
     */
    fate: VoronoiHoleFate;
    /**
     * For a made hole with `shrink` `scale`, the scale it was made with: the setting, or its seed's
     * factor, 0.999 for a factor of 0.999 or more.
     */
    scale?: number;
    /**
     * For a made hole with `shrink` `inset`, the inset it was made with: the setting, or its seed's
     * factor.
     */
    inset?: number;
    /**
     * For a made hole, its exact area, its rounded corners included.
     */
    area?: number;
    /**
     * For a made hole, how many of its corners took a smaller radius than the one asked, because it
     * did not fit.
     */
    reducedCorners?: number;
    /**
     * For a made hole, the smallest radius any of its corners took; the radius asked when none was
     * reduced.
     */
    smallestRadius?: number;
}

/**
 * One seed's cell in a perforated face, with its hole.
 */
export interface VoronoiPerforatedCell extends VoronoiCell2d {
    /**
     * What became of the seed's hole.
     */
    hole: VoronoiHole;
}

/**
 * What a `voronoi` method built, for each seed in the order of the seeds and for each piece of the
 * shape in its order, with the number of booleans it took.
 */
export interface VoronoiReport<C extends VoronoiCellBase> {
    /**
     * One entry a seed, in the order of the seeds.
     */
    cells: C[];
    /**
     * One entry a piece of the shape, in its order.
     */
    pieces: VoronoiPiece[];
    /**
     * How many cells crossed the face's or solid's boundary and were cut to it by a boolean; 0 when
     * every cell was cut exactly.
     */
    booleans: number;
}

/**
 * What `patterns.voronoi.cells2d` or `patterns.voronoi.delaunay2d` built in a face, with each cell's area.
 */
export type VoronoiReport2d = VoronoiReport<VoronoiCell2d>;

/**
 * What `patterns.voronoi.cells3d` built in a solid, with each cell's volume.
 */
export type VoronoiReport3d = VoronoiReport<VoronoiCell3d>;

/**
 * What `patterns.voronoi.perforate` made of each seed's cell and hole.
 */
export type VoronoiPerforationReport = VoronoiReport<VoronoiPerforatedCell>;

/**
 * A shape a `voronoi` method made in a face, with its report.
 */
export interface ShapeWithVoronoiReport2d<T> {
    /**
     * The compound of the pieces.
     */
    shape: T;
    /**
     * What was built for each seed and piece.
     */
    report: VoronoiReport2d;
}

/**
 * A shape `patterns.voronoi.cells3dWithReport` made in a solid, with its report.
 */
export interface ShapeWithVoronoiReport3d<T> {
    /**
     * The compound of the pieces.
     */
    shape: T;
    /**
     * What was built for each seed and piece.
     */
    report: VoronoiReport3d;
}

/**
 * A face `patterns.voronoi.perforateWithReport` perforated, with its report.
 */
export interface ShapeWithPerforationReport<T> {
    /**
     * The face with its holes.
     */
    shape: T;
    /**
     * What became of each seed's cell and hole.
     */
    report: VoronoiPerforationReport;
}
