import { describe, expect, it } from "vitest";
import { radiansOf } from "../services/helpers/geometry/scalars";
import { bendSizes } from "./bends";
import { dinFlangeLength, dinKFactor, dinKFactorOfCompensation } from "./din-bends";
import type { FlangeLengthReference } from "./sheet-metal-types";

const RADIUS = 2;
const THICKNESS = 1.5;
const K_FACTOR = 0.42;
const OUTER = RADIUS + THICKNESS;

const dinCompensation = (openingAngle: number, correction: number): number => {
    const arc = radiansOf(180 - openingAngle) * (RADIUS + THICKNESS / 2 * correction);
    const legs = openingAngle < 90 ? 2 * OUTER : 2 * OUTER * Math.tan(radiansOf((180 - openingAngle) / 2));
    return arc - legs;
};

const lengthOf = (openingAngle: number, length: number, lengthReference: FlangeLengthReference): number =>
    dinFlangeLength({ thickness: THICKNESS, innerRadius: RADIUS, openingAngle, length, lengthReference });

describe("DIN 6935 bends", () => {
    describe("the K-factor by DIN 6935's formula", () => {
        it("should give half of 0.65 when the radius equals the thickness, at any scale", () => {
            // Act
            const millimetres = dinKFactor({ thickness: 2, innerRadius: 2 });
            const inches = dinKFactor({ thickness: 0.0598, innerRadius: 0.0598 });

            // Assert
            expect(millimetres).toBeCloseTo(0.325, 12);
            expect(inches).toBeCloseTo(0.325, 12);
        });

        it("should follow 0.65 plus half the base-10 logarithm of the radius over the thickness, halved", () => {
            // Act
            const tenth = dinKFactor({ thickness: 1, innerRadius: 0.1 });
            const double = dinKFactor({ thickness: 1, innerRadius: 2 });
            const fourfold = dinKFactor({ thickness: 1, innerRadius: 4 });

            // Assert
            expect(tenth).toBeCloseTo(0.5 * (0.65 - 0.5), 12);
            expect(double).toBeCloseTo(0.5 * (0.65 + 0.5 * Math.log10(2)), 12);
            expect(fourfold).toBeCloseTo(0.5 * (0.65 + 0.5 * Math.log10(4)), 12);
        });

        it("should give 0.5 from a radius of five times the thickness up, meeting the formula there", () => {
            // Act
            const atFive = dinKFactor({ thickness: 1, innerRadius: 5 });
            const past = dinKFactor({ thickness: 1, innerRadius: 40 });
            const justBelow = dinKFactor({ thickness: 1, innerRadius: 4.999 });

            // Assert
            expect(atFive).toBe(0.5);
            expect(past).toBe(0.5);
            expect(justBelow).toBeCloseTo(0.5, 3);
        });

        it("should refuse a radius at or below the one where the formula gives no K-factor, and a sheet of no thickness", () => {
            // Act
            const sharp = (): unknown => dinKFactor({ thickness: 1, innerRadius: 0 });
            const tooTight = (): unknown => dinKFactor({ thickness: 2, innerRadius: 0.1 });
            const noThickness = (): unknown => dinKFactor({ thickness: 0, innerRadius: 1 });
            const notANumber = (): unknown => dinKFactor({ thickness: 1, innerRadius: Number.NaN });

            // Assert
            expect(sharp).toThrow("`innerRadius` is not more than 0.050119 times the thickness, where DIN 6935's formula gives no K-factor.");
            expect(tooTight).toThrow("`innerRadius` is not more than 0.050119 times the thickness");
            expect(noThickness).toThrow("`thickness` is not more than 0.");
            expect(notANumber).toThrow("`innerRadius` is NaN");
        });
    });

    describe("the K-factor of a compensation value", () => {
        it.each([30, 60, 89, 90, 91, 120, 150, 170])("should give back the K-factor DIN 6935's compensation value at an opening of %i degrees was worked out with", (openingAngle) => {
            // Arrange
            const compensation = dinCompensation(openingAngle, 2 * K_FACTOR);

            // Act
            const kFactor = dinKFactorOfCompensation({ thickness: THICKNESS, innerRadius: RADIUS, openingAngle, compensation });

            // Assert
            expect(kFactor).toBeCloseTo(K_FACTOR, 10);
        });

        it("should read a square bend's compensation value as the allowance less twice the outside setback", () => {
            // Arrange
            const sizes = bendSizes({ thickness: THICKNESS, innerRadius: RADIUS, angle: 90, kFactor: K_FACTOR });

            // Act
            const kFactor = dinKFactorOfCompensation({ thickness: THICKNESS, innerRadius: RADIUS, openingAngle: 90, compensation: -sizes.deduction });

            // Assert
            expect(kFactor).toBeCloseTo(K_FACTOR, 12);
        });

        it("should give a K-factor past 1 for a compensation value no bend of this radius and thickness has", () => {
            // Act
            const kFactor = dinKFactorOfCompensation({ thickness: THICKNESS, innerRadius: RADIUS, openingAngle: 90, compensation: 0 });

            // Assert
            expect(kFactor).toBeCloseTo((2 * OUTER / radiansOf(90) - RADIUS) / THICKNESS, 12);
        });

        it("should refuse an opening angle of 0 or 180 degrees and a compensation value that is not a number", () => {
            // Arrange
            const bend = { thickness: THICKNESS, innerRadius: RADIUS, openingAngle: 90, compensation: -3 };

            // Act
            const closed = (): unknown => dinKFactorOfCompensation({ ...bend, openingAngle: 0 });
            const flat = (): unknown => dinKFactorOfCompensation({ ...bend, openingAngle: 180 });
            const notANumber = (): unknown => dinKFactorOfCompensation({ ...bend, compensation: Number.NaN });

            // Assert
            expect(closed).toThrow("`openingAngle` does not lie between 0 and 180 degrees.");
            expect(flat).toThrow("`openingAngle` does not lie between 0 and 180 degrees.");
            expect(notANumber).toThrow("`compensation` is NaN");
        });
    });

    describe("a flange's length from a DIN 6935 leg", () => {
        it("should keep the leg's length up to a square bend, where both measure to the outer virtual sharp", () => {
            // Act
            const square = lengthOf(90, 40, "outerSharp");
            const shallow = lengthOf(120, 40, "outerSharp");

            // Assert
            expect(square).toBeCloseTo(40, 12);
            expect(shallow).toBeCloseTo(40, 12);
        });

        it("should move a leg past a square bend from the outside of the bend to the outer virtual sharp", () => {
            // Act
            const outerSharp = lengthOf(60, 40, "outerSharp");

            // Assert
            expect(outerSharp).toBeCloseTo(40 - OUTER + OUTER * Math.tan(radiansOf(60)), 12);
        });

        it("should measure to the tangent line or the inner virtual sharp when asked", () => {
            // Act
            const tangentPast = lengthOf(60, 40, "tangent");
            const tangentSquare = lengthOf(90, 40, "tangent");
            const innerSquare = lengthOf(90, 40, "innerSharp");

            // Assert
            expect(tangentPast).toBeCloseTo(40 - OUTER, 12);
            expect(tangentSquare).toBeCloseTo(40 - OUTER, 12);
            expect(innerSquare).toBeCloseTo(40 - OUTER + RADIUS, 12);
        });

        it.each([45, 60, 90, 135])("should give the flat DIN 6935 gives for two legs at an opening of %i degrees", (openingAngle) => {
            // Arrange
            const dinFlat = 40 + 25 + dinCompensation(openingAngle, 2 * K_FACTOR);
            const allowance = bendSizes({ thickness: THICKNESS, innerRadius: RADIUS, angle: 180 - openingAngle, kFactor: K_FACTOR }).allowance;

            // Act
            const flat = lengthOf(openingAngle, 40, "tangent") + lengthOf(openingAngle, 25, "tangent") + allowance;

            // Assert
            expect(flat).toBeCloseTo(dinFlat, 10);
        });

        it("should refuse a leg shorter than the bend reaches and a reference it does not know", () => {
            // Act
            const short = (): unknown => lengthOf(60, 3, "outerSharp");
            const unknown = (): unknown => lengthOf(60, 40, "middle" as FlangeLengthReference);

            // Assert
            expect(short).toThrow("`length`, 3, is shorter than the bend reaches, 3.5.");
            expect(unknown).toThrow("`lengthReference` is not one of outerSharp, innerSharp, tangent.");
        });
    });
});
