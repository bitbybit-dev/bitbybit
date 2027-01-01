import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { NamedShape } from "./steps-types";

export type HoleHead = Models.OCCT.DesignHoleFastener["head"];

export interface HoleCounterbore {
    readonly diameter: number;
    readonly depth: number;
}

export interface HoleCountersink {
    readonly diameter: number;
    readonly angle: number;
}

export interface HoleSize {
    readonly diameter: number;
    readonly counterbore: HoleCounterbore | undefined;
    readonly countersink: HoleCountersink | undefined;
    readonly tapped: boolean;
}

export interface HoleForm {
    readonly size: HoleSize;
    readonly depth: number;
    readonly tipAngle: number;
    readonly startsAtFrame: boolean;
}

export interface HolePlace {
    readonly frame: Inputs.Base.Frame;
    readonly names: readonly string[];
    readonly threadNames: readonly string[];
}

export interface Drilling {
    readonly form: HoleForm;
    readonly places: readonly HolePlace[];
}

export interface DrilledBody extends NamedShape {
    idle: number;
}

export interface FacePlace {
    readonly origin?: Models.OCCT.DesignPoint | undefined;
    readonly direction?: Models.OCCT.DesignPoint | undefined;
}

export interface HolePosition {
    readonly id?: string | undefined;
    readonly at: Inputs.Base.Point2;
}

export interface WrittenOnSketch {
    readonly sketch: unknown;
    readonly points?: unknown;
}

interface OnPlane {
    plane: string;
}

export type DesignPlanePlacement = Extract<Models.OCCT.DesignSketchPlacement, OnPlane>;
