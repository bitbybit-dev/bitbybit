import type { NumberLimitsInfo } from "./scene-numbers-types";
import type { SceneValueInfo } from "./scene-values-types";

const LIMITS: readonly Exclude<keyof NumberLimitsInfo, "unit">[] = ["min", "max", "step", "typedStep"];

const isEndless = (limit: number | undefined): boolean => typeof limit === "number" && !Number.isFinite(limit);

const isLost = (limit: number | undefined): boolean => Number.isNaN(limit);

export function limitMistake(key: string, info: NumberLimitsInfo, mayBeEndless: boolean = false): string | undefined {
    const wrong = LIMITS.find((limit) => (mayBeEndless ? isLost : isEndless)(info[limit]));
    return wrong && `The \`${wrong}\` of the value "${key}" is ${info[wrong]}, and a control needs a ${mayBeEndless ? "" : "finite "}number there.`;
}

export class SceneLimits {
    private readonly told = new Set<string>();

    constructor(private readonly describe: (key: string) => SceneValueInfo | undefined) { }

    within(key: string, mayBeEndless: boolean = false): SceneValueInfo | undefined {
        const info = this.describe(key);
        const mistake = info && limitMistake(key, info, mayBeEndless);
        if (mistake === undefined) {
            return info;
        }
        if (!this.told.has(mistake)) {
            this.told.add(mistake);
            console.warn(mistake);
        }
        return undefined;
    }
}
