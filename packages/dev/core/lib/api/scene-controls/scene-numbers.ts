import { clamped, fractionText, roundedTo, roundedToStep, wrapped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { LoopScale, NumberScale } from "./scene-numbers-types";
import { DECIMAL_SLACK, INCH_FRACTIONS, INCH_UNITS, MARK_SAMPLE, MOST_DECIMALS, OFF_GRID_DECIMALS, SIGNIFICANT_DECIMALS, STRIDES_WITHOUT_STEP } from "./scene-numbers.constants";

function decimalsOf(value: number): number {
    for (let places = 0; places <= MOST_DECIMALS; places++) {
        if (Math.abs(roundedTo(value, places) - value) <= DECIMAL_SLACK * Math.max(1, Math.abs(value))) {
            return places;
        }
    }
    return clamped(SIGNIFICANT_DECIMALS - Math.floor(Math.log10(Math.abs(value))), 0, MOST_DECIMALS);
}

function inchesOf(value: number, { step, unit }: NumberScale): string | undefined {
    const parts = INCH_UNITS.includes(unit) ? INCH_FRACTIONS.find((count) => count * step === 1) : undefined;
    if (parts === undefined || Math.abs(roundedToStep(value, step, 0) - value) > DECIMAL_SLACK) {
        return undefined;
    }
    return `${value < 0 ? "-" : ""}${fractionText(Math.abs(value), parts).replace("-", " ")}`;
}

export function onGrid(value: number, { min, max, step }: NumberScale): number {
    const rounded = roundedToStep(clamped(value, min, max), step, min);
    return rounded > max ? Math.max(min, roundedToStep(rounded - step, step, min)) : rounded;
}

export function goneRound(value: number, { min, max, step, loops }: LoopScale): number {
    if (!loops) {
        return value;
    }
    const round = wrapped(value, min, max);
    const rounded = step > 0 ? roundedToStep(round, step, min) : round;
    return rounded >= max ? min : rounded;
}

export const withoutEnd = (value: number, { min, max, loops }: LoopScale): number => (loops && value === max ? min : value);

export const spanOf = ({ min, max }: NumberScale): number => max - min || 1;

export const strideOf = (scale: NumberScale): number => (scale.step > 0 ? scale.step : spanOf(scale) / STRIDES_WITHOUT_STEP);

export function stepped(value: number, steps: number, scale: LoopScale): number {
    const { min, max, step, loops } = scale;
    if (!loops || step <= 0) {
        return onGrid(goneRound(value + steps * strideOf(scale), scale), scale);
    }
    const count = Math.max(1, Math.ceil((max - min) / step - DECIMAL_SLACK));
    return onGrid(min + wrapped(Math.round((value - min) / step) + steps, 0, count) * step, scale);
}

export class SceneNumbers {
    readonly decimalMark: string;
    private readonly formats = new Map<string, Intl.NumberFormat>();

    constructor(private readonly language: string | undefined) {
        const parts = new Intl.NumberFormat(language).formatToParts(MARK_SAMPLE);
        const mark = parts.find((part) => part.type === "decimal")?.value.normalize("NFKC");
        this.decimalMark = mark === "," || mark === "٫" ? "," : ".";
    }

    written(value: number, scale: NumberScale): string {
        const inches = inchesOf(value, scale);
        if (inches !== undefined) {
            return inches;
        }
        const fixed = Math.max(decimalsOf(scale.step), decimalsOf(scale.min));
        const most = Math.max(fixed, Math.min(OFF_GRID_DECIMALS, decimalsOf(value)));
        const key = `${String(fixed)}/${String(most)}`;
        let format = this.formats.get(key);
        if (!format) {
            format = new Intl.NumberFormat(this.language, { useGrouping: false, minimumFractionDigits: fixed, maximumFractionDigits: most });
            this.formats.set(key, format);
        }
        return format.format(value);
    }
}
