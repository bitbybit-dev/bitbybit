import * as Inputs from "../inputs";
import { InputError } from "../kernel-calls/errors";
import { radiansOf } from "../services/helpers/geometry/scalars";
import type { BendAllowanceSpec, BendDeductionSpec, BendSizes, BendSizesSpec, BendSpec, FlangeLengthReference, FlangePosition } from "./sheet-metal-types";
import { FULL_TURN_DEGREES, HALF_TURN_DEGREES } from "./sheet-metal.constants";

export function requireFinite(values: Record<string, number>): void {
    const infinite = Object.entries(values).find(([, value]) => !Number.isFinite(value));
    if (infinite !== undefined) {
        throw new InputError(`\`${infinite[0]}\` is ${String(infinite[1])}; a bend is made of finite numbers.`, infinite[0]);
    }
}

export function requireChoice(value: string, choices: Readonly<Record<string, string>>, field: string): void {
    const values = Object.values(choices);
    if (!values.includes(value)) {
        throw new InputError(`\`${field}\` is not one of ${values.join(", ")}.`, field);
    }
}

export function requireDirection(direction: string): void {
    requireChoice(direction, Inputs.Engineering.bendDirectionEnum, "direction");
}

export function requireThickness(thickness: number): void {
    if (!(thickness > 0)) {
        throw new InputError("`thickness` is not more than 0.", "thickness");
    }
}

export function requireInnerRadius(innerRadius: number): void {
    if (!(innerRadius >= 0)) {
        throw new InputError("`innerRadius` is below 0.", "innerRadius");
    }
}

export function requireAngle(angle: number, below: number): void {
    if (!(angle > 0 && angle < below)) {
        throw new InputError(`\`angle\` does not lie between 0 and ${String(below)} degrees.`, "angle");
    }
}

function setbackFactor(angle: number): number {
    return angle < HALF_TURN_DEGREES ? Math.tan(radiansOf(angle) / 2) : Infinity;
}

export function outsideSetback(angle: number, innerRadius: number, thickness: number): number {
    return (innerRadius + thickness) * setbackFactor(angle);
}

export function insideSetback(angle: number, innerRadius: number): number {
    return innerRadius * setbackFactor(angle);
}

function allowanceOf(angle: number, innerRadius: number, thickness: number, kFactor: number): number {
    return radiansOf(angle) * (innerRadius + kFactor * thickness);
}

export function kFactorOf(angle: number, innerRadius: number, thickness: number, allowance: number): number {
    return (allowance / radiansOf(angle) - innerRadius) / thickness;
}

export function bendSizes(bend: BendSizesSpec): BendSizes {
    const { thickness, innerRadius, angle, kFactor } = bend;
    requireFinite({ thickness, innerRadius, angle, kFactor });
    requireThickness(thickness);
    requireInnerRadius(innerRadius);
    requireAngle(angle, FULL_TURN_DEGREES);
    if (!(kFactor >= 0 && kFactor <= 1)) {
        throw new InputError("`kFactor` does not lie between 0 and 1.", "kFactor");
    }
    const allowance = allowanceOf(angle, innerRadius, thickness, kFactor);
    const outside = outsideSetback(angle, innerRadius, thickness);
    return {
        neutralRadius: innerRadius + kFactor * thickness,
        allowance,
        outsideSetback: outside,
        insideSetback: insideSetback(angle, innerRadius),
        deduction: 2 * outside - allowance,
    };
}

export function kFactorOfAllowance(bend: BendAllowanceSpec): number {
    const { thickness, innerRadius, angle, allowance } = bend;
    requireFinite({ thickness, innerRadius, angle, allowance });
    requireThickness(thickness);
    requireInnerRadius(innerRadius);
    requireAngle(angle, FULL_TURN_DEGREES);
    if (!(allowance >= 0)) {
        throw new InputError("`allowance` is below 0.", "allowance");
    }
    return kFactorOf(angle, innerRadius, thickness, allowance);
}

export function kFactorOfDeduction(bend: BendDeductionSpec): number {
    const { thickness, innerRadius, angle, deduction } = bend;
    requireFinite({ thickness, innerRadius, angle, deduction });
    requireThickness(thickness);
    requireInnerRadius(innerRadius);
    requireAngle(angle, HALF_TURN_DEGREES);
    return kFactorOf(angle, innerRadius, thickness, 2 * outsideSetback(angle, innerRadius, thickness) - deduction);
}

export function jogRise(jog: BendSpec): number {
    const { thickness, innerRadius, angle } = jog;
    requireFinite({ thickness, innerRadius, angle });
    requireThickness(thickness);
    requireInnerRadius(innerRadius);
    if (!(angle > 0 && angle <= HALF_TURN_DEGREES)) {
        throw new InputError("`angle` does not lie above 0 and at most 180 degrees.", "angle");
    }
    return (2 * innerRadius + thickness) * (1 - Math.cos(radiansOf(angle)));
}

export function flangeReach(reference: FlangeLengthReference, angle: number, innerRadius: number, thickness: number): number {
    switch (reference) {
        case "outerSharp":
            return outsideSetback(angle, innerRadius, thickness);
        case "innerSharp":
            return insideSetback(angle, innerRadius);
        case "tangent":
            return 0;
    }
}

export function flangeSetback(position: FlangePosition, angle: number, innerRadius: number, thickness: number): number {
    switch (position) {
        case "materialInside":
            return outsideSetback(angle, innerRadius, thickness);
        case "materialOutside":
            return insideSetback(angle, innerRadius);
        case "bendOutside":
            return 0;
    }
}
