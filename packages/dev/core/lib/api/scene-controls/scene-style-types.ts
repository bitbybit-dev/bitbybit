import type { SceneControlLook } from "./scene-controls-types";

export type SceneRgb = [red: number, green: number, blue: number];

export type SceneRgba = readonly [red: number, green: number, blue: number, alpha: number];

export interface SceneThemeCss {
    readonly accent: string;
    readonly ink: string;
    readonly paper: string;
    readonly warning: string;
}

export interface SceneTheme {
    readonly look: SceneControlLook;
    readonly quiet: boolean;
    readonly thickness: number;
    readonly glow: number;
    readonly playfulness: number;
    readonly corners: number;
    readonly font: string;
    readonly dark: boolean;
    readonly mixesLight: boolean;
    readonly accent: SceneRgb;
    readonly ink: SceneRgb;
    readonly paper: SceneRgb;
    readonly white: SceneRgb;
    readonly shade: SceneRgb;
    readonly warning: SceneRgb;
    readonly css: SceneThemeCss;
}
