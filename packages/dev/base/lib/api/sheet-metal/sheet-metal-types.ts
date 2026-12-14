import type * as Inputs from "../inputs";

/**
 * Which way a bend turns: `up`, toward the side the sheet's inside face looks at, or `down`.
 */
export type BendDirection = `${Inputs.Engineering.bendDirectionEnum}`;

/**
 * What a flange's lengths are measured to: the outer virtual sharp, the inner one, or the tangent line.
 */
export type FlangeLengthReference = `${Inputs.Engineering.flangeLengthReferenceEnum}`;

/**
 * Where a flange's first bend sits against its edge.
 */
export type FlangePosition = `${Inputs.Engineering.flangePositionEnum}`;

/**
 * The shape of a hem.
 */
export type HemStyle = `${Inputs.Engineering.hemStyleEnum}`;

/**
 * Where a hem lies against its edge.
 */
export type HemPosition = `${Inputs.Engineering.hemPositionEnum}`;

/**
 * Where the flat material a fold takes lies against its line.
 */
export type FoldPosition = `${Inputs.Engineering.foldPositionEnum}`;

/**
 * The sizes of one bend in formed sheet, from `engineering.sheetMetal.bends.bendSizes`, in model units.
 */
export interface BendSizes {
    /** The radius of the layer that keeps its length while the sheet bends. */
    readonly neutralRadius: number;
    /** The bend allowance: the length of flat material the bend takes, along the neutral layer. */
    readonly allowance: number;
    /** From the outer virtual sharp, where the two outer faces would meet, to the bend's tangent line. */
    readonly outsideSetback: number;
    /** From the inner virtual sharp to the bend's tangent line, along the inner faces. */
    readonly insideSetback: number;
    /** The bend deduction: how much shorter the flat is than the two legs measured to the outer virtual sharp. */
    readonly deduction: number;
}

/**
 * One bend of a section of formed sheet, from `engineering.sheetMetal.bends.flangeSection`,
 * `hemSection` or `foldSection`.
 */
export interface FlangeSectionBend {
    /** The bend's axis, seen end on in the section. */
    readonly centre: Inputs.Base.Point2;
    /** The radius of the bend's concave face. */
    readonly innerRadius: number;
    /** How far the bend turns from flat, in degrees. */
    readonly angle: number;
    /** Which way it turns, against the sheet's inside face as the section leaves it. */
    readonly direction: BendDirection;
}

/**
 * Where a section of formed sheet ends: a point on its inside layer and the directions there.
 */
export interface FlangeSectionEnd {
    /** The end of the inside layer. */
    readonly origin: Inputs.Base.Point2;
    /** The direction the material ran in, of length 1. */
    readonly along: Inputs.Base.Vector2;
    /** The direction from the inside layer through the material to the outside layer, of length 1. */
    readonly normal: Inputs.Base.Vector2;
}

/**
 * A flange's or a hem's section square to the edge it is bent from, from
 * `engineering.sheetMetal.bends.flangeSection` or `hemSection`.
 */
export interface FlangeSection {
    /** How far back from the edge the first bend starts, where the sheet is cut back to. */
    readonly setback: number;
    /** The inside layer, the one continuing the sheet's inside face, from where the first bend starts to the free end. */
    readonly inside: Inputs.Base.Point2[];
    /** The outside layer, point for point beside `inside`, a thickness away. */
    readonly outside: Inputs.Base.Point2[];
    /** The bends, in order from the edge. */
    readonly bends: FlangeSectionBend[];
    /** The length of the straight run after each bend, between their tangent lines. */
    readonly runs: number[];
    /** The free end. */
    readonly end: FlangeSectionEnd;
}

/**
 * A fold's section square to its line, from `engineering.sheetMetal.bends.foldSection`.
 */
export interface FoldSection {
    /** Where the side that stays ends, measured across the line toward the side that moves. */
    readonly from: number;
    /** How much flat material the fold's bends and the run between them take, across the line. */
    readonly band: number;
    /** The inside layer, the one continuing the sheet's inside face, from where the side that stays ends to where the side that moves starts. */
    readonly inside: Inputs.Base.Point2[];
    /** The outside layer, point for point beside `inside`, a thickness away. */
    readonly outside: Inputs.Base.Point2[];
    /** The bends, in order from the side that stays: one for a fold, two for a jog. */
    readonly bends: FlangeSectionBend[];
    /** The length of the straight run after each bend, between their tangent lines. */
    readonly runs: number[];
    /** Where the side that moves starts, the sheet's flat at `from` plus `band` placed there. */
    readonly end: FlangeSectionEnd;
}

export interface BendSpec {
    readonly thickness: number;
    readonly innerRadius: number;
    readonly angle: number;
}

export interface BendSizesSpec extends BendSpec {
    readonly kFactor: number;
}

export interface BendAllowanceSpec extends BendSpec {
    readonly allowance: number;
}

export interface BendDeductionSpec extends BendSpec {
    readonly deduction: number;
}

export interface DinKFactorSpec {
    readonly thickness: number;
    readonly innerRadius: number;
}

export interface DinBendSpec extends DinKFactorSpec {
    readonly openingAngle: number;
}

export interface DinCompensationSpec extends DinBendSpec {
    readonly compensation: number;
}

export interface DinFlangeLengthSpec extends DinBendSpec {
    readonly length: number;
    readonly lengthReference: FlangeLengthReference;
}

export interface FlangeSegmentSpec {
    readonly angle: number;
    readonly length: number;
    readonly bendRadius?: number | undefined;
}

export interface FlangeSectionSpec {
    readonly thickness: number;
    readonly innerRadius: number;
    readonly angle: number;
    readonly direction: BendDirection;
    readonly length: number;
    readonly lengthReference: FlangeLengthReference;
    readonly position: FlangePosition;
    readonly profile?: readonly FlangeSegmentSpec[] | undefined;
    readonly bendSegments: number;
}

export interface FlangeLink {
    readonly angle: number;
    readonly isUp: boolean;
    readonly innerRadius: number;
    readonly length: number;
}

export interface HemFoldsSpec {
    readonly thickness: number;
    readonly style: HemStyle;
    readonly gap: number;
}

export interface DoubleHemFolds {
    readonly layers: number;
    readonly inner: number;
    readonly outer: number;
    readonly reach: number;
}

export interface HemSectionSpec extends HemFoldsSpec {
    readonly direction: BendDirection;
    readonly position: HemPosition;
    readonly length?: number | undefined;
    readonly radius: number;
    readonly angle: number;
    readonly bendSegments: number;
}

export interface FoldSectionSpec {
    readonly thickness: number;
    readonly innerRadius: number;
    readonly angle: number;
    readonly kFactor: number;
    readonly direction: BendDirection;
    readonly position: FoldPosition;
    readonly offset: number;
    readonly bendSegments: number;
}

export interface ChainLink {
    readonly angle: number;
    readonly isUp: boolean;
    readonly innerRadius: number;
    readonly run: number;
}

export interface ChainWalk {
    readonly inside: Inputs.Base.Point2[];
    readonly outside: Inputs.Base.Point2[];
    readonly bends: FlangeSectionBend[];
    readonly end: FlangeSectionEnd;
}
