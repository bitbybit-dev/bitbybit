import { isRecord } from "@bitbybit-dev/base";
import { namesIn, parseExpression } from "./expressions";
import type * as Models from "../../api/models";
import { DELETE, FIRST_PRINTABLE, IN_GROUPS, LAST_CONTROL, LINE_SEPARATOR, PARAGRAPH_SEPARATOR } from "./typescript-export.constants";
import { templatePieces } from "./values";

const PLUS = " + ";

const MINUS = " - ";

export function commentText(text: string): string {
    return Array.from(text, char => {
        const code = char.codePointAt(0)!;
        return code < FIRST_PRINTABLE || (code >= DELETE && code <= LAST_CONTROL) || code === LINE_SEPARATOR || code === PARAGRAPH_SEPARATOR ? " " : char;
    }).join("");
}

function quietly(read: () => string[]): string[] {
    try {
        return read();
    } catch {
        return [];
    }
}

export function namesInText(text: string): string[] {
    const asExpression = quietly(() => namesIn(parseExpression(text)));
    const asTemplate = quietly(() => templatePieces(text, "").flatMap(piece => "expression" in piece ? namesIn(parseExpression(piece.expression)) : []));
    return [...asExpression, ...asTemplate];
}

export function readsConfiguration(value: unknown): boolean {
    if (typeof value === "string") {
        return namesInText(value).includes("configuration");
    }
    if (Array.isArray(value)) {
        return value.some(readsConfiguration);
    }
    return isRecord(value) && Object.values(value).some(readsConfiguration);
}

export function numbersCode(values: readonly number[]): string {
    return `[${values.map(value => String(value)).join(", ")}]`;
}

export function groupedCode(code: string): string {
    return /^[A-Za-z0-9_.]+$/.test(code) ? code : `(${code})`;
}

export function negatedCode(code: string): string {
    return code === "0" ? "0" : `-${groupedCode(code)}`;
}

function timesCode(component: number, factor: string): string {
    switch (component) {
        case 0:
            return "0";
        case 1:
            return factor;
        case -1:
            return negatedCode(factor);
        default:
            return `${component} * ${groupedCode(factor)}`;
    }
}

export function scaledParts(direction: readonly number[], factor: string): string[] {
    return direction.map(component => timesCode(component, factor));
}

export function scaledCode(direction: readonly number[], factor: string): string {
    return `[${scaledParts(direction, factor).join(", ")}]`;
}

function termCode(coefficient: number, value: string): string {
    if (coefficient === 0 || value === "0") {
        return "";
    }
    if (Math.abs(coefficient) === 1) {
        return `${coefficient > 0 ? PLUS : MINUS}${value}`;
    }
    return `${PLUS}${coefficient} * ${value}`;
}

export function movedCode(start: string, steps: readonly (readonly [coefficient: number, value: string])[]): string {
    const moved = steps.map(([coefficient, value]) => termCode(coefficient, value)).join("");
    if (moved === "") {
        return start;
    }
    if (start !== "0") {
        return `${start}${moved}`;
    }
    return moved.startsWith(MINUS) ? `-${moved.slice(MINUS.length)}` : moved.slice(PLUS.length);
}

export function awayCode(box: string, point: readonly string[]): string {
    return `Math.hypot(${point.map((coordinate, axis) => `${box}.center[${axis}]${coordinate === "0" ? "" : ` - ${coordinate}`}`).join(", ")})`;
}

export function joinCode(body: string, join: Models.OCCT.DesignJoin, items: string): string {
    switch (join) {
        case "cut":
            return `occt.booleans.difference({ shape: ${body}, shapes: [${items}]${IN_GROUPS} })`;
        case "intersect":
            return `occt.booleans.intersection({ shapes: [${body}, ${items}] })`;
        default:
            return `occt.booleans.union({ shapes: [${body}, ${items}]${IN_GROUPS} })`;
    }
}
