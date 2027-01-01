import { hexChannels, hexOfChannels } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-forms";
import { srgbToLinear } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-space";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { SceneControlLook, SceneControlStyle } from "./scene-controls-types";
import type { SceneControlsHost } from "./scene-host-types";
import type { SceneRgb, SceneTheme } from "./scene-style-types";
import {
    CHANNEL_TOP, DARK_INK, DARK_PAPER, DARK_SHADE, LEAST_THICKNESS, LIGHT_INK, LIGHT_SHADE, MOST_GLOW, MOST_THICKNESS, SCENE_LOOKS, UNKNOWN_CHANNELS, WARNING, WHITE,
} from "./scene-style.constants";

const lookNamed = (look: SceneControlLook): SceneControlStyle => {
    const looks = Object.keys(SCENE_LOOKS);
    if (!looks.includes(look)) {
        throw new Error(`There is no look called "${look}". The looks are ${looks.join(", ")}.`);
    }
    return SCENE_LOOKS[look];
};

export function sceneStyleOf(change: SceneControlLook | Partial<SceneControlStyle> | undefined, current: SceneControlStyle = SCENE_LOOKS.hairline): SceneControlStyle {
    if (typeof change === "string") {
        return { ...lookNamed(change) };
    }
    const base = change?.look === undefined ? current : lookNamed(change.look);
    const given = Object.fromEntries(Object.entries(change ?? {}).filter(([, value]) => value !== undefined));
    const style: SceneControlStyle = { ...base, ...given };
    return {
        ...style,
        thickness: clamped(style.thickness, LEAST_THICKNESS, MOST_THICKNESS),
        glow: clamped(style.glow, 0, MOST_GLOW),
        playfulness: clamped(style.playfulness, 0, 1),
        corners: clamped(style.corners, 0, 1),
        volume: clamped(style.volume, 0, 1),
    };
}

function channelsOf(hex: string): [number, number, number] {
    const channels = hexChannels(hex);
    if (!channels) {
        throw new Error(`"${hex}" is not a hex color such as "#3cf2ff".`);
    }
    return channels;
}

function mixedFor([red, green, blue]: readonly [number, number, number], space: SceneControlsHost["colorSpace"]): SceneRgb {
    const channel = (value: number): number => (space === "linear" ? srgbToLinear(value / CHANNEL_TOP) : value / CHANNEL_TOP);
    return [channel(red), channel(green), channel(blue)];
}

const rgbOf = (hex: string, space: SceneControlsHost["colorSpace"]): SceneRgb => mixedFor(channelsOf(hex), space);

export const knownRgb = (hex: string, space: SceneControlsHost["colorSpace"]): SceneRgb => mixedFor(hexChannels(hex) ?? UNKNOWN_CHANNELS, space);

export function sceneThemeOf(style: SceneControlStyle, dark: boolean, space: SceneControlsHost["colorSpace"]): SceneTheme {
    const { look, accent, thickness, glow, playfulness, corners, font } = style;
    const paired = typeof accent === "string" ? accent : dark ? accent.onDark : accent.onLight;
    const css = { accent: hexOfChannels(channelsOf(paired)), ink: dark ? LIGHT_INK : DARK_INK, paper: dark ? DARK_PAPER : WHITE, warning: WARNING };
    return {
        look, quiet: look === "hairline", thickness, glow, playfulness, corners, font, dark, mixesLight: false, css,
        accent: rgbOf(css.accent, space),
        ink: rgbOf(css.ink, space),
        paper: rgbOf(css.paper, space),
        white: rgbOf(WHITE, space),
        shade: rgbOf(dark ? DARK_SHADE : LIGHT_SHADE, space),
        warning: rgbOf(WARNING, space),
    };
}
