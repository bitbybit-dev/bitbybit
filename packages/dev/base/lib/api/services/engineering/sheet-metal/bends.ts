import * as Inputs from "../../../inputs";
import type * as Resolved from "../../../resolved-inputs";
import { resolveDto } from "../../../kernel-calls";
import { bendSizes, jogRise, kFactorOfAllowance, kFactorOfDeduction } from "../../../sheet-metal/bends";
import { EngineeringBendsDin } from "./bends-din";
import { flangeSection } from "../../../sheet-metal/flange-section";
import { foldSection } from "../../../sheet-metal/fold-section";
import { hemSection } from "../../../sheet-metal/hem-section";
import type { BendSizes, FlangeSection, FoldSection } from "../../../sheet-metal/sheet-metal-types";

/**
 * The arithmetic of bends in formed sheet, with no CAD kernel needed: how much flat material a bend
 * takes, how far its tangent lines sit back from the virtual sharps, the K-factor a shop's bend table
 * implies, and the sections of flanges, hems and folds. `din` turns bends as a DIN 6935 drawing
 * gives them into these numbers. `occt.fabrication.sheetMetal` builds the bends as solids.
 * @beta
 */
export class EngineeringBends {
    public readonly din: EngineeringBendsDin;

    constructor() {
        this.din = new EngineeringBendsDin();
    }

    /**
     * Works out the sizes of one bend: its neutral radius, bend allowance, outside and inside setbacks
     * and bend deduction.
     *
     * From 180 degrees up the faces of the two legs no longer meet, so the setbacks and the deduction
     * are `Infinity`; the allowance still holds.
     * @param inputs - The sheet's thickness, the bend's inner radius and angle, and its K-factor
     * @returns The bend's sizes in model units
     * @group bends
     * @shortname bend sizes
     * @drawable false
     * @example
     * ```typescript
     * const sizes = bitbybit.engineering.sheetMetal.bends.bendSizes({ thickness: 1.5, innerRadius: 1.5, angle: 90, kFactor: 0.44 });
     * const straightPart = 40 - sizes.outsideSetback;
     * ```
     */
    bendSizes(inputs: Inputs.Engineering.BendSizesDto): BendSizes {
        const resolved = resolveDto(Inputs.Engineering.BendSizesDto, inputs) as Resolved.Engineering.BendSizesDto;
        return bendSizes(resolved);
    }

    /**
     * Works out the K-factor a bend allowance implies, so a shop's table of allowances can be used
     * where a K-factor is asked for.
     *
     * A result outside 0 to 1 means the allowance does not fit a bend of this radius and thickness.
     * @param inputs - The sheet's thickness, the bend's inner radius and angle, and its allowance
     * @returns The K-factor, as a share of the thickness
     * @group k-factor
     * @shortname k-factor of allowance
     * @drawable false
     * @example
     * ```typescript
     * const kFactor = bitbybit.engineering.sheetMetal.bends.kFactorOfAllowance({ thickness: 2, innerRadius: 2, angle: 90, allowance: 4.4 });
     * ```
     */
    kFactorOfAllowance(inputs: Inputs.Engineering.KFactorOfAllowanceDto): number {
        const resolved = resolveDto(Inputs.Engineering.KFactorOfAllowanceDto, inputs) as Resolved.Engineering.KFactorOfAllowanceDto;
        return kFactorOfAllowance(resolved);
    }

    /**
     * Works out the K-factor a bend deduction implies, so a shop's table of deductions can be used
     * where a K-factor is asked for.
     *
     * The angle stays below 180 degrees, where the outer faces still meet. A result outside 0 to 1
     * means the deduction does not fit a bend of this radius and thickness.
     * @param inputs - The sheet's thickness, the bend's inner radius and angle, and its deduction
     * @returns The K-factor, as a share of the thickness
     * @group k-factor
     * @shortname k-factor of deduction
     * @drawable false
     * @example
     * ```typescript
     * const kFactor = bitbybit.engineering.sheetMetal.bends.kFactorOfDeduction({ thickness: 2, innerRadius: 2, angle: 90, deduction: 3.6 });
     * ```
     */
    kFactorOfDeduction(inputs: Inputs.Engineering.KFactorOfDeductionDto): number {
        const resolved = resolveDto(Inputs.Engineering.KFactorOfDeductionDto, inputs) as Resolved.Engineering.KFactorOfDeductionDto;
        return kFactorOfDeduction(resolved);
    }

    /**
     * Works out how far a jog rises across the sheet: two equal bends that turn back to the first
     * direction with no straight run between them.
     *
     * A jog that should rise less than this cannot be made with these bends.
     * @param inputs - The sheet's thickness and each bend's inner radius and angle
     * @returns The smallest rise, in model units
     * @group jogs
     * @shortname jog rise
     * @drawable false
     * @example
     * ```typescript
     * const rise = bitbybit.engineering.sheetMetal.bends.jogRise({ thickness: 1, innerRadius: 1, angle: 45 });
     * ```
     */
    jogRise(inputs: Inputs.Engineering.JogRiseDto): number {
        const resolved = resolveDto(Inputs.Engineering.JogRiseDto, inputs) as Resolved.Engineering.JogRiseDto;
        return jogRise(resolved);
    }

    /**
     * Draws a flange's section square to its edge, from where the sheet is cut back to the free end.
     *
     * X runs outward from the edge and Y up from the sheet's inside face, so the sheet lies at X
     * below 0 and Y from 0 to minus its thickness. Runs shorter than their bends reach are refused.
     * @param inputs - The sheet's thickness, the first bend and length, the length reference, the position and any further bends
     * @returns The section's layers as points, its bends, its runs and its free end
     * @group flanges
     * @shortname flange section
     * @drawable false
     * @example
     * ```typescript
     * const section = bitbybit.engineering.sheetMetal.bends.flangeSection({ thickness: 1, innerRadius: 1, angle: 90, length: 20, profile: [{ angle: -90, length: 8 }] });
     * const outline = [...section.inside, ...section.outside.reverse()];
     * ```
     */
    flangeSection(inputs: Inputs.Engineering.FlangeSectionDto): FlangeSection {
        const resolved = resolveDto(Inputs.Engineering.FlangeSectionDto, inputs) as Resolved.Engineering.FlangeSectionDto;
        const profile = resolved.profile?.map(segment => resolveDto(Inputs.Engineering.FlangeSectionSegmentDto, segment) as Resolved.Engineering.FlangeSectionSegmentDto);
        return flangeSection({ ...resolved, profile });
    }

    /**
     * Draws a hem's section square to its edge, from where the sheet is cut back to the free end.
     *
     * X runs outward from the edge and Y up from the sheet's inside face, as in `flangeSection`.
     * Layers that would touch stay a tenth of the thickness apart, and a length the style cannot reach
     * is refused.
     * @param inputs - The sheet's thickness, the hem's style, direction and position, and the sizes its style takes
     * @returns The section's layers as points, its folds, its runs and its free end
     * @group hems
     * @shortname hem section
     * @drawable false
     * @example
     * ```typescript
     * const section = bitbybit.engineering.sheetMetal.bends.hemSection({ thickness: 1, style: Bit.Inputs.Engineering.hemStyleEnum.teardrop, radius: 1.5 });
     * const outline = [...section.inside, ...section.outside.reverse()];
     * ```
     */
    hemSection(inputs: Inputs.Engineering.HemSectionDto): FlangeSection {
        const resolved = resolveDto(Inputs.Engineering.HemSectionDto, inputs) as Resolved.Engineering.HemSectionDto;
        return hemSection(resolved);
    }

    /**
     * Draws a fold's section square to its line: its bend, or a jog's two, from the side that stays to
     * the side that moves.
     *
     * X runs across the line toward the side that moves, Y up from the sheet's inside face. Flat
     * sheet past `from` plus `band` continues from the end. An offset below the jog's rise is refused.
     * @param inputs - The sheet's thickness, the bend's radius, angle, K-factor and direction, its position and any jog offset
     * @returns The section's layers as points, its bends and runs, and where the side that moves starts
     * @group folds
     * @shortname fold section
     * @drawable false
     * @example
     * ```typescript
     * const jog = bitbybit.engineering.sheetMetal.bends.foldSection({ thickness: 1, innerRadius: 1, angle: 45, offset: 6 });
     * const movedStart = jog.end.origin;
     * ```
     */
    foldSection(inputs: Inputs.Engineering.FoldSectionDto): FoldSection {
        const resolved = resolveDto(Inputs.Engineering.FoldSectionDto, inputs) as Resolved.Engineering.FoldSectionDto;
        return foldSection(resolved);
    }
}
