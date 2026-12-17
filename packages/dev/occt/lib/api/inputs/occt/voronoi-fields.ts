import type * as Models from "../../models";
import { patternCombineEnum, voronoiSeedMethodEnum } from "./enums";
import { PatternAffectorDto, PatternFieldDto } from "./pattern-fields";

/**
 * A shape and how far and how strongly it reaches, the inputs of `patterns.fields.affector`.
 * @deprecated Use `PatternAffectorDto`, the inputs of `patterns.fields.affector`; this name goes in the next major version.
 */
export const VoronoiAffectorDto = PatternAffectorDto;
/**
 * A shape and how far and how strongly it reaches, the inputs of `patterns.fields.affector`.
 * @deprecated Use `PatternAffectorDto`, the inputs of `patterns.fields.affector`; this name goes in the next major version.
 */
export type VoronoiAffectorDto<T> = PatternAffectorDto<T>;
/**
 * Points and affectors, the inputs of `patterns.fields.field`.
 * @deprecated Use `PatternFieldDto`, the inputs of `patterns.fields.field`; this name goes in the next major version.
 */
export const VoronoiFieldDto = PatternFieldDto;
/**
 * Points and affectors, the inputs of `patterns.fields.field`.
 * @deprecated Use `PatternFieldDto`, the inputs of `patterns.fields.field`; this name goes in the next major version.
 */
export type VoronoiFieldDto<T> = PatternFieldDto<T>;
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
     * With `grid`, the distance between neighboring grid points, in model units.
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
     * How many rounds of Lloyd relaxation move each seed to its cell's center, evening the cells out;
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
     * The affectors that grade the `poisson` spacing, each made by `patterns.fields.affector`.
     * @default []
     */
    affectors?: Models.OCCT.PatternAffector<T>[] | undefined = [];
    /**
     * How the influences of several affectors combine at a point.
     * @default max
     */
    combine?: patternCombineEnum | undefined = patternCombineEnum.max;
}
/**
 * A planar face and how to place seeds in it, for `patterns.voronoi.seeds2d`.
 */
export class VoronoiSeeds2dDto<F, T> extends VoronoiSeedsSharedDto<T> {
    constructor(face?: F, method?: voronoiSeedMethodEnum, count?: number, spacing?: number, jitter?: number, maxSpacing?: number, minSpacing?: number, relax?: number, seed?: number, fieldResolution?: number, affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum) {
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
    constructor(shape?: T, method?: voronoiSeedMethodEnum, count?: number, spacing?: number, jitter?: number, maxSpacing?: number, minSpacing?: number, relax?: number, seed?: number, fieldResolution?: number, affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum) {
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
