import { DesignProblem, pointer } from "./problems";
import { callsIn, namesIn } from "./expressions";
import { isRecord } from "@bitbybit-dev/base";
import { isExpressionObject, parsed } from "./values";
import { DIMENSIONS } from "./constants";
import type { Check, Known, KnownNames } from "./document-check-types";

export function inputsOf(known: Known, path: string): string[] | undefined {
    const entry = known.registry[path];
    return entry?.constraints === undefined ? undefined : Object.keys(entry.constraints);
}

export function checkNames(tree: ReturnType<typeof parsed>, path: string, known: KnownNames): void {
    for (const name of namesIn(tree)) {
        if (!known.parameters.has(name)) {
            throw new DesignProblem(path, `"${name}" is not a parameter of this document`);
        }
    }
    for (const call of callsIn(tree)) {
        if (!known.functions.has(call.name)) {
            throw new DesignProblem(path, `"${call.name}" is not a function expressions know`);
        }
        const count = known.functions.get(call.name);
        if (count !== undefined && count !== call.args.length) {
            throw new DesignProblem(path, `"${call.name}" takes ${count} value${count === 1 ? "" : "s"}, not ${call.args.length}`);
        }
    }
}

export const checkNumber = (value: unknown, path: string, known: KnownNames): void => {
    if (typeof value === "number") {
        if (!Number.isFinite(value)) {
            throw new DesignProblem(path, "the value is not a finite number");
        }
        return;
    }
    if (typeof value !== "string") {
        throw new DesignProblem(path, "a number or an expression is expected");
    }
    checkNames(parsed(value, path), path, known);
};

export function twoNumbers(expected: string): (value: unknown, path: string, known: KnownNames) => void {
    return (value, path, known) => {
        if (!Array.isArray(value) || value.length !== 2) {
            throw new DesignProblem(path, expected);
        }
        value.forEach((each: unknown, index) => checkNumber(each, pointer(path, index), known));
    };
}

export function checkNumbersIn(value: unknown, path: string, known: KnownNames): void {
    if (typeof value === "number" || typeof value === "string") {
        checkNumber(value, path, known);
    } else if (Array.isArray(value)) {
        value.forEach((inner, index) => checkNumbersIn(inner, pointer(path, index), known));
    } else if (isRecord(value)) {
        Object.entries(value).forEach(([key, inner]) => checkNumbersIn(inner, pointer(path, key), known));
    }
}

export const checkSwitch: Check = (value, path, known) => {
    if (typeof value !== "boolean") {
        checkNumber(value, path, known);
    }
};

export const checkPoint: Check = (value, path, known) => {
    if (!Array.isArray(value) || value.length !== DIMENSIONS) {
        throw new DesignProblem(path, "a point or vector is three numbers or expressions");
    }
    value.forEach((coordinate, index) => checkNumber(coordinate, pointer(path, index), known));
};

export function optional(check: Check): Check {
    return (value, path, known) => {
        if (value !== undefined) {
            check(value, path, known);
        }
    };
}

export function oneOf(values: readonly string[], optionalValue: boolean): (value: unknown, path: string) => void {
    return (value, path) => {
        if (value === undefined && optionalValue) {
            return;
        }
        if (typeof value !== "string" || !values.includes(value)) {
            throw new DesignProblem(path, `one of ${values.join(", ")} is expected`);
        }
    };
}

export const checkBoolean = (value: unknown, path: string): void => {
    if (typeof value !== "boolean") {
        throw new DesignProblem(path, "true or false is expected");
    }
};

export const checkTextValue: Check = (value, path, known) => {
    if (isExpressionObject(value)) {
        checkTextExpression(value.expr, pointer(path, "expr"), known);
    } else if (typeof value !== "string") {
        throw new DesignProblem(path, "a text or { expr } is expected");
    }
};

export function checkTextExpression(text: string, path: string, known: Known): void {
    checkNames(parsed(text, path), path, known);
}
