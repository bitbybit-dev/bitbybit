import { InputError } from "../kernel-calls/errors";
import { radiansOf, roundedTo } from "../services/helpers/geometry/scalars";
import { requireBendSegments, straightRun, walkedChain } from "./bend-chain";
import * as Inputs from "../inputs";
import { requireAngle, requireChoice, requireDirection, requireFinite, requireThickness } from "./bends";
import type { ChainLink, DoubleHemFolds, FlangeSection, HemFoldsSpec, HemSectionSpec } from "./sheet-metal-types";
import { CLOSED_HEM_RADIUS_SHARE, FULL_TURN_DEGREES, HALF_TURN_DEGREES, HEM_LENGTH_SHARE, LAYER_CLEARANCE_SHARE, LEG_TOLERANCE, MESSAGE_PLACES } from "./sheet-metal.constants";

function givenLength(spec: HemSectionSpec): number | undefined {
    return spec.length === undefined || spec.length === 0 ? undefined : spec.length;
}

function legOf(length: number, reach: number): number {
    if (length - reach < -LEG_TOLERANCE) {
        throw new InputError(`\`length\`, ${String(length)}, is shorter than the hem's folds reach, ${String(roundedTo(reach, MESSAGE_PLACES))}.`, "length");
    }
    return straightRun(length - reach);
}

function foldBackRadius(thickness: number, gap: number): number {
    return Math.max(gap / 2, CLOSED_HEM_RADIUS_SHARE * thickness);
}

function doubleFolds(thickness: number, gap: number): DoubleHemFolds {
    const layers = Math.max(gap, LAYER_CLEARANCE_SHARE * thickness);
    const inner = layers / 2;
    const outer = inner + (thickness + layers) / 2;
    return { layers, inner, outer, reach: outer + thickness + inner + thickness };
}

function foldsReach(spec: HemFoldsSpec): number {
    const { style, thickness, gap } = spec;
    if (style === "double") {
        return doubleFolds(thickness, gap).reach;
    }
    return style === "closed" || style === "open" ? foldBackRadius(thickness, gap) + thickness : 0;
}

export function defaultHemLength(spec: HemFoldsSpec): number {
    return Math.max(HEM_LENGTH_SHARE * spec.thickness, foldsReach(spec));
}

function foldedBack(spec: HemSectionSpec, isUp: boolean): ChainLink[] {
    const { thickness, gap } = spec;
    if (spec.style === "open" && !(gap > LEG_TOLERANCE)) {
        throw new InputError("`gap` is not more than 0; an open hem needs one.", "gap");
    }
    const innerRadius = foldBackRadius(thickness, gap);
    return [{ angle: HALF_TURN_DEGREES, isUp, innerRadius, run: legOf(givenLength(spec) ?? defaultHemLength(spec), innerRadius + thickness) }];
}

function rolledTwice(spec: HemSectionSpec, isUp: boolean): ChainLink[] {
    const { layers, inner, outer, reach } = doubleFolds(spec.thickness, spec.gap);
    const run = legOf(givenLength(spec) ?? defaultHemLength(spec), reach);
    return [
        { angle: HALF_TURN_DEGREES, isUp, innerRadius: outer, run },
        { angle: HALF_TURN_DEGREES, isUp, innerRadius: inner, run: straightRun(run - layers) },
    ];
}

function teardropRun(spec: HemSectionSpec, fit: number): number {
    const length = givenLength(spec);
    if (length === undefined) {
        return straightRun(fit);
    }
    if (length > fit + LEG_TOLERANCE) {
        throw new InputError(`\`length\`, ${String(length)}, runs past ${String(roundedTo(fit, MESSAGE_PLACES))}, the longest teardrop run that fits before it meets the sheet; give a shorter one, a larger \`radius\`, or leave it out.`, "length");
    }
    return straightRun(length);
}

function rolledPast(spec: HemSectionSpec, isUp: boolean): ChainLink[] {
    const { thickness, radius, angle } = spec;
    const isTeardrop = spec.style === "teardrop";
    if (!(radius > LEG_TOLERANCE)) {
        throw new InputError("`radius` is not more than 0; a teardrop or rolled hem needs one.", "radius");
    }
    requireAngle(angle, FULL_TURN_DEGREES);
    if (isTeardrop && !(angle > HALF_TURN_DEGREES)) {
        throw new InputError("`angle` is not more than 180 degrees; a teardrop hem folds past a half turn.", "angle");
    }
    if (!(angle > HALF_TURN_DEGREES)) {
        return [{ angle, isUp, innerRadius: radius, run: 0 }];
    }
    const past = radiansOf(angle - HALF_TURN_DEGREES);
    const clearance = LAYER_CLEARANCE_SHARE * thickness;
    const above = Math.min(radius * (1 + Math.cos(past)), radius + (radius + thickness) * Math.cos(past));
    if (!(above >= clearance)) {
        throw new InputError("The hem's fold comes back onto the sheet; give `angle` a smaller value or `radius` a larger one.", "angle");
    }
    const run = isTeardrop ? teardropRun(spec, (above - clearance) / Math.sin(past)) : 0;
    return [{ angle, isUp, innerRadius: radius, run }];
}

function linksOf(spec: HemSectionSpec): ChainLink[] {
    const isUp = spec.direction === "up";
    switch (spec.style) {
        case "closed":
        case "open":
            return foldedBack(spec, isUp);
        case "double":
            return rolledTwice(spec, isUp);
        case "teardrop":
        case "rolled":
            return rolledPast(spec, isUp);
    }
}

function requireSpec(spec: HemSectionSpec): void {
    const { thickness, gap, radius, angle, bendSegments } = spec;
    requireFinite({ thickness, gap, radius, angle, bendSegments, ...(spec.length === undefined ? {} : { length: spec.length }) });
    requireChoice(spec.style, Inputs.Engineering.hemStyleEnum, "style");
    requireDirection(spec.direction);
    requireChoice(spec.position, Inputs.Engineering.hemPositionEnum, "position");
    requireThickness(thickness);
    if (!(gap >= 0)) {
        throw new InputError("`gap` is below 0.", "gap");
    }
    if (spec.length !== undefined && !(spec.length >= 0)) {
        throw new InputError("`length` is below 0.", "length");
    }
    requireBendSegments(bendSegments);
}

export function hemSection(spec: HemSectionSpec): FlangeSection {
    requireSpec(spec);
    const links = linksOf(spec);
    const setback = spec.position === "inside" ? links[0]!.innerRadius + spec.thickness : 0;
    const { inside, outside, bends, end } = walkedChain(links, 0 - setback, spec.thickness, spec.bendSegments);
    return { setback, inside, outside, bends, runs: links.map(link => link.run), end };
}
