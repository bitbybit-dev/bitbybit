import type * as Inputs from "../../../inputs";
import type { TrueTypeFont } from "../files/truetype-types";

export type TextImageAlign = `${Inputs.Base.horizontalAlignEnum}`;

export type ColorBytes = readonly [number, number, number];

export type RasterPoint = [number, number];

export interface RasterSize {
    readonly width: number;
    readonly height: number;
}

export interface TextImageSpec {
    readonly text: string;
    readonly font: TrueTypeFont | undefined;
    readonly width: number;
    readonly height: number;
    readonly color: ColorBytes;
    readonly background: ColorBytes;
    readonly backgroundOpacity: number;
    readonly align: TextImageAlign;
    readonly lineSpacing: number;
    readonly letterSpacing: number;
    readonly padding: number;
    readonly letterHeight: number | undefined;
    readonly strokeWidth: number;
}

export interface TextImageValues {
    readonly text: unknown;
    readonly font: unknown;
    readonly width: unknown;
    readonly height: unknown;
    readonly color: unknown;
    readonly background: unknown;
    readonly backgroundOpacity: unknown;
    readonly align: unknown;
    readonly lineSpacing: unknown;
    readonly letterSpacing: unknown;
    readonly padding: unknown;
    readonly letterHeight: unknown;
    readonly strokeWidth: unknown;
}

export interface TextFace {
    readonly descent: number;
    readonly strokeWidth: number;
    advance(code: number): number;
    top(code: number): number;
}

export interface PlacedGlyph {
    readonly code: number;
    readonly x: number;
    readonly baseline: number;
}

export interface TextPlacement {
    readonly glyphs: readonly PlacedGlyph[];
    readonly scale: number;
}

export interface RasterSpan {
    readonly from: number;
    readonly to: number;
    readonly area: number;
}

export interface OutlinePoints {
    readonly points: RasterPoint[];
    readonly onCurve: boolean[];
}

export type TextImageLook = Pick<TextImageSpec, "color" | "background" | "backgroundOpacity">;
