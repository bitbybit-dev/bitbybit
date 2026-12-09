import { InputError } from "../kernel-calls/errors";
import { radiansOf, roundedTo } from "../services/helpers/geometry/scalars";
import { requireBendSegments, straightRun, walkedChain } from "./bend-chain";
import * as Inputs from "../inputs";
import { bendSizes, jogRise, requireAngle, requireChoice, requireDirection, requireFinite, requireThickness } from "./bends";
import type { ChainLink, FoldSection, FoldSectionSpec } from "./sheet-metal-types";
import { HALF_TURN_DEGREES, LEG_TOLERANCE, MESSAGE_PLACES } from "./sheet-metal.constants";

function linksOf(spec: FoldSectionSpec): ChainLink[] {
    const { thickness, innerRadius, angle, offset } = spec;
    const isUp = spec.direction === "up";
    if (!(offset > 0)) {
        return [{ angle, isUp, innerRadius, run: 0 }];
    }
    const rise = jogRise({ thickness, innerRadius, angle });
    const run = (offset - rise) / Math.sin(radiansOf(angle));
    if (run < -LEG_TOLERANCE) {
        throw new InputError(`\`offset\`, ${String(offset)}, is smaller than the jog's two bends rise, ${String(roundedTo(rise, MESSAGE_PLACES))}.`, "offset");
    }
    return [{ angle, isUp, innerRadius, run: straightRun(run) }, { angle, isUp: !isUp, innerRadius, run: 0 }];
}

function requireSpec(spec: FoldSectionSpec): void {
    const { thickness, innerRadius, angle, kFactor, offset, bendSegments } = spec;
    requireFinite({ thickness, innerRadius, angle, kFactor, offset, bendSegments });
    requireDirection(spec.direction);
    requireChoice(spec.position, Inputs.Engineering.foldPositionEnum, "position");
    requireThickness(thickness);
    if (!(innerRadius > 0)) {
        throw new InputError("`innerRadius` is not more than 0.", "innerRadius");
    }
    requireAngle(angle, HALF_TURN_DEGREES);
    if (!(offset >= 0)) {
        throw new InputError("`offset` is below 0.", "offset");
    }
    requireBendSegments(bendSegments);
}

export function foldSection(spec: FoldSectionSpec): FoldSection {
    requireSpec(spec);
    const { thickness, innerRadius, angle, kFactor } = spec;
    const allowance = bendSizes({ thickness, innerRadius, angle, kFactor }).allowance;
    const links = linksOf(spec);
    const band = links.length * allowance + links[0]!.run;
    const from = spec.position === "centerline" ? -band / 2 : 0;
    const { inside, outside, bends, end } = walkedChain(links, from, thickness, spec.bendSegments);
    return { from, band, inside, outside, bends, runs: links.map(link => link.run), end };
}
