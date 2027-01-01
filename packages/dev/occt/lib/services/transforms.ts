import type { BitbybitOcctModule, TopoDS_Shape } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../occ-helper";
import * as Inputs from "../api/inputs";
import type { Base } from "../api/inputs";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../api/resolved-inputs";
import { numbersOfFrames, WORLD_FRAME } from "./base/frames";
import { checkedFrame, checkedFrames, checkedPlacements } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedShape, checkedShapes } from "./base/input-checks";
import { withKernelRefusals } from "./base/kernel-refusals";
import { madeFromEach } from "./base/release";

/**
 * Moving, turning, scaling and mirroring OpenCascade shapes, and building the 4x4 matrices that
 * describe such moves. Every method returns a new shape and leaves the input as it was. Angles are
 * in degrees, distances in model units, and a rotation axis passes through the origin unless a
 * method takes a center. Matrices are 16 numbers in column-major order (the translation sits at
 * indices 12 to 14); a list of matrices is applied first to last as one combined move, which is how
 * `transformByMatrix` and the `...ToMatrix` builders fit together.
 */
export class OCCTTransforms {

    constructor(
        _occ: BitbybitOcctModule,
        private readonly och: OccHelper
    ) {
    }

    /**
     * Scales, rotates and moves a shape in one go: first the scale about the origin, then the
     * rotation about an axis through the origin, then the translation.
     *
     * Because the scale and the rotation happen about the origin, a shape that is not there also
     * swings around it; move it first, or use `rotateAroundCenter` and `scale3d` for a chosen
     * center.
     * @param inputs - The shape, the translation, the rotation axis and angle in degrees, and the scale factor
     * @returns The transformed shape
     * @group on single shape
     * @shortname transform
     * @drawable true
     * @example
     * ```typescript
     * const moved = await bitbybit.occt.transforms.transform({
     *     shape: box,
     *     translation: [10, 0, 0],
     *     rotationAxis: [0, 1, 0],
     *     rotationAngle: 45,
     *     scaleFactor: 2,
     * });
     * ```
     */
    transform(inputs: Inputs.OCCT.TransformDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.TransformDto, inputs) as Resolved.OCCT.TransformDto<TopoDS_Shape>;
        return this.och.transformsService.transform(resolved);
    }

    /**
     * Rotates a shape about an axis that passes through the origin, by an angle in degrees.
     *
     * The rotation follows the right-hand rule: with the thumb along `axis`, the fingers show the
     * positive direction. A shape away from the origin swings around it; `rotateAroundCenter`
     * rotates about a chosen point instead.
     * @param inputs - The shape, the axis direction and the angle in degrees
     * @returns The rotated shape
     * @group on single shape
     * @shortname rotate
     * @drawable true
     * @example
     * ```typescript
     * const turned = await bitbybit.occt.transforms.rotate({ shape: box, axis: [0, 1, 0], angle: 90 });
     * ```
     */
    rotate(inputs: Inputs.OCCT.RotateDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.RotateDto, inputs) as Resolved.OCCT.RotateDto<TopoDS_Shape>;
        return this.och.transformsService.rotate(resolved);
    }

    /**
     * Rotates a shape about an axis that passes through a chosen point, by an angle in degrees.
     *
     * The shape is moved so the point sits at the origin, rotated there with the right-hand rule
     * about `axis`, and moved back.
     * @param inputs - The shape, the angle in degrees, the point the axis passes through and the axis direction
     * @returns The rotated shape
     * @group on single shape
     * @shortname rotate around center
     * @drawable true
     * @example
     * ```typescript
     * const turned = await bitbybit.occt.transforms.rotateAroundCenter({ shape: box, angle: 90, center: [5, 0, 5], axis: [0, 1, 0] });
     * ```
     */
    rotateAroundCenter(inputs: Inputs.OCCT.RotateAroundCenterDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.RotateAroundCenterDto, inputs) as Resolved.OCCT.RotateAroundCenterDto<TopoDS_Shape>;
        return this.och.transformsService.rotateAroundCenter(resolved);
    }

    /**
     * Moves a shape so that one point and direction on it land on another point and direction: the
     * frame `fromOrigin` with `fromDirection` is carried onto `toOrigin` with `toDirection`.
     *
     * This is the way to stand a shape on a surface or point it along a line: the shape is both
     * moved and turned, never scaled.
     * @param inputs - The shape, the point and direction to take from, and the point and direction to land on
     * @returns The aligned shape
     * @group on single shape
     * @shortname align
     * @drawable true
     * @example
     * ```typescript
     * const standing = await bitbybit.occt.transforms.align({
     *     shape: cylinder,
     *     fromOrigin: [0, 0, 0],
     *     fromDirection: [0, 1, 0],
     *     toOrigin: [10, 5, 0],
     *     toDirection: [1, 0, 0],
     * });
     * ```
     */
    align(inputs: Inputs.OCCT.AlignDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.AlignDto, inputs) as Resolved.OCCT.AlignDto<TopoDS_Shape>;
        return this.och.transformsService.align(resolved);
    }

    /**
     * Moves a shape so that a full frame on it lands on another frame: a point, its normal and one
     * axis in the plane of that normal are carried onto their targets.
     *
     * Where `align` fixes one direction and leaves the spin around it free, this also fixes the
     * spin, which matters for shapes that are not round about their axis.
     * @param inputs - The shape, the point, normal and axis to take from, and the point, normal and axis to land on
     * @returns The aligned shape
     * @group on single shape
     * @shortname align normal and axis
     * @drawable true
     * @example
     * ```typescript
     * const placed = await bitbybit.occt.transforms.alignNormAndAxis({
     *     shape: bracket,
     *     fromOrigin: [0, 0, 0],
     *     fromNorm: [0, 1, 0],
     *     fromAx: [1, 0, 0],
     *     toOrigin: [10, 0, 0],
     *     toNorm: [0, 0, 1],
     *     toAx: [0, 1, 0],
     * });
     * ```
     */
    alignNormAndAxis(inputs: Inputs.OCCT.AlignNormAndAxisDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.AlignNormAndAxisDto, inputs) as Resolved.OCCT.AlignNormAndAxisDto<TopoDS_Shape>;
        return this.och.transformsService.alignNormAndAxis(resolved);
    }

    /**
     * Turns a shape so that its Y axis points along `direction`, then moves it to `center`.
     *
     * The flat shapes and primitives of this package are built on the ground with Y up, so this is
     * the one call that places any of them: the direction becomes their new up, and the center
     * where they sit.
     * @param inputs - The shape, the direction its Y axis should point along and the point to move it to
     * @returns The placed shape
     * @group on single shape
     * @shortname align and translate
     * @drawable true
     * @example
     * ```typescript
     * const placed = await bitbybit.occt.transforms.alignAndTranslate({ shape: profile, direction: [1, 0, 0], center: [10, 0, 0] });
     * ```
     */
    alignAndTranslate(inputs: Inputs.OCCT.AlignAndTranslateDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.AlignAndTranslateDto, inputs) as Resolved.OCCT.AlignAndTranslateDto<TopoDS_Shape>;
        return this.och.transformsService.alignAndTranslate(resolved);
    }

    /**
     * Moves a shape from one frame onto another in a single rigid motion: whatever sat on `from`
     * sits the same way on `to`. The result shares its geometry with the shape.
     *
     * Leaving out `from` moves from the world frame at the origin, normal along z and direction along x.
     * @param inputs - The shape, the frame to land on and the frame to move from
     * @returns The moved shape
     * @group frames
     * @shortname orient
     * @drawable true
     * @example
     * ```typescript
     * const placed = await bitbybit.occt.transforms.orient({ shape: bracket, to: { origin: [10, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] } });
     * ```
     */
    orient(inputs: Inputs.OCCT.OrientDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.OrientDto, inputs) as Resolved.OCCT.OrientDto<TopoDS_Shape>;
        const shape = checkedShape(resolved.shape);
        const to = checkedFrame(resolved.to, "to");
        const from = resolved.from === undefined ? WORLD_FRAME : checkedFrame(resolved.from, "from");
        return this.och.occ.OrientShape(shape, numbersOfFrames([from]), numbersOfFrames([to]));
    }

    /**
     * Places a copy of a shape on every frame, as `orient` would move it from `from`, all in one
     * compound whose copies share the shape's geometry: an array of hundreds costs one shape's worth
     * of geometry, and an export writes it once.
     * @param inputs - The shape, the frames and the frame to move from
     * @returns A compound of the placed copies, in the order of the frames
     * @group frames
     * @shortname place on frames
     * @drawable true
     * @example
     * ```typescript
     * const pattern = await bitbybit.occt.transforms.placeOnFrames({ shape: bolt, frames });
     * ```
     */
    placeOnFrames(inputs: Inputs.OCCT.PlaceOnFramesDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.PlaceOnFramesDto, inputs) as Resolved.OCCT.PlaceOnFramesDto<TopoDS_Shape>;
        const shape = checkedShape(resolved.shape);
        const frames = checkedFrames(resolved.frames, "frames");
        const from = resolved.from === undefined ? WORLD_FRAME : checkedFrame(resolved.from, "from");
        return this.och.occ.PlaceOnFrames(shape, numbersOfFrames([from]), numbersOfFrames(frames));
    }

    /**
     * Places a copy of a shape by every placement, a matrix or a list of them, in one compound whose
     * copies share the shape's geometry. Each must come to a turn and a move; one that scales or
     * mirrors is refused and named, since a shared copy cannot hold either.
     * @param inputs - The shape and one placement per copy
     * @returns A compound of the placed copies, in the order of the placements
     * @group frames
     * @shortname place by matrices
     * @drawable true
     * @example
     * ```typescript
     * const frames = bitbybit.frame.polar({ count: 6, radius: 20 });
     * const matrices = frames.map(frame => bitbybit.frame.toMatrix({ frame }));
     * const copies = await bitbybit.occt.transforms.placeByMatrices({ shape: bolt, matrices });
     * ```
     */
    placeByMatrices(inputs: Inputs.OCCT.PlaceByMatricesDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.PlaceByMatricesDto, inputs) as Resolved.OCCT.PlaceByMatricesDto<TopoDS_Shape>;
        const shape = checkedShape(resolved.shape);
        const placements = checkedPlacements(resolved.matrices, "matrices");
        return withKernelRefusals(this.och.occ, () => this.och.occ.PlaceByMatrices(shape, placements.flat()), message => {
            const refused = /matrix (\d+) is not a rigid motion \((.*)\)/.exec(message);
            return refused === null ? undefined : new InputError(`\`matrices\` holds a placement at position ${refused[1]} that is not a turn and a move: ${refused[2]}.`, "matrices");
        });
    }

    /**
     * Moves a shape by a vector, in model units.
     * @param inputs - The shape and the vector to move it by
     * @returns The moved shape
     * @group on single shape
     * @shortname translate
     * @drawable true
     * @example
     * ```typescript
     * const moved = await bitbybit.occt.transforms.translate({ shape: box, translation: [10, 0, 0] });
     * ```
     */
    translate(inputs: Inputs.OCCT.TranslateDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.TranslateDto, inputs) as Resolved.OCCT.TranslateDto<TopoDS_Shape>;
        return this.och.transformsService.translate(resolved);
    }

    /**
     * Scales a shape uniformly about the origin by a factor.
     *
     * A shape away from the origin also moves away from or toward it; `scaleFromCenter` scales
     * about a chosen point and `scale3d` scales each axis by its own factor.
     * @param inputs - The shape and the factor
     * @returns The scaled shape
     * @group on single shape
     * @shortname scale
     * @drawable true
     * @example
     * ```typescript
     * const bigger = await bitbybit.occt.transforms.scale({ shape: box, factor: 2 });
     * ```
     */
    scale(inputs: Inputs.OCCT.ScaleDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.ScaleDto, inputs) as Resolved.OCCT.ScaleDto<TopoDS_Shape>;
        return this.och.transformsService.scaleFromCenter({ shape: resolved.shape, factor: resolved.factor, center: [0, 0, 0] });
    }

    /**
     * Scales a shape by a separate factor along X, Y and Z, about a chosen center point.
     *
     * Unequal factors stretch the shape, which turns circles into ellipses and can make later
     * operations, such as fillets, slower or fail; keep the factors equal when the shape only needs
     * to grow.
     * @param inputs - The shape, the three factors and the point to scale about
     * @returns The scaled shape
     * @group on single shape
     * @shortname scale 3d
     * @drawable true
     * @example
     * ```typescript
     * const stretched = await bitbybit.occt.transforms.scale3d({ shape: box, scale: [1, 2, 1], center: [0, 0, 0] });
     * ```
     */
    scale3d(inputs: Inputs.OCCT.Scale3DDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.Scale3DDto, inputs) as Resolved.OCCT.Scale3DDto<TopoDS_Shape>;
        return this.och.transformsService.scale3d(resolved); 
    }


    /**
     * Turns a shape a half turn, 180 degrees, about the line through `origin` along `direction`.
     *
     * Every point lands on the other side of the line, as far from it as before. This is OCCT's axial
     * symmetry, not a mirror image: a left-handed shape stays left-handed. To mirror a shape across a
     * plane, use `mirrorAlongNormal`.
     * @param inputs - The shape, a point on the line and the line's direction
     * @returns The turned copy of the shape
     * @group on single shape
     * @shortname mirror
     * @drawable true
     * @example
     * ```typescript
     * const flipped = await bitbybit.occt.transforms.mirror({ shape: box, origin: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    mirror(inputs: Inputs.OCCT.MirrorDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.MirrorDto, inputs) as Resolved.OCCT.MirrorDto<TopoDS_Shape>;
        return this.och.transformsService.mirror(resolved);
    }

    /**
     * Mirrors a shape across a plane given by a point on it and its normal.
     *
     * This is the usual mirror image, the kind a symmetric part needs; the result is turned inside
     * out in the sense that a left-hand shape becomes a right-hand one.
     * @param inputs - The shape, a point on the mirror plane and the plane's normal
     * @returns The mirrored shape
     * @group on single shape
     * @shortname mirror normal
     * @drawable true
     * @example
     * ```typescript
     * const other = await bitbybit.occt.transforms.mirrorAlongNormal({ shape: leftHalf, origin: [0, 0, 0], normal: [1, 0, 0] });
     * ```
     */
    mirrorAlongNormal(inputs: Inputs.OCCT.MirrorAlongNormalDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.MirrorAlongNormalDto, inputs) as Resolved.OCCT.MirrorAlongNormalDto<TopoDS_Shape>;
        return this.och.transformsService.mirrorAlongNormal(resolved);
    }

    /**
     * Applies `transform` to several shapes, each with its own translation, rotation axis, angle
     * and scale factor.
     *
     * All the lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one translation, rotation axis, angle in degrees and scale factor per shape
     * @returns The transformed shapes, in the same order
     * @group on shapes
     * @shortname transforms
     * @drawable true
     * @example
     * ```typescript
     * const moved = await bitbybit.occt.transforms.transformShapes({
     *     shapes: [box, sphere],
     *     translations: [[10, 0, 0], [-10, 0, 0]],
     *     rotationAxes: [[0, 1, 0], [0, 1, 0]],
     *     rotationAngles: [45, 0],
     *     scaleFactors: [1, 2],
     * });
     * ```
     */
    transformShapes(inputs: Inputs.OCCT.TransformShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.TransformShapesDto, inputs) as Resolved.OCCT.TransformShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3 | number>([resolved.shapes, resolved.translations, resolved.rotationAxes, resolved.rotationAngles, resolved.scaleFactors]);
        resolved.scaleFactors.forEach((factor, index) => this.och.transformsService.refuseCollapsingScale(factor, `scaleFactors[${index}]`));
        return madeFromEach(resolved.shapes, (s, index) => this.transform({
            shape: s,
            translation: resolved.translations[index]!,
            rotationAxis: resolved.rotationAxes[index]!,
            rotationAngle: resolved.rotationAngles[index]!,
            scaleFactor: resolved.scaleFactors[index]!,
        }));
    }

    /**
     * Applies `rotate` to several shapes, each about its own axis through the origin and by its own
     * angle in degrees.
     *
     * All the lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one axis and angle per shape
     * @returns The rotated shapes, in the same order
     * @group on shapes
     * @shortname rotations
     * @drawable true
     * @example
     * ```typescript
     * const turned = await bitbybit.occt.transforms.rotateShapes({ shapes: [box, sphere], axes: [[0, 1, 0], [1, 0, 0]], angles: [90, 45] });
     * ```
     */
    rotateShapes(inputs: Inputs.OCCT.RotateShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.RotateShapesDto, inputs) as Resolved.OCCT.RotateShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3 | number>([resolved.shapes, resolved.axes, resolved.angles]);
        return madeFromEach(resolved.shapes, (s, index) => this.rotate({
            shape: s,
            axis: resolved.axes[index]!,
            angle: resolved.angles[index]!,
        }));
    }

    /**
     * Applies `rotateAroundCenter` to several shapes, each with its own angle in degrees, center
     * and axis.
     *
     * All the lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one angle, center and axis per shape
     * @returns The rotated shapes, in the same order
     * @group on shapes
     * @shortname rotations around center
     * @drawable true
     * @example
     * ```typescript
     * const turned = await bitbybit.occt.transforms.rotateAroundCenterShapes({
     *     shapes: [box, sphere],
     *     angles: [90, 45],
     *     centers: [[5, 0, 5], [0, 0, 0]],
     *     axes: [[0, 1, 0], [0, 1, 0]],
     * });
     * ```
     */
    rotateAroundCenterShapes(inputs: Inputs.OCCT.RotateAroundCenterShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.RotateAroundCenterShapesDto, inputs) as Resolved.OCCT.RotateAroundCenterShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3 | number>([resolved.shapes, resolved.axes, resolved.angles]);
        return madeFromEach(resolved.shapes, (s, index) => this.rotateAroundCenter({
            shape: s,
            axis: resolved.axes[index]!,
            angle: resolved.angles[index]!,
            center: resolved.centers[index]!,
        }));
    }

    /**
     * Applies `align` to several shapes, each with its own from and to frames.
     *
     * All the lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one from origin, from direction, to origin and to direction per shape
     * @returns The aligned shapes, in the same order
     * @group on shapes
     * @shortname alignments
     * @drawable true
     * @example
     * ```typescript
     * const placed = await bitbybit.occt.transforms.alignShapes({
     *     shapes: [cylinder, cylinder2],
     *     fromOrigins: [[0, 0, 0], [0, 0, 0]],
     *     fromDirections: [[0, 1, 0], [0, 1, 0]],
     *     toOrigins: [[10, 0, 0], [20, 0, 0]],
     *     toDirections: [[1, 0, 0], [0, 0, 1]],
     * });
     * ```
     */
    alignShapes(inputs: Inputs.OCCT.AlignShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.AlignShapesDto, inputs) as Resolved.OCCT.AlignShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Point3 | Base.Vector3>([resolved.shapes, resolved.fromOrigins, resolved.fromDirections, resolved.toOrigins, resolved.toDirections]);
        return madeFromEach(resolved.shapes, (s, index) => this.align({
            shape: s,
            fromOrigin: resolved.fromOrigins[index]!,
            fromDirection: resolved.fromDirections[index]!,
            toOrigin: resolved.toOrigins[index]!,
            toDirection: resolved.toDirections[index]!
        }));
    }

    /**
     * Applies `alignAndTranslate` to several shapes, each with its own direction and center.
     *
     * All the lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one direction and center per shape
     * @returns The placed shapes, in the same order
     * @group on shapes
     * @shortname align and translate
     * @drawable true
     * @example
     * ```typescript
     * const placed = await bitbybit.occt.transforms.alignAndTranslateShapes({
     *     shapes: [profile, profile2],
     *     directions: [[1, 0, 0], [0, 0, 1]],
     *     centers: [[10, 0, 0], [0, 0, 10]],
     * });
     * ```
     */
    alignAndTranslateShapes(inputs: Inputs.OCCT.AlignAndTranslateShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.AlignAndTranslateShapesDto, inputs) as Resolved.OCCT.AlignAndTranslateShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3>([resolved.shapes, resolved.centers, resolved.directions]);
        return madeFromEach(resolved.shapes, (s, index) => this.alignAndTranslate({
            shape: s,
            center: resolved.centers[index]!,
            direction: resolved.directions[index]!,
        }));
    }

    /**
     * Applies `translate` to several shapes, each by its own vector.
     *
     * The two lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one translation vector per shape
     * @returns The moved shapes, in the same order
     * @group on shapes
     * @shortname translations
     * @drawable true
     * @example
     * ```typescript
     * const moved = await bitbybit.occt.transforms.translateShapes({ shapes: [box, sphere], translations: [[10, 0, 0], [-10, 0, 0]] });
     * ```
     */
    translateShapes(inputs: Inputs.OCCT.TranslateShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.TranslateShapesDto, inputs) as Resolved.OCCT.TranslateShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3>([resolved.shapes, resolved.translations]);
        return madeFromEach(resolved.shapes, (s, index) => this.translate({
            shape: s,
            translation: resolved.translations[index]!,
        }));
    }

    /**
     * Applies `scale` to several shapes, each uniformly about the origin by its own factor.
     *
     * The two lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one factor per shape
     * @returns The scaled shapes, in the same order
     * @group on shapes
     * @shortname scales
     * @drawable true
     * @example
     * ```typescript
     * const scaled = await bitbybit.occt.transforms.scaleShapes({ shapes: [box, sphere], factors: [2, 0.5] });
     * ```
     */
    scaleShapes(inputs: Inputs.OCCT.ScaleShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.ScaleShapesDto, inputs) as Resolved.OCCT.ScaleShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | number>([resolved.shapes, resolved.factors]);
        resolved.factors.forEach((factor, index) => this.och.transformsService.refuseCollapsingScale(factor, `factors[${index}]`));
        return madeFromEach(resolved.shapes, (s, index) => this.scale({
            shape: s,
            factor: resolved.factors[index]!,
        }));
    }

    /**
     * Applies `scale3d` to several shapes, each with its own three factors and center.
     *
     * All the lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one scale vector and center per shape
     * @returns The scaled shapes, in the same order
     * @group on shapes
     * @shortname scales 3d
     * @drawable true
     * @example
     * ```typescript
     * const scaled = await bitbybit.occt.transforms.scale3dShapes({
     *     shapes: [box, sphere],
     *     scales: [[1, 2, 1], [2, 2, 2]],
     *     centers: [[0, 0, 0], [10, 0, 0]],
     * });
     * ```
     */
    scale3dShapes(inputs: Inputs.OCCT.Scale3DShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.Scale3DShapesDto, inputs) as Resolved.OCCT.Scale3DShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3 | Base.Point3>([resolved.shapes, resolved.scales, resolved.centers]);
        return madeFromEach(resolved.shapes, (s, index) => this.scale3d({
            shape: s,
            scale: resolved.scales[index]!,
            center: resolved.centers[index]!,
        }));
    }


    /**
     * Turns several shapes a half turn as `mirror` does, each about its own line.
     *
     * All the lists must have the same length, or an error is thrown. To mirror shapes across planes,
     * use `mirrorAlongNormalShapes`.
     * @param inputs - The shapes and one point and direction per shape for its line
     * @returns The turned copies, in the same order
     * @group on shapes
     * @shortname mirrors
     * @drawable true
     * @example
     * ```typescript
     * const flipped = await bitbybit.occt.transforms.mirrorShapes({
     *     shapes: [box, sphere],
     *     origins: [[0, 0, 0], [0, 0, 0]],
     *     directions: [[0, 1, 0], [1, 0, 0]],
     * });
     * ```
     */
    mirrorShapes(inputs: Inputs.OCCT.MirrorShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.MirrorShapesDto, inputs) as Resolved.OCCT.MirrorShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3 | Base.Point3>([resolved.shapes, resolved.directions, resolved.origins]);
        return madeFromEach(resolved.shapes, (s, index) => this.mirror({
            shape: s,
            origin: resolved.origins[index]!,
            direction: resolved.directions[index]!,
        }));
    }

    /**
     * Applies `mirrorAlongNormal` to several shapes, each across its own plane.
     *
     * All the lists must have the same length, or an error is thrown.
     * @param inputs - The shapes and one plane origin and normal per shape
     * @returns The mirrored shapes, in the same order
     * @group on shapes
     * @shortname mirrors normal
     * @drawable true
     * @example
     * ```typescript
     * const others = await bitbybit.occt.transforms.mirrorAlongNormalShapes({
     *     shapes: [leftArm, leftLeg],
     *     origins: [[0, 0, 0], [0, 0, 0]],
     *     normals: [[1, 0, 0], [1, 0, 0]],
     * });
     * ```
     */
    mirrorAlongNormalShapes(inputs: Inputs.OCCT.MirrorAlongNormalShapesDto<TopoDS_Shape>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.MirrorAlongNormalShapesDto, inputs) as Resolved.OCCT.MirrorAlongNormalShapesDto<TopoDS_Shape>;
        checkedShapes(resolved.shapes);
        this.checkIfListsEqualLength<TopoDS_Shape | Base.Vector3 | Base.Point3>([resolved.shapes, resolved.normals, resolved.origins]);
        return madeFromEach(resolved.shapes, (s, index) => this.mirrorAlongNormal({
            shape: s,
            normal: resolved.normals[index]!,
            origin: resolved.origins[index]!,
        }));
    }

    /**
     * Scales a shape uniformly about a chosen point by a factor.
     *
     * The point stays where it is and everything else moves away from it or toward it.
     * @param inputs - The shape, the factor and the point to scale about
     * @returns The scaled shape
     * @group on single shape
     * @shortname scale from center
     * @drawable true
     * @example
     * ```typescript
     * const bigger = await bitbybit.occt.transforms.scaleFromCenter({ shape: box, factor: 2, center: [5, 0, 5] });
     * ```
     */
    scaleFromCenter(inputs: Inputs.OCCT.ScaleFromCenterDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.ScaleFromCenterDto, inputs) as Resolved.OCCT.ScaleFromCenterDto<TopoDS_Shape>;
        return this.och.transformsService.scaleFromCenter(resolved);
    }

    /**
     * Mirrors a shape through a point: every point of the shape lands as far beyond the point as it
     * was before it, on the opposite side.
     *
     * The result is turned inside out, the way a plane mirror turns a left hand into a right hand.
     * @param inputs - The shape and the point to mirror through
     * @returns The mirrored shape
     * @group on single shape
     * @shortname mirror about point
     * @drawable true
     * @example
     * ```typescript
     * const inverted = await bitbybit.occt.transforms.mirrorAboutPoint({ shape: box, point: [0, 0, 0] });
     * ```
     */
    mirrorAboutPoint(inputs: Inputs.OCCT.MirrorAboutPointDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.MirrorAboutPointDto, inputs) as Resolved.OCCT.MirrorAboutPointDto<TopoDS_Shape>;
        return this.och.transformsService.mirrorAboutPoint(resolved);
    }

    /**
     * Rotates a shape about the origin by a quaternion given as `[x, y, z, w]`.
     *
     * The quaternion is normalized first, so its length does not matter. Quaternions are what
     * animation and physics libraries hand out, so this saves converting them to an axis and an
     * angle.
     * @param inputs - The shape and the quaternion
     * @returns The rotated shape
     * @group on single shape
     * @shortname rotate by quaternion
     * @drawable true
     * @example
     * ```typescript
     * const turned = await bitbybit.occt.transforms.rotateByQuaternion({ shape: box, quaternion: [0, 0.7071, 0, 0.7071] });
     * ```
     */
    rotateByQuaternion(inputs: Inputs.OCCT.RotateByQuaternionDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.RotateByQuaternionDto, inputs) as Resolved.OCCT.RotateByQuaternionDto<TopoDS_Shape>;
        return this.och.transformsService.rotateByQuaternion(resolved);
    }

    /**
     * Applies a 4x4 matrix, or a list of matrices applied first to last, to a shape.
     *
     * The matrix is column-major, with the translation at indices 12 to 14. A move, turn, mirror or
     * even scale keeps circles and planes exact; a stretch or shear turns every surface into a
     * B-spline, which fillets and booleans handle more slowly.
     * @param inputs - The shape and the matrix or list of matrices
     * @returns The transformed shape
     * @group by matrix
     * @shortname transform by matrix
     * @drawable true
     * @example
     * ```typescript
     * const move = await bitbybit.occt.transforms.translationToMatrix({ translation: [10, 0, 0] });
     * const turn = await bitbybit.occt.transforms.rotationAxisAngleToMatrix({ axis: [0, 1, 0], angle: 90, center: [0, 0, 0] });
     * const placed = await bitbybit.occt.transforms.transformByMatrix({ shape: box, transformation: [turn, move] });
     * ```
     */
    transformByMatrix(inputs: Inputs.OCCT.TransformByMatrixDto<TopoDS_Shape>): TopoDS_Shape {
        return this.och.transformsService.transformByMatrix(inputs);
    }

    /**
     * Applies the same 4x4 matrix, or list of matrices applied first to last, to several shapes, as
     * `transformByMatrix` does for one.
     * @param inputs - The shapes and the matrix or list of matrices
     * @returns The transformed shapes, in the same order
     * @group by matrix
     * @shortname transform shapes by matrix
     * @drawable true
     * @example
     * ```typescript
     * const moved = await bitbybit.occt.transforms.transformShapesByMatrix({ shapes: [box, sphere], transformation: matrix });
     * ```
     */
    transformShapesByMatrix(inputs: Inputs.OCCT.TransformShapesByMatrixDto<TopoDS_Shape>): TopoDS_Shape[] {
        return this.och.transformsService.transformShapesByMatrix(inputs);
    }

    /**
     * Reads the placement a shape carries, the transform stored on it rather than baked into its
     * geometry, as a matrix plus its translation, rotation quaternion and uniform scale.
     *
     * A shape placed with `align` or through an assembly carries such a placement; most other
     * methods here bake the move into the geometry, and such a shape reports the identity.
     * @param inputs - The shape to read
     * @returns The matrix, the translation, the quaternion as `[x, y, z, w]` and the scale
     * @group by matrix
     * @shortname get shape transform
     * @drawable false
     * @example
     * ```typescript
     * const placement = await bitbybit.occt.transforms.getShapeTransform({ shape: movedBox });
     * console.log(placement.translation, placement.scale);
     * ```
     */
    getShapeTransform(inputs: Inputs.OCCT.ShapeTransformQueryDto<TopoDS_Shape>): Inputs.OCCT.ShapeTransformInfo {
        return this.och.transformsService.getShapeTransform(inputs);
    }

    /**
     * Builds the identity matrix, the transform that changes nothing, as a starting point for
     * composing others.
     * @returns The identity matrix, column-major
     * @group matrix builders
     * @shortname identity matrix
     * @drawable false
     * @example
     * ```typescript
     * const identity = await bitbybit.occt.transforms.identityTransform();
     * ```
     */
    identityTransform(): Base.TransformMatrix {
        return this.och.transformsService.identityTransform();
    }

    /**
     * Builds one matrix from a translation, three rotation angles in degrees about X, Y and Z, and
     * a uniform scale.
     *
     * The scale is applied first, then the rotations (Z first, then Y, then X), then the
     * translation, which is the order assembly placements use. Any part left out is taken as no
     * change.
     * @param inputs - The translation, the three rotation angles in degrees and the scale factor
     * @returns The combined matrix, column-major
     * @group matrix builders
     * @shortname compose transform
     * @drawable false
     * @example
     * ```typescript
     * const placement = await bitbybit.occt.transforms.composeTransform({ translation: [10, 0, 0], rotation: [0, 90, 0], scale: 1 });
     * ```
     */
    composeTransform(inputs: Inputs.OCCT.ComposeTransformDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.ComposeTransformDto, inputs) as Resolved.OCCT.ComposeTransformDto;
        return this.och.transformsService.composeTransform(resolved);
    }

    /**
     * Folds a list of matrices into one, applied first to last, so a chain of moves becomes a
     * single matrix.
     *
     * A single matrix is returned unchanged and an empty list gives the identity.
     * @param inputs - The matrix or list of matrices
     * @returns The combined matrix, column-major
     * @group matrix builders
     * @shortname multiply transforms
     * @drawable false
     * @example
     * ```typescript
     * const combined = await bitbybit.occt.transforms.multiplyTransforms({ transformation: [turn, move] });
     * ```
     */
    multiplyTransforms(inputs: Inputs.OCCT.MultiplyTransformsDto): Base.TransformMatrix {
        return this.och.transformsService.multiplyTransforms(inputs);
    }

    /**
     * Inverts a matrix, giving the transform that undoes it: applying a matrix and then its inverse
     * puts a shape back where it was.
     * @param inputs - The matrix to invert
     * @returns The inverse matrix, column-major
     * @group matrix builders
     * @shortname invert transform
     * @drawable false
     * @example
     * ```typescript
     * const back = await bitbybit.occt.transforms.invertTransform({ transformation: placement });
     * ```
     */
    invertTransform(inputs: Inputs.OCCT.InvertTransformDto): Base.TransformMatrix {
        return this.och.transformsService.invertTransform(inputs);
    }

    /**
     * Builds the matrix of a move by a vector, in model units.
     * @param inputs - The translation vector
     * @returns The translation matrix, column-major
     * @group matrix builders
     * @shortname translation to matrix
     * @drawable false
     * @example
     * ```typescript
     * const move = await bitbybit.occt.transforms.translationToMatrix({ translation: [10, 0, 0] });
     * ```
     */
    translationToMatrix(inputs: Inputs.OCCT.TranslationToMatrixDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.TranslationToMatrixDto, inputs) as Resolved.OCCT.TranslationToMatrixDto;
        return this.och.transformsService.translationToMatrix(resolved);
    }

    /**
     * Builds the matrix of a rotation by an angle in degrees about an axis, through the origin or
     * through an optional center point.
     *
     * The rotation follows the right-hand rule about `axis`.
     * @param inputs - The axis direction, the angle in degrees and the optional point the axis passes through
     * @returns The rotation matrix, column-major
     * @group matrix builders
     * @shortname rotation axis angle to matrix
     * @drawable false
     * @example
     * ```typescript
     * const turn = await bitbybit.occt.transforms.rotationAxisAngleToMatrix({ axis: [0, 1, 0], angle: 90, center: [5, 0, 5] });
     * ```
     */
    rotationAxisAngleToMatrix(inputs: Inputs.OCCT.RotationAxisAngleToMatrixDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.RotationAxisAngleToMatrixDto, inputs) as Resolved.OCCT.RotationAxisAngleToMatrixDto;
        return this.och.transformsService.rotationAxisAngleToMatrix(resolved);
    }

    /**
     * Builds the matrix of a uniform scale by a factor about the origin or an optional center
     * point.
     * @param inputs - The factor and the optional point to scale about
     * @returns The scale matrix, column-major
     * @group matrix builders
     * @shortname scale uniform to matrix
     * @drawable false
     * @example
     * ```typescript
     * const grow = await bitbybit.occt.transforms.scaleUniformToMatrix({ factor: 2, center: [0, 0, 0] });
     * ```
     */
    scaleUniformToMatrix(inputs: Inputs.OCCT.ScaleUniformToMatrixDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.ScaleUniformToMatrixDto, inputs) as Resolved.OCCT.ScaleUniformToMatrixDto;
        return this.och.transformsService.scaleUniformToMatrix(resolved);
    }

    /**
     * Builds the matrix of a mirror through a point, the transform `mirrorAboutPoint` applies.
     * @param inputs - The point to mirror through
     * @returns The mirror matrix, column-major
     * @group matrix builders
     * @shortname mirror point to matrix
     * @drawable false
     * @example
     * ```typescript
     * const invert = await bitbybit.occt.transforms.mirrorPointToMatrix({ point: [0, 0, 0] });
     * ```
     */
    mirrorPointToMatrix(inputs: Inputs.OCCT.MirrorPointToMatrixDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.MirrorPointToMatrixDto, inputs) as Resolved.OCCT.MirrorPointToMatrixDto;
        return this.och.transformsService.mirrorPointToMatrix(resolved);
    }

    /**
     * Builds the matrix of a half turn about a line, the transform `mirror` applies: the line through
     * `origin` along `direction`.
     *
     * For the matrix of a mirror across a plane, use `mirrorPlaneToMatrix`.
     * @param inputs - A point on the line and the line's direction
     * @returns The half-turn matrix, column-major
     * @group matrix builders
     * @shortname mirror axis to matrix
     * @drawable false
     * @example
     * ```typescript
     * const flip = await bitbybit.occt.transforms.mirrorAxisToMatrix({ origin: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    mirrorAxisToMatrix(inputs: Inputs.OCCT.MirrorAxisToMatrixDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.MirrorAxisToMatrixDto, inputs) as Resolved.OCCT.MirrorAxisToMatrixDto;
        return this.och.transformsService.mirrorAxisToMatrix(resolved);
    }

    /**
     * Builds the matrix of a mirror across a plane, the transform `mirrorAlongNormal` applies: the
     * plane through `origin` with the given normal.
     * @param inputs - A point on the plane and the plane's normal
     * @returns The mirror matrix, column-major
     * @group matrix builders
     * @shortname mirror plane to matrix
     * @drawable false
     * @example
     * ```typescript
     * const reflect = await bitbybit.occt.transforms.mirrorPlaneToMatrix({ origin: [0, 0, 0], normal: [1, 0, 0] });
     * ```
     */
    mirrorPlaneToMatrix(inputs: Inputs.OCCT.MirrorPlaneToMatrixDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.MirrorPlaneToMatrixDto, inputs) as Resolved.OCCT.MirrorPlaneToMatrixDto;
        return this.och.transformsService.mirrorPlaneToMatrix(resolved);
    }

    /**
     * Builds the rotation matrix of a quaternion given as `[x, y, z, w]`.
     *
     * The quaternion is normalized first, so its length does not matter.
     * @param inputs - The quaternion
     * @returns The rotation matrix, column-major
     * @group matrix builders
     * @shortname quaternion to matrix
     * @drawable false
     * @example
     * ```typescript
     * const turn = await bitbybit.occt.transforms.quaternionToMatrix({ quaternion: [0, 0.7071, 0, 0.7071] });
     * ```
     */
    quaternionToMatrix(inputs: Inputs.OCCT.QuaternionToMatrixDto): Base.TransformMatrix {
        const resolved = resolveDto(Inputs.OCCT.QuaternionToMatrixDto, inputs) as Resolved.OCCT.QuaternionToMatrixDto;
        return this.och.transformsService.quaternionToMatrix(resolved);
    }

    private checkIfListsEqualLength<T>(lists: T[][]): void {
        const firstLength = lists[0]!.length;
        const notSameLength = lists.some(s => s.length !== firstLength);
        if (notSameLength) {
            throw new Error("Some of the list lengths are not the same. For this operation to work all lists need to be of equal length");
        }
    }
}
