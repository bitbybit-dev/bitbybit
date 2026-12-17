import type { Base } from "@bitbybit-dev/base";
import type * as Models from "../../models";
import { patternAffectorModeEnum, patternCombineEnum, patternFalloffEnum } from "./enums";

/**
 * A shape and how far and how strongly it reaches, for `patterns.fields.affector`, which makes it an affector that
 * grades Voronoi seeds, sizes, weights or factors, reaction-diffusion patterns and differential growth.
 */
export class PatternAffectorDto<T> {
    constructor(shape?: T, radius?: number, strength?: number, falloff?: patternFalloffEnum, mode?: patternAffectorModeEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (radius !== undefined) { this.radius = radius; }
        if (strength !== undefined) { this.strength = strength; }
        if (falloff !== undefined) { this.falloff = falloff; }
        if (mode !== undefined) { this.mode = mode; }
    }
    /**
     * The shape whose nearness grades the pattern: points as vertices, curves, faces, shells or solids.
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
    falloff?: patternFalloffEnum | undefined = patternFalloffEnum.linear;
    /**
     * Whether a solid or closed shell gives full influence inside it, or falls off with the distance to
     * its boundary on both sides.
     * @default auto
     */
    mode?: patternAffectorModeEnum | undefined = patternAffectorModeEnum.auto;
}
/**
 * Points and affectors for `patterns.fields.field`, which gives the affectors' combined influence at each point,
 * mapped onto a range.
 */
export class PatternFieldDto<T> {
    constructor(points?: Base.Point3[], affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum, from?: number, to?: number) {
        if (points !== undefined) { this.points = points; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
        if (from !== undefined) { this.from = from; }
        if (to !== undefined) { this.to = to; }
    }
    /**
     * The points to read the field at, such as the seeds of the Voronoi cells it should grade.
     * @default undefined
     */
    points!: Base.Point3[];
    /**
     * The affectors, each made by `patterns.fields.affector`. Left empty, the field is `from` at every point.
     * @default []
     */
    affectors?: Models.OCCT.PatternAffector<T>[] | undefined = [];
    /**
     * How the influences of several affectors combine at a point.
     * @default max
     */
    combine?: patternCombineEnum | undefined = patternCombineEnum.max;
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
