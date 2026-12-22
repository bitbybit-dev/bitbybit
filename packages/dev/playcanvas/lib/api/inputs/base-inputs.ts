/* eslint-disable @typescript-eslint/no-namespace */
import { Base as CoreBase } from "@bitbybit-dev/core";

/**
 * The PlayCanvas build's re-export of the shared primitive types, so engine-specific code sees Point3,
 * Vector3, colors and the shared enumerations from one place.
 */
export namespace Base {
    export type Color = CoreBase.Color;
    export type ColorRGB = CoreBase.ColorRGB;
    export type ColorRGBA = CoreBase.ColorRGBA;
    export type Material = CoreBase.Material;
    export type Point2 = CoreBase.Point2;
    export type Vector2 = CoreBase.Vector2;
    export type Point3 = CoreBase.Point3;
    export type Vector3 = CoreBase.Vector3;
    export type Axis3 = CoreBase.Axis3;
    export type Axis2 = CoreBase.Axis2;
    export type Segment2 = CoreBase.Segment2;
    export type Segment3 = CoreBase.Segment3;
    export type TrianglePlane3 = CoreBase.TrianglePlane3;
    export type Triangle3 = CoreBase.Triangle3;
    export type Mesh3 = CoreBase.Mesh3;
    export type IndexedMesh = CoreBase.IndexedMesh;
    export type Frame = CoreBase.Frame;
    /** @deprecated Use `Frame`; `Plane3` is removed in the next major version. */
    export type Plane3 = CoreBase.Plane3;
    export type BoundingBox = CoreBase.BoundingBox;
    export type Line2 = CoreBase.Line2;
    export type Line3 = CoreBase.Line3;
    export type Polyline3 = CoreBase.Polyline3;
    export type Polyline2 = CoreBase.Polyline2;
    export type TransformMatrix3x3 = CoreBase.TransformMatrix3x3;
    export type TransformMatrixes3x3 = CoreBase.TransformMatrixes3x3;
    export type TransformMatrix = CoreBase.TransformMatrix;
    export type TransformMatrixes = CoreBase.TransformMatrixes;
    export type NurbsCurve = CoreBase.NurbsCurve;
    export type NurbsSurface = CoreBase.NurbsSurface;
    export type NurbsSeam = CoreBase.NurbsSeam;
    export type NurbsSurfaceMap = CoreBase.NurbsSurfaceMap;
    export type SubdEdge = CoreBase.SubdEdge;
    export type SubdCrease = CoreBase.SubdCrease;
    export type SubdSymmetry = CoreBase.SubdSymmetry;
    export type SubdCage = CoreBase.SubdCage;
    export type SubdUvs = CoreBase.SubdUvs;
    export type SurfaceAddress = CoreBase.SurfaceAddress;
    export type SubdPatches = CoreBase.SubdPatches;
    export type SubdMap = CoreBase.SubdMap;
    export type SubdInfo = CoreBase.SubdInfo;

    export const horizontalAlignEnum = CoreBase.horizontalAlignEnum;
    export type horizontalAlignEnum = CoreBase.horizontalAlignEnum;
    export const verticalAlignmentEnum = CoreBase.verticalAlignmentEnum;
    export type verticalAlignmentEnum = CoreBase.verticalAlignmentEnum;
    export const topBottomEnum = CoreBase.topBottomEnum;
    export type topBottomEnum = CoreBase.topBottomEnum;
    export const basicAlignmentEnum = CoreBase.basicAlignmentEnum;
    export type basicAlignmentEnum = CoreBase.basicAlignmentEnum;
    export const unitOfLengthEnum = CoreBase.unitOfLengthEnum;
    export type unitOfLengthEnum = CoreBase.unitOfLengthEnum;
    export const upAxisConversionEnum = CoreBase.upAxisConversionEnum;
    export type upAxisConversionEnum = CoreBase.upAxisConversionEnum;
    export const coordinateSystemEnum = CoreBase.coordinateSystemEnum;
    export type coordinateSystemEnum = CoreBase.coordinateSystemEnum;
    export const loopFillRuleEnum = CoreBase.loopFillRuleEnum;
    export type loopFillRuleEnum = CoreBase.loopFillRuleEnum;
    export const uvMappingEnum = CoreBase.uvMappingEnum;
    export type uvMappingEnum = CoreBase.uvMappingEnum;
    export const surfaceContinuityEnum = CoreBase.surfaceContinuityEnum;
    export type surfaceContinuityEnum = CoreBase.surfaceContinuityEnum;
    export const patchContinuityEnum = CoreBase.patchContinuityEnum;
    export type patchContinuityEnum = CoreBase.patchContinuityEnum;
    export const thickenSideEnum = CoreBase.thickenSideEnum;
    export type thickenSideEnum = CoreBase.thickenSideEnum;

    export const colorMapStrategyEnum = CoreBase.colorMapStrategyEnum;
    export type colorMapStrategyEnum = CoreBase.colorMapStrategyEnum;
    export type VerbCurve = CoreBase.VerbCurve;
    export type VerbSurface = CoreBase.VerbSurface;

    /** Texture type for PlayCanvas materials */
    export type Texture = any;
}
