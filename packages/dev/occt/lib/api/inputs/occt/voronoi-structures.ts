import type { Base } from "@bitbybit-dev/base";
import { voronoiBeamBuildEnum, voronoiCoincidentSeedsEnum, voronoiOutsideSeedsEnum, voronoiShrinkEnum, voronoiWallEnum, voronoiWindowsEnum } from "./enums";

/**
 * A convex solid and seeds for `patterns.voronoi.frames3d` and `patterns.voronoi.frames3dWithReport`, which build every
 * face between the seeds' Voronoi cells once with a window, or with a `wall` each cell as a hollow solid.
 */
export class VoronoiFrames3dDto<T> {
    constructor(shape?: T, seeds?: Base.Point3[], weights?: number[], sizes?: number[], shrink?: voronoiShrinkEnum, scale?: number, inset?: number, radius?: number, wall?: voronoiWallEnum, thickness?: number, wallInset?: number, walls?: boolean, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (sizes !== undefined) { this.sizes = sizes; }
        if (shrink !== undefined) { this.shrink = shrink; }
        if (scale !== undefined) { this.scale = scale; }
        if (inset !== undefined) { this.inset = inset; }
        if (radius !== undefined) { this.radius = radius; }
        if (wall !== undefined) { this.wall = wall; }
        if (thickness !== undefined) { this.thickness = thickness; }
        if (wallInset !== undefined) { this.wallInset = wallInset; }
        if (walls !== undefined) { this.walls = walls; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The convex solid the cells fill, such as a box; a solid that is not convex of planar faces is
     * refused.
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
     * Per-seed values for `scale` or `inset`, a face taking its cells' mean: scales from 0 to 1, whole up
     * to 0.001, or insets of at least the solid's tolerance.
     * @default []
     */
    sizes?: number[] | undefined = [];
    /**
     * Whether each window is its face scaled about the face's centroid, or its face with every edge
     * moved inward by `inset`.
     * @default scale
     */
    shrink?: voronoiShrinkEnum | undefined = voronoiShrinkEnum.scale;
    /**
     * With `shrink` `scale`, the factor each face is scaled by for its window, from 0.001 to 0.999.
     * @default 0.8
     * @minimum 0.001
     * @maximum 0.999
     * @step 0.05
     */
    scale?: number | undefined = 0.8;
    /**
     * With `shrink` `inset`, how far each edge of a face moves inward for its window, in model units,
     * so each frame's border is that wide.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    inset?: number | undefined = 0.1;
    /**
     * The radius each window's corners are rounded to, in model units; a tight corner takes the
     * largest that fits. 0 leaves corners sharp, as a `wall` needs.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 0;
    /**
     * Whether to frame each face flat, or make each cell a hollow wall, its inside scaled by
     * `thickness` or inset by `wallInset` and each window a tunnel through it.
     * @default none
     */
    wall?: voronoiWallEnum | undefined = voronoiWallEnum.none;
    /**
     * With `wall` `scale`, the wall's share of its cell: the inside is the cell scaled toward its
     * centroid by 1 less the share.
     * @default 0.1
     * @minimum 0.001
     * @maximum 0.999
     * @step 0.05
     */
    thickness?: number | undefined = 0.1;
    /**
     * With `wall` `inset`, how far every face of a cell moves inward for its inside, in model units,
     * so each wall is that thick.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    wallInset?: number | undefined = 0.1;
    /**
     * Whether to also frame the cells' faces on the solid's boundary; with a `wall`, whether those
     * faces get windows or stay closed.
     * @default true
     */
    walls?: boolean | undefined = true;
    /**
     * What to do with a seed outside the solid: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds closer than a hundred-thousandth of the solid's box diagonal: refuse them,
     * or merge each into the first.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
/**
 * A planar face and seeds for `patterns.voronoi.beams2d` and `patterns.voronoi.beams2dWithReport`, which put a beam on
 * every edge of the seeds' Voronoi cells, with a sphere at each node.
 */
export class VoronoiBeams2dDto<F> {
    constructor(face?: F, seeds?: Base.Point3[], weights?: number[], sizes?: number[], radius?: number, sides?: number, nodeRadius?: number, build?: voronoiBeamBuildEnum, walls?: boolean, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (face !== undefined) { this.face = face; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (sizes !== undefined) { this.sizes = sizes; }
        if (radius !== undefined) { this.radius = radius; }
        if (sides !== undefined) { this.sides = sides; }
        if (nodeRadius !== undefined) { this.nodeRadius = nodeRadius; }
        if (build !== undefined) { this.build = build; }
        if (walls !== undefined) { this.walls = walls; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The planar face the cells fill. Its edges may be curved and it may have holes; curved pieces of
     * its boundary get no beam.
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
     * One radius a seed for `radius`, at least a ten-millionth; a beam takes the mean of the cells it
     * lies between, so a field can grade the beams.
     * @default []
     */
    sizes?: number[] | undefined = [];
    /**
     * The radius of every beam, in model units, at least a ten-millionth.
     * @default 0.05
     * @minimum 0.0000001
     * @maximum Infinity
     * @step 0.01
     */
    radius?: number | undefined = 0.05;
    /**
     * 0 for round beams, or from 3 to 12 for beams with that many flat sides.
     * @default 0
     * @minimum 0
     * @maximum 12
     * @step 1
     */
    sides?: number | undefined = 0;
    /**
     * The radius of the sphere at each node, in model units, 0 for none. Left out, each node takes the
     * radius of its widest beam.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    nodeRadius?: number | undefined;
    /**
     * Whether to build the beams and spheres as solids, or only the edges the beams follow.
     * @default solids
     */
    build?: voronoiBeamBuildEnum | undefined = voronoiBeamBuildEnum.solids;
    /**
     * Whether to also put beams on the cells' edges that lie on the face's boundary.
     * @default true
     */
    walls?: boolean | undefined = true;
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
 * A convex solid and seeds for `patterns.voronoi.beams3d` and `patterns.voronoi.beams3dWithReport`, which put a beam on
 * every edge of the seeds' Voronoi cells, with a sphere at each node.
 */
export class VoronoiBeams3dDto<T> {
    constructor(shape?: T, seeds?: Base.Point3[], weights?: number[], sizes?: number[], radius?: number, sides?: number, nodeRadius?: number, build?: voronoiBeamBuildEnum, walls?: boolean, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (sizes !== undefined) { this.sizes = sizes; }
        if (radius !== undefined) { this.radius = radius; }
        if (sides !== undefined) { this.sides = sides; }
        if (nodeRadius !== undefined) { this.nodeRadius = nodeRadius; }
        if (build !== undefined) { this.build = build; }
        if (walls !== undefined) { this.walls = walls; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The convex solid the cells fill, such as a box; a solid that is not convex of planar faces is
     * refused.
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
     * One radius a seed for `radius`, at least a ten-millionth; a beam takes the mean of the cells
     * around its edge, so a field can grade the beams.
     * @default []
     */
    sizes?: number[] | undefined = [];
    /**
     * The radius of every beam, in model units, at least a ten-millionth.
     * @default 0.05
     * @minimum 0.0000001
     * @maximum Infinity
     * @step 0.01
     */
    radius?: number | undefined = 0.05;
    /**
     * 0 for round beams, or from 3 to 12 for beams with that many flat sides.
     * @default 0
     * @minimum 0
     * @maximum 12
     * @step 1
     */
    sides?: number | undefined = 0;
    /**
     * The radius of the sphere at each node, in model units, 0 for none. Left out, each node takes the
     * radius of its widest beam.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    nodeRadius?: number | undefined;
    /**
     * Whether to build the beams and spheres as solids, or only the edges the beams follow.
     * @default solids
     */
    build?: voronoiBeamBuildEnum | undefined = voronoiBeamBuildEnum.solids;
    /**
     * Whether to also put beams on the cells' edges that lie on the solid's boundary.
     * @default true
     */
    walls?: boolean | undefined = true;
    /**
     * What to do with a seed outside the solid: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds closer than a hundred-thousandth of the solid's box diagonal: refuse them,
     * or merge each into the first.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
/**
 * A solid and seeds for `patterns.voronoi.foam` and `patterns.voronoi.foamWithReport`, which make the solid into
 * foam: one solid holding a void in each seed's Voronoi cell, sealed or joined through windows.
 */
export class VoronoiFoamDto<T> {
    constructor(shape?: T, seeds?: Base.Point3[], weights?: number[], sizes?: number[], shrink?: voronoiShrinkEnum, scale?: number, inset?: number, skin?: number, windows?: voronoiWindowsEnum, windowScale?: number, windowInset?: number, wallWindows?: boolean, outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (sizes !== undefined) { this.sizes = sizes; }
        if (shrink !== undefined) { this.shrink = shrink; }
        if (scale !== undefined) { this.scale = scale; }
        if (inset !== undefined) { this.inset = inset; }
        if (skin !== undefined) { this.skin = skin; }
        if (windows !== undefined) { this.windows = windows; }
        if (windowScale !== undefined) { this.windowScale = windowScale; }
        if (windowInset !== undefined) { this.windowInset = windowInset; }
        if (wallWindows !== undefined) { this.wallWindows = wallWindows; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The one solid the foam fills. In a solid that is not convex of planar faces, only cells wholly
     * inside it get a void.
     * @default undefined
     */
    shape!: T;
    /**
     * The points the cells grow from, one cell and its void a seed, each inside the solid.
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
     * Per-seed values for the voids' `scale` or `inset`: scales from 0 to 1, solid up to 0.001, or insets
     * of at least the solid's tolerance.
     * @default []
     */
    sizes?: number[] | undefined = [];
    /**
     * Whether each void is its cell scaled about the cell's centroid, or its cell with every face moved
     * inward by `inset`.
     * @default scale
     */
    shrink?: voronoiShrinkEnum | undefined = voronoiShrinkEnum.scale;
    /**
     * With `shrink` `scale`, the factor each cell is scaled by for its void, from 0.001 to 0.999.
     * @default 0.8
     * @minimum 0.001
     * @maximum 0.999
     * @step 0.05
     */
    scale?: number | undefined = 0.8;
    /**
     * With `shrink` `inset`, how far each face of a cell moves inward for its void, in model units, so
     * two neighbouring voids are their two insets apart.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    inset?: number | undefined = 0.1;
    /**
     * How far every void keeps from the solid's outside, in model units. Left out, 0 for scaled voids
     * and the inset for inset ones.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    skin?: number | undefined;
    /**
     * Whether the voids stay sealed, or open into each other through a window in each face two voids
     * share, scaled by `windowScale` or inset by `windowInset`.
     * @default none
     */
    windows?: voronoiWindowsEnum | undefined = voronoiWindowsEnum.none;
    /**
     * With `windows` `scale`, the factor each shared face is scaled by about its centroid for its
     * window.
     * @default 0.5
     * @minimum 0.001
     * @maximum 0.999
     * @step 0.05
     */
    windowScale?: number | undefined = 0.5;
    /**
     * With `windows` `inset`, how far each edge of a shared face moves inward for its window, in model
     * units.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    windowInset?: number | undefined = 0.1;
    /**
     * With `windows`, whether the voids also open through the solid's own faces, in a box or a convex
     * solid of planar faces.
     * @default false
     */
    wallWindows?: boolean | undefined = false;
    /**
     * What to do with a seed outside the solid: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds that coincide, or with windows seeds closer than a hundred-thousandth of
     * the solid's box diagonal: refuse them, or merge each into the first of them.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
/**
 * A convex solid and seeds for `patterns.voronoi.compSolid`, which builds the seeds' Voronoi cells as one compsolid
 * whose cells share every face they meet along.
 */
export class VoronoiCompSolidDto<T> {
    constructor(shape?: T, seeds?: Base.Point3[], weights?: number[], outsideSeeds?: voronoiOutsideSeedsEnum, coincidentSeeds?: voronoiCoincidentSeedsEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (seeds !== undefined) { this.seeds = seeds; }
        if (weights !== undefined) { this.weights = weights; }
        if (outsideSeeds !== undefined) { this.outsideSeeds = outsideSeeds; }
        if (coincidentSeeds !== undefined) { this.coincidentSeeds = coincidentSeeds; }
    }
    /**
     * The convex solid the cells fill, such as a box; a solid that is not convex of planar faces is
     * refused.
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
     * What to do with a seed outside the solid: refuse it, or drop it and report its cell as `dropped`.
     * @default refuse
     */
    outsideSeeds?: voronoiOutsideSeedsEnum | undefined = voronoiOutsideSeedsEnum.refuse;
    /**
     * What to do with seeds closer than a hundred-thousandth of the solid's box diagonal: refuse them,
     * or merge each into the first.
     * @default refuse
     */
    coincidentSeeds?: voronoiCoincidentSeedsEnum | undefined = voronoiCoincidentSeedsEnum.refuse;
}
