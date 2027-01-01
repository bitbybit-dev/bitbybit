import type { Base } from "@bitbybit-dev/base";

export interface LabelText {
    readonly main: string;
    readonly unit?: string | undefined;
    readonly note?: string | undefined;
    readonly lit?: boolean | undefined;
}

export interface LabelEntry {
    readonly text: string;
    readonly from: number;
    readonly to: number;
    readonly unit: string;
    readonly range: string;
    readonly refused: boolean;
    readonly caret: boolean;
}

export type LabelKind = "plate" | "tag" | "grip" | "size";

export type LabelDraw = (canvas: CanvasRenderingContext2D) => void;

export interface LabelPicture {
    readonly width: number;
    readonly height: number;
    readonly draw: LabelDraw;
}

export interface LabelPlace {
    readonly x: number;
    readonly y: number;
    readonly alpha: number;
    readonly scale: number;
    readonly order: number;
}

export interface LabelSpot {
    readonly x: number;
    readonly y: number;
}

export interface LabelBox extends LabelSpot {
    readonly width: number;
    readonly height: number;
}

export interface LabelBeside {
    readonly way: Base.Vector2;
    readonly out: number;
    readonly taken: readonly LabelBox[];
    readonly alpha: number;
    readonly order: number;
}

export interface LabelClaim extends LabelBox {
    readonly owner: object;
    readonly weight: number;
}

export interface MeasuredText {
    readonly text: string;
    readonly font: string;
    readonly width: number;
}

export interface LineOfText {
    readonly main: MeasuredText;
    readonly unit: MeasuredText;
    readonly x: number;
    readonly y: number;
    readonly unitDrop: number;
    readonly unitAlpha: number;
}
