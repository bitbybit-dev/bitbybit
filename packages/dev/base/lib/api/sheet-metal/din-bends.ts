import * as Inputs from "../inputs";
import { InputError } from "../kernel-calls/errors";
import { roundedTo } from "../services/helpers/geometry/scalars";
import { flangeReach, kFactorOf, outsideSetback, requireChoice, requireFinite, requireInnerRadius, requireThickness } from "./bends";
import type { DinBendSpec, DinCompensationSpec, DinFlangeLengthSpec, DinKFactorSpec } from "./sheet-metal-types";
import { DIN_K_BASE, DIN_K_FULL, DIN_K_FULL_RATIO, DIN_K_SHARE, DIN_K_SLOPE, DIN_SMALLEST_RATIO } from "./din-bends.constants";
import { HALF_TURN_DEGREES, LEG_TOLERANCE, MESSAGE_PLACES, QUARTER_TURN_DEGREES } from "./sheet-metal.constants";

function requireOpeningAngle(openingAngle: number): void {
    if (!(openingAngle > 0 && openingAngle < HALF_TURN_DEGREES)) {
        throw new InputError(`\`openingAngle\` does not lie between 0 and ${String(HALF_TURN_DEGREES)} degrees.`, "openingAngle");
    }
}

function requireDinBend(bend: DinBendSpec, more: Record<string, number>): void {
    const { thickness, innerRadius, openingAngle } = bend;
    requireFinite({ thickness, innerRadius, openingAngle, ...more });
    requireThickness(thickness);
    requireInnerRadius(innerRadius);
    requireOpeningAngle(openingAngle);
}

function bendAngleOf(openingAngle: number): number {
    return HALF_TURN_DEGREES - openingAngle;
}

function dinLegReach(bend: DinBendSpec): number {
    const { thickness, innerRadius, openingAngle } = bend;
    return openingAngle < QUARTER_TURN_DEGREES
        ? innerRadius + thickness
        : outsideSetback(bendAngleOf(openingAngle), innerRadius, thickness);
}

export function dinKFactor(bend: DinKFactorSpec): number {
    const { thickness, innerRadius } = bend;
    requireFinite({ thickness, innerRadius });
    requireThickness(thickness);
    const ratio = innerRadius / thickness;
    if (!(ratio > DIN_SMALLEST_RATIO)) {
        throw new InputError(`\`innerRadius\` is not more than ${String(roundedTo(DIN_SMALLEST_RATIO, MESSAGE_PLACES))} times the thickness, where DIN 6935's formula gives no K-factor.`, "innerRadius");
    }
    const correction = ratio < DIN_K_FULL_RATIO ? DIN_K_BASE + DIN_K_SLOPE * Math.log10(ratio) : DIN_K_FULL;
    return DIN_K_SHARE * correction;
}

export function dinKFactorOfCompensation(bend: DinCompensationSpec): number {
    const { thickness, innerRadius, openingAngle, compensation } = bend;
    requireDinBend(bend, { compensation });
    const allowance = compensation + 2 * dinLegReach(bend);
    return kFactorOf(bendAngleOf(openingAngle), innerRadius, thickness, allowance);
}

export function dinFlangeLength(bend: DinFlangeLengthSpec): number {
    const { thickness, innerRadius, openingAngle, length, lengthReference } = bend;
    requireDinBend(bend, { length });
    requireChoice(lengthReference, Inputs.Engineering.flangeLengthReferenceEnum, "lengthReference");
    const reach = dinLegReach(bend);
    if (length - reach < -LEG_TOLERANCE) {
        throw new InputError(`\`length\`, ${String(length)}, is shorter than the bend reaches, ${String(roundedTo(reach, MESSAGE_PLACES))}.`, "length");
    }
    return Math.max(length - reach, 0) + flangeReach(lengthReference, bendAngleOf(openingAngle), innerRadius, thickness);
}
