import { bendDirectionEnum, flangeLengthReferenceEnum, flangePositionEnum, foldPositionEnum, hemPositionEnum, hemStyleEnum } from "./enums";

/**
 * One bend of formed sheet for `engineering.sheetMetal.bends.bendSizes`: the sheet's thickness, the
 * bend's inner radius and angle, and where its neutral layer lies.
 */
export class BendSizesDto {
    constructor(thickness?: number, innerRadius?: number, angle?: number, kFactor?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (angle !== undefined) { this.angle = angle; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the bend's concave face, in model units; 0 is a sharp bend.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * How far the bend turns from flat, in degrees: 90 is square, 180 folds the sheet back on itself.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 360
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * Where the neutral layer, which keeps its length in a bend, lies: a share of the thickness from
     * the concave face, 0.5 midway. DIN 6935's k is twice this share.
     * @default 0.5
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined = 0.5;
}

/**
 * One bend of formed sheet and the bend allowance a shop gives for it, for
 * `engineering.sheetMetal.bends.kFactorOfAllowance`.
 */
export class KFactorOfAllowanceDto {
    constructor(thickness?: number, innerRadius?: number, angle?: number, allowance?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (angle !== undefined) { this.angle = angle; }
        if (allowance !== undefined) { this.allowance = allowance; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the bend's concave face, in model units; 0 is a sharp bend.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * How far the bend turns from flat, in degrees.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 360
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * The length of flat material the bend takes, in model units, as a bend table gives it.
     * @default 2.356
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    allowance?: number | undefined = 2.356;
}

/**
 * One bend of formed sheet and the bend deduction a shop gives for it, for
 * `engineering.sheetMetal.bends.kFactorOfDeduction`.
 */
export class KFactorOfDeductionDto {
    constructor(thickness?: number, innerRadius?: number, angle?: number, deduction?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (angle !== undefined) { this.angle = angle; }
        if (deduction !== undefined) { this.deduction = deduction; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the bend's concave face, in model units; 0 is a sharp bend.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * How far the bend turns from flat, in degrees; below 180, where the outer faces still meet.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * How much shorter the flat is than the two legs measured to the outer virtual sharp, in model
     * units, as a bend table gives it.
     * @default 1.644
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.01
     */
    deduction?: number | undefined = 1.644;
}

/**
 * A jog for `engineering.sheetMetal.bends.jogRise`: two equal bends that turn back to the first
 * direction, and the sheet they are made in.
 */
export class JogRiseDto {
    constructor(thickness?: number, innerRadius?: number, angle?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (angle !== undefined) { this.angle = angle; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of each bend's concave face, in model units.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * How far each of the two bends turns from flat, in degrees.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @step 1
     */
    angle?: number | undefined = 90;
}

/**
 * One more bend and straight run after a flange's first, for `engineering.sheetMetal.bends.flangeSection`:
 * Z shapes, clips, returns and stepped flanges are a flange with a profile.
 */
export class FlangeSectionSegmentDto {
    constructor(angle?: number, length?: number, bendRadius?: number) {
        if (angle !== undefined) { this.angle = angle; }
        if (length !== undefined) { this.length = length; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
    }
    /**
     * The bend's angle in degrees from flat: positive turns the same way as the flange's first bend,
     * negative the other way.
     * @default 90
     * @minimum -180
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * The length of the straight run after the bend, in model units, measured as the flange's
     * `lengthReference` says.
     * @default 10
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined = 10;
    /**
     * The bend's inner radius in model units. Left out or 0, the flange's own `innerRadius`.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
}

/**
 * A flange bent off an edge of formed sheet, for `engineering.sheetMetal.bends.flangeSection`: its
 * first bend and length, what the length is measured to, where the bend sits against the edge, and
 * any further bends.
 */
export class FlangeSectionDto {
    constructor(thickness?: number, innerRadius?: number, angle?: number, direction?: bendDirectionEnum, length?: number, lengthReference?: flangeLengthReferenceEnum, position?: flangePositionEnum, profile?: FlangeSectionSegmentDto[], bendSegments?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (angle !== undefined) { this.angle = angle; }
        if (direction !== undefined) { this.direction = direction; }
        if (length !== undefined) { this.length = length; }
        if (lengthReference !== undefined) { this.lengthReference = lengthReference; }
        if (position !== undefined) { this.position = position; }
        if (profile !== undefined) { this.profile = profile; }
        if (bendSegments !== undefined) { this.bendSegments = bendSegments; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the first bend's concave face, and of every later bend that gives none, in
     * model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * How far the first bend turns from flat, in degrees, short of 180; a sheet folded right back is a hem.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * Which way the first bend turns: `up`, toward the side the sheet's inside face looks at, or
     * `down`.
     * @default up
     */
    direction?: bendDirectionEnum | undefined = bendDirectionEnum.up;
    /**
     * The length of the straight run after the first bend, in model units, measured as
     * `lengthReference` says.
     * @default 10
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined = 10;
    /**
     * What every run's length is measured to, at the bends at both its ends.
     * @default outerSharp
     */
    lengthReference?: flangeLengthReferenceEnum | undefined = flangeLengthReferenceEnum.outerSharp;
    /**
     * Where the first bend sits against the edge, which decides how far the sheet is cut back.
     * @default materialInside
     */
    position?: flangePositionEnum | undefined = flangePositionEnum.materialInside;
    /**
     * Further bends and runs after the first run, in order. Left out, the flange has one bend.
     * @default undefined
     * @optional true
     */
    profile?: FlangeSectionSegmentDto[] | undefined;
    /**
     * How many straight pieces each bend's arcs are drawn with.
     * @default 8
     * @minimum 1
     * @maximum 360
     * @step 1
     */
    bendSegments?: number | undefined = 8;
}

/**
 * A hem folded off an edge of formed sheet, for `engineering.sheetMetal.bends.hemSection`: its
 * style, which way it folds, where it lies against the edge, and the sizes its style takes.
 */
export class HemSectionDto {
    constructor(thickness?: number, style?: hemStyleEnum, direction?: bendDirectionEnum, position?: hemPositionEnum, length?: number, gap?: number, radius?: number, angle?: number, bendSegments?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (style !== undefined) { this.style = style; }
        if (direction !== undefined) { this.direction = direction; }
        if (position !== undefined) { this.position = position; }
        if (length !== undefined) { this.length = length; }
        if (gap !== undefined) { this.gap = gap; }
        if (radius !== undefined) { this.radius = radius; }
        if (angle !== undefined) { this.angle = angle; }
        if (bendSegments !== undefined) { this.bendSegments = bendSegments; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The shape of the hem.
     * @default closed
     */
    style?: hemStyleEnum | undefined = hemStyleEnum.closed;
    /**
     * Which way the hem folds: `up`, toward the side the sheet's inside face looks at, or `down`.
     * @default up
     */
    direction?: bendDirectionEnum | undefined = bendDirectionEnum.up;
    /**
     * Where the hem lies against the edge: `inside` keeps its outer face flush with the edge,
     * `outside` starts its fold there.
     * @default inside
     */
    position?: hemPositionEnum | undefined = hemPositionEnum.inside;
    /**
     * From the hem's outer face back over the sheet, in model units. Left out or 0: five thicknesses
     * or the folds' reach if longer, or the longest teardrop run.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined;
    /**
     * The space between an `open` or `double` hem's layers, in model units. An open hem needs one; a
     * double hem keeps at least a tenth of the thickness.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined = 0;
    /**
     * The radius of a `teardrop` or `rolled` hem's fold, in model units; the other styles size their
     * folds from `gap`.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 1;
    /**
     * How far a `teardrop` or `rolled` hem's fold turns, in degrees; a teardrop's turns past 180.
     * The other styles fold back 180.
     * @default 225
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 360
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 225;
    /**
     * How many straight pieces each fold's arcs are drawn with.
     * @default 8
     * @minimum 1
     * @maximum 360
     * @step 1
     */
    bendSegments?: number | undefined = 8;
}

/**
 * A fold along a line across formed sheet, for `engineering.sheetMetal.bends.foldSection`: its bend,
 * where the material the bend takes lies against the line, and for a jog the height between the
 * two sides.
 */
export class FoldSectionDto {
    constructor(thickness?: number, innerRadius?: number, angle?: number, kFactor?: number, direction?: bendDirectionEnum, position?: foldPositionEnum, offset?: number, bendSegments?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (angle !== undefined) { this.angle = angle; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (direction !== undefined) { this.direction = direction; }
        if (position !== undefined) { this.position = position; }
        if (offset !== undefined) { this.offset = offset; }
        if (bendSegments !== undefined) { this.bendSegments = bendSegments; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the bend's concave face, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * How far the bend turns from flat, in degrees.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * Where the neutral layer lies, a share of the thickness from the concave face; it decides how
     * much flat material the bend takes.
     * @default 0.5
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined = 0.5;
    /**
     * Which way the side that moves turns: `up`, toward the side the sheet's inside face looks at, or
     * `down`.
     * @default up
     */
    direction?: bendDirectionEnum | undefined = bendDirectionEnum.up;
    /**
     * Where the flat material the fold takes lies against its line.
     * @default centerline
     */
    position?: foldPositionEnum | undefined = foldPositionEnum.centerline;
    /**
     * For a jog, the height between the two sides' inside faces, in model units: a second bend turns
     * back so they run parallel. 0 folds once.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    offset?: number | undefined = 0;
    /**
     * How many straight pieces each bend's arcs are drawn with.
     * @default 8
     * @minimum 1
     * @maximum 360
     * @step 1
     */
    bendSegments?: number | undefined = 8;
}

/**
 * A bend's inner radius and the sheet's thickness, for `engineering.sheetMetal.bends.din.kFactor`,
 * which gives the K-factor DIN 6935's formula sets for them.
 */
export class DinKFactorDto {
    constructor(thickness?: number, innerRadius?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the bend's concave face, in model units; it has to be more than about a twentieth
     * of the thickness.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
}

/**
 * One bend as a DIN 6935 drawing gives it, with the compensation value a shop's table gives for it,
 * for `engineering.sheetMetal.bends.din.kFactorOfCompensation`.
 */
export class DinKFactorOfCompensationDto {
    constructor(thickness?: number, innerRadius?: number, openingAngle?: number, compensation?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (openingAngle !== undefined) { this.openingAngle = openingAngle; }
        if (compensation !== undefined) { this.compensation = compensation; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the bend's concave face, in model units; 0 is a sharp bend.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * The angle between the bend's two legs, in degrees, as a DIN 6935 drawing gives it: 90 is square,
     * and the bend turns 180 minus it from flat.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    openingAngle?: number | undefined = 90;
    /**
     * The value DIN 6935 adds to the two legs' lengths to give the flat length, in model units;
     * usually negative, though it can be positive at an acute opening.
     * @default -1.919
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.01
     */
    compensation?: number | undefined = -1.919;
}

/**
 * One leg of a bend as a DIN 6935 drawing gives it, and what the flange length that comes back is
 * measured to, for `engineering.sheetMetal.bends.din.flangeLength`.
 */
export class DinFlangeLengthDto {
    constructor(thickness?: number, innerRadius?: number, openingAngle?: number, length?: number, lengthReference?: flangeLengthReferenceEnum) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (openingAngle !== undefined) { this.openingAngle = openingAngle; }
        if (length !== undefined) { this.length = length; }
        if (lengthReference !== undefined) { this.lengthReference = lengthReference; }
    }
    /**
     * The sheet's thickness, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 1;
    /**
     * The radius of the bend's concave face, in model units; 0 is a sharp bend.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * The angle between the bend's two legs, in degrees, as a DIN 6935 drawing gives it: 90 is square,
     * and the bend turns 180 minus it from flat.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    openingAngle?: number | undefined = 90;
    /**
     * The leg's length as drawn, in model units: to the outer virtual sharp at an opening of 90
     * degrees or more, and to the outside of the bend below.
     * @default 20
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined = 20;
    /**
     * What the flange length that comes back is measured to: the outer virtual sharp, the inner one or
     * the tangent line, as a flange's `lengthReference` says.
     * @default outerSharp
     */
    lengthReference?: flangeLengthReferenceEnum | undefined = flangeLengthReferenceEnum.outerSharp;
}
