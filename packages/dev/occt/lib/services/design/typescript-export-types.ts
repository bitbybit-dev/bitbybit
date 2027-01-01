import type * as Models from "../../api/models";
import type { SheetCodeWriting } from "./sheet-types";
import type { Sweeping } from "./steps-types";

export type FartherCode = (box: string) => string;

export interface SweepCodeWriting extends Pick<SheetCodeWriting, "code" | "fresh" | "line" | "outline" | "variable"> {
    readonly shapeOf: (body: string) => string;
}

export interface HoleLayout {
    readonly on: Models.OCCT.DesignFaceReference | Models.OCCT.DesignSketchPlacement;
    readonly positions: readonly (readonly [string, string])[];
}

export type HoleCodeWriting = Pick<SheetCodeWriting, "code" | "fresh" | "line" | "variable">;

export interface RepeatCodeWriting extends Pick<SheetCodeWriting, "code" | "fresh" | "line" | "variable"> {
    readonly sweep: (feature: Sweeping, path: string, farther: readonly FartherCode[]) => string;
    readonly framesOf: (feature: Models.OCCT.DesignHoleFeature, path: string) => string;
    readonly drill: (feature: Models.OCCT.DesignHoleFeature, path: string, frames: string) => void;
}

export interface RepeatedToolCode {
    readonly items: string;
    readonly join: "add" | "cut";
}

export interface RepeatedHoleCode {
    readonly items: string;
    readonly hole: Models.OCCT.DesignHoleFeature;
    readonly path: string;
}

export type RepeatedCode = RepeatedToolCode | RepeatedHoleCode;
