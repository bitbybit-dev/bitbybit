import type { Base } from "@bitbybit-dev/base";
import { voronoiCells2dOutputEnum, voronoiCells3dOutputEnum, voronoiCoincidentSeedsEnum, voronoiDelaunayOutputEnum, voronoiOutsideSeedsEnum, voronoiShrinkEnum } from "./enums";

/**
 * A planar face and seeds for `patterns.voronoi.cells2d` and `patterns.voronoi.cells2dWithReport`, which split the face
 * into the seeds' Voronoi cells, as faces or as edges.
 */
export class VoronoiCells2dDto<F> {
    constructor(face?: F, seeds?: Base.Point3[], weights?: number[], output?: voronoiCells2dOutputEnum, walls?: boolean, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (face !== undefined) { this.face = face; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (output !== undefined) { this.output = output; }
        if (walls !== undefined) { this.walls = walls; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The planar face the cells fill. Its edges may be curved and it may have holes; a face that is
     * not planar is refused.
     * @default undefined
     */
    face!: F;
    /**
     * The points the cells grow from, one cell a seed. Seeds off the face's plane are projected onto
     * it along its normal.
     * @default undefined
     */
    seeds!: Base.Point3[];
    /**
     * One weight a seed, in squared model units, making power cells: a heavier seed's cell grows, and
     * one far outweighed may have none. Left empty, all weigh the same.
     * @default []
     */
    weights?: number[] | undefined = [];
    /**
     * Whether to build one face a cell, or the cells' edges with each edge two cells share made once.
     * @default faces
     */
    output?: voronoiCells2dOutputEnum | undefined = voronoiCells2dOutputEnum.faces;
    /**
     * With `edges`, whether to also build the pieces of the face's boundary that close the cells. Faces
     * come out the same either way.
     * @default true
     */
    walls?: boolean | undefined = true;
    /**
     * What to do with a seed outside the face: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds that coincide, or for `edges` lie closer than a millionth of the face's
     * diagonal: refuse them, or merge each into the first of them.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
/**
 * A solid and seeds for `patterns.voronoi.cells3d` and `patterns.voronoi.cells3dWithReport`, which split the solid into
 * the seeds' Voronoi cells, as solids, faces or edges.
 */
export class VoronoiCells3dDto<T> {
    constructor(shape?: T, seeds?: Base.Point3[], weights?: number[], output?: voronoiCells3dOutputEnum, walls?: boolean, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (output !== undefined) { this.output = output; }
        if (walls !== undefined) { this.walls = walls; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The solid the cells fill, or a shape holding solids. Solids take any; faces and edges need one
     * convex solid of planar faces, such as a box.
     * @default undefined
     */
    shape!: T;
    /**
     * The points the cells grow from, one cell a seed, each inside the solid.
     * @default undefined
     */
    seeds!: Base.Point3[];
    /**
     * One weight a seed, in squared model units, making power cells: a heavier seed's cell grows, and
     * one far outweighed may have none. Left empty, all weigh the same.
     * @default []
     */
    weights?: number[] | undefined = [];
    /**
     * Whether to build one solid a cell, the cells' faces with each face two cells share made once, or
     * the cells' edges with each edge made once.
     * @default solids
     */
    output?: voronoiCells3dOutputEnum | undefined = voronoiCells3dOutputEnum.solids;
    /**
     * With `faces` or `edges`, whether to also build those lying on the solid's boundary. Solids come
     * out the same either way.
     * @default true
     */
    walls?: boolean | undefined = true;
    /**
     * What to do with a seed outside the solid: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds that coincide, or for `faces` and `edges` lie closer than a
     * hundred-thousandth of the solid's box diagonal: refuse them, or merge each into the first.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
/**
 * A planar face and seeds for `patterns.voronoi.delaunay2d` and `patterns.voronoi.delaunay2dWithReport`, which join the
 * seeds whose Voronoi cells meet in the face, by edges or by triangles.
 */
export class VoronoiDelaunay2dDto<F> {
    constructor(face?: F, seeds?: Base.Point3[], weights?: number[], output?: voronoiDelaunayOutputEnum, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (face !== undefined) { this.face = face; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (output !== undefined) { this.output = output; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The planar face the seeds' cells are cut to: two seeds are joined only where their cells meet
     * inside it. A face that is not planar is refused.
     * @default undefined
     */
    face!: F;
    /**
     * The points to join, one cell a seed. Seeds off the face's plane are projected onto it along its
     * normal, and the edges and triangles join the projections.
     * @default undefined
     */
    seeds!: Base.Point3[];
    /**
     * One weight a seed, in squared model units, making power cells: a heavier seed's cell grows, and
     * one far outweighed may have none. Left empty, all weigh the same.
     * @default []
     */
    weights?: number[] | undefined = [];
    /**
     * Whether to build an edge between every two seeds whose cells share an edge, or a triangle between
     * every three whose cells meet at a point.
     * @default edges
     */
    output?: voronoiDelaunayOutputEnum | undefined = voronoiDelaunayOutputEnum.edges;
    /**
     * What to do with a seed outside the face: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds closer than a millionth of the face's diagonal: refuse them, or merge each
     * into the first of them.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
/**
 * A planar face and seeds for `patterns.voronoi.perforate` and `patterns.voronoi.perforateWithReport`, which make a hole of
 * each seed's cell, shrunk by a scale or an inset and rounded at its corners.
 */
export class VoronoiPerforateDto<F> {
    constructor(face?: F, seeds?: Base.Point3[], weights?: number[], factors?: number[], shrink?: voronoiShrinkEnum, scale?: number, inset?: number, radius?: number, margin?: number, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (face !== undefined) { this.face = face; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (factors !== undefined) { this.factors = factors; }
        if (shrink !== undefined) { this.shrink = shrink; }
        if (scale !== undefined) { this.scale = scale; }
        if (inset !== undefined) { this.inset = inset; }
        if (radius !== undefined) { this.radius = radius; }
        if (margin !== undefined) { this.margin = margin; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The planar face to perforate, holes of its own included. A face that is not planar is refused.
     * @default undefined
     */
    face!: F;
    /**
     * The points whose cells become holes, one hole a seed. Seeds off the face's plane are projected onto
     * it along its normal.
     * @default undefined
     */
    seeds!: Base.Point3[];
    /**
     * One weight a seed, in squared model units, making power cells: a heavier seed's cell grows, and
     * one far outweighed may have none. Left empty, all weigh the same.
     * @default []
     */
    weights?: number[] | undefined = [];
    /**
     * Per-seed values for `scale` or `inset`: scales from 0 to 1, closed up to 0.001 and opened at most
     * to 0.999, or insets of at least the face's tolerance.
     * @default []
     */
    factors?: number[] | undefined = [];
    /**
     * Whether each hole is its cell scaled about the cell's centroid, or its cell with every edge moved
     * inward by `inset`.
     * @default scale
     */
    shrink?: voronoiShrinkEnum | undefined = voronoiShrinkEnum.scale;
    /**
     * With `shrink` `scale`, the factor each cell is scaled by, from 0.001 to 0.999; a hole's area is
     * its cell's times the factor squared.
     * @default 0.8
     * @minimum 0.001
     * @maximum 0.999
     * @step 0.05
     */
    scale?: number | undefined = 0.8;
    /**
     * With `shrink` `inset`, how far each edge of a cell moves inward, in model units, at least the
     * face's tolerance; bars between neighbouring holes are twice as wide.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    inset?: number | undefined = 0.1;
    /**
     * The radius each hole's corners are rounded to, in model units; a corner too tight for it takes
     * the largest radius that fits. 0 leaves corners sharp.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 0;
    /**
     * The least distance a hole keeps from the face's outline and its own holes, in model units. A hole
     * that would come closer is left out.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    margin?: number | undefined = 0;
    /**
     * What to do with a seed outside the face: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds that coincide: refuse them, or merge each into the first of them.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
