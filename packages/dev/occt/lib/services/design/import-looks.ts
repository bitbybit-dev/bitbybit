import type { ColourCount, Look, Rgba } from "./import-types";

const CHANNEL = 255;
const HEX = 16;
const OPAQUE = 1;
const OPACITY_DECIMALS = 1e3;
const NAMES_LISTED = 5;

export function hexOf(colour: Rgba): string {
    const channel = (value: number): string => Math.round(Math.min(1, Math.max(0, value)) * CHANNEL).toString(HEX).padStart(2, "0");
    return `#${channel(colour.r)}${channel(colour.g)}${channel(colour.b)}`;
}

export function faceOpacity(colour: Rgba, partOpacity: number | undefined): number | undefined {
    return opacityOf(colour) ?? (partOpacity === undefined ? undefined : OPAQUE);
}

export function opacityOf(colour: Rgba): number | undefined {
    return colour.a < OPAQUE ? Math.round(Math.max(0, colour.a) * OPACITY_DECIMALS) / OPACITY_DECIMALS : undefined;
}

function colourCounts(colours: readonly Rgba[]): ColourCount[] {
    const counts = new Map<string, ColourCount>();
    colours.forEach(colour => {
        const key = `${hexOf(colour)} ${opacityOf(colour) ?? OPAQUE}`;
        const entry = counts.get(key) ?? { colour, count: 0 };
        counts.set(key, { colour: entry.colour, count: entry.count + 1 });
    });
    return [...counts.values()].sort((a, b) => b.count - a.count);
}

export function mostCommon(colours: readonly Rgba[]): Rgba | undefined {
    return colourCounts(colours)[0]?.colour;
}

export function heldByMost(colours: readonly Rgba[], of: number): Rgba | undefined {
    const top = colourCounts(colours)[0];
    return top !== undefined && top.count * 2 > of ? top.colour : undefined;
}

export function recoloured(look: Look, colour: Rgba, withFaces: boolean): Look {
    const opacity = opacityOf(colour);
    const faces = opacity === undefined ? look.faces : look.faces.map(face => ({ ...face, opacity: face.opacity ?? OPAQUE }));
    return { faces: withFaces ? [] : faces, color: hexOf(colour), ...opacity === undefined ? {} : { opacity }, ...look.edgeColor === undefined ? {} : { edgeColor: hexOf(colour) } };
}

export function listed(names: readonly string[]): string {
    const named = [...new Set(names.filter(name => name !== ""))];
    if (named.length === 0) {
        return "";
    }
    const shown = named.slice(0, NAMES_LISTED).map(name => `"${name}"`).join(", ");
    return `: ${named.length > NAMES_LISTED ? `${shown} and ${named.length - NAMES_LISTED} more` : shown}`;
}
