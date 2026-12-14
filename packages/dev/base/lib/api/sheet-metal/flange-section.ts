import { InputError } from "../kernel-calls/errors";
import { roundedTo } from "../services/helpers/geometry/scalars";
import { requireBendSegments, straightRun, walkedChain } from "./bend-chain";
import * as Inputs from "../inputs";
import { flangeReach, flangeSetback, requireAngle, requireChoice, requireDirection, requireFinite, requireThickness } from "./bends";
import type { FlangeLink, FlangeSection, FlangeSectionSpec } from "./sheet-metal-types";
import { HALF_TURN_DEGREES, LEG_TOLERANCE, MESSAGE_PLACES } from "./sheet-metal.constants";

function linksOf(spec: FlangeSectionSpec): FlangeLink[] {
    const isUp = spec.direction === "up";
    const first: FlangeLink = { angle: spec.angle, isUp, innerRadius: spec.innerRadius, length: spec.length };
    const rest = (spec.profile ?? []).map((segment, index): FlangeLink => {
        const path = `profile[${String(index)}]`;
        const bendRadius = segment.bendRadius ?? 0;
        requireFinite({ [`${path}.angle`]: segment.angle, [`${path}.length`]: segment.length, [`${path}.bendRadius`]: bendRadius });
        if (!(Math.abs(segment.angle) > 0 && Math.abs(segment.angle) < HALF_TURN_DEGREES)) {
            throw new InputError(`\`${path}.angle\` does not lie between 0 and 180 degrees either way.`, `${path}.angle`);
        }
        if (!(segment.length >= 0)) {
            throw new InputError(`\`${path}.length\` is below 0.`, `${path}.length`);
        }
        if (!(bendRadius >= 0)) {
            throw new InputError(`\`${path}.bendRadius\` is below 0.`, `${path}.bendRadius`);
        }
        return {
            angle: Math.abs(segment.angle),
            isUp: segment.angle > 0 ? isUp : !isUp,
            innerRadius: bendRadius > 0 ? bendRadius : spec.innerRadius,
            length: segment.length,
        };
    });
    return [first, ...rest];
}

function runsOf(links: readonly FlangeLink[], spec: FlangeSectionSpec): number[] {
    return links.map((link, index) => {
        const next = links[index + 1];
        const reach = flangeReach(spec.lengthReference, link.angle, link.innerRadius, spec.thickness)
            + (next === undefined ? 0 : flangeReach(spec.lengthReference, next.angle, next.innerRadius, spec.thickness));
        const run = link.length - reach;
        if (run < -LEG_TOLERANCE) {
            const which = index === 0 ? "length" : `profile[${String(index - 1)}].length`;
            throw new InputError(`\`${which}\`, ${String(link.length)}, is shorter than the bends at its ends reach from \`lengthReference\`, ${String(roundedTo(reach, MESSAGE_PLACES))}.`, which);
        }
        return straightRun(run);
    });
}

function requireSpec(spec: FlangeSectionSpec): void {
    const { thickness, innerRadius, angle, length, bendSegments } = spec;
    requireFinite({ thickness, innerRadius, angle, length, bendSegments });
    requireDirection(spec.direction);
    requireChoice(spec.lengthReference, Inputs.Engineering.flangeLengthReferenceEnum, "lengthReference");
    requireChoice(spec.position, Inputs.Engineering.flangePositionEnum, "position");
    requireThickness(thickness);
    if (!(innerRadius > 0)) {
        throw new InputError("`innerRadius` is not more than 0.", "innerRadius");
    }
    requireAngle(angle, HALF_TURN_DEGREES);
    if (!(length > 0)) {
        throw new InputError("`length` is not more than 0.", "length");
    }
    requireBendSegments(bendSegments);
}

export function flangeSection(spec: FlangeSectionSpec): FlangeSection {
    requireSpec(spec);
    const links = linksOf(spec);
    const runs = runsOf(links, spec);
    const setback = flangeSetback(spec.position, spec.angle, spec.innerRadius, spec.thickness);
    const chain = links.map((link, index) => ({ angle: link.angle, isUp: link.isUp, innerRadius: link.innerRadius, run: runs[index]! }));
    const { inside, outside, bends, end } = walkedChain(chain, 0 - setback, spec.thickness, spec.bendSegments);
    return { setback, inside, outside, bends, runs, end };
}
