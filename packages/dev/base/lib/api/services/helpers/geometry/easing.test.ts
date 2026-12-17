import { describe, expect, it } from "vitest";
import * as Inputs from "../../../inputs";
import { eased, isEaseCurve } from "./easing";

const CURVES = Object.values(Inputs.Math.easeEnum);
const IN_OUT = CURVES.filter(curve => curve.startsWith("easeInOut"));

describe("easing curves", () => {
    it("should start every curve at 0 and end it at 1", () => {
        // Act
        const ends = CURVES.map(curve => [eased(curve, 0), eased(curve, 1)]);

        // Assert
        ends.forEach(([start, end]) => {
            expect(start).toBeCloseTo(0, 12);
            expect(end).toBeCloseTo(1, 12);
        });
    });

    it("should pass every in-out curve through the middle at half way", () => {
        // Act
        const middles = IN_OUT.map(curve => eased(curve, 0.5));

        // Assert
        middles.forEach(middle => expect(middle).toBeCloseTo(0.5, 12));
    });

    it("should mirror each in curve as its out curve, x and y both turned about the middle", () => {
        // Arrange
        const families = ["Sine", "Quad", "Cubic", "Quart", "Quint", "Expo", "Circ", "Back", "Elastic", "Bounce"];
        const at = [0.1, 0.3, 0.6, 0.85];

        // Act
        const gaps = families.flatMap(family => at.map(x => eased(`easeIn${family}` as Inputs.Math.easeEnum, x) - (1 - eased(`easeOut${family}` as Inputs.Math.easeEnum, 1 - x))));

        // Assert
        gaps.forEach(gap => expect(gap).toBeCloseTo(0, 12));
    });

    it("should give the textbook values of the quadratic, back and bounce curves", () => {
        // Act
        const values = [
            eased(Inputs.Math.easeEnum.easeInQuad, 0.5),
            eased(Inputs.Math.easeEnum.easeOutCubic, 0.5),
            eased(Inputs.Math.easeEnum.easeInBack, 0.5),
            eased(Inputs.Math.easeEnum.easeOutBounce, 0.2),
            eased(Inputs.Math.easeEnum.easeOutBounce, 0.5),
            eased(Inputs.Math.easeEnum.easeOutBounce, 0.8),
            eased(Inputs.Math.easeEnum.easeOutBounce, 0.95),
        ];

        // Assert
        expect(values[0]).toBe(0.25);
        expect(values[1]).toBe(0.875);
        expect(values[2]).toBeCloseTo(-0.0876975, 7);
        expect(values[3]).toBeCloseTo(0.3025, 12);
        expect(values[4]).toBeCloseTo(0.765625, 12);
        expect(values[5]).toBeCloseTo(0.94, 12);
        expect(values[6]).toBeCloseTo(0.98453125, 12);
    });

    it("should overshoot below 0 and above 1 only on the back and elastic curves", () => {
        // Arrange
        const samples = Array.from({ length: 101 }, (_, at) => at / 100);

        // Act
        const leaving = CURVES.filter(curve => samples.some(x => eased(curve, x) < -1e-12 || eased(curve, x) > 1 + 1e-12));

        // Assert
        expect(leaving.every(curve => curve.endsWith("Back") || curve.endsWith("Elastic"))).toBe(true);
        expect(leaving).toContain(Inputs.Math.easeEnum.easeInBack);
        expect(leaving).toContain(Inputs.Math.easeEnum.easeOutElastic);
    });

    it("should know every curve of the enum by name and nothing else", () => {
        // Act
        const known = CURVES.map(isEaseCurve);
        const unknown = ["linear", "toString", "", 3, undefined].map(isEaseCurve);

        // Assert
        expect(known.every(Boolean)).toBe(true);
        expect(unknown.some(Boolean)).toBe(false);
    });
});
