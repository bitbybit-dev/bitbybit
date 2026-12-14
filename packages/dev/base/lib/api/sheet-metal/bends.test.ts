import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bendSizes, flangeReach, flangeSetback, jogRise, kFactorOfAllowance, kFactorOfDeduction } from "./bends";

interface GoldenRow {
    readonly thickness: number;
    readonly innerRadius: number;
    readonly angle: number;
    readonly kFactor: number;
    readonly neutralRadius: number;
    readonly allowance: number;
    readonly outsideSetback: number;
    readonly insideSetback: number;
    readonly deduction: number;
    readonly jogRise: number;
}

const golden = JSON.parse(readFileSync(new URL("bend-sizes.golden.json", import.meta.url), "utf8")) as GoldenRow[];

describe("bends", () => {
    describe("the golden table", () => {
        it.each(golden)("should size a bend of $angle degrees, radius $innerRadius, thickness $thickness and K $kFactor as the table does", (row) => {
            // Act
            const sizes = bendSizes(row);

            // Assert
            expect(sizes.neutralRadius).toBeCloseTo(row.neutralRadius, 10);
            expect(sizes.allowance).toBeCloseTo(row.allowance, 10);
            expect(sizes.outsideSetback).toBeCloseTo(row.outsideSetback, 10);
            expect(sizes.insideSetback).toBeCloseTo(row.insideSetback, 10);
            expect(sizes.deduction).toBeCloseTo(row.deduction, 10);
        });

        it.each(golden)("should give back K $kFactor from the allowance and from the deduction of the bend of $angle degrees", (row) => {
            // Act
            const fromAllowance = kFactorOfAllowance({ ...row, allowance: row.allowance });
            const fromDeduction = kFactorOfDeduction({ ...row, deduction: row.deduction });

            // Assert
            expect(fromAllowance).toBeCloseTo(row.kFactor, 10);
            expect(fromDeduction).toBeCloseTo(row.kFactor, 10);
        });

        it.each(golden)("should rise a jog of two $angle degree bends as the table does", (row) => {
            // Act
            const rise = jogRise(row);

            // Assert
            expect(rise).toBeCloseTo(row.jogRise, 10);
        });
    });

    describe("bends past a half turn", () => {
        it("should give a hem's allowance, with setbacks and a deduction that never meet", () => {
            // Act
            const sizes = bendSizes({ thickness: 1, innerRadius: 0.5, angle: 180, kFactor: 0.5 });

            // Assert
            expect(sizes.allowance).toBeCloseTo(Math.PI, 12);
            expect(sizes.outsideSetback).toBe(Infinity);
            expect(sizes.insideSetback).toBe(Infinity);
            expect(sizes.deduction).toBe(Infinity);
        });

        it("should give a sharp bend's allowance from the K-factor alone", () => {
            // Act
            const sizes = bendSizes({ thickness: 2, innerRadius: 0, angle: 90, kFactor: 0.5 });

            // Assert
            expect(sizes.allowance).toBeCloseTo(Math.PI / 2, 12);
            expect(sizes.insideSetback).toBe(0);
            expect(sizes.outsideSetback).toBeCloseTo(2, 12);
        });

        it("should rise a jog of two half turns by twice the bend's outer diameter less the thickness", () => {
            // Act
            const rise = jogRise({ thickness: 1, innerRadius: 1, angle: 180 });

            // Assert
            expect(rise).toBeCloseTo(6, 12);
        });
    });

    describe("refusals", () => {
        const bend = { thickness: 1, innerRadius: 1, angle: 90, kFactor: 0.5 };

        it("should refuse a sheet of no thickness, a negative radius, a flat or full-turn angle and a K outside 0 to 1", () => {
            // Act & Assert
            expect(() => bendSizes({ ...bend, thickness: 0 })).toThrow("`thickness` is not more than 0.");
            expect(() => bendSizes({ ...bend, innerRadius: -1 })).toThrow("`innerRadius` is below 0.");
            expect(() => bendSizes({ ...bend, angle: 0 })).toThrow("`angle` does not lie between 0 and 360 degrees.");
            expect(() => bendSizes({ ...bend, angle: 360 })).toThrow("`angle` does not lie between 0 and 360 degrees.");
            expect(() => bendSizes({ ...bend, kFactor: 1.1 })).toThrow("`kFactor` does not lie between 0 and 1.");
            expect(() => bendSizes({ ...bend, kFactor: -0.1 })).toThrow("`kFactor` does not lie between 0 and 1.");
        });

        it("should refuse numbers that are not finite, naming the one at fault", () => {
            // Act & Assert
            expect(() => bendSizes({ ...bend, angle: Number.NaN })).toThrow("`angle` is NaN; a bend is made of finite numbers.");
            expect(() => jogRise({ ...bend, thickness: Infinity })).toThrow("`thickness` is Infinity; a bend is made of finite numbers.");
        });

        it("should refuse a negative allowance, a deduction at a half turn and a jog past one", () => {
            // Act & Assert
            expect(() => kFactorOfAllowance({ ...bend, allowance: -1 })).toThrow("`allowance` is below 0.");
            expect(() => kFactorOfDeduction({ ...bend, angle: 180, deduction: 1 })).toThrow("`angle` does not lie between 0 and 180 degrees.");
            expect(() => jogRise({ ...bend, angle: 181 })).toThrow("`angle` does not lie above 0 and at most 180 degrees.");
        });
    });

    describe("flange references", () => {
        it("should reach to the outer sharp by the outside setback, to the inner one by the inside setback and to the tangent line by nothing", () => {
            // Act
            const reaches = (["outerSharp", "innerSharp", "tangent"] as const).map(reference => flangeReach(reference, 90, 1, 1));
            const setbacks = (["materialInside", "materialOutside", "bendOutside"] as const).map(position => flangeSetback(position, 90, 1, 1));

            // Assert
            expect(reaches).toEqual([2, 1, 0].map(value => expect.closeTo(value, 12) as number));
            expect(setbacks).toEqual([2, 1, 0].map(value => expect.closeTo(value, 12) as number));
        });
    });
});
