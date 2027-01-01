import type { DtoRules, InputRule } from "@bitbybit-dev/base";
import { custom, defineRules, distinct } from "@bitbybit-dev/base";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";

type ExtrusionLengths = Pick<Resolved.OCCT.StarSolidDto, "extrusionLengthFront" | "extrusionLengthBack">;

const extrudedEitherWay = <T extends ExtrusionLengths>(): InputRule<T> =>
    custom<T>("extrusionLengthFront", (inputs) => inputs.extrusionLengthFront > 0 || inputs.extrusionLengthBack > 0, "or extrusionLengthBack must be above 0, or the profile has no thickness", ["extrusionLengthFront", "extrusionLengthBack"]);

const addsUpAboveZero = (values: readonly number[]): boolean => values.reduce((sum, value) => sum + value, 0) > 0;

const bezierWeightsMatch = (inputs: Resolved.OCCT.BezierWeightsDto): boolean =>
    inputs.periodic || !inputs.closed ? inputs.points.length === inputs.weights.length : inputs.points.length === inputs.weights.length - 1;

/**
 * Wires, faces, solids and slicing: a line needs two different ends, a weighted Bezier one weight
 * per point (one more when it is closed), an ellipse a minor radius no larger than its major one,
 * a torus a tube no thicker than its ring, a revolution an angle, a profile solid some thickness,
 * a slice or a pattern of lengths a step that moves, a refit by approximation a highest degree no
 * lower than its lowest, and the seams of a shell of patches only patches it holds.
 */
export const shapeRules: readonly DtoRules[] = [
    defineRules<Resolved.OCCT.LineWithExtensionsDto>(Inputs.OCCT.LineWithExtensionsDto, [distinct("end", "start")]),
    defineRules<Resolved.OCCT.BezierWeightsDto>(Inputs.OCCT.BezierWeightsDto, [custom("weights", bezierWeightsMatch, "must have one weight per point, and one more when the curve is closed but not periodic", ["weights", "points", "closed", "periodic"])]),
    defineRules<Resolved.OCCT.WiresBetweenStartEndPointsOfWiresAndEdgesDto<unknown>>(Inputs.OCCT.WiresBetweenStartEndPointsOfWiresAndEdgesDto, [custom("shapes", (inputs) => inputs.shapes.length >= 2, "must hold at least two wires or edges")]),
    defineRules<Resolved.OCCT.WiresBetweenSubdividedPointsOfWiresAndEdgesDto<unknown>>(Inputs.OCCT.WiresBetweenSubdividedPointsOfWiresAndEdgesDto, [custom("shapes", (inputs) => inputs.shapes.length >= 2, "must hold at least two wires or edges")]),
    defineRules<Resolved.OCCT.FaceFromMultipleCircleTanWireCollectionsDto<unknown>>(Inputs.OCCT.FaceFromMultipleCircleTanWireCollectionsDto, [
        custom("listsOfCircles", (inputs) => inputs.combination === Inputs.OCCT.combinationCirclesForFaceEnum.allWithAll || inputs.listsOfCircles.every((list) => list.length === inputs.listsOfCircles[0]?.length), "must hold lists of one length when circles are joined in order", ["listsOfCircles", "combination"]),
    ]),
    defineRules<Resolved.OCCT.EllipseDto>(Inputs.OCCT.EllipseDto, [custom("radiusMinor", (inputs) => inputs.radiusMinor <= inputs.radiusMajor, "must not exceed radiusMajor", ["radiusMinor", "radiusMajor"])]),
    defineRules<Resolved.OCCT.Geom2dEllipseDto>(Inputs.OCCT.Geom2dEllipseDto, [custom("radiusMinor", (inputs) => inputs.radiusMinor <= inputs.radiusMajor, "must not exceed radiusMajor", ["radiusMinor", "radiusMajor"])]),
    defineRules<Resolved.OCCT.TorusDto>(Inputs.OCCT.TorusDto, [custom("minorRadius", (inputs) => inputs.minorRadius <= inputs.majorRadius, "must not exceed majorRadius", ["minorRadius", "majorRadius"])]),
    defineRules<Resolved.OCCT.RevolveDto<unknown>>(Inputs.OCCT.RevolveDto, [custom("angle", (inputs) => inputs.angle !== 0, "must not be 0, or nothing is swept")]),
    defineRules<Resolved.OCCT.SliceDto<unknown>>(Inputs.OCCT.SliceDto, [custom("step", (inputs) => inputs.step > 0, "must be above 0")]),
    defineRules<Resolved.OCCT.SliceInStepPatternDto<unknown>>(Inputs.OCCT.SliceInStepPatternDto, [custom("steps", (inputs) => addsUpAboveZero(inputs.steps), "must add up to more than 0, or the slices never move along the shape")]),
    defineRules<Resolved.OCCT.PointsOnWireAtPatternOfLengthsDto<unknown>>(Inputs.OCCT.PointsOnWireAtPatternOfLengthsDto, [custom("lengths", (inputs) => addsUpAboveZero(inputs.lengths), "must add up to more than 0, or the points never move along the wire")]),
    defineRules<Resolved.OCCT.IBeamProfileSolidDto>(Inputs.OCCT.IBeamProfileSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.HBeamProfileSolidDto>(Inputs.OCCT.HBeamProfileSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.TBeamProfileSolidDto>(Inputs.OCCT.TBeamProfileSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.UBeamProfileSolidDto>(Inputs.OCCT.UBeamProfileSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.StarSolidDto>(Inputs.OCCT.StarSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.NGonSolidDto>(Inputs.OCCT.NGonSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.ParallelogramSolidDto>(Inputs.OCCT.ParallelogramSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.HeartSolidDto>(Inputs.OCCT.HeartSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.ChristmasTreeSolidDto>(Inputs.OCCT.ChristmasTreeSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.LPolygonSolidDto>(Inputs.OCCT.LPolygonSolidDto, [extrudedEitherWay()]),
    defineRules<Resolved.OCCT.RefitNurbsDto<unknown>>(Inputs.OCCT.RefitNurbsDto, [custom("degreeMax", (inputs) => inputs.interpolate || inputs.degreeMax >= inputs.degreeMin, "must not be below degreeMin when approximating", ["degreeMax", "degreeMin", "interpolate"])]),
    defineRules<Resolved.OCCT.ShellFromNurbsPatchesDto>(Inputs.OCCT.ShellFromNurbsPatchesDto, [custom("seams", (inputs) => inputs.seams.every((seam) => seam.patch < inputs.patches.length && seam.otherPatch < inputs.patches.length), "must name only patches that patches holds", ["seams", "patches"])]),
];
