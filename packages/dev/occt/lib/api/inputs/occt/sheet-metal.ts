import type { Base } from "@bitbybit-dev/base";
import type * as Models from "../../models";
import { sheetMetalBendDirectionEnum, sheetMetalBendTableValueEnum, sheetMetalClosureEnum, sheetMetalContourSideEnum, sheetMetalCornerKindEnum, sheetMetalCornerReliefEnum, sheetMetalCornerStyleEnum, sheetMetalFixedSideEnum, sheetMetalFlangePositionEnum, sheetMetalFoldPositionEnum, sheetMetalFormEnum, sheetMetalHemPositionEnum, sheetMetalHemStyleEnum, sheetMetalLengthReferenceEnum, sheetMetalLoftMethodEnum, sheetMetalLoftSideEnum, sheetMetalPlateSideEnum, sheetMetalReliefEnum, sheetMetalTaperFromEnum } from "./enums";

/**
 * One row of a shop's bend table for the sheet metal start operations: a thickness, an inner radius
 * and an angle, and the K-factor, bend allowance or bend deduction a bend of them takes.
 */
export class SheetMetalBendTableRowDto {
    constructor(thickness?: number, radius?: number, angle?: number, gives?: sheetMetalBendTableValueEnum, value?: number) {
        if (thickness !== undefined) { this.thickness = thickness; }
        if (radius !== undefined) { this.radius = radius; }
        if (angle !== undefined) { this.angle = angle; }
        if (gives !== undefined) { this.gives = gives; }
        if (value !== undefined) { this.value = value; }
    }
    /**
     * The sheet thickness the row is for, in model units.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 2;
    /**
     * The inner bend radius the row is for, in model units.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 2;
    /**
     * The bend angle the row is for, in degrees from flat: 180 minus the opening angle a DIN 6935
     * table gives.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 360
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * What `value` is: the bend's K-factor, its bend allowance or its bend deduction.
     * @default kFactor
     */
    gives?: sheetMetalBendTableValueEnum | undefined = sheetMetalBendTableValueEnum.kFactor;
    /**
     * The K-factor (0 to 1), or the allowance or deduction in model units, that a bend of this row
     * takes. `engineering.sheetMetal.bends.din.kFactorOfCompensation` turns a DIN 6935 compensation
     * value into a K-factor.
     * @default 0.5
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    value?: number | undefined = 0.5;
}
/**
 * One more bend and straight run after a flange's first, for `fabrication.sheetMetal.flange`: Z shapes, clips,
 * returns and stepped flanges are a flange with a profile.
 */
export class SheetMetalFlangeSegmentDto {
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
     * The length of the straight run after the bend, measured as the flange's `lengthReference` says.
     * @default 10
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined = 10;
    /**
     * The bend's inner radius in model units. Left out or 0, the flange's own.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
}
/**
 * The sheet's own settings, which the four start operations of `sheetMetal` record and every later
 * operation on the part inherits unless it gives its own.
 */
export abstract class SheetMetalStartSharedDto {
    constructor(bendRadius?: number, kFactor?: number, bendTable?: SheetMetalBendTableRowDto[], relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, cornerRelief?: sheetMetalCornerReliefEnum, cornerReliefSize?: number, minimumFlange?: number, minimumRadius?: number, name?: string) {
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (bendTable !== undefined) { this.bendTable = bendTable; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (cornerRelief !== undefined) { this.cornerRelief = cornerRelief; }
        if (cornerReliefSize !== undefined) { this.cornerReliefSize = cornerReliefSize; }
        if (minimumFlange !== undefined) { this.minimumFlange = minimumFlange; }
        if (minimumRadius !== undefined) { this.minimumRadius = minimumRadius; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The inner radius of every bend of the part, in model units. Left out or 0, the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * Where the neutral layer of a bend lies, as a share of the thickness from its inner face: half of
     * DIN 6935's k. Not used when `bendTable` has rows.
     * @default 0.5
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined = 0.5;
    /**
     * A shop's bend table: each bend reads its K-factor from the rows at its thickness, radius and
     * angle, without extrapolating. Left out or empty, `kFactor` holds.
     * @default undefined
     * @optional true
     */
    bendTable?: SheetMetalBendTableRowDto[] | undefined;
    /**
     * The relief a flange or a join notches beside a bend that stops short of an end of its edge.
     * @default rectangular
     */
    relief?: sheetMetalReliefEnum | undefined = sheetMetalReliefEnum.rectangular;
    /**
     * The relief's width along the edge, in model units. Left out or 0, the thickness, or a tenth of
     * it for a tear.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefWidth?: number | undefined;
    /**
     * How far the relief reaches past the bend into the sheet, in model units. Left out or 0, the
     * thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefDepth?: number | undefined;
    /**
     * The relief cut where two mitered flanges' bends meet at a corner, and where a flange's or a
     * hem's end meets a bend unless the feature gives its own.
     * @default bendRegion
     */
    cornerRelief?: sheetMetalCornerReliefEnum | undefined = sheetMetalCornerReliefEnum.bendRegion;
    /**
     * The diameter of a circular corner relief or the side of a square one, in model units. Left out
     * or 0, twice the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    cornerReliefSize?: number | undefined;
    /**
     * The shortest flange length the shop allows: a flange whose `length` is below it is refused.
     * Left out or 0, no limit.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    minimumFlange?: number | undefined;
    /**
     * The smallest inner radius the material takes; `fabrication.sheetMetal.check` warns of a bend below it. Left
     * out or 0, no limit.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    minimumRadius?: number | undefined;
    /**
     * The name the part's first regions and bends are recorded under. Left out or empty, the
     * operation's word and the lowest free number, such as `plate1`.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A face and a thickness for `fabrication.sheetMetal.plate`, which starts a sheet metal part from a flat face,
 * with the sheet's settings every later operation inherits.
 */
export class SheetMetalPlateDto<F> extends SheetMetalStartSharedDto {
    constructor(face?: F, thickness?: number, side?: sheetMetalPlateSideEnum, bendRadius?: number, kFactor?: number, bendTable?: SheetMetalBendTableRowDto[], relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, cornerRelief?: sheetMetalCornerReliefEnum, cornerReliefSize?: number, minimumFlange?: number, minimumRadius?: number, name?: string) {
        super();
        if (face !== undefined) { this.face = face; }
        if (thickness !== undefined) { this.thickness = thickness; }
        if (side !== undefined) { this.side = side; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (bendTable !== undefined) { this.bendTable = bendTable; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (cornerRelief !== undefined) { this.cornerRelief = cornerRelief; }
        if (cornerReliefSize !== undefined) { this.cornerReliefSize = cornerReliefSize; }
        if (minimumFlange !== undefined) { this.minimumFlange = minimumFlange; }
        if (minimumRadius !== undefined) { this.minimumRadius = minimumRadius; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The flat face to give a thickness: the plate's outline, holes included.
     * @default undefined
     */
    face!: F;
    /**
     * The sheet's thickness in model units, which every later operation keeps.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 2;
    /**
     * Which way the thickness grows from the face. With `back` the face stays the inside face, so
     * flanges that bend up rise the way it faces.
     * @default back
     */
    side?: sheetMetalPlateSideEnum | undefined = sheetMetalPlateSideEnum.back;
}
/**
 * An open profile of straight lines and a direction for `fabrication.sheetMetal.contour`, which gives the
 * profile a thickness and runs it along the direction, every corner a bend.
 */
export class SheetMetalContourDto<W> extends SheetMetalStartSharedDto {
    constructor(profile?: W, direction?: Base.Vector3, length?: number, thickness?: number, side?: sheetMetalContourSideEnum, symmetric?: boolean, bendRadius?: number, kFactor?: number, bendTable?: SheetMetalBendTableRowDto[], relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, cornerRelief?: sheetMetalCornerReliefEnum, cornerReliefSize?: number, minimumFlange?: number, minimumRadius?: number, name?: string) {
        super();
        if (profile !== undefined) { this.profile = profile; }
        if (direction !== undefined) { this.direction = direction; }
        if (length !== undefined) { this.length = length; }
        if (thickness !== undefined) { this.thickness = thickness; }
        if (side !== undefined) { this.side = side; }
        if (symmetric !== undefined) { this.symmetric = symmetric; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (bendTable !== undefined) { this.bendTable = bendTable; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (cornerRelief !== undefined) { this.cornerRelief = cornerRelief; }
        if (cornerReliefSize !== undefined) { this.cornerReliefSize = cornerReliefSize; }
        if (minimumFlange !== undefined) { this.minimumFlange = minimumFlange; }
        if (minimumRadius !== undefined) { this.minimumRadius = minimumRadius; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The open profile of straight lines, drawn in a plane square to `direction`; each segment's
     * length runs between the sharps of its corners, as a drawing dimensions it.
     * @default undefined
     */
    profile!: W;
    /**
     * The direction the profile runs along.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * How far the profile runs along `direction`, in model units.
     * @default 50
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined = 50;
    /**
     * The sheet's thickness in model units, which every later operation keeps.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 2;
    /**
     * Where the thickness lies against the drawn line.
     * @default left
     */
    side?: sheetMetalContourSideEnum | undefined = sheetMetalContourSideEnum.left;
    /**
     * When true, the part runs half its length each way from the profile's plane instead of all of
     * it along `direction`.
     * @default false
     */
    symmetric?: boolean | undefined = false;
}
/**
 * Two profiles and a thickness for `fabrication.sheetMetal.loft`, which makes a lofted flange between them, such
 * as a square-to-round transition.
 */
export class SheetMetalLoftDto<W> extends SheetMetalStartSharedDto {
    constructor(first?: W, second?: W, thickness?: number, side?: sheetMetalLoftSideEnum, method?: sheetMetalLoftMethodEnum, facetsPerBend?: number, gap?: number, filletRadius?: number, bendRadius?: number, kFactor?: number, bendTable?: SheetMetalBendTableRowDto[], relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, cornerRelief?: sheetMetalCornerReliefEnum, cornerReliefSize?: number, minimumFlange?: number, minimumRadius?: number, name?: string) {
        super();
        if (first !== undefined) { this.first = first; }
        if (second !== undefined) { this.second = second; }
        if (thickness !== undefined) { this.thickness = thickness; }
        if (side !== undefined) { this.side = side; }
        if (method !== undefined) { this.method = method; }
        if (facetsPerBend !== undefined) { this.facetsPerBend = facetsPerBend; }
        if (gap !== undefined) { this.gap = gap; }
        if (filletRadius !== undefined) { this.filletRadius = filletRadius; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (bendTable !== undefined) { this.bendTable = bendTable; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (cornerRelief !== undefined) { this.cornerRelief = cornerRelief; }
        if (cornerReliefSize !== undefined) { this.cornerReliefSize = cornerReliefSize; }
        if (minimumFlange !== undefined) { this.minimumFlange = minimumFlange; }
        if (minimumRadius !== undefined) { this.minimumRadius = minimumRadius; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The first profile: closed and convex for the `bent` method, open lines and arcs for `formed`.
     * @default undefined
     */
    first!: W;
    /**
     * The second profile, of the same kind as the first; for `bent` in a plane parallel to the first's.
     * @default undefined
     */
    second!: W;
    /**
     * The sheet's thickness in model units, which every later operation keeps.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 2;
    /**
     * Where the thickness goes from the surface between the profiles.
     * @default inside
     */
    side?: sheetMetalLoftSideEnum | undefined = sheetMetalLoftSideEnum.inside;
    /**
     * Whether the loft is faceted and bent, or one smooth formed region.
     * @default bent
     */
    method?: sheetMetalLoftMethodEnum | undefined = sheetMetalLoftMethodEnum.bent;
    /**
     * For `bent`: how many flat facets each curved edge of a profile is split into. A bent loft needs
     * it; `formed` takes none.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1000
     * @step 1
     */
    facetsPerBend?: number | undefined;
    /**
     * For `bent`: the gap of the seam that opens a closed loft, in model units. Left out or 0, a tenth
     * of the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined;
    /**
     * For `formed`: the radius that rounds the corners of the profiles, in model units. Left out or 0,
     * a profile must have no corners.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    filletRadius?: number | undefined;
}
/**
 * An open profile and a path of straight segments for `fabrication.sheetMetal.sweep`, which carries the
 * profile along the path, its runs meeting mitered at the corners.
 */
export class SheetMetalSweepDto<W> extends SheetMetalStartSharedDto {
    constructor(profile?: W, path?: W, thickness?: number, side?: sheetMetalContourSideEnum, gap?: number, bendRadius?: number, kFactor?: number, bendTable?: SheetMetalBendTableRowDto[], relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, cornerRelief?: sheetMetalCornerReliefEnum, cornerReliefSize?: number, minimumFlange?: number, minimumRadius?: number, name?: string) {
        super();
        if (profile !== undefined) { this.profile = profile; }
        if (path !== undefined) { this.path = path; }
        if (thickness !== undefined) { this.thickness = thickness; }
        if (side !== undefined) { this.side = side; }
        if (gap !== undefined) { this.gap = gap; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (bendTable !== undefined) { this.bendTable = bendTable; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (cornerRelief !== undefined) { this.cornerRelief = cornerRelief; }
        if (cornerReliefSize !== undefined) { this.cornerReliefSize = cornerReliefSize; }
        if (minimumFlange !== undefined) { this.minimumFlange = minimumFlange; }
        if (minimumRadius !== undefined) { this.minimumRadius = minimumRadius; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The open profile of straight lines, drawn square to the path's first segment at its start; one
     * of its segments must run parallel to the path's plane.
     * @default undefined
     */
    profile!: W;
    /**
     * The path of straight segments in one plane, open or closed.
     * @default undefined
     */
    path!: W;
    /**
     * The sheet's thickness in model units, which every later operation keeps.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    thickness?: number | undefined = 2;
    /**
     * Where the thickness lies against the profile's drawn line.
     * @default left
     */
    side?: sheetMetalContourSideEnum | undefined = sheetMetalContourSideEnum.left;
    /**
     * The gap left at each mitered corner between the runs that meet there, in model units. Left out
     * or 0, a tenth of the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined;
}
/**
 * A part, the inside face and edge to bend from and the flange's shape for `fabrication.sheetMetal.flange`,
 * which bends one flange off a straight edge.
 */
export class SheetMetalFlangeDto<T, F, E, W> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, edge?: E, angle?: number, length?: number, direction?: sheetMetalBendDirectionEnum, lengthReference?: sheetMetalLengthReferenceEnum, position?: sheetMetalFlangePositionEnum, extentStart?: number, extentEnd?: number, startSideAngle?: number, startSideOffset?: number, endSideAngle?: number, endSideOffset?: number, taperFrom?: sheetMetalTaperFromEnum, profile?: SheetMetalFlangeSegmentDto[], outline?: W, bendRadius?: number, kFactor?: number, relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, startCornerRelief?: sheetMetalCornerReliefEnum, startCornerReliefSize?: number, endCornerRelief?: sheetMetalCornerReliefEnum, endCornerReliefSize?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (edge !== undefined) { this.edge = edge; }
        if (angle !== undefined) { this.angle = angle; }
        if (length !== undefined) { this.length = length; }
        if (direction !== undefined) { this.direction = direction; }
        if (lengthReference !== undefined) { this.lengthReference = lengthReference; }
        if (position !== undefined) { this.position = position; }
        if (extentStart !== undefined) { this.extentStart = extentStart; }
        if (extentEnd !== undefined) { this.extentEnd = extentEnd; }
        if (startSideAngle !== undefined) { this.startSideAngle = startSideAngle; }
        if (startSideOffset !== undefined) { this.startSideOffset = startSideOffset; }
        if (endSideAngle !== undefined) { this.endSideAngle = endSideAngle; }
        if (endSideOffset !== undefined) { this.endSideOffset = endSideOffset; }
        if (taperFrom !== undefined) { this.taperFrom = taperFrom; }
        if (profile !== undefined) { this.profile = profile; }
        if (outline !== undefined) { this.outline = outline; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (startCornerRelief !== undefined) { this.startCornerRelief = startCornerRelief; }
        if (startCornerReliefSize !== undefined) { this.startCornerReliefSize = startCornerReliefSize; }
        if (endCornerRelief !== undefined) { this.endCornerRelief = endCornerRelief; }
        if (endCornerReliefSize !== undefined) { this.endCornerReliefSize = endCornerReliefSize; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the region to bend from, a face of the part.
     * @default undefined
     */
    insideFace!: F;
    /**
     * The straight edge of `insideFace` the flange is bent off.
     * @default undefined
     */
    edge!: E;
    /**
     * The bend's angle in degrees from flat: 180 minus the opening angle a DIN 6935 drawing gives.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * The flange's length in model units, measured as `lengthReference` says, from the edge to its
     * free end.
     * @default 20
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined = 20;
    /**
     * Which way the flange bends: `up` rises toward the side the inside face looks at.
     * @default up
     */
    direction?: sheetMetalBendDirectionEnum | undefined = sheetMetalBendDirectionEnum.up;
    /**
     * What `length` is measured to along the flange. `engineering.sheetMetal.bends.din.flangeLength`
     * turns a leg on a DIN 6935 drawing into a length measured this way.
     * @default outerSharp
     */
    lengthReference?: sheetMetalLengthReferenceEnum | undefined = sheetMetalLengthReferenceEnum.outerSharp;
    /**
     * Where the bend sits against the edge.
     * @default materialInside
     */
    position?: sheetMetalFlangePositionEnum | undefined = sheetMetalFlangePositionEnum.materialInside;
    /**
     * How far the flange stops short of the edge's start, in model units; below 0 it runs past it.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    extentStart?: number | undefined = 0;
    /**
     * How far the flange stops short of the edge's end, in model units; below 0 it runs past it.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    extentEnd?: number | undefined = 0;
    /**
     * Slants the side at the edge's start by this angle in degrees: positive widens the flange toward
     * its free end, negative narrows it. 0 is square.
     * @default 0
     * @minimum -90
     * @exclusiveMinimum true
     * @maximum 90
     * @exclusiveMaximum true
     * @step 1
     */
    startSideAngle?: number | undefined = 0;
    /**
     * Slants the side at the edge's start by how much wider the free end is there, in model units,
     * instead of by an angle. 0 is square.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    startSideOffset?: number | undefined = 0;
    /**
     * Slants the side at the edge's end by this angle in degrees: positive widens the flange toward
     * its free end, negative narrows it. 0 is square.
     * @default 0
     * @minimum -90
     * @exclusiveMinimum true
     * @maximum 90
     * @exclusiveMaximum true
     * @step 1
     */
    endSideAngle?: number | undefined = 0;
    /**
     * Slants the side at the edge's end by how much wider the free end is there, in model units,
     * instead of by an angle. 0 is square.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    endSideOffset?: number | undefined = 0;
    /**
     * Where slanted sides start: after the bend, or at the edge, running through it.
     * @default tangent
     */
    taperFrom?: sheetMetalTaperFromEnum | undefined = sheetMetalTaperFromEnum.tangent;
    /**
     * Further bends and runs after the first, in order from the edge. Left out or empty, the flange
     * has one bend.
     * @default undefined
     * @optional true
     */
    profile?: SheetMetalFlangeSegmentDto[] | undefined;
    /**
     * A closed outline of the flange's last run, drawn in the plane z 0 with x along the edge and y
     * from the bend; it replaces `length` and the extents.
     * @default undefined
     * @optional true
     */
    outline?: W | undefined;
    /**
     * The bend's inner radius in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * The K-factor recorded on the flange's bends. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined;
    /**
     * The relief beside a flange that stops short of an end of its edge. Left out, the sheet's.
     * @default undefined
     * @optional true
     */
    relief?: sheetMetalReliefEnum | undefined;
    /**
     * The relief's width along the edge, in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefWidth?: number | undefined;
    /**
     * How far the relief reaches past the bend, in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefDepth?: number | undefined;
    /**
     * The relief where the flange's start meets a bend already in the part, at the edge's first point.
     * Left out, the sheet's corner relief.
     * @default undefined
     * @optional true
     */
    startCornerRelief?: sheetMetalCornerReliefEnum | undefined;
    /**
     * The diameter of a circular start corner relief or the side of a square one, in model units. Left
     * out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    startCornerReliefSize?: number | undefined;
    /**
     * The relief where the flange's end meets a bend already in the part, at the edge's last point.
     * Left out, the sheet's corner relief.
     * @default undefined
     * @optional true
     */
    endCornerRelief?: sheetMetalCornerReliefEnum | undefined;
    /**
     * The diameter of a circular end corner relief or the side of a square one, in model units. Left
     * out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    endCornerReliefSize?: number | undefined;
    /**
     * The name the flange's regions and bends are recorded under. Left out or empty, `flange` and the
     * lowest number the part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, an inside face and several of its edges for `fabrication.sheetMetal.flanges`, which bends a flange off
 * each edge, neighbors meeting mitered at their shared corners.
 */
export class SheetMetalFlangesDto<T, F, E> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, edges?: E[], angle?: number, length?: number, direction?: sheetMetalBendDirectionEnum, lengthReference?: sheetMetalLengthReferenceEnum, position?: sheetMetalFlangePositionEnum, gap?: number, cornerRelief?: sheetMetalCornerReliefEnum, cornerReliefSize?: number, bendRadius?: number, kFactor?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (edges !== undefined) { this.edges = edges; }
        if (angle !== undefined) { this.angle = angle; }
        if (length !== undefined) { this.length = length; }
        if (direction !== undefined) { this.direction = direction; }
        if (lengthReference !== undefined) { this.lengthReference = lengthReference; }
        if (position !== undefined) { this.position = position; }
        if (gap !== undefined) { this.gap = gap; }
        if (cornerRelief !== undefined) { this.cornerRelief = cornerRelief; }
        if (cornerReliefSize !== undefined) { this.cornerReliefSize = cornerReliefSize; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the region to bend from, a face of the part.
     * @default undefined
     */
    insideFace!: F;
    /**
     * Straight edges of `insideFace`, each bent over its whole length; edges that share a corner meet
     * mitered there.
     * @default undefined
     */
    edges!: E[];
    /**
     * The bends' angle in degrees from flat: 180 minus the opening angle a DIN 6935 drawing gives.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * Each flange's length in model units, measured as `lengthReference` says.
     * @default 20
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined = 20;
    /**
     * Which way the flanges bend: `up` rises toward the side the inside face looks at.
     * @default up
     */
    direction?: sheetMetalBendDirectionEnum | undefined = sheetMetalBendDirectionEnum.up;
    /**
     * What `length` is measured to along each flange. `engineering.sheetMetal.bends.din.flangeLength`
     * turns a leg on a DIN 6935 drawing into a length measured this way.
     * @default outerSharp
     */
    lengthReference?: sheetMetalLengthReferenceEnum | undefined = sheetMetalLengthReferenceEnum.outerSharp;
    /**
     * Where each bend sits against its edge.
     * @default materialInside
     */
    position?: sheetMetalFlangePositionEnum | undefined = sheetMetalFlangePositionEnum.materialInside;
    /**
     * The gap left between two flanges where they meet mitered, in model units. Left out or 0, a tenth
     * of the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined;
    /**
     * The relief cut where two flanges' bends meet. Left out, the sheet's.
     * @default undefined
     * @optional true
     */
    cornerRelief?: sheetMetalCornerReliefEnum | undefined;
    /**
     * The diameter of a circular corner relief or the side of a square one, in model units. Left out
     * or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    cornerReliefSize?: number | undefined;
    /**
     * The bends' inner radius in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * The K-factor recorded on the flanges' bends. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined;
    /**
     * The name the flanges' regions, bends and corner seams are recorded under. Left out or empty,
     * `flange` and the lowest number the part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, an inside face, one of its edges and the hem's shape for `fabrication.sheetMetal.hem`, which folds the
 * edge back over the sheet.
 */
export class SheetMetalHemDto<T, F, E> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, edge?: E, style?: sheetMetalHemStyleEnum, length?: number, direction?: sheetMetalBendDirectionEnum, position?: sheetMetalHemPositionEnum, gap?: number, radius?: number, angle?: number, extentStart?: number, extentEnd?: number, kFactor?: number, relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, startCornerRelief?: sheetMetalCornerReliefEnum, startCornerReliefSize?: number, endCornerRelief?: sheetMetalCornerReliefEnum, endCornerReliefSize?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (edge !== undefined) { this.edge = edge; }
        if (style !== undefined) { this.style = style; }
        if (length !== undefined) { this.length = length; }
        if (direction !== undefined) { this.direction = direction; }
        if (position !== undefined) { this.position = position; }
        if (gap !== undefined) { this.gap = gap; }
        if (radius !== undefined) { this.radius = radius; }
        if (angle !== undefined) { this.angle = angle; }
        if (extentStart !== undefined) { this.extentStart = extentStart; }
        if (extentEnd !== undefined) { this.extentEnd = extentEnd; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (startCornerRelief !== undefined) { this.startCornerRelief = startCornerRelief; }
        if (startCornerReliefSize !== undefined) { this.startCornerReliefSize = startCornerReliefSize; }
        if (endCornerRelief !== undefined) { this.endCornerRelief = endCornerRelief; }
        if (endCornerReliefSize !== undefined) { this.endCornerReliefSize = endCornerReliefSize; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the region to hem, a face of the part.
     * @default undefined
     */
    insideFace!: F;
    /**
     * The straight edge of `insideFace` that is folded back.
     * @default undefined
     */
    edge!: E;
    /**
     * The hem's shape.
     * @default closed
     */
    style?: sheetMetalHemStyleEnum | undefined = sheetMetalHemStyleEnum.closed;
    /**
     * From the fold's outside to the free edge, or a `teardrop`'s run. Left out or 0: five
     * thicknesses or the folds' reach if longer, or the longest teardrop run.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined;
    /**
     * Which way the hem folds: `up` over the inside face, `down` over the outside face.
     * @default up
     */
    direction?: sheetMetalBendDirectionEnum | undefined = sheetMetalBendDirectionEnum.up;
    /**
     * Whether the fold lies within the sheet's outline or beyond its edge.
     * @default inside
     */
    position?: sheetMetalHemPositionEnum | undefined = sheetMetalHemPositionEnum.inside;
    /**
     * The gap between the hem's layers, in model units; an `open` hem needs one. Left out or 0, the
     * layers lie as close as the hem allows.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined;
    /**
     * The inner radius of a `teardrop` or `rolled` hem's fold, in model units. Left out or 0, the
     * sheet's bend radius.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined;
    /**
     * How far a `teardrop` or `rolled` hem's fold turns, in degrees. Left out or 0, 225.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 360
     * @step 5
     */
    angle?: number | undefined;
    /**
     * How far the hem stops short of the edge's start, in model units; below 0 it runs past it.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    extentStart?: number | undefined = 0;
    /**
     * How far the hem stops short of the edge's end, in model units; below 0 it runs past it.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    extentEnd?: number | undefined = 0;
    /**
     * The K-factor recorded on the hem's bends. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined;
    /**
     * The relief beside a hem that stops short of an end of its edge. Left out, the sheet's.
     * @default undefined
     * @optional true
     */
    relief?: sheetMetalReliefEnum | undefined;
    /**
     * The relief's width along the edge, in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefWidth?: number | undefined;
    /**
     * How far the relief reaches past the fold, in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefDepth?: number | undefined;
    /**
     * The relief where the hem's start meets a bend already in the part, at the edge's first point.
     * Left out, the sheet's corner relief.
     * @default undefined
     * @optional true
     */
    startCornerRelief?: sheetMetalCornerReliefEnum | undefined;
    /**
     * The diameter of a circular start corner relief or the side of a square one, in model units. Left
     * out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    startCornerReliefSize?: number | undefined;
    /**
     * The relief where the hem's end meets a bend already in the part, at the edge's last point.
     * Left out, the sheet's corner relief.
     * @default undefined
     * @optional true
     */
    endCornerRelief?: sheetMetalCornerReliefEnum | undefined;
    /**
     * The diameter of a circular end corner relief or the side of a square one, in model units. Left
     * out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    endCornerReliefSize?: number | undefined;
    /**
     * The name the hem's regions and bends are recorded under. Left out or empty, `hem` and the lowest
     * number the part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, an inside face, a line across it and the bend's shape for `fabrication.sheetMetal.bend`, which folds a
 * flat region along the line, or jogs it with an offset.
 */
export class SheetMetalBendDto<T, F> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, from?: Base.Point3, to?: Base.Point3, angle?: number, direction?: sheetMetalBendDirectionEnum, position?: sheetMetalFoldPositionEnum, fixed?: sheetMetalFixedSideEnum, offset?: number, bendRadius?: number, kFactor?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (from !== undefined) { this.from = from; }
        if (to !== undefined) { this.to = to; }
        if (angle !== undefined) { this.angle = angle; }
        if (direction !== undefined) { this.direction = direction; }
        if (position !== undefined) { this.position = position; }
        if (fixed !== undefined) { this.fixed = fixed; }
        if (offset !== undefined) { this.offset = offset; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the region to fold, a face of the part.
     * @default undefined
     */
    insideFace!: F;
    /**
     * A point of the bend line, taken onto the face's plane; the line runs on past both points.
     * @default undefined
     */
    from!: Base.Point3;
    /**
     * A second point of the bend line, taken onto the face's plane.
     * @default undefined
     */
    to!: Base.Point3;
    /**
     * The bend's angle in degrees from flat: 180 minus the opening angle a DIN 6935 drawing gives.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * Which way the moving side turns: `up` rises toward the side the inside face looks at.
     * @default up
     */
    direction?: sheetMetalBendDirectionEnum | undefined = sheetMetalBendDirectionEnum.up;
    /**
     * Where the bend lies against the line.
     * @default centerline
     */
    position?: sheetMetalFoldPositionEnum | undefined = sheetMetalFoldPositionEnum.centerline;
    /**
     * Which side of the line stays where it is.
     * @default left
     */
    fixed?: sheetMetalFixedSideEnum | undefined = sheetMetalFixedSideEnum.left;
    /**
     * For a jog, the distance between the region and the far side, which lands parallel to it after
     * two opposite bends, in model units; 0 folds once.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.5
     */
    offset?: number | undefined = 0;
    /**
     * The bend's inner radius in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * The K-factor the fold is laid out with, which decides where the far side lands. Left out or 0,
     * the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined;
    /**
     * The name the side that moves and the bend are recorded under. Left out or empty, `fold`, or
     * `jog` with an offset, and the lowest free number.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, an inside face, a hinge line and the tab's depth for `fabrication.sheetMetal.lance`, which cuts a
 * tongue free on three sides and bends it up along the hinge.
 */
export class SheetMetalLanceDto<T, F> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, from?: Base.Point3, to?: Base.Point3, depth?: number, angle?: number, direction?: sheetMetalBendDirectionEnum, position?: sheetMetalFoldPositionEnum, fixed?: sheetMetalFixedSideEnum, kerf?: number, bendRadius?: number, kFactor?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (from !== undefined) { this.from = from; }
        if (to !== undefined) { this.to = to; }
        if (depth !== undefined) { this.depth = depth; }
        if (angle !== undefined) { this.angle = angle; }
        if (direction !== undefined) { this.direction = direction; }
        if (position !== undefined) { this.position = position; }
        if (fixed !== undefined) { this.fixed = fixed; }
        if (kerf !== undefined) { this.kerf = kerf; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the region to lance, a face of the part.
     * @default undefined
     */
    insideFace!: F;
    /**
     * One end of the hinge, taken onto the face's plane.
     * @default undefined
     */
    from!: Base.Point3;
    /**
     * The other end of the hinge; the tongue lies on the side of the line that moves.
     * @default undefined
     */
    to!: Base.Point3;
    /**
     * The tongue's length from the hinge, in model units, as it lies flat.
     * @default 10
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    depth?: number | undefined = 10;
    /**
     * The tongue's bend angle in degrees from flat.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 180
     * @exclusiveMaximum true
     * @step 1
     */
    angle?: number | undefined = 90;
    /**
     * Which way the tongue bends: `up` rises toward the side the inside face looks at.
     * @default up
     */
    direction?: sheetMetalBendDirectionEnum | undefined = sheetMetalBendDirectionEnum.up;
    /**
     * Where the bend lies against the hinge line.
     * @default centerline
     */
    position?: sheetMetalFoldPositionEnum | undefined = sheetMetalFoldPositionEnum.centerline;
    /**
     * Which side of the hinge line stays; the tongue is cut on the other.
     * @default left
     */
    fixed?: sheetMetalFixedSideEnum | undefined = sheetMetalFixedSideEnum.left;
    /**
     * The width of the slot that frees the tongue, in model units. Left out or 0, a tenth of the
     * thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    kerf?: number | undefined;
    /**
     * The bend's inner radius in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * The K-factor the tongue is laid out with. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined;
    /**
     * The name the tongue and its bend are recorded under. Left out or empty, `lance` and the lowest
     * number the part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * Two parts, each with the inside face and edge where they meet, for `fabrication.sheetMetal.join`, which joins
 * two plates drawn where they lie with one bend between them.
 */
export class SheetMetalJoinDto<T, F, E> {
    constructor(first?: Models.OCCT.SheetPart<T>, firstInsideFace?: F, firstEdge?: E, second?: Models.OCCT.SheetPart<T>, secondInsideFace?: F, secondEdge?: E, bendRadius?: number, endRadius?: number, kFactor?: number, relief?: sheetMetalReliefEnum, reliefWidth?: number, reliefDepth?: number, name?: string) {
        if (first !== undefined) { this.first = first; }
        if (firstInsideFace !== undefined) { this.firstInsideFace = firstInsideFace; }
        if (firstEdge !== undefined) { this.firstEdge = firstEdge; }
        if (second !== undefined) { this.second = second; }
        if (secondInsideFace !== undefined) { this.secondInsideFace = secondInsideFace; }
        if (secondEdge !== undefined) { this.secondEdge = secondEdge; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (endRadius !== undefined) { this.endRadius = endRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (relief !== undefined) { this.relief = relief; }
        if (reliefWidth !== undefined) { this.reliefWidth = reliefWidth; }
        if (reliefDepth !== undefined) { this.reliefDepth = reliefDepth; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The first sheet metal part; the joined part keeps its settings.
     * @default undefined
     */
    first!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the first part's plate that is joined.
     * @default undefined
     */
    firstInsideFace!: F;
    /**
     * The straight edge of `firstInsideFace` toward the bend.
     * @default undefined
     */
    firstEdge!: E;
    /**
     * The second sheet metal part, of the same thickness.
     * @default undefined
     */
    second!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the second part's plate that is joined.
     * @default undefined
     */
    secondInsideFace!: F;
    /**
     * The straight edge of `secondInsideFace` toward the bend, parallel to the first edge.
     * @default undefined
     */
    secondEdge!: E;
    /**
     * The bend's inner radius at the first edge's start, in model units. Left out or 0, the first
     * part's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * The inner radius at the first edge's end; one that differs from `bendRadius` makes a conical
     * bend. Left out or 0, `bendRadius`.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    endRadius?: number | undefined;
    /**
     * The K-factor recorded on the join's bend. Left out or 0, the first part's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined;
    /**
     * The relief cut where the bend stops inside a plate whose edge runs on past it. Left out, the
     * first part's.
     * @default undefined
     * @optional true
     */
    relief?: sheetMetalReliefEnum | undefined;
    /**
     * The relief's width along the edge, in model units. Left out or 0, the first part's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefWidth?: number | undefined;
    /**
     * How far the relief reaches past the bend, in model units. Left out or 0, the first part's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    reliefDepth?: number | undefined;
    /**
     * The name the join's bend is recorded under. Left out or empty, `join` and the lowest number
     * neither part uses.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part and the inside and end faces of two flanges meeting at a corner, for
 * `fabrication.sheetMetal.closeCorner`, which extends their ends to close the corner.
 */
export class SheetMetalCloseCornerDto<T, F> {
    constructor(part?: Models.OCCT.SheetPart<T>, firstInsideFace?: F, firstEndFace?: F, secondInsideFace?: F, secondEndFace?: F, kind?: sheetMetalClosureEnum, gap?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (firstInsideFace !== undefined) { this.firstInsideFace = firstInsideFace; }
        if (firstEndFace !== undefined) { this.firstEndFace = firstEndFace; }
        if (secondInsideFace !== undefined) { this.secondInsideFace = secondInsideFace; }
        if (secondEndFace !== undefined) { this.secondEndFace = secondEndFace; }
        if (kind !== undefined) { this.kind = kind; }
        if (gap !== undefined) { this.gap = gap; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The inside face of the first flange's run near the corner.
     * @default undefined
     */
    firstInsideFace!: F;
    /**
     * The planar end face of the first flange's run, square to it, which is extended.
     * @default undefined
     */
    firstEndFace!: F;
    /**
     * The inside face of the second flange's run near the corner.
     * @default undefined
     */
    secondInsideFace!: F;
    /**
     * The planar end face of the second flange's run, which is extended.
     * @default undefined
     */
    secondEndFace!: F;
    /**
     * How the two flanges close the corner.
     * @default overlap
     */
    kind?: sheetMetalClosureEnum | undefined = sheetMetalClosureEnum.overlap;
    /**
     * The gap left between the flanges, in model units; 0 welds an overlap or an underlap shut, and a
     * `butt` joint needs more. Left out, a tenth of the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined;
    /**
     * The name the corner's seam is recorded under. Left out or empty, `closure` and the lowest number
     * the part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, an inside face and a line across it for `fabrication.sheetMetal.rip`, which opens a narrow slot along
 * the line through the thickness.
 */
export class SheetMetalRipDto<T, F> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, from?: Base.Point3, to?: Base.Point3, gap?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (from !== undefined) { this.from = from; }
        if (to !== undefined) { this.to = to; }
        if (gap !== undefined) { this.gap = gap; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the region to rip, a face of the part.
     * @default undefined
     */
    insideFace!: F;
    /**
     * One end of the rip, taken onto the face's plane; at least one end lies off the material.
     * @default undefined
     */
    from!: Base.Point3;
    /**
     * The other end of the rip; an end inside the material is where the slit stops.
     * @default undefined
     */
    to!: Base.Point3;
    /**
     * The slot's width in model units. Left out or 0, a tenth of the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined;
    /**
     * The name a region the rip parts off and its seam are recorded under. Left out or empty, `rip`
     * and the lowest number the part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part and the edge where two of its regions meet for `fabrication.sheetMetal.ripEdge`, which parts the two
 * regions along their miter.
 */
export class SheetMetalRipEdgeDto<T, E> {
    constructor(part?: Models.OCCT.SheetPart<T>, edge?: E, gap?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (edge !== undefined) { this.edge = edge; }
        if (gap !== undefined) { this.gap = gap; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * A straight edge of the part where the faces of two regions meet.
     * @default undefined
     */
    edge!: E;
    /**
     * The slot's width in model units. Left out or 0, a tenth of the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gap?: number | undefined;
    /**
     * The name the rip's seam is recorded under. Left out or empty, `rip` and the lowest number the
     * part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, an inside face and a flat face drawn on its plane for `fabrication.sheetMetal.tab`, which adds the
 * face to the region as a tab of the sheet's thickness.
 */
export class SheetMetalTabDto<T, F> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, tab?: F) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (tab !== undefined) { this.tab = tab; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The planar inside face of the region the tab joins.
     * @default undefined
     */
    insideFace!: F;
    /**
     * A flat face on the plane of `insideFace` that touches or overlaps it. One within a hundredth of
     * the thickness of that plane is put onto it; one farther, refused.
     * @default undefined
     */
    tab!: F;
}
/**
 * A part, a region's face and closed profiles drawn on it for `fabrication.sheetMetal.cut`, which cuts the
 * profiles through the region or pockets them to a depth.
 */
export class SheetMetalCutDto<T, F, W> {
    constructor(part?: Models.OCCT.SheetPart<T>, face?: F, profiles?: W[], depth?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (face !== undefined) { this.face = face; }
        if (profiles !== undefined) { this.profiles = profiles; }
        if (depth !== undefined) { this.depth = depth; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * A region's inside or outside face that the profiles are drawn on.
     * @default undefined
     */
    face!: F;
    /**
     * Closed wires on the face's plane, each cut square through the sheet. One within a hundredth of
     * the thickness of that plane is put onto it; one farther, refused.
     * @default undefined
     */
    profiles!: W[];
    /**
     * How deep to pocket the profiles from `face`, in model units, less than the thickness. Left out
     * or 0, they are cut through.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    depth?: number | undefined;
    /**
     * The name a pocket is recorded under; a cut through records nothing. Left out or empty, `pocket`
     * and the lowest number the part does not use.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, an inside face and the corners' finish for `fabrication.sheetMetal.roundCorners`, which rounds or
 * bevels the blank corners of a region's outline, those of a `kind` or those `at` names.
 */
export class SheetMetalRoundCornersDto<T, F> {
    constructor(part?: Models.OCCT.SheetPart<T>, insideFace?: F, size?: number, kind?: sheetMetalCornerKindEnum, style?: sheetMetalCornerStyleEnum, at?: Base.Point3[]) {
        if (part !== undefined) { this.part = part; }
        if (insideFace !== undefined) { this.insideFace = insideFace; }
        if (size !== undefined) { this.size = size; }
        if (kind !== undefined) { this.kind = kind; }
        if (style !== undefined) { this.style = style; }
        if (at !== undefined) { this.at = at; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The inside face of the region whose corners are finished.
     * @default undefined
     */
    insideFace!: F;
    /**
     * The round's radius, or how far a bevel cuts along both sides, in model units.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.5
     */
    size?: number | undefined = 2;
    /**
     * Which corners are finished when `at` names none; with `at` given, it is not read.
     * @default all
     */
    kind?: sheetMetalCornerKindEnum | undefined = sheetMetalCornerKindEnum.all;
    /**
     * Whether the corners are rounded or beveled.
     * @default round
     */
    style?: sheetMetalCornerStyleEnum | undefined = sheetMetalCornerStyleEnum.round;
    /**
     * Points naming the corners to finish, each the corner nearest it within a tenth of the thickness;
     * a point as near two is refused. Left out, `kind` chooses them.
     * @default undefined
     * @optional true
     */
    at?: Base.Point3[] | undefined;
}
/**
 * A part and a matrix that moves or mirrors it for `fabrication.sheetMetal.transform`, which carries the part's
 * record along with its shape.
 */
export class SheetMetalTransformDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, transformation?: Base.TransformMatrix | Base.TransformMatrixes) {
        if (part !== undefined) { this.part = part; }
        if (transformation !== undefined) { this.transformation = transformation; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * A 4x4 column-major matrix of 16 numbers, or a list of them applied first to last as one move;
     * it may turn, move or mirror the part, never scale it.
     * @default undefined
     */
    transformation!: Base.TransformMatrix | Base.TransformMatrixes;
}
/**
 * A part, a region's face and where to press them for `fabrication.sheetMetal.form`, which stamps dimples,
 * louvers, bridges, extruded holes, embosses or beads into the region.
 */
export class SheetMetalFormDto<T, F, W> {
    constructor(part?: Models.OCCT.SheetPart<T>, face?: F, kind?: sheetMetalFormEnum, points?: Base.Point3[], curves?: W[], along?: Base.Vector3, direction?: sheetMetalBendDirectionEnum, length?: number, width?: number, height?: number, depth?: number, diameter?: number, draft?: number, angle?: number, kerf?: number, bendRadius?: number, kFactor?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (face !== undefined) { this.face = face; }
        if (kind !== undefined) { this.kind = kind; }
        if (points !== undefined) { this.points = points; }
        if (curves !== undefined) { this.curves = curves; }
        if (along !== undefined) { this.along = along; }
        if (direction !== undefined) { this.direction = direction; }
        if (length !== undefined) { this.length = length; }
        if (width !== undefined) { this.width = width; }
        if (height !== undefined) { this.height = height; }
        if (depth !== undefined) { this.depth = depth; }
        if (diameter !== undefined) { this.diameter = diameter; }
        if (draft !== undefined) { this.draft = draft; }
        if (angle !== undefined) { this.angle = angle; }
        if (kerf !== undefined) { this.kerf = kerf; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (kFactor !== undefined) { this.kFactor = kFactor; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * A region's planar inside or outside face the forms are pressed into.
     * @default undefined
     */
    face!: F;
    /**
     * Which form to press; each takes its own sizes and leaves the others out.
     * @default dimple
     */
    kind?: sheetMetalFormEnum | undefined = sheetMetalFormEnum.dimple;
    /**
     * For a dimple, louver, bridge or extruded hole: the center of each form, taken onto the face's
     * plane.
     * @default undefined
     * @optional true
     */
    points?: Base.Point3[] | undefined;
    /**
     * For an emboss, closed profiles; for a bead, open or closed paths of lines and arcs. All lie on
     * the face's plane.
     * @default undefined
     * @optional true
     */
    curves?: W[] | undefined;
    /**
     * The direction a louver's or bridge's length runs. Left out, the face's own X direction.
     * @default undefined
     * @optional true
     */
    along?: Base.Vector3 | undefined;
    /**
     * Which way the forms stand out: `up` toward the side `face` looks at, `down` out of the other face.
     * @default up
     */
    direction?: sheetMetalBendDirectionEnum | undefined = sheetMetalBendDirectionEnum.up;
    /**
     * For a louver or bridge: its length along `along`, in model units.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    length?: number | undefined;
    /**
     * For a louver or bridge, its width across; for a bead, the channel's width; in model units.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    width?: number | undefined;
    /**
     * For a louver or bridge, how far it rises; for an extruded hole, its collar's height; in model
     * units.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.5
     */
    height?: number | undefined;
    /**
     * For a dimple, emboss or bead: how deep it is pressed, in model units.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.5
     */
    depth?: number | undefined;
    /**
     * For a dimple, its outline's diameter; for an extruded hole, the hole's diameter; in model units.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    diameter?: number | undefined;
    /**
     * For a dimple, emboss or bead: the walls' slope from square, in degrees. Left out or 0, square
     * walls.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 90
     * @exclusiveMaximum true
     * @step 1
     */
    draft?: number | undefined;
    /**
     * For a louver or bridge: its ramp's angle from the face, in degrees. Left out or 0, 45.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 90
     * @step 1
     */
    angle?: number | undefined;
    /**
     * For a louver or bridge: the width of the slits that free it, in model units. Left out or 0, a
     * tenth of the thickness.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    kerf?: number | undefined;
    /**
     * The inner radius of the forms' bends, in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * The K-factor a louver's or bridge's bends are laid out with. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.01
     */
    kFactor?: number | undefined;
    /**
     * The name the forms are recorded under, each as the name, a dot and its number. Left out or
     * empty, the form's kind and the lowest free number.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
/**
 * A part, one of its bends by name and where to press gussets across it, for `fabrication.sheetMetal.gusset`,
 * which stiffens the bend.
 */
export class SheetMetalGussetDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, across?: string, positions?: number[], width?: number, depth?: number, bendRadius?: number, name?: string) {
        if (part !== undefined) { this.part = part; }
        if (across !== undefined) { this.across = across; }
        if (positions !== undefined) { this.positions = positions; }
        if (width !== undefined) { this.width = width; }
        if (depth !== undefined) { this.depth = depth; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
        if (name !== undefined) { this.name = name; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The name of the cylindrical bend the gussets sit across, as `fabrication.sheetMetal.bendNames` lists it.
     * @default undefined
     */
    across!: string;
    /**
     * Each gusset's center along the bend, in model units from the start of the bend's span.
     * @default undefined
     */
    positions!: number[];
    /**
     * Each gusset's width along the bend, in model units; more than twice the thickness.
     * @default 10
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    width?: number | undefined = 10;
    /**
     * How far each gusset stands in from the bend's inner face at its middle, in model units.
     * @default 3
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.5
     */
    depth?: number | undefined = 3;
    /**
     * The inner radius of the gussets' bends, in model units. Left out or 0, the sheet's.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendRadius?: number | undefined;
    /**
     * The name the gussets are recorded under, each as the name, a dot and its number. Left out or
     * empty, `gusset` and the lowest free number.
     * @default undefined
     * @optional true
     */
    name?: string | undefined;
}
