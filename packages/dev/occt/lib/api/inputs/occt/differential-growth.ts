import type * as Models from "../../models";
import { patternCurvesEnum, patternCombineEnum } from "./enums";

/**
 * A planar face, a start and how to grow it, for `patterns.differentialGrowth.curve` and
 * `patterns.differentialGrowth.curveWithReport`, which grow the start into one long folded curve.
 */
export class DifferentialGrowthCurveDto<F, T> {
    constructor(face?: F, start?: T, spacing?: number, steps?: number, length?: number, seed?: number, curves?: patternCurvesEnum, tolerance?: number, startRadius?: number, affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum, from?: number, to?: number) {
        if (face !== undefined) { this.face = face; }
        if (start !== undefined) { this.start = start; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (steps !== undefined) { this.steps = steps; }
        if (length !== undefined) { this.length = length; }
        if (seed !== undefined) { this.seed = seed; }
        if (curves !== undefined) { this.curves = curves; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
        if (startRadius !== undefined) { this.startRadius = startRadius; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
        if (from !== undefined) { this.from = from; }
        if (to !== undefined) { this.to = to; }
    }
    /**
     * The planar face the curve grows in and never leaves. Its edges may be curved and it may have
     * holes; a face that is not planar is refused.
     * @default undefined
     */
    face!: F;
    /**
     * Where the curve starts, inside the face: a vertex starts a circle about it; an edge or a wire
     * grows from itself, an open one keeping its ends.
     * @default undefined
     */
    start!: T;
    /**
     * About how far the curve keeps from itself and from the face's edges, in model units. A smaller
     * spacing folds it more finely and takes longer.
     * @default 2
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 0.5
     */
    spacing?: number | undefined = 2;
    /**
     * The most steps the growth runs. It ends sooner when the curve reaches `length`, holds 20000
     * points, has done the most work a run may, or stops growing.
     * @default 2000
     * @minimum 1
     * @maximum 100000
     * @step 100
     */
    steps?: number | undefined = 2000;
    /**
     * The length of the grown nodes at which growth stops, in model units; a `bspline` curve is
     * slightly shorter. Left out, growth runs all its steps unless it stops growing.
     * @default undefined
     * @optional true
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 10
     */
    length?: number | undefined;
    /**
     * The number the random moves come from; the same number gives the same curve.
     * @default 1
     * @minimum 0
     * @maximum 9007199254740991
     * @step 1
     */
    seed?: number | undefined = 1;
    /**
     * Whether the curve is smooth curves near its nodes or straight segments between them. A stretch
     * of a curve that would leave the face or cross itself is drawn straight.
     * @default bspline
     */
    curves?: patternCurvesEnum | undefined = patternCurvesEnum.bspline;
    /**
     * With `bspline` curves, the most the curve may stray from the grown nodes, in model units; 0.15
     * of `spacing` when left out. Refused with `polyline` curves.
     * @default undefined
     * @optional true
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 0.05
     */
    tolerance?: number | undefined;
    /**
     * With a vertex as `start`, the radius of the circle the curve starts as, in model units. Left
     * out, it is `spacing`. Any other start refuses it.
     * @default undefined
     * @optional true
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 0.5
     */
    startRadius?: number | undefined;
    /**
     * The affectors that set how fast the curve grows across the face, each made by
     * `patterns.fields.affector`. Left empty, it grows at the same rate everywhere.
     * @default []
     */
    affectors?: Models.OCCT.PatternAffector<T>[] | undefined = [];
    /**
     * How the influences of several affectors combine at a point.
     * @default max
     */
    combine?: patternCombineEnum | undefined = patternCombineEnum.max;
    /**
     * With affectors, the growth rate where their field is 0, from 0 (no growth) to 1 (full growth).
     * @default 0
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    from?: number | undefined = 0;
    /**
     * With affectors, the growth rate where their field is 1, from 0 (no growth) to 1 (full growth).
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    to?: number | undefined = 1;
}
