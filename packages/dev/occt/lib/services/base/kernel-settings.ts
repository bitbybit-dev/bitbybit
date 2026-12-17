import { InputError, isRecord } from "@bitbybit-dev/base";

function checkedFiniteNumbers(value: unknown, path: string): void {
    if (typeof value === "number") {
        if (!Number.isFinite(value)) {
            throw new InputError(`\`${path}\` is not a finite number.`, path);
        }
    } else if (Array.isArray(value)) {
        value.forEach((item: unknown, index) => checkedFiniteNumbers(item, `${path}[${index}]`));
    } else if (isRecord(value)) {
        Object.entries(value).forEach(([key, item]) => checkedFiniteNumbers(item, `${path}.${key}`));
    }
}

export function settingsJson(settings: Record<string, unknown>): string {
    Object.entries(settings).forEach(([key, value]) => checkedFiniteNumbers(value, key));
    return JSON.stringify(settings);
}
