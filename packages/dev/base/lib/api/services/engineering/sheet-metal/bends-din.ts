import * as Inputs from "../../../inputs";
import type * as Resolved from "../../../resolved-inputs";
import { resolveDto } from "../../../kernel-calls";
import { dinFlangeLength, dinKFactor, dinKFactorOfCompensation } from "../../../sheet-metal/din-bends";

/**
 * Bends as a DIN 6935 drawing gives them, turned into the K-factor and lengths the other bend methods
 * and `occt.fabrication.sheetMetal` take, with no CAD kernel needed. A DIN 6935 drawing gives a
 * bend's opening angle, the angle between its legs, where a bend here turns 180 minus it from flat;
 * its correction factor k is a share of half the thickness, so the K-factor is half of k. Lengths are
 * in model units and angles in degrees.
 * @beta
 */
export class EngineeringBendsDin {

    /**
     * Works out a bend's K-factor by DIN 6935's formula for cold-formed steel, from its inner radius
     * and the sheet's thickness.
     *
     * DIN's k is 0.65 plus half the base-10 logarithm of radius over thickness, and 1 from five
     * thicknesses up; the K-factor is half of k. A radius of about a twentieth of the thickness or
     * less is refused.
     * @param inputs - The sheet's thickness and the bend's inner radius
     * @returns The K-factor, as a share of the thickness
     * @group k-factor
     * @shortname din k-factor
     * @drawable false
     * @example
     * ```typescript
     * const kFactor = bitbybit.engineering.sheetMetal.bends.din.kFactor({ thickness: 2, innerRadius: 2 });
     * const sizes = bitbybit.engineering.sheetMetal.bends.bendSizes({ thickness: 2, innerRadius: 2, angle: 90, kFactor });
     * ```
     */
    kFactor(inputs: Inputs.Engineering.DinKFactorDto): number {
        const resolved = resolveDto(Inputs.Engineering.DinKFactorDto, inputs) as Resolved.Engineering.DinKFactorDto;
        return dinKFactor(resolved);
    }

    /**
     * Works out the K-factor a DIN 6935 compensation value implies.
     *
     * DIN adds it to the legs, measured to the outer virtual sharp from an opening of 90 degrees and
     * to the bend's outside below. Past an opening of 165 degrees DIN gives 0, which implies no
     * K-factor. A result outside 0 to 1 means the value does not fit.
     * @param inputs - The sheet's thickness, the bend's inner radius and opening angle, and its compensation value
     * @returns The K-factor, as a share of the thickness
     * @group k-factor
     * @shortname din k-factor of compensation
     * @drawable false
     * @example
     * ```typescript
     * const kFactor = bitbybit.engineering.sheetMetal.bends.din.kFactorOfCompensation({ thickness: 2, innerRadius: 2, openingAngle: 90, compensation: -3.84 });
     * ```
     */
    kFactorOfCompensation(inputs: Inputs.Engineering.DinKFactorOfCompensationDto): number {
        const resolved = resolveDto(Inputs.Engineering.DinKFactorOfCompensationDto, inputs) as Resolved.Engineering.DinKFactorOfCompensationDto;
        return dinKFactorOfCompensation(resolved);
    }

    /**
     * Works out a flange's length from its leg on a DIN 6935 drawing, measured as `lengthReference`
     * says.
     *
     * DIN 6935 measures a leg to the outer virtual sharp from an opening of 90 degrees, and below it to
     * the bend's outside, where the outer virtual sharp lies further out. A leg shorter than the bend
     * reaches is refused.
     * @param inputs - The sheet's thickness, the bend's inner radius and opening angle, the leg's length and what the result is measured to
     * @returns The flange's length in model units
     * @group flanges
     * @shortname din flange length
     * @drawable false
     * @example
     * ```typescript
     * const length = bitbybit.engineering.sheetMetal.bends.din.flangeLength({ thickness: 2, innerRadius: 2, openingAngle: 60, length: 40 });
     * const section = bitbybit.engineering.sheetMetal.bends.flangeSection({ thickness: 2, innerRadius: 2, angle: 180 - 60, length });
     * ```
     */
    flangeLength(inputs: Inputs.Engineering.DinFlangeLengthDto): number {
        const resolved = resolveDto(Inputs.Engineering.DinFlangeLengthDto, inputs) as Resolved.Engineering.DinFlangeLengthDto;
        return dinFlangeLength(resolved);
    }
}
