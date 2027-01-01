import { InputError } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { BaseBitByBit } from "@bitbybit-dev/base";
import { DesignProblem, pointer } from "./problems";
import type { DesignValues } from "./values-types";
import { directionOf, pointOf } from "./values";
import type { JointValues } from "./joint-values-types";

/** A placement as a column-major 4 x 4 matrix. */
export type Matrix = Inputs.Base.TransformMatrix;

/** The first three numbers of a list, as a point or a vector. */
export function tripleOf(values: readonly number[]): Inputs.Base.Vector3 {
    return [values[0]!, values[1]!, values[2]!];
}

/** A vector scaled to length 1; one of no length is a problem at `path`. */
export function unitVector(vector: readonly number[], path: string, base: BaseBitByBit): Inputs.Base.Vector3 {
    const unit = base.vector.normalized({ vector: [...vector] });
    if (unit === undefined) {
        throw new DesignProblem(path, "the direction has no length");
    }
    return tripleOf(unit);
}

/** The frame with its normal scaled to length 1 and its direction turned square to it, or undefined when the direction runs along the normal. */
export function squaredFrame(origin: Inputs.Base.Point3, normal: Inputs.Base.Vector3, direction: Inputs.Base.Vector3, base: BaseBitByBit): Inputs.Base.Frame | undefined {
    try {
        return base.frame.create({ origin, normal, direction });
    } catch (thrown) {
        if (thrown instanceof InputError) {
            return undefined;
        }
        throw thrown;
    }
}

/** A document's frame with its expressions evaluated; a direction along the normal is a problem at `path`. */
export function designFrameOf(frame: Models.OCCT.DesignFrame, parameters: DesignValues, path: string, base: BaseBitByBit): Inputs.Base.Frame {
    const normal = directionOf(frame.normal, parameters, pointer(path, "normal"));
    const direction = directionOf(frame.direction, parameters, pointer(path, "direction"));
    const origin = pointOf(frame.origin, parameters, pointer(path, "origin"));
    if (squaredFrame(origin, normal, direction, base) === undefined) {
        throw new DesignProblem(pointer(path, "direction"), "the direction lies along the normal: the x axis needs a direction across it");
    }
    return { origin, normal, direction };
}

/** The matrix that moves the world's origin and axes onto a frame. */
export function frameMatrix(frame: Inputs.Base.Frame, base: BaseBitByBit): Matrix {
    return base.frame.toMatrix({ frame })[0]!;
}

/** A frame moved by a placement. */
export function movedFrame(matrix: Matrix, frame: Inputs.Base.Frame, base: BaseBitByBit): Inputs.Base.Frame {
    return base.frame.frameToWorld({ parent: base.frame.fromMatrix({ transformation: [matrix] }), child: frame });
}

export function carriedFrame(frame: Inputs.Base.Frame, transformation: Inputs.Base.TransformMatrixes, base: BaseBitByBit): Inputs.Base.Frame {
    return base.frame.fromMatrix({ transformation: [...base.frame.toMatrix({ frame }), ...transformation] });
}

export function meetingFrame(target: Inputs.Base.Frame, { angle, offset, x = 0, y = 0, turnX = 0, turnY = 0, turnZ = 0 }: Partial<JointValues>, base: BaseBitByBit): Inputs.Base.Frame {
    const origin = base.frame.pointToWorld({ frame: target, point: [x, y, offset ?? 0] });
    const turned = base.frame.rotate({ frame: { ...target, origin }, axis: Inputs.Frame.frameAxisEnum.z, angle: angle ?? 0 });
    const degrees = base.vector.length({ vector: [turnX, turnY, turnZ] });
    if (degrees === 0) {
        return turned;
    }
    const axis = base.frame.vectorToWorld({ frame: target, vector: [turnX, turnY, turnZ] });
    return base.frame.frameToWorld({ parent: base.frame.fromMatrix({ transformation: base.transforms.rotationCenterAxis({ angle: degrees, axis, center: origin }) }), child: turned });
}

export function facingFrame(connector: Inputs.Base.Frame, flip: boolean, base: BaseBitByBit): Inputs.Base.Frame {
    return flip ? connector : base.frame.flip({ frame: connector });
}

/**
 * The placement a joint gives: it brings `connector` (a frame in the component's own coordinates)
 * to where the joint's values put it on `target`, the connector's normal against the target's (along
 * it with `flip`) and their x axes along each other when nothing turns them.
 */
export function jointMatrix(connector: Inputs.Base.Frame, target: Inputs.Base.Frame, flip: boolean, values: Partial<JointValues>, base: BaseBitByBit): Matrix {
    return base.frame.matrixFromTo({ from: connector, to: facingFrame(meetingFrame(target, values, base), flip, base) })[0]!;
}
