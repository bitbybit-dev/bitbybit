import type { ContextBase } from "../../context";
import type * as Inputs from "../../inputs";
import type { MathBitByBit } from "@bitbybit-dev/base";

/**
 * Contains various methods for nurbs ellipse.
 * These methods wrap around Verbnurbs library that you can find here http://verbnurbs.com/.
 * Thanks Peter Boyer for his work.
 *
 * @deprecated Verbnurbs is not maintained upstream and this API is removed in the next major
 * version. Use `bitbybit.nurbs` for NURBS curves and surfaces as values, and the OpenCascade
 * (occt) NURBS operations for shapes. Existing scripts keep working until the removal.
 */

export class VerbCurveEllipse {

    constructor(private readonly context: ContextBase, private readonly math: MathBitByBit) { }

    /**
     * Creates the ellipse Nurbs curve
     * @param inputs Ellipse parameters
     * @returns Ellipse Nurbs curve
     */
    createEllipse(inputs: Inputs.Verb.EllipseParametersDto): any {
        return new this.context.verb.geom.Ellipse(inputs.center, inputs.xAxis, inputs.yAxis);
    }

    /**
     * Creates the ellipse arc Nurbs curve
     * @param inputs Ellipse arc parameters
     * @returns Ellipse arc Nurbs curve
     */
    createArc(inputs: Inputs.Verb.EllipseArcParametersDto): any {
        return new this.context.verb.geom.EllipseArc(
            inputs.center, inputs.xAxis, inputs.yAxis,
            this.math.degToRad({ number: inputs.minAngle }),
            this.math.degToRad({ number: inputs.maxAngle })
        );
    }

    /**
     * Gets the center point of the ellipse or an arc
     * @param inputs The arc or the ellipse Nurbs curve
     * @returns Point
     */
    center(inputs: Inputs.Verb.EllipseDto): number[] {
        return inputs.ellipse.center();
    }

    /**
     * Gets the max angle of the arc in degrees
     * @param inputs Arc
     * @returns Max angle in degrees
     */
    maxAngle(inputs: Inputs.Verb.EllipseDto): number {
        return this.math.radToDeg({ number: inputs.ellipse.maxAngle() });
    }

    /**
     * Gets the min angle of the arc in degrees
     * @param inputs Arc
     * @returns Min angle in degrees
     */
    minAngle(inputs: Inputs.Verb.EllipseDto): number {
        return this.math.radToDeg({ number: inputs.ellipse.minAngle() });
    }

    /**
     * Gets the x angle of the arc or an ellipse
     * @param inputs Ellipse or an arc
     * @returns X axis vector
     */
    xAxis(inputs: Inputs.Verb.EllipseDto): number[] {
        return inputs.ellipse.xaxis();
    }

    /**
     * Gets the y angle of the arc or an ellipse
     * @param inputs Ellipse or an arc
     * @returns Y axis vector
     */
    yAxis(inputs: Inputs.Verb.EllipseDto): number[] {
        return inputs.ellipse.yaxis();
    }
}
