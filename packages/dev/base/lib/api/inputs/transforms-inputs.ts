/* eslint-disable @typescript-eslint/no-namespace */
import type { Base } from "./base-inputs";

/**
 * Parameters for building transformation matrices: translations, rotations around an axis or a center,
 * uniform and non-uniform scaling, and the composition of several transforms into one. The result is a
 * matrix that any geometry API will accept, so the same transform can be applied to points, curves and
 * solids alike.
 */
export namespace Transforms {

    /**
     * An axis, a center and an angle for `transforms.rotationCenterAxis`.
     */
    export class RotationCenterAxisDto {
        constructor(angle?: number, axis?: Base.Vector3, center?: Base.Point3) {
            if (angle !== undefined) { this.angle = angle; }
            if (axis !== undefined) { this.axis = axis; }
            if (center !== undefined) { this.center = center; }
        }
        /**
         * How far to turn, in degrees; positive is counter-clockwise when the axis points toward
         * you.
         * @default 90
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        angle?: number | undefined = 90;
        /**
         * The direction of the axis to turn around.
         * @default [0, 1, 0]
         */
        axis?: Base.Vector3 | undefined = [0, 1, 0];
        /**
         * A point the axis passes through; it stays in place.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
    }
    /**
     * A center and an angle for `transforms.rotationCenterX`, `transforms.rotationCenterY` and
     * `transforms.rotationCenterZ`.
     */
    export class RotationCenterDto {
        constructor(angle?: number, center?: Base.Point3) {
            if (angle !== undefined) { this.angle = angle; }
            if (center !== undefined) { this.center = center; }
        }
        /**
         * How far to turn, in degrees; positive is counter-clockwise when the axis points toward
         * you.
         * @default 90
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        angle?: number | undefined = 90;
        /**
         * The point the axis passes through; it stays in place.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
    }
    /**
     * Three angles and a center for `transforms.rotationCenterYawPitchRoll`.
     */
    export class RotationCenterYawPitchRollDto {
        constructor(yaw?: number, pitch?: number, roll?: number, center?: Base.Point3) {
            if (yaw !== undefined) { this.yaw = yaw; }
            if (pitch !== undefined) { this.pitch = pitch; }
            if (roll !== undefined) { this.roll = roll; }
            if (center !== undefined) { this.center = center; }
        }
        /**
         * The turn about the Y axis, in degrees.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        yaw?: number | undefined = 0;
        /**
         * The turn about the X axis, in degrees.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        pitch?: number | undefined = 0;
        /**
         * The turn about the Z axis, in degrees.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        roll?: number | undefined = 0;
        /**
         * The point the rotation turns around; it stays in place.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
    }
    /**
     * A factor per axis for `transforms.scaleXYZ`, measured from the origin.
     */
    export class ScaleXYZDto {
        constructor(scaleXyz?: Base.Vector3) {
            if (scaleXyz !== undefined) { this.scaleXyz = scaleXyz; }
        }
        /**
         * The factor for each axis as `[x, y, z]`: `[1, 2, 1]` doubles distances along Y and leaves
         * X and Z as they are.
         * @default [1, 1, 1]
         */
        scaleXyz?: Base.Vector3 | undefined = [1, 1, 1];
    }
    /**
     * A center, a direction and a factor for `transforms.stretchDirFromCenter`.
     */
    export class StretchDirCenterDto {
        constructor(scale?: number, center?: Base.Point3, direction?: Base.Vector3) {
            if (scale !== undefined) { this.scale = scale; }
            if (center !== undefined) { this.center = center; }
            if (direction !== undefined) { this.direction = direction; }
        }
        /**
         * The point that stays in place; distances are measured from it.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The direction to stretch along; its length does not matter. Distances across it do not
         * change.
         * @default [0, 0, 1]
         */
        direction?: Base.Vector3 | undefined = [0, 0, 1];
        /**
         * The factor applied along the direction; 1 changes nothing, 2 doubles distances from the
         * center along it.
         * @default 2
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        scale?: number | undefined = 2;
    }
    /**
     * A center and a factor per axis for `transforms.scaleCenterXYZ`.
     */
    export class ScaleCenterXYZDto {
        constructor(center?: Base.Point3, scaleXyz?: Base.Vector3) {
            if (center !== undefined) { this.center = center; }
            if (scaleXyz !== undefined) { this.scaleXyz = scaleXyz; }
        }
        /**
         * The point that stays in place while everything else moves away from it or toward it.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The factor for each axis as `[x, y, z]`: `[1, 2, 1]` doubles distances along Y and leaves
         * X and Z as they are.
         * @default [1, 1, 1]
         */
        scaleXyz?: Base.Vector3 | undefined = [1, 1, 1];
    }
    /**
     * One factor for `transforms.uniformScale`, applied on every axis from the origin.
     */
    export class UniformScaleDto {
        constructor(scale?: number) {
            if (scale !== undefined) { this.scale = scale; }
        }
        /**
         * The factor on every axis: 1 changes nothing, 2 doubles every size and distance from the
         * origin.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        scale?: number | undefined = 1;
    }
    /**
     * One factor and a center for `transforms.uniformScaleFromCenter`.
     */
    export class UniformScaleFromCenterDto {
        constructor(scale?: number, center?: Base.Point3) {
            if (scale !== undefined) { this.scale = scale; }
            if (center !== undefined) { this.center = center; }
        }
        /**
         * The factor on every axis: 1 changes nothing, 2 doubles every size and distance from the
         * center.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        scale?: number | undefined = 1;
        /**
         * The point that stays in place while everything else moves away from it or toward it.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
    }
    /**
     * A vector for `transforms.translationXYZ`, which builds the matrix that moves by it.
     */
    export class TranslationXYZDto {
        constructor(translation?: Base.Vector3) {
            if (translation !== undefined) { this.translation = translation; }
        }
        /**
         * How far to move along each axis, as `[x, y, z]` in model units.
         * @default [0, 0, 0]
         */
        translation?: Base.Vector3 | undefined = [0, 0, 0];
    }
    /**
     * Several vectors for `transforms.translationsXYZ`, one transformation each.
     */
    export class TranslationsXYZDto {
        constructor(translations?: Base.Vector3[]) {
            if (translations !== undefined) { this.translations = translations; }
        }
        /**
         * The vectors to move by, each `[x, y, z]` in model units; the result keeps their order.
         * @default undefined
         */
        translations!: Base.Vector3[];
    }
    /**
     * A transformation for `transforms.combine`, `transforms.rigidInverse`, `transforms.inverse`
     * and `transforms.determinant`: one matrix, or a list of them applied in order.
     */
    export class TransformationDto {
        constructor(transformation?: Base.TransformMatrixes) {
            if (transformation !== undefined) { this.transformation = transformation; }
        }
        /**
         * A transformation matrix, or a list of them applied in order; a list of such lists is
         * applied one list after another, as `point.transformPoints` takes it.
         * @default undefined
         */
        transformation!: Base.TransformMatrixes;
    }
    /**
     * A transformation and how far from exact `transforms.isRigid` lets it be.
     */
    export class TransformationToleranceDto {
        constructor(transformation?: Base.TransformMatrixes, tolerance?: number) {
            if (transformation !== undefined) { this.transformation = transformation; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
        }
        /**
         * A transformation matrix, or a list of them applied in order; a list of such lists is
         * applied one list after another, as `point.transformPoints` takes it.
         * @default undefined
         */
        transformation!: Base.TransformMatrixes;
        /**
         * How far each axis may be from length 1, and from square to the others, for the
         * transformation to still count as rigid.
         * @default 1e-7
         * @minimum 0
         * @maximum Infinity
         * @step 0.0000001
         */
        tolerance?: number | undefined = 1e-7;
    }
    /**
     * An axis and an angle for `transforms.quaternionFromAxisAngle`.
     */
    export class AxisAngleDto {
        constructor(axis?: Base.Vector3, angle?: number) {
            if (axis !== undefined) { this.axis = axis; }
            if (angle !== undefined) { this.angle = angle; }
        }
        /**
         * The direction to turn about; any length but 0.
         * @default [0, 0, 1]
         */
        axis?: Base.Vector3 | undefined = [0, 0, 1];
        /**
         * How far to turn, in degrees; positive is counter-clockwise when the axis points toward
         * you.
         * @default 90
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        angle?: number | undefined = 90;
    }
    /**
     * Three angles in degrees, about X, Y and Z in turn, for `transforms.quaternionFromEuler`.
     */
    export class EulerAnglesDto {
        constructor(angles?: Base.Vector3) {
            if (angles !== undefined) { this.angles = angles; }
        }
        /**
         * The turns in degrees about the X, Y and Z axes, applied in that order about the fixed
         * world axes.
         * @default [0, 0, 0]
         */
        angles?: Base.Vector3 | undefined = [0, 0, 0];
    }
    /**
     * A rotation held as a quaternion, for `transforms.quaternionToEuler`,
     * `transforms.quaternionToAxisAngle` and `transforms.quaternionToMatrix`.
     */
    export class QuaternionDto {
        constructor(quaternion?: Base.Quaternion) {
            if (quaternion !== undefined) { this.quaternion = quaternion; }
        }
        /**
         * The rotation as [x, y, z, w]; any length but 0 is scaled to 1.
         * @default undefined
         */
        quaternion!: Base.Quaternion;
    }
    /**
     * Two rotations: applied one after the other for `transforms.quaternionCombine`, or compared by
     * `transforms.quaternionDifference`, which finds the turn that leads from the first to the second.
     */
    export class TwoQuaternionsDto {
        constructor(first?: Base.Quaternion, second?: Base.Quaternion) {
            if (first !== undefined) { this.first = first; }
            if (second !== undefined) { this.second = second; }
        }
        /**
         * The rotation applied first, or the one the difference leads from, as [x, y, z, w].
         * @default undefined
         */
        first!: Base.Quaternion;
        /**
         * The rotation applied after it, or the one the difference leads to, as [x, y, z, w].
         * @default undefined
         */
        second!: Base.Quaternion;
    }
    /**
     * A start, an end and a fraction for `transforms.quaternionBlend`, which turns evenly from one
     * rotation to the other: 0 gives the start and 1 the end.
     */
    export class QuaternionBlendDto {
        constructor(start?: Base.Quaternion, end?: Base.Quaternion, fraction?: number) {
            if (start !== undefined) { this.start = start; }
            if (end !== undefined) { this.end = end; }
            if (fraction !== undefined) { this.fraction = fraction; }
        }
        /**
         * The rotation at fraction 0, as [x, y, z, w].
         * @default undefined
         */
        start!: Base.Quaternion;
        /**
         * The rotation at fraction 1, as [x, y, z, w].
         * @default undefined
         */
        end!: Base.Quaternion;
        /**
         * How far along the turn from start to end; below 0 or above 1 the turn carries on past it.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        fraction?: number | undefined = 0.5;
    }
    /**
     * Two directions for `transforms.quaternionFromDirections`, which finds the shortest turn that
     * leads from the first to the second.
     */
    export class TwoDirectionsDto {
        constructor(from?: Base.Vector3, to?: Base.Vector3) {
            if (from !== undefined) { this.from = from; }
            if (to !== undefined) { this.to = to; }
        }
        /**
         * The direction to turn; any length but 0.
         * @default [0, 0, 1]
         */
        from?: Base.Vector3 | undefined = [0, 0, 1];
        /**
         * The direction it points along once turned; any length but 0.
         * @default [1, 0, 0]
         */
        to?: Base.Vector3 | undefined = [1, 0, 0];
    }
    /**
     * A rotation and a vector for `transforms.quaternionRotateVector`.
     */
    export class QuaternionVectorDto {
        constructor(quaternion?: Base.Quaternion, vector?: Base.Vector3) {
            if (quaternion !== undefined) { this.quaternion = quaternion; }
            if (vector !== undefined) { this.vector = vector; }
        }
        /**
         * The rotation as [x, y, z, w].
         * @default undefined
         */
        quaternion!: Base.Quaternion;
        /**
         * The vector or point to turn about the origin.
         * @default undefined
         */
        vector!: Base.Vector3;
    }
}
