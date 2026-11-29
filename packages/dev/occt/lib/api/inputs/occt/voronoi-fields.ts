import type { Base } from "@bitbybit-dev/base";
import type * as Models from "../../models";
import { voronoiAffectorModeEnum, voronoiCombineEnum, voronoiFalloffEnum, voronoiSeedMethodEnum } from "./enums";

/**
 * A shape and how far and how strongly it reaches, for `patterns.voronoi.affector`, which makes it an affector that
 * grades seeds, sizes, weights or factors.
 */
export class VoronoiAffectorDto<T> {
    constructor(shape?: T, radius?: number, strength?: number, falloff?: voronoiFalloffEnum, mode?: voronoiAffectorModeEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (radius !== undefined) { this.radius = radius; }
        if (strength !== undefined) { this.strength = strength; }
        if (falloff !== undefined) { this.falloff = falloff; }
        if (mode !== undefined) { this.mode = mode; }
    }
    /**
     * The shape whose nearness grades the cells: points as vertices, curves, faces, shells or solids.
     * @default undefined
     */
    shape!: T;
    /**
     * How far the influence reaches from the shape, in model units; from this distance on it is 0.
     * @default 1
     * @minimum 0.0000001
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 1;
    /**
     * The influence at the shape itself, from 0 to 1, which the falloff carries down to 0 at `radius`.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.05
     */
    strength?: number | undefined = 1;
    /**
     * How the influence falls from `strength` at the shape to 0 at `radius`.
     * @default linear
     */
    falloff?: voronoiFalloffEnum | undefined = voronoiFalloffEnum.linear;
    /**
     * Whether a solid or closed shell gives full influence inside it, or falls off with the distance to
     * its boundary on both sides.
     * @default auto
     */
    mode?: voronoiAffectorModeEnum | undefined = voronoiAffectorModeEnum.auto;
}
/**
 * Points and affectors for `patterns.voronoi.field`, which gives the affectors' combined influence at each point,
 * mapped onto a range.
 */
export class VoronoiFieldDto<T> {
    constructor(points?: Base.Point3[], affectors?: Models.OCCT.VoronoiAffector<T>[], combine?: voronoiCombineEnum, from?: number, to?: number) {
        if (points !== undefined) { this.points = points; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
        if (from !== undefined) { this.from = from; }
        if (to !== undefined) { this.to = to; }
    }
    /**
     * The points to read the field at, such as the seeds of the cells it should grade.
     * @default undefined
     */
    points!: Base.Point3[];
    /**
     * The affectors, each made by `patterns.voronoi.affector`. Left empty, the field is `from` at every point.
     * @default []
     */
    affectors?: Models.OCCT.VoronoiAffector<T>[] | undefined = [];
    /**
     * How the influences of several affectors combine at a point.
     * @default max
     */
    combine?: voronoiCombineEnum | undefined = voronoiCombineEnum.max;
    /**
     * The value a point out of every affector's reach gets, an influence of 0.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    from?: number | undefined = 0;
    /**
     * The value a point at full influence gets, an influence of 1; the values between follow linearly.
     * @default 1
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    to?: number | undefined = 1;
}
/**
 * How to place seeds and grade their spacing, shared by `patterns.voronoi.seeds2d` and
 * `patterns.voronoi.seeds3d`.
 */
export abstract class VoronoiSeedsSharedDto<T> {
    /**
     * How the seeds are placed: uniformly at random, on a jittered grid, or evenly spaced by Poisson
     * sampling.
     * @default random
     */
    method?: voronoiSeedMethodEnum | undefined = voronoiSeedMethodEnum.random;
    /**
     * With `random`, how many seeds to place.
     * @default 100
     * @minimum 0
     * @maximum 1000000
     * @step 1
     */
    count?: number | undefined = 100;
    /**
     * With `grid`, the distance between neighbouring grid points, in model units.
     * @default 0.1
     * @minimum 0.0000001
     * @maximum Infinity
     * @step 0.1
     */
    spacing?: number | undefined = 0.1;
    /**
     * With `grid`, how far each seed moves from its grid point at random, as a share of `spacing` from
     * 0 to 1.
     * @default 0
     * @minimum 0
     * @maximum 1
     * @step 0.05
     */
    jitter?: number | undefined = 0;
    /**
     * With `poisson`, the spacing between seeds where the affectors' field is 0, in model units.
     * @default 0.1
     * @minimum 0.0000001
     * @maximum Infinity
     * @step 0.1
     */
    maxSpacing?: number | undefined = 0.1;
    /**
     * With `poisson`, the spacing where the field is 1, in model units. Left out, it is `maxSpacing`,
     * so the spacing is even.
     * @default undefined
     * @optional true
     * @minimum 0.0000001
     * @maximum Infinity
     * @step 0.1
     */
    minSpacing?: number | undefined;
    /**
     * How many rounds of Lloyd relaxation move each seed to its cell's centre, evening the cells out;
     * at most 100.
     * @default 0
     * @minimum 0
     * @maximum 100
     * @step 1
     */
    relax?: number | undefined = 0;
    /**
     * The number the random draws start from; the same number gives the same seeds.
     * @default 0
     * @minimum 0
     * @maximum 9007199254740991
     * @step 1
     */
    seed?: number | undefined = 0;
    /**
     * With `poisson` and affectors, how many points along the longest side the field is sampled at,
     * from 2 to 256; 0 reads it exactly, which is slower.
     * @default 32
     * @minimum 0
     * @maximum 256
     * @step 1
     */
    fieldResolution?: number | undefined = 32;
    /**
     * The affectors that grade the `poisson` spacing, each made by `patterns.voronoi.affector`.
     * @default []
     */
    affectors?: Models.OCCT.VoronoiAffector<T>[] | undefined = [];
    /**
     * How the influences of several affectors combine at a point.
     * @default max
     */
    combine?: voronoiCombineEnum | undefined = voronoiCombineEnum.max;
}
/**
 * A planar face and how to place seeds in it, for `patterns.voronoi.seeds2d`.
 */
export class VoronoiSeeds2dDto<F, T> extends VoronoiSeedsSharedDto<T> {
    constructor(face?: F, method?: voronoiSeedMethodEnum, count?: number, spacing?: number, jitter?: number, maxSpacing?: number, minSpacing?: number, relax?: number, seed?: number, fieldResolution?: number, affectors?: Models.OCCT.VoronoiAffector<T>[], combine?: voronoiCombineEnum) {
        super();
        if (face !== undefined) { this.face = face; }
        if (method !== undefined) { this.method = method; }
        if (count !== undefined) { this.count = count; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (jitter !== undefined) { this.jitter = jitter; }
        if (maxSpacing !== undefined) { this.maxSpacing = maxSpacing; }
        if (minSpacing !== undefined) { this.minSpacing = minSpacing; }
        if (relax !== undefined) { this.relax = relax; }
        if (seed !== undefined) { this.seed = seed; }
        if (fieldResolution !== undefined) { this.fieldResolution = fieldResolution; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
    }
    /**
     * The planar face to place the seeds in. Its edges may be curved and it may have holes.
     * @default undefined
     */
    face!: F;
}
/**
 * A solid and how to place seeds in it, for `patterns.voronoi.seeds3d`.
 */
export class VoronoiSeeds3dDto<T> extends VoronoiSeedsSharedDto<T> {
    constructor(shape?: T, method?: voronoiSeedMethodEnum, count?: number, spacing?: number, jitter?: number, maxSpacing?: number, minSpacing?: number, relax?: number, seed?: number, fieldResolution?: number, affectors?: Models.OCCT.VoronoiAffector<T>[], combine?: voronoiCombineEnum) {
        super();
        if (shape !== undefined) { this.shape = shape; }
        if (method !== undefined) { this.method = method; }
        if (count !== undefined) { this.count = count; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (jitter !== undefined) { this.jitter = jitter; }
        if (maxSpacing !== undefined) { this.maxSpacing = maxSpacing; }
        if (minSpacing !== undefined) { this.minSpacing = minSpacing; }
        if (relax !== undefined) { this.relax = relax; }
        if (seed !== undefined) { this.seed = seed; }
        if (fieldResolution !== undefined) { this.fieldResolution = fieldResolution; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
    }
    /**
     * The solid to place the seeds in; one that is not convex of planar faces tests each point.
     * @default undefined
     */
    shape!: T;
}
