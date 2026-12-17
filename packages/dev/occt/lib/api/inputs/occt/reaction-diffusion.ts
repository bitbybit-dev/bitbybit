import type * as Models from "../../models";
import { patternCurvesEnum, reactionDiffusionPhaseEnum, reactionDiffusionPresetEnum, patternCombineEnum } from "./enums";

/**
 * How a reaction-diffusion pattern is simulated on a planar face, shared by every method of
 * `patterns.reactionDiffusion`: the preset, its spacing and run, and the affectors that grade it.
 */
export abstract class ReactionDiffusionSharedDto<T> {
    /**
     * The pattern the simulation settles into. With `custom`, `feed` and `kill` set it.
     * @default spots
     */
    preset?: reactionDiffusionPresetEnum | undefined = reactionDiffusionPresetEnum.spots;
    /**
     * The distance between neighboring spots or stripes, in model units; smaller is finer and slower.
     * Too fine a grid to run, or too coarse for the face, is refused.
     * @default 10
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 1
     */
    spacing?: number | undefined = 10;
    /**
     * How many steps the simulation runs. Fewer leave the pattern less settled and more take longer;
     * too many for a fine grid are refused.
     * @default 6000
     * @minimum 1
     * @maximum 100000
     * @step 500
     */
    steps?: number | undefined = 6000;
    /**
     * The number the random start of the pattern comes from; the same number gives the same pattern.
     * @default 1
     * @minimum 0
     * @maximum 9007199254740991
     * @step 1
     */
    seed?: number | undefined = 1;
    /**
     * The value at which the pattern's outlines are traced. Left out, it is the middle of the values on
     * the face; a pattern settled to one value has none.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.05
     */
    level?: number | undefined;
    /**
     * With `custom`, the feed rate of the Gray-Scott model: how fast the first chemical is replenished.
     * @default 0.0367
     * @minimum 0
     * @maximum 0.2
     * @step 0.001
     */
    feed?: number | undefined = 0.0367;
    /**
     * With `custom`, the kill rate of the Gray-Scott model: how fast the second chemical is removed.
     * @default 0.0649
     * @minimum 0
     * @maximum 0.2
     * @step 0.001
     */
    kill?: number | undefined = 0.0649;
    /**
     * With affectors, the pattern their field grades toward: this preset where the field is 1,
     * `preset` where it is 0, a blend in between.
     * @default holes
     */
    gradePreset?: reactionDiffusionPresetEnum | undefined = reactionDiffusionPresetEnum.holes;
    /**
     * With affectors and a `gradePreset` of `custom`, the feed rate the field grades toward.
     * @default 0.039
     * @minimum 0
     * @maximum 0.2
     * @step 0.001
     */
    gradeFeed?: number | undefined = 0.039;
    /**
     * With affectors and a `gradePreset` of `custom`, the kill rate the field grades toward.
     * @default 0.058
     * @minimum 0
     * @maximum 0.2
     * @step 0.001
     */
    gradeKill?: number | undefined = 0.058;
    /**
     * The affectors that grade the pattern from `preset` toward `gradePreset`, each made by
     * `patterns.fields.affector`. Left empty, the whole face takes `preset`.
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
 * A planar face and a reaction-diffusion pattern for `patterns.reactionDiffusion.field`, which gives the
 * pattern's values on a square grid laid over the face.
 */
export class ReactionDiffusionFieldDto<F, T> extends ReactionDiffusionSharedDto<T> {
    constructor(face?: F, preset?: reactionDiffusionPresetEnum, spacing?: number, steps?: number, seed?: number, level?: number, feed?: number, kill?: number, gradePreset?: reactionDiffusionPresetEnum, gradeFeed?: number, gradeKill?: number, affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum) {
        super();
        if (face !== undefined) { this.face = face; }
        if (preset !== undefined) { this.preset = preset; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (steps !== undefined) { this.steps = steps; }
        if (seed !== undefined) { this.seed = seed; }
        if (level !== undefined) { this.level = level; }
        if (feed !== undefined) { this.feed = feed; }
        if (kill !== undefined) { this.kill = kill; }
        if (gradePreset !== undefined) { this.gradePreset = gradePreset; }
        if (gradeFeed !== undefined) { this.gradeFeed = gradeFeed; }
        if (gradeKill !== undefined) { this.gradeKill = gradeKill; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
    }
    /**
     * The planar face the pattern grows on. Its edges may be curved and it may have holes; a face that
     * is not planar is refused.
     * @default undefined
     */
    face!: F;
}
/**
 * A planar face and a reaction-diffusion pattern for `patterns.reactionDiffusion.contours` and
 * `patterns.reactionDiffusion.contoursWithReport`, which trace the pattern's outlines as closed wires.
 */
export class ReactionDiffusionContoursDto<F, T> extends ReactionDiffusionSharedDto<T> {
    constructor(face?: F, curves?: patternCurvesEnum, margin?: number, tolerance?: number, minimumArea?: number, preset?: reactionDiffusionPresetEnum, spacing?: number, steps?: number, seed?: number, level?: number, feed?: number, kill?: number, gradePreset?: reactionDiffusionPresetEnum, gradeFeed?: number, gradeKill?: number, affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum) {
        super();
        if (face !== undefined) { this.face = face; }
        if (curves !== undefined) { this.curves = curves; }
        if (margin !== undefined) { this.margin = margin; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
        if (minimumArea !== undefined) { this.minimumArea = minimumArea; }
        if (preset !== undefined) { this.preset = preset; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (steps !== undefined) { this.steps = steps; }
        if (seed !== undefined) { this.seed = seed; }
        if (level !== undefined) { this.level = level; }
        if (feed !== undefined) { this.feed = feed; }
        if (kill !== undefined) { this.kill = kill; }
        if (gradePreset !== undefined) { this.gradePreset = gradePreset; }
        if (gradeFeed !== undefined) { this.gradeFeed = gradeFeed; }
        if (gradeKill !== undefined) { this.gradeKill = gradeKill; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
    }
    /**
     * The planar face the pattern grows on. Its edges may be curved and it may have holes; a face that
     * is not planar is refused.
     * @default undefined
     */
    face!: F;
    /**
     * Smooth curves or straight segments for each outline; a stretch of curve that would come too close
     * to another outline or the face's edges is drawn straight.
     * @default bspline
     */
    curves?: patternCurvesEnum | undefined = patternCurvesEnum.bspline;
    /**
     * The least distance every outline keeps from the face's edges and holes, in model units.
     * @default 0
     * @minimum 0
     * @maximum 1000000000
     * @step 0.5
     */
    margin?: number | undefined = 0;
    /**
     * With `bspline` curves, the most an outline may stray from the traced points, in model units;
     * half the grid step when left out. Refused with `polyline` curves.
     * @default undefined
     * @optional true
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 0.1
     */
    tolerance?: number | undefined;
    /**
     * The least area an outline encloses, in square model units; smaller outlines are left out with
     * every outline inside them. At 0 only specks are left out.
     * @default 0
     * @minimum 0
     * @maximum 1000000000
     * @step 1
     */
    minimumArea?: number | undefined = 0;
}
/**
 * A planar face and a reaction-diffusion pattern for `patterns.reactionDiffusion.regions` and
 * `patterns.reactionDiffusion.regionsWithReport`, which make one face of every region of one phase.
 */
export class ReactionDiffusionRegionsDto<F, T> extends ReactionDiffusionSharedDto<T> {
    constructor(face?: F, phase?: reactionDiffusionPhaseEnum, curves?: patternCurvesEnum, margin?: number, tolerance?: number, minimumArea?: number, preset?: reactionDiffusionPresetEnum, spacing?: number, steps?: number, seed?: number, level?: number, feed?: number, kill?: number, gradePreset?: reactionDiffusionPresetEnum, gradeFeed?: number, gradeKill?: number, affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum) {
        super();
        if (face !== undefined) { this.face = face; }
        if (phase !== undefined) { this.phase = phase; }
        if (curves !== undefined) { this.curves = curves; }
        if (margin !== undefined) { this.margin = margin; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
        if (minimumArea !== undefined) { this.minimumArea = minimumArea; }
        if (preset !== undefined) { this.preset = preset; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (steps !== undefined) { this.steps = steps; }
        if (seed !== undefined) { this.seed = seed; }
        if (level !== undefined) { this.level = level; }
        if (feed !== undefined) { this.feed = feed; }
        if (kill !== undefined) { this.kill = kill; }
        if (gradePreset !== undefined) { this.gradePreset = gradePreset; }
        if (gradeFeed !== undefined) { this.gradeFeed = gradeFeed; }
        if (gradeKill !== undefined) { this.gradeKill = gradeKill; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
    }
    /**
     * The planar face the pattern grows on. Its edges may be curved and it may have holes; a face that
     * is not planar is refused.
     * @default undefined
     */
    face!: F;
    /**
     * Which side of the outlines becomes faces. The `high` and the `low` regions of one run tile the
     * face, the band along its edges belonging to `low`.
     * @default high
     */
    phase?: reactionDiffusionPhaseEnum | undefined = reactionDiffusionPhaseEnum.high;
    /**
     * Smooth curves or straight segments for each outline; a stretch of curve that would come too close
     * to another outline or the face's edges is drawn straight.
     * @default bspline
     */
    curves?: patternCurvesEnum | undefined = patternCurvesEnum.bspline;
    /**
     * The least distance every outline keeps from the face's edges and holes, in model units.
     * @default 0
     * @minimum 0
     * @maximum 1000000000
     * @step 0.5
     */
    margin?: number | undefined = 0;
    /**
     * With `bspline` curves, the most an outline may stray from the traced points, in model units;
     * half the grid step when left out. Refused with `polyline` curves.
     * @default undefined
     * @optional true
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 0.1
     */
    tolerance?: number | undefined;
    /**
     * The least area an outline encloses, in square model units; a smaller region merges into the one
     * around it. At 0 only specks are left out.
     * @default 0
     * @minimum 0
     * @maximum 1000000000
     * @step 1
     */
    minimumArea?: number | undefined = 0;
}
/**
 * A planar face and a reaction-diffusion pattern for `patterns.reactionDiffusion.perforate` and
 * `patterns.reactionDiffusion.perforateWithReport`, which cut one phase out of the face as holes.
 */
export class ReactionDiffusionPerforateDto<F, T> extends ReactionDiffusionSharedDto<T> {
    constructor(face?: F, phase?: reactionDiffusionPhaseEnum, curves?: patternCurvesEnum, margin?: number, tolerance?: number, minimumArea?: number, minimumWeb?: number, circles?: boolean, preset?: reactionDiffusionPresetEnum, spacing?: number, steps?: number, seed?: number, level?: number, feed?: number, kill?: number, gradePreset?: reactionDiffusionPresetEnum, gradeFeed?: number, gradeKill?: number, affectors?: Models.OCCT.PatternAffector<T>[], combine?: patternCombineEnum) {
        super();
        if (face !== undefined) { this.face = face; }
        if (phase !== undefined) { this.phase = phase; }
        if (curves !== undefined) { this.curves = curves; }
        if (margin !== undefined) { this.margin = margin; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
        if (minimumArea !== undefined) { this.minimumArea = minimumArea; }
        if (minimumWeb !== undefined) { this.minimumWeb = minimumWeb; }
        if (circles !== undefined) { this.circles = circles; }
        if (preset !== undefined) { this.preset = preset; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (steps !== undefined) { this.steps = steps; }
        if (seed !== undefined) { this.seed = seed; }
        if (level !== undefined) { this.level = level; }
        if (feed !== undefined) { this.feed = feed; }
        if (kill !== undefined) { this.kill = kill; }
        if (gradePreset !== undefined) { this.gradePreset = gradePreset; }
        if (gradeFeed !== undefined) { this.gradeFeed = gradeFeed; }
        if (gradeKill !== undefined) { this.gradeKill = gradeKill; }
        if (affectors !== undefined) { this.affectors = affectors; }
        if (combine !== undefined) { this.combine = combine; }
    }
    /**
     * The planar face to perforate. Its edges may be curved and it may have holes, which no cut
     * reaches; a face that is not planar is refused.
     * @default undefined
     */
    face!: F;
    /**
     * Which side of the outlines is cut out: `high` cuts each outermost outline, `low` the openings of
     * the sheet, losing the islands inside them.
     * @default high
     */
    phase?: reactionDiffusionPhaseEnum | undefined = reactionDiffusionPhaseEnum.high;
    /**
     * Smooth curves or straight segments for each hole's outline; a stretch of curve that would come
     * too close to another outline or the face's edges is drawn straight.
     * @default bspline
     */
    curves?: patternCurvesEnum | undefined = patternCurvesEnum.bspline;
    /**
     * The least distance every hole keeps from the face's edges and holes, in model units.
     * @default 0
     * @minimum 0
     * @maximum 1000000000
     * @step 0.5
     */
    margin?: number | undefined = 0;
    /**
     * With `bspline` curves, how far an outline may stray from the traced points, in model units;
     * half the grid step when left out. Refused with `polyline` or `circles`.
     * @default undefined
     * @optional true
     * @minimum 0.0000001
     * @maximum 1000000000
     * @step 0.1
     */
    tolerance?: number | undefined;
    /**
     * The least area a hole encloses, in square model units; smaller holes are left out. At 0 only
     * specks are left out.
     * @default 0
     * @minimum 0
     * @maximum 1000000000
     * @step 1
     */
    minimumArea?: number | undefined = 0;
    /**
     * The least width of material between two holes, in model units. Holes are kept largest first;
     * one closer than this to a hole already kept is left out.
     * @default 0
     * @minimum 0
     * @maximum 1000000000
     * @step 0.5
     */
    minimumWeb?: number | undefined = 0;
    /**
     * Whether each hole is the circle of its outline's area at the outline's centroid, instead of the
     * outline itself.
     * @default false
     */
    circles?: boolean | undefined = false;
}
