import type { SceneValueInfo } from "./scene-values-types";

export interface NumberScale {
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly typedStep?: number | undefined;
    readonly unit: string;
}

export type NumberLimitsInfo = Pick<SceneValueInfo, "min" | "max" | "step" | "typedStep" | "unit">;

export interface LoopScale extends NumberScale {
    readonly loops?: boolean | undefined;
}

export interface NumberInfo extends SceneValueInfo {
    value: number;
}

export interface ListInfo extends SceneValueInfo {
    value: readonly number[];
}
