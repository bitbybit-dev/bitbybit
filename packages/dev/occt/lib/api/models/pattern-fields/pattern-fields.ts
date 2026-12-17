import type { OCCT } from "../../inputs";

/**
 * An affector `patterns.fields.affector` made: a shape whose nearness grades the values of
 * `patterns.fields.field`, the Voronoi seed methods and the patterns of `patterns.reactionDiffusion`
 * and `patterns.differentialGrowth`.
 */
export interface PatternAffector<T> {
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
    falloff: OCCT.patternFalloffEnum;
    /**
     * How its shape is measured.
     */
    mode: OCCT.patternAffectorModeEnum;
}
