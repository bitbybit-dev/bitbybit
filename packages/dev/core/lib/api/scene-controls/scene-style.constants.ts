import type { SceneAccentPair, SceneControlLook, SceneControlStyle } from "./scene-controls-types";

const SYSTEM_FONT = "-apple-system, 'SF Pro Display', 'Segoe UI', Inter, Roboto, sans-serif";
const ICE: SceneAccentPair = { onDark: "#9be7ff", onLight: "#0f7fa6" };
const CYAN: SceneAccentPair = { onDark: "#3cf2ff", onLight: "#0089ad" };
const LIVELY = { resting: "mark", accent: CYAN, thickness: 1, glow: 1, playfulness: 1, corners: 1, font: SYSTEM_FONT, sound: "drift", volume: 0.7 } as const;

export const SCENE_LOOKS: Readonly<Record<SceneControlLook, SceneControlStyle>> = {
    hairline: { look: "hairline", resting: "mark", accent: ICE, thickness: 1, glow: 0, playfulness: 0.15, corners: 0.15, font: SYSTEM_FONT, sound: "drift", volume: 0.7 },
    line: { look: "line", ...LIVELY },
    beam: { look: "beam", ...LIVELY },
    beads: { look: "beads", ...LIVELY },
};

export const LEAST_THICKNESS = 0.25;
export const MOST_THICKNESS = 4;
export const MOST_GLOW = 2;

export const LIGHT_INK = "#ffffff";
export const DARK_INK = "#14181e";
export const DARK_PAPER = "#10141a";
export const WARNING = "#ff5a4e";
export const WHITE = "#ffffff";
export const DARK_SHADE = "#000000";
export const LIGHT_SHADE = "#0d0f14";
export const CHANNEL_TOP = 255;
export const UNKNOWN_CHANNELS: readonly [number, number, number] = [128, 128, 128];
