import type { NumberLimitsInfo } from "./scene-numbers-types";
import type { SceneValueInfo } from "./scene-values-types";

const LIMITS: readonly Exclude<keyof NumberLimitsInfo, "unit">[] = ["min", "max", "step", "typedStep"];

const isEndless = (limit: number | undefined): boolean => typeof limit === "number" && !Number.isFinite(limit);

export function limitMistake(key: string, info: NumberLimitsInfo): string | undefined {
    const wrong = LIMITS.find((limit) => isEndless(info[limit]));
    return wrong && `The \`${wrong}\` of the value "${key}" is ${info[wrong]}, and a control needs a finite number there.`;
}

export class SceneLimits {
    private readonly told = new Set<string>();

    constructor(private readonly describe: (key: string) => SceneValueInfo | undefined) { }

    within(key: string): SceneValueInfo | undefined {
        const info = this.describe(key);
        const mistake = info && limitMistake(key, info);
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
