import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { checkedCage } from "../helpers/subd/cage";
import { GeometryHelper } from "../geometry-helper";
import { MathBitByBit } from "../math";
import { Transforms } from "../transforms";
import { Vector } from "../vector";
import { Subd } from "./subd";

const EXAMPLE = /```typescript\n([\s\S]*?)```/g;
const DECLARED = /^const (\w+) =/gm;

const examplesOf = (file: string): string[] => {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    return [...source.matchAll(EXAMPLE)].map((found) => found[1]!.split("\n").map((line) => line.replace(/^\s*\*\s?/, "")).join("\n"));
};

const math = new MathBitByBit();
const bitbybit = { subd: new Subd(), transforms: new Transforms(new Vector(math, new GeometryHelper()), math) };

const resultOf = (code: string): unknown => {
    const names = [...code.matchAll(DECLARED)].map((found) => found[1]!);
    return runInNewContext(`${code}\n${names.at(-1)!};`, { bitbybit }) as unknown;
};

const isCage = (value: unknown): boolean => typeof value === "object" && value !== null && "faces" in value;

describe("the examples in the select and edit docs", () => {
    it("should each run and give a valid cage or a non-empty selection", () => {
        // Arrange
        const examples = [...examplesOf("./select.ts"), ...examplesOf("./edit.ts")];

        // Act
        const results = examples.map(resultOf);

        // Assert
        expect(examples).toHaveLength(44);
        results.forEach((result, at) => {
            if (isCage(result)) {
                expect(() => checkedCage(result, "cage."), examples[at]).not.toThrow();
            } else {
                expect(Array.isArray(result) && result.length > 0, examples[at]).toBe(true);
            }
        });
    });
});
