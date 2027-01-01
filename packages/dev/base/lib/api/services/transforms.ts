
import type { Base } from "../inputs/base-inputs";
import * as Inputs from "../inputs";
import type { MathBitByBit } from "./math";
import type { Vector } from "./vector";
import { InputError, resolveDto } from "../kernel-calls";
import { checkedNumber, checkedTransformation, checkedUnitDirection, checkedUnitQuaternion } from "./helpers/geometry/input-checks";
import { affineInverse, composed, isRigidMatrix, linearDeterminant, rigidInverse } from "./helpers/geometry/matrices";
import { blendedQuaternion, degreesOfQuaternion, quaternionAbout, quaternionBetween, quaternionMatrix, quaternionOfAxes, quaternionOfDegrees, quaternionOnto, quaternionProduct, quaternionTurned, turnOfQuaternion } from "./helpers/geometry/quaternions";
import { isTriple, squareFrame, unitOf } from "./helpers/geometry/frame-axes";
import type * as Resolved from "../resolved-inputs";

/**
 * Builds transformation matrices for moving, rotating, scaling and stretching geometry. A
 * transformation is a 4x4 matrix as 16 numbers in column-major order; most methods return a short
 * list of them that is applied in order, so a rotation about a point is a move to the origin, the
 * rotation, and the move back. Angles are in degrees. Such a list can also be combined into one
 * matrix, undone, and read for whether it keeps shapes rigid. Apply the result with the transform
 * methods of `point`, `polyline`, `line` and the kernels.
 */
export class Transforms {

    constructor(private readonly vector: Vector, private readonly math: MathBitByBit) { }

    /**
     * Folds a transformation into the one matrix that does all its steps in order.
     *
     * The lists `rotationCenterAxis` and the other builders return become a single matrix, which is
     * what a renderer or a placement often wants. An empty list gives the identity.
     * Example: a move by [1,0,0] followed by a move by [0,2,0] -> one move by [1,2,0]
     * @param inputs - The transformation: a matrix, or a list applied in order
     * @returns A list holding the one combined matrix
     * @group combine
     * @shortname combine
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.rotationCenterAxis({ center: [5, 0, 0], axis: [0, 1, 0], angle: 90 });
     * const single = bitbybit.transforms.combine({ transformation: turn });
     * ```
     */
    combine(inputs: Inputs.Transforms.TransformationDto): Base.TransformMatrixes {
        return [composed(checkedTransformation(inputs.transformation, "transformation"))];
    }

    /**
     * Builds the transformation that undoes one that only moves and turns.
     *
     * The transformation is combined first. One that scales, stretches or mirrors is refused;
     * `inverse` undoes those, and `isRigid` tells the two apart.
     * Example: a quarter turn about Z, then a move by [10,0,0] -> the move back, then the turn back
     * @param inputs - The transformation: a matrix, or a list applied in order
     * @returns A list holding the one matrix that undoes it
     * @group combine
     * @shortname rigid inverse
     * @drawable false
     * @example
     * ```typescript
     * const placement = bitbybit.transforms.rotationCenterAxis({ center: [0, 0, 0], axis: [0, 0, 1], angle: 90 });
     * const back = bitbybit.transforms.rigidInverse({ transformation: placement });
     * ```
     */
    rigidInverse(inputs: Inputs.Transforms.TransformationDto): Base.TransformMatrixes {
        const matrix = composed(checkedTransformation(inputs.transformation, "transformation"));
        if (!isRigidMatrix(matrix)) {
            throw new InputError("`transformation` scales, stretches or mirrors; only one that moves and turns is undone here.", "transformation");
        }
        return [rigidInverse(matrix)];
    }

    /**
     * Builds the transformation that undoes any one that keeps space three-dimensional.
     *
     * The transformation is combined first. Moves, turns, scales, stretches and mirrors are all
     * undone; one that flattens space onto a plane, a line or a point is refused, since nothing
     * undoes it.
     * Example: a scale by [2,2,2] about [1,0,0] -> a scale by [0.5,0.5,0.5] about [1,0,0]
     * @param inputs - The transformation: a matrix, or a list applied in order
     * @returns A list holding the one matrix that undoes it
     * @group combine
     * @shortname inverse
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const stretch = bitbybit.transforms.scaleCenterXYZ({ center: [1, 0, 0], scaleXyz: [2, 1, -1] });
     * const back = bitbybit.transforms.inverse({ transformation: stretch });
     * ```
     */
    inverse(inputs: Inputs.Transforms.TransformationDto): Base.TransformMatrixes {
        const matrix = composed(checkedTransformation(inputs.transformation, "transformation"));
        const undone = affineInverse(matrix);
        if (undone === undefined) {
            throw new InputError("`transformation` flattens space onto a plane, a line or a point, so nothing undoes it.", "transformation");
        }
        return [undone];
    }

    /**
     * Measures how a transformation scales volumes, and whether it mirrors.
     *
     * It is the determinant of the combined matrix's turn-and-scale part: 1 for a move and turn, the
     * volume factor for a scale, negative when the transformation mirrors.
     * Example: a uniform scale by 2 -> 8
     * @param inputs - The transformation: a matrix, or a list applied in order
     * @returns The determinant
     * @group combine
     * @shortname determinant
     * @drawable false
     * @example
     * ```typescript
     * const factor = bitbybit.transforms.determinant({ transformation: bitbybit.transforms.uniformScale({ scale: 2 }) });
     * ```
     */
    determinant(inputs: Inputs.Transforms.TransformationDto): number {
        return linearDeterminant(composed(checkedTransformation(inputs.transformation, "transformation")));
    }

    /**
     * Tells whether a transformation only moves and turns, without scaling, stretching or mirroring.
     *
     * The transformation is combined first; each of its axes must have length 1 and stand square to
     * the others within `tolerance`.
     * Example: a rotation -> true, a scale by 2 -> false
     * @param inputs - The transformation and the tolerance
     * @returns True when it is a rigid motion
     * @group combine
     * @shortname is rigid
     * @drawable false
     * @example
     * ```typescript
     * const rigid = bitbybit.transforms.isRigid({ transformation: bitbybit.transforms.rotationCenterX({ center: [0, 0, 0], angle: 30 }) });
     * ```
     */
    isRigid(inputs: Inputs.Transforms.TransformationToleranceDto): boolean {
        const resolved = resolveDto(Inputs.Transforms.TransformationToleranceDto, inputs) as Resolved.Transforms.TransformationToleranceDto;
        if (!(resolved.tolerance >= 0)) {
            throw new InputError("`tolerance` is not a number of 0 or more.", "tolerance");
        }
        return isRigidMatrix(composed(checkedTransformation(resolved.transformation, "transformation")), resolved.tolerance);
    }

    /**
     * Builds a rotation about an axis that passes through a center point.
     *
     * The result is three matrices applied in order: move the center to the origin, rotate, move
     * back. The angle is in degrees; positive turns counter-clockwise when the axis points toward
     * you.
     * Example: center [5,0,0], axis [0,1,0], angle 90 -> a quarter turn about the vertical line
     * through [5,0,0]
     * @param inputs - The axis direction, the center it passes through and the angle in degrees
     * @returns The list of matrices to apply in order
     * @group rotation
     * @shortname center axis
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.rotationCenterAxis({ center: [5, 0, 0], axis: [0, 1, 0], angle: 90 });
     * const points = bitbybit.point.transformPoints({ points: [[10, 0, 0]], transformation: turn });
     * ```
     */
    rotationCenterAxis(inputs: Inputs.Transforms.RotationCenterAxisDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.RotationCenterAxisDto, inputs) as Resolved.Transforms.RotationCenterAxisDto;
        return [
            this.translation(-resolved.center[0], -resolved.center[1], -resolved.center[2]),
            this.rotationAxis(
                resolved.axis,
                this.math.degToRad({ number: resolved.angle })
            ),
            this.translation(resolved.center[0], resolved.center[1], resolved.center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a rotation about a line parallel to the X axis through a center point.
     *
     * The result is three matrices applied in order: move the center to the origin, rotate, move
     * back. The angle is in degrees; positive turns counter-clockwise when the axis points toward
     * you.
     * Example: center [0,0,0], angle 90 -> a quarter turn about the X axis
     * @param inputs - The center and the angle in degrees
     * @returns The list of matrices to apply in order
     * @group rotation
     * @shortname center x
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.rotationCenterX({ center: [0, 0, 0], angle: 90 });
     * ```
     */
    rotationCenterX(inputs: Inputs.Transforms.RotationCenterDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.RotationCenterDto, inputs) as Resolved.Transforms.RotationCenterDto;
        return [
            this.translation(-resolved.center[0], -resolved.center[1], -resolved.center[2]),
            this.rotationX(this.math.degToRad({ number: resolved.angle })),
            this.translation(resolved.center[0], resolved.center[1], resolved.center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a rotation about a line parallel to the Y axis through a center point.
     *
     * The result is three matrices applied in order: move the center to the origin, rotate, move
     * back. The angle is in degrees; positive turns counter-clockwise when the axis points toward
     * you.
     * Example: center [0,0,0], angle 90 -> a quarter turn about the Y axis
     * @param inputs - The center and the angle in degrees
     * @returns The list of matrices to apply in order
     * @group rotation
     * @shortname center y
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.rotationCenterY({ center: [0, 0, 0], angle: 90 });
     * ```
     */
    rotationCenterY(inputs: Inputs.Transforms.RotationCenterDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.RotationCenterDto, inputs) as Resolved.Transforms.RotationCenterDto;
        return [
            this.translation(-resolved.center[0], -resolved.center[1], -resolved.center[2]),
            this.rotationY(this.math.degToRad({ number: resolved.angle })),
            this.translation(resolved.center[0], resolved.center[1], resolved.center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a rotation about a line parallel to the Z axis through a center point.
     *
     * The result is three matrices applied in order: move the center to the origin, rotate, move
     * back. The angle is in degrees; positive turns counter-clockwise when the axis points toward
     * you.
     * Example: center [0,0,0], angle 90 -> a quarter turn about the Z axis
     * @param inputs - The center and the angle in degrees
     * @returns The list of matrices to apply in order
     * @group rotation
     * @shortname center z
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.rotationCenterZ({ center: [0, 0, 0], angle: 90 });
     * ```
     */
    rotationCenterZ(inputs: Inputs.Transforms.RotationCenterDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.RotationCenterDto, inputs) as Resolved.Transforms.RotationCenterDto;
        return [
            this.translation(-resolved.center[0], -resolved.center[1], -resolved.center[2]),
            this.rotationZ(this.math.degToRad({ number: resolved.angle })),
            this.translation(resolved.center[0], resolved.center[1], resolved.center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a rotation from three angles about a center point: yaw turns about Y, pitch about X
     * and roll about Z.
     *
     * The result is three matrices applied in order: move the center to the origin, rotate, move
     * back. Angles are in degrees.
     * Example: yaw 90, pitch 0, roll 0 -> a quarter turn about the vertical axis
     * @param inputs - The yaw, pitch and roll in degrees and the center
     * @returns The list of matrices to apply in order
     * @group rotation
     * @shortname yaw pitch roll
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.rotationCenterYawPitchRoll({ yaw: 90, pitch: 0, roll: 0, center: [0, 0, 0] });
     * ```
     */
    rotationCenterYawPitchRoll(inputs: Inputs.Transforms.RotationCenterYawPitchRollDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.RotationCenterYawPitchRollDto, inputs) as Resolved.Transforms.RotationCenterYawPitchRollDto;
        return [
            this.translation(-resolved.center[0], -resolved.center[1], -resolved.center[2]),
            this.rotationYawPitchRoll(
                this.math.degToRad({ number: resolved.yaw }),
                this.math.degToRad({ number: resolved.pitch }),
                this.math.degToRad({ number: resolved.roll })),
            this.translation(resolved.center[0], resolved.center[1], resolved.center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a scale with its own factor per axis, measured from a center point that stays in
     * place.
     *
     * The result is three matrices applied in order: move the center to the origin, scale, move
     * back.
     * Example: center [5,5,5], factors [2,1,0.5] -> doubles X, keeps Y, halves Z about [5,5,5]
     * @param inputs - The center and the factor for each axis
     * @returns The list of matrices to apply in order
     * @group scale
     * @shortname center xyz
     * @drawable false
     * @example
     * ```typescript
     * const scale = bitbybit.transforms.scaleCenterXYZ({ center: [5, 5, 5], scaleXyz: [2, 1, 0.5] });
     * ```
     */
    scaleCenterXYZ(inputs: Inputs.Transforms.ScaleCenterXYZDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.ScaleCenterXYZDto, inputs) as Resolved.Transforms.ScaleCenterXYZDto;
        return [
            this.translation(-resolved.center[0], -resolved.center[1], -resolved.center[2]),
            this.scaling(resolved.scaleXyz[0], resolved.scaleXyz[1], resolved.scaleXyz[2]),
            this.translation(resolved.center[0], resolved.center[1], resolved.center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a scale with its own factor per axis, measured from the origin.
     *
     * Example: factors [2,3,1] -> doubles X, triples Y, keeps Z
     * @param inputs - The factor for each axis
     * @returns A list with the one scale matrix
     * @group scale
     * @shortname xyz
     * @drawable false
     * @example
     * ```typescript
     * const scale = bitbybit.transforms.scaleXYZ({ scaleXyz: [2, 3, 1] });
     * ```
     */
    scaleXYZ(inputs: Inputs.Transforms.ScaleXYZDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.ScaleXYZDto, inputs) as Resolved.Transforms.ScaleXYZDto;
        return [this.scaling(resolved.scaleXyz[0], resolved.scaleXyz[1], resolved.scaleXyz[2])] as Base.TransformMatrixes;
    }

    /**
     * Builds a stretch along one direction, measured from a center point; distances across that
     * direction stay as they are.
     *
     * The result is three matrices applied in order: move the center to the origin, stretch, move
     * back.
     * Example: center [0,0,0], direction [1,0,0], scale 2 -> everything twice as far from the
     * center along X
     * @param inputs - The center, the direction and the factor
     * @returns The list of matrices to apply in order
     * @group scale
     * @shortname stretch dir center
     * @drawable false
     * @example
     * ```typescript
     * const stretch = bitbybit.transforms.stretchDirFromCenter({ center: [0, 0, 0], direction: [1, 0, 0], scale: 2 });
     * ```
     */
    stretchDirFromCenter(inputs: Inputs.Transforms.StretchDirCenterDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.StretchDirCenterDto, inputs) as Resolved.Transforms.StretchDirCenterDto;
        const { center, direction, scale } = resolved;
        return [
            this.translation(-center[0], -center[1], -center[2]),
            this.stretchDirection(direction, scale),
            this.translation(center[0], center[1], center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a scale by the same factor on every axis, measured from the origin.
     *
     * Example: 2 -> everything twice as big and twice as far from the origin
     * @param inputs - The factor
     * @returns A list with the one scale matrix
     * @group scale
     * @shortname uniform
     * @drawable false
     * @example
     * ```typescript
     * const scale = bitbybit.transforms.uniformScale({ scale: 2 });
     * ```
     */
    uniformScale(inputs: Inputs.Transforms.UniformScaleDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.UniformScaleDto, inputs) as Resolved.Transforms.UniformScaleDto;
        return [this.scaling(resolved.scale, resolved.scale, resolved.scale)] as Base.TransformMatrixes;
    }

    /**
     * Builds a scale by the same factor on every axis, measured from a center point that stays in
     * place.
     *
     * The result is three matrices applied in order: move the center to the origin, scale, move
     * back.
     * Example: center [5,5,5], scale 0.5 -> everything half as big, shrinking toward [5,5,5]
     * @param inputs - The factor and the center
     * @returns The list of matrices to apply in order
     * @group scale
     * @shortname uniform from center
     * @drawable false
     * @example
     * ```typescript
     * const scale = bitbybit.transforms.uniformScaleFromCenter({ center: [5, 5, 5], scale: 0.5 });
     * ```
     */
    uniformScaleFromCenter(inputs: Inputs.Transforms.UniformScaleFromCenterDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.UniformScaleFromCenterDto, inputs) as Resolved.Transforms.UniformScaleFromCenterDto;
        return [
            this.translation(-resolved.center[0], -resolved.center[1], -resolved.center[2]),
            this.scaling(resolved.scale, resolved.scale, resolved.scale),
            this.translation(resolved.center[0], resolved.center[1], resolved.center[2]),
        ] as Base.TransformMatrixes;
    }

    /**
     * Builds a move by a vector.
     *
     * Example: [10,5,0] -> 10 along X, 5 along Y, nothing along Z
     * @param inputs - The vector to move by
     * @returns A list with the one translation matrix
     * @group translation
     * @shortname xyz
     * @drawable false
     * @example
     * ```typescript
     * const move = bitbybit.transforms.translationXYZ({ translation: [10, 5, 0] });
     * ```
     */
    translationXYZ(inputs: Inputs.Transforms.TranslationXYZDto): Base.TransformMatrixes {
        const resolved = resolveDto(Inputs.Transforms.TranslationXYZDto, inputs) as Resolved.Transforms.TranslationXYZDto;
        return [this.translation(resolved.translation[0], resolved.translation[1], resolved.translation[2])] as Base.TransformMatrixes;
    }

    /**
     * Builds one move per vector, for transforming many points each by its own vector.
     *
     * Example: [[1,0,0], [0,2,0]] -> two transformations: one along X, one along Y
     * @param inputs - The vectors to move by
     * @returns One transformation per vector, in the same order
     * @group translations
     * @shortname xyz
     * @drawable false
     * @example
     * ```typescript
     * const moves = bitbybit.transforms.translationsXYZ({ translations: [[1, 0, 0], [0, 2, 0]] });
     * ```
     */
    translationsXYZ(inputs: Inputs.Transforms.TranslationsXYZDto): Base.TransformMatrixes[] {
        return inputs.translations.map(translation => [this.translation(translation[0], translation[1], translation[2])]) as Base.TransformMatrixes[];
    }

    /**
     * Gives the matrix that changes nothing, as a starting point or a placeholder.
     *
     * Example: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]
     * @returns The identity matrix
     * @group identity
     * @shortname identity
     * @drawable false
     */
    identity(): Base.TransformMatrix {
        return [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0];
    }

    /**
     * Builds a quaternion that turns about an axis by an angle in degrees, positive
     * counter-clockwise when the axis points toward you.
     *
     * A quaternion holds a rotation as four numbers with none of the gimbal lock of three angles;
     * glTF and the renderers store rotations this way.
     * Example: axis [0,0,1], angle 90 -> [0, 0, 0.7071, 0.7071]
     * @param inputs - The axis and the angle in degrees
     * @returns The rotation as [x, y, z, w]
     * @group quaternion
     * @shortname quaternion axis angle
     * @drawable false
     * @example
     * ```typescript
     * const quarter = bitbybit.transforms.quaternionFromAxisAngle({ axis: [0, 0, 1], angle: 90 });
     * ```
     */
    quaternionFromAxisAngle(inputs: Inputs.Transforms.AxisAngleDto): Base.Quaternion {
        const resolved = resolveDto(Inputs.Transforms.AxisAngleDto, inputs) as Resolved.Transforms.AxisAngleDto;
        const axis = unitOf(resolved.axis);
        if (axis === undefined || !Number.isFinite(resolved.angle)) {
            throw new InputError("`axis` has to be three finite numbers not all 0, and `angle` a finite number.", axis === undefined ? "axis" : "angle");
        }
        return quaternionAbout(axis, resolved.angle);
    }

    /**
     * Finds the shortest turn that leads from one direction to another, as a quaternion.
     *
     * The directions may have any length but 0. For two that point opposite ways every half turn is as
     * short, and one of them is given.
     * Example: [0,0,1] to [1,0,0] -> a quarter turn about Y
     * @param inputs - The direction to turn and the one it should have
     * @returns The turn as [x, y, z, w]
     * @group quaternion
     * @shortname quaternion from directions
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.quaternionFromDirections({ from: [0, 0, 1], to: [0, 1, 1] });
     * const { angle } = bitbybit.transforms.quaternionToAxisAngle({ quaternion: turn });
     * ```
     */
    quaternionFromDirections(inputs: Inputs.Transforms.TwoDirectionsDto): Base.Quaternion {
        const resolved = resolveDto(Inputs.Transforms.TwoDirectionsDto, inputs) as Resolved.Transforms.TwoDirectionsDto;
        return quaternionOnto(checkedUnitDirection(resolved.from, "from"), checkedUnitDirection(resolved.to, "to"));
    }

    /**
     * Builds a quaternion from three angles in degrees: a turn about the X axis, then about Y, then
     * about Z, each about the fixed world axes, as `rotationCenterX`, `rotationCenterY` and
     * `rotationCenterZ` applied in that order.
     *
     * Example: [0, 0, 90] -> [0, 0, 0.7071, 0.7071]
     * @param inputs - The angles about X, Y and Z
     * @returns The rotation as [x, y, z, w]
     * @group quaternion
     * @shortname quaternion from euler
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.quaternionFromEuler({ angles: [30, 0, 90] });
     * ```
     */
    quaternionFromEuler(inputs: Inputs.Transforms.EulerAnglesDto): Base.Quaternion {
        const resolved = resolveDto(Inputs.Transforms.EulerAnglesDto, inputs) as Resolved.Transforms.EulerAnglesDto;
        if (!isTriple(resolved.angles)) {
            throw new InputError("`angles` has to be three finite numbers.", "angles");
        }
        return quaternionOfDegrees(resolved.angles);
    }

    /**
     * Reads a quaternion back as the three angles in degrees that `quaternionFromEuler` takes,
     * about X, then Y, then Z.
     *
     * Y stays between -90 and 90. Within a ten-thousandth of a degree of either end, X and Z turn
     * about one line, so X is 0 and Z takes the whole turn.
     * Example: [0, 0, 0.7071, 0.7071] -> [0, 0, 90]
     * @param inputs - The rotation
     * @returns The angles about X, Y and Z
     * @group quaternion
     * @shortname quaternion to euler
     * @drawable false
     * @example
     * ```typescript
     * const angles = bitbybit.transforms.quaternionToEuler({ quaternion: [0, 0, 0.7071, 0.7071] });
     * ```
     */
    quaternionToEuler(inputs: Inputs.Transforms.QuaternionDto): Base.Vector3 {
        return degreesOfQuaternion(checkedUnitQuaternion(inputs.quaternion, "quaternion"));
    }

    /**
     * Reads a rotation back as the axis it turns about and the angle in degrees, the two values
     * `quaternionFromAxisAngle` takes.
     *
     * The angle is from 0 to 180: a turn the other way comes back about the opposite axis, and no
     * turn gives the Z axis and 0.
     * Example: [0, 0, -0.7071, 0.7071] -> axis [0, 0, -1], angle 90
     * @param inputs - The rotation
     * @returns The axis, of length 1, and the angle in degrees
     * @group quaternion
     * @shortname quaternion to axis angle
     * @drawable false
     * @example
     * ```typescript
     * const { axis, angle } = bitbybit.transforms.quaternionToAxisAngle({ quaternion: [0, 0, 0.7071, 0.7071] });
     * ```
     */
    quaternionToAxisAngle(inputs: Inputs.Transforms.QuaternionDto): Base.AxisAngle {
        const turn = turnOfQuaternion(checkedUnitQuaternion(inputs.quaternion, "quaternion"));
        const axis = unitOf(turn);
        return axis === undefined ? { axis: [0, 0, 1], angle: 0 } : { axis, angle: this.math.radToDeg({ number: Math.min(this.vector.length({ vector: turn }), Math.PI) }) };
    }

    /**
     * Turns evenly from one rotation to another and gives the rotation part of the way along.
     *
     * The turn runs the shorter way round, about one axis and at one speed, which three angles
     * blended one by one do not.
     * Example: no turn and a quarter turn about Z, fraction 0.5 -> an eighth of a turn about Z
     * @param inputs - The two rotations and how far along the turn
     * @returns The rotation between them as [x, y, z, w]
     * @group quaternion
     * @shortname quaternion blend
     * @drawable false
     * @example
     * ```typescript
     * const halfway = bitbybit.transforms.quaternionBlend({ start: [0, 0, 0, 1], end: [0, 0, 0.7071, 0.7071], fraction: 0.5 });
     * ```
     */
    quaternionBlend(inputs: Inputs.Transforms.QuaternionBlendDto): Base.Quaternion {
        const resolved = resolveDto(Inputs.Transforms.QuaternionBlendDto, inputs) as Resolved.Transforms.QuaternionBlendDto;
        const fraction = checkedNumber(resolved.fraction, "fraction");
        return blendedQuaternion(checkedUnitQuaternion(resolved.start, "start"), checkedUnitQuaternion(resolved.end, "end"), fraction);
    }

    /**
     * Finds the rotation that leads from one rotation to another: turning by `first` and then by
     * the result is the same as turning by `second`.
     *
     * Read it with `quaternionToAxisAngle` for the angle between the two and the axis it is about.
     * Example: a quarter turn about Z and half a turn about Z -> a quarter turn about Z
     * @param inputs - The rotation to start from and the one to reach
     * @returns The rotation between them as [x, y, z, w]
     * @group quaternion
     * @shortname quaternion difference
     * @drawable false
     * @example
     * ```typescript
     * const between = bitbybit.transforms.quaternionDifference({ first: [0, 0, 0.7071, 0.7071], second: [0, 0, 1, 0] });
     * const { angle } = bitbybit.transforms.quaternionToAxisAngle({ quaternion: between });
     * ```
     */
    quaternionDifference(inputs: Inputs.Transforms.TwoQuaternionsDto): Base.Quaternion {
        return quaternionBetween(checkedUnitQuaternion(inputs.first, "first"), checkedUnitQuaternion(inputs.second, "second"));
    }

    /**
     * Combines two rotations into the one that turns by `first` and then by `second`.
     *
     * Order matters: turning about X then Z differs from turning about Z then X.
     * Example: a quarter turn about X, then a quarter turn about Z -> one rotation doing both
     * @param inputs - The rotation applied first and the one applied after it
     * @returns The combined rotation as [x, y, z, w]
     * @group quaternion
     * @shortname quaternion combine
     * @drawable false
     * @example
     * ```typescript
     * const both = bitbybit.transforms.quaternionCombine({ first: [0.7071, 0, 0, 0.7071], second: [0, 0, 0.7071, 0.7071] });
     * ```
     */
    quaternionCombine(inputs: Inputs.Transforms.TwoQuaternionsDto): Base.Quaternion {
        return quaternionProduct(checkedUnitQuaternion(inputs.second, "second"), checkedUnitQuaternion(inputs.first, "first"));
    }

    /**
     * Turns a vector, or a point about the origin, by a rotation.
     *
     * Example: [1, 0, 0] turned by a quarter turn about Z -> [0, 1, 0]
     * @param inputs - The rotation and the vector
     * @returns The turned vector
     * @group quaternion
     * @shortname quaternion rotate vector
     * @drawable false
     * @example
     * ```typescript
     * const turned = bitbybit.transforms.quaternionRotateVector({ quaternion: [0, 0, 0.7071, 0.7071], vector: [1, 0, 0] });
     * ```
     */
    quaternionRotateVector(inputs: Inputs.Transforms.QuaternionVectorDto): Base.Vector3 {
        if (!isTriple(inputs.vector)) {
            throw new InputError("`vector` has to be three finite numbers.", "vector");
        }
        return quaternionTurned(checkedUnitQuaternion(inputs.quaternion, "quaternion"), inputs.vector);
    }

    /**
     * Gives the rotation that turns the world axes onto a frame's: X onto its direction and Z onto
     * its normal. The origin is left out; `frame.fromQuaternion` goes back.
     *
     * The direction is squared to the normal first, so a rough direction is enough.
     * Example: normal [0,0,1], direction [0,1,0] -> a quarter turn about Z
     * @param inputs - The frame
     * @returns The rotation as [x, y, z, w]
     * @group quaternion
     * @shortname quaternion from frame
     * @drawable false
     * @example
     * ```typescript
     * const turn = bitbybit.transforms.quaternionFromFrame({ frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [0, 1, 0] } });
     * ```
     */
    quaternionFromFrame(inputs: Inputs.Frame.FrameDto): Base.Quaternion {
        const axes = squareFrame(inputs.frame.origin, inputs.frame.normal, inputs.frame.direction);
        if (typeof axes === "string") {
            throw new InputError(`The frame's \`${axes}\` has no length, or its direction runs along its normal.`, "frame");
        }
        return quaternionOfAxes(axes);
    }

    /**
     * Writes a rotation as the transformation matrix the other methods here build, so it can be
     * applied with `point.transformPoints` or combined with moves.
     *
     * Example: a quarter turn about Z -> the matrix that takes [1,0,0] to [0,1,0]
     * @param inputs - The rotation
     * @returns The matrix, 16 numbers in column-major order
     * @group quaternion
     * @shortname quaternion to matrix
     * @drawable false
     * @example
     * ```typescript
     * const matrix = bitbybit.transforms.quaternionToMatrix({ quaternion: [0, 0, 0.7071, 0.7071] });
     * const points = bitbybit.point.transformPoints({ points: [[1, 0, 0]], transformation: [matrix] });
     * ```
     */
    quaternionToMatrix(inputs: Inputs.Transforms.QuaternionDto): Base.TransformMatrix {
        return quaternionMatrix(checkedUnitQuaternion(inputs.quaternion, "quaternion"));
    }

    private translation(x: number, y: number, z: number): number[] {
        return [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, x, y, z, 1.0];
    }

    private scaling(x: number, y: number, z: number): number[] {
        return [x, 0.0, 0.0, 0.0, 0.0, y, 0.0, 0.0, 0.0, 0.0, z, 0.0, 0.0, 0.0, 0.0, 1.0];
    }


    private rotationAxis(axis: Base.Vector3, angle: number): Base.TransformMatrix {
        const s = Math.sin(-angle);
        const c = Math.cos(-angle);
        const c1 = 1 - c;

        const a = this.vector.normalized({ vector: axis }) as Base.Vector3;

        const x = a[0];
        const y = a[1];
        const z = a[2];

        const m = this.identity();

        m[0] = x * x * c1 + c;
        m[1] = x * y * c1 - z * s;
        m[2] = x * z * c1 + y * s;
        m[3] = 0.0;

        m[4] = y * x * c1 + z * s;
        m[5] = y * y * c1 + c;
        m[6] = y * z * c1 - x * s;
        m[7] = 0.0;

        m[8] = z * x * c1 - y * s;
        m[9] = z * y * c1 + x * s;
        m[10] = z * z * c1 + c;
        m[11] = 0.0;

        m[12] = 0.0;
        m[13] = 0.0;
        m[14] = 0.0;
        m[15] = 1.0;

        return m;
    }

    private rotationX(angle: number): number[] {
        const s = Math.sin(angle);
        const c = Math.cos(angle);
        return [1.0, 0.0, 0.0, 0.0, 0.0, c, s, 0.0, 0.0, -s, c, 0.0, 0.0, 0.0, 0.0, 1.0];
    }

    private rotationY(angle: number): number[] {
        const s = Math.sin(angle);
        const c = Math.cos(angle);
        return [c, 0.0, -s, 0.0, 0.0, 1.0, 0.0, 0.0, s, 0.0, c, 0.0, 0.0, 0.0, 0.0, 1.0];
    }

    private rotationZ(angle: number): number[] {
        const s = Math.sin(angle);
        const c = Math.cos(angle);
        return [c, s, 0.0, 0.0, -s, c, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0];
    }

    private rotationYawPitchRoll(yaw: number, pitch: number, roll: number): Base.TransformMatrix {
        const halfRoll = roll / 2;
        const halfPitch = pitch / 2;
        const halfYaw = yaw / 2;

        const sinRoll = Math.sin(halfRoll);
        const cosRoll = Math.cos(halfRoll);
        const sinPitch = Math.sin(halfPitch);
        const cosPitch = Math.cos(halfPitch);
        const sinYaw = Math.sin(halfYaw);
        const cosYaw = Math.cos(halfYaw);

        const x = cosYaw * sinPitch * cosRoll + sinYaw * cosPitch * sinRoll;
        const y = sinYaw * cosPitch * cosRoll - cosYaw * sinPitch * sinRoll;
        const z = cosYaw * cosPitch * sinRoll - sinYaw * sinPitch * cosRoll;
        const w = cosYaw * cosPitch * cosRoll + sinYaw * sinPitch * sinRoll;

        return quaternionMatrix([x, y, z, w]);
    }

    private stretchDirection(direction: Base.Vector3, scale: number): Base.TransformMatrix {
        const d = this.vector.normalized({ vector: direction });

        if (!d || isNaN(d[0]!) || (d[0] === 0 && d[1] === 0 && d[2] === 0)) {
            console.warn("Stretch direction vector is zero or invalid. Returning identity matrix.");
            return this.identity();
        }
        const [dx, dy, dz] = d as Base.Vector3;

        const s = scale;
        const sMinus1 = s - 1.0;

        const m11 = 1.0 + sMinus1 * dx * dx;
        const m12 = sMinus1 * dx * dy;
        const m13 = sMinus1 * dx * dz;

        const m21 = sMinus1 * dy * dx;
        const m22 = 1.0 + sMinus1 * dy * dy;
        const m23 = sMinus1 * dy * dz;

        const m31 = sMinus1 * dz * dx;
        const m32 = sMinus1 * dz * dy;
        const m33 = 1.0 + sMinus1 * dz * dz;

        const m: Base.TransformMatrix = [
            m11, m21, m31, 0.0,
            m12, m22, m32, 0.0,
            m13, m23, m33, 0.0,
            0.0, 0.0, 0.0, 1.0
        ];

        return m;
    }
}
