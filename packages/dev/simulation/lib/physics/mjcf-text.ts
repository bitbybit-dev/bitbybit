import type { Base } from "@bitbybit-dev/base";
import { roundedTo } from "./link-bodies";
import type { MjcfAttributes } from "./physics-types";
import { SMALLEST, WRITTEN_DIGITS } from "./physics.constants";

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" };

const escaped = (text: string): string => text.replace(/[&<>"]/g, sign => ESCAPES[sign]!);

const numberText = (number: number): string => String(Math.abs(number) < SMALLEST ? 0 : roundedTo(number, WRITTEN_DIGITS));

export const numbersText = (numbers: readonly number[]): string => numbers.map(numberText).join(" ");

const attributeText = (value: NonNullable<MjcfAttributes[string]>): string => (typeof value === "string" ? escaped(value) : typeof value === "number" ? numberText(value) : numbersText(value));

export const element = (name: string, attributes: MjcfAttributes, children: readonly string[] = []): string => {
    const written = Object.entries(attributes).flatMap(([key, value]) => (value === undefined ? [] : [` ${key}="${attributeText(value)}"`])).join("");
    const inside = children.filter(child => child !== "");
    return inside.length === 0 ? `<${name}${written}/>` : `<${name}${written}>\n${inside.join("\n")}\n</${name}>`;
};

export const quaternionText = ([x, y, z, w]: Base.Quaternion): readonly number[] => [w, x, y, z];

export const namesOnce = (names: readonly string[], taken: readonly string[] = []): string[] => {
    const known = new Set(taken);
    return names.map(name => {
        let free = name;
        for (let count = 2; known.has(free); count++) {
            free = `${name} (${count})`;
        }
        known.add(free);
        return free;
    });
};
