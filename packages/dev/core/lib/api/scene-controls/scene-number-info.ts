import type { Base } from "@bitbybit-dev/base";
import { isTriple } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { PadScales } from "./pad-types";
import type { ListInfo, NumberInfo, NumberLimitsInfo, NumberScale } from "./scene-numbers-types";
import { DEFAULT_MOST } from "./scene-numbers.constants";
import type { SceneValueInfo } from "./scene-values-types";

export const isNumberInfo = (info: SceneValueInfo | undefined): info is NumberInfo => typeof info?.value === "number" && Number.isFinite(info.value);

export const isNumberList = (value: unknown): value is readonly number[] => Array.isArray(value) && value.every((each) => typeof each === "number" && Number.isFinite(each));

export const pointOrNone = (point: Base.Point3): Base.Point3 | undefined => (isTriple(point) ? point : undefined);

export const isSize = (size: number): boolean => Math.abs(size) > 0 && Number.isFinite(size);

export const isListInfo = (info: SceneValueInfo | undefined): info is ListInfo => isNumberList(info?.value);

export const scaleOf = ({ min = 0, max = DEFAULT_MOST, step = 1, typedStep, unit = "" }: NumberLimitsInfo): NumberScale => ({ min, max: Math.max(min, max), step, typedStep, unit });

export const NO_SCALE: NumberScale = scaleOf({});

export const NO_SCALES: PadScales = [NO_SCALE, NO_SCALE];

export const LOST: SceneValueInfo = { value: 0, disabled: true };
