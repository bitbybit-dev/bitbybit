import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, inDegrees, inRadians } from "../kinematics/geometry";
import { FULL_TURN } from "../kinematics/kinematics.constants";
import { aroundUp, disc, fitting, middle, mountOn, pointOn, raised, shapeOf, standingAt, turned } from "./bodies";
import { tipOf, tipProfile, tipScales } from "./end-mill-tip";
import { collarBody, collarHeight, collarSeat } from "./holder";
import type { Body, EndMillSizes, FlutedPart } from "./tools-types";
import { CARBIDE, COLLAR, CUTTER, DARK_STEEL, END_MILL, FLUTES, STEEL } from "./tools.constants";

const holderBodies = (length: number, radius: number, hole: number, collar: number): Body[] => {
    const high = collarHeight(collar, END_MILL.nut.from * length);
    const { nut, nose, rounding } = END_MILL;
    const slots = base.frame.polar({ frame: standingAt(nut.from * length), radius: nut.radius * radius, count: nut.slots });
    return [
        collarBody(collar, high),
        disc(DARK_STEEL, radius, [high, nut.from * length], { rounding: rounding * radius }),
        turned(STEEL, [[hole, nut.from * length], [nut.radius * radius, nut.from * length], [nut.radius * radius, nose * length], [nose * radius, length], [hole, length]], { rounding: rounding * radius }),
        disc(DARK_STEEL, nut.slot * radius, [nut.slot * length, (nose - nut.from - nut.slot) * length], { segments: 12, frames: slots }),
    ];
};

const flutedOutline = (radius: number, count: number, section: keyof typeof FLUTES.sections): Base.Point2[] =>
    Array.from({ length: count }, (_, at) => FLUTES.sections[section].map(([share, out]) => aroundUp(out * radius, (at + share) * FULL_TURN / count))).flat();

const flutedBody = (sizes: EndMillSizes, exposed: number): FlutedPart => {
    const radius = sizes.diameter / 2;
    const { count, section, helix } = FLUTES[sizes.tip];
    const profile = tipProfile(tipOf(sizes), radius);
    const length = Math.min(exposed, Math.max(exposed * END_MILL.fluted, profile.at(-1)![1]));
    const narrowed = profile.length === 1 ? {} : { scales: tipScales(profile, radius, length) };
    const twist = inDegrees(length / radius * base.math.tan({ number: inRadians(helix) }));
    return { length, body: raised(CARBIDE, flutedOutline(radius, count, section), length, { twist, ...narrowed, segments: FLUTES.segments, frames: [standingAt(sizes.length - length)] }) };
};

export const endMill = (sizes: EndMillSizes, fits: string): Simulation.Mechanism => {
    const { diameter, length, mass } = sizes;
    const { cutting, least, most, widest, holder, stoutest, nut } = END_MILL;
    const radius = diameter / 2;
    const collar = Math.max(sizes.collar / 2, COLLAR.least * radius);
    const needed = COLLAR.height * collar / (COLLAR.longest * nut.from);
    const chuck = Math.max(length - cutting * diameter, least * length, Math.min(needed, most * length));
    const body = Math.min(Math.max(widest * diameter, Math.min(holder * length, stoutest * diameter)), collar / nut.radius);
    const fluted = flutedBody(sizes, length - chuck);
    return {
        joints: [],
        links: [{
            name: CUTTER, ...middle(mass, length),
            ...shapeOf([
                ...holderBodies(chuck, body, radius, collar),
                disc(CARBIDE, radius, [chuck / 2, length - fluted.length]),
                fluted.body,
            ]),
        }],
        connectors: [{ ...mountOn(CUTTER), ...fitting(fits) }, collarSeat(CUTTER, collarHeight(collar, nut.from * chuck), fits), pointOn(CUTTER, standingAt(length))],
    };
};
