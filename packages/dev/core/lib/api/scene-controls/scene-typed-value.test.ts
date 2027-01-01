import { describe, expect, it } from "vitest";
import { onGrid, SceneNumbers } from "./scene-numbers";
import type { NumberScale } from "./scene-numbers-types";
import { typedValue } from "./scene-typed-value";

const centimetres: NumberScale = { min: 100, max: 220, step: 1, unit: "cm" };
const inches: NumberScale = { min: 0, max: 100, step: 0.125, unit: "in" };
const degrees: NumberScale = { min: -45, max: 45, step: 1, unit: "°" };
const plain: NumberScale = { min: 0, max: 5000, step: 1, unit: "" };

describe("a typed value", () => {
    it.each([
        ["172", 172], [" 172 ", 172], ["172 cm", 172], ["172CM", 172], ["1.8 m", 180], ["1,8 m", 180], ["1800mm", 180], ["72 in", 182.88], ["72\"", 182.88],
        ["6'", 182.88], ["5'3\"", 160.02], ["5′3″", 160.02], ["5' 3", 160.02], ["5 ft 3 in", 160.02], ["5 feet 3 1/2 inches", 161.29], ["1 m 60", 160], ["1m60cm", 160], ["2 yd", 182.88],
        ["1.8 meters", 180], ["1 metre 60", 160], ["1800 millimetres", 180], ["180 Centimeters", 180], ["18 decimeters", 180], ["0.0018 kilometres", 180], ["2 yards", 182.88], ["1 yard", 91.44],
        ["+20", 180], ["+ 0.1 m", 170], ["-20", 140], ["−20", 140],
    ])("reads %s as centimetres when the value is 160", (text, expected) => {
        // Act
        const value = typedValue(text, 160, centimetres, ".");

        // Assert
        expect(value).toBeCloseTo(expected, 9);
    });

    it.each([
        ["5 1/2", 5.5], ["5-1/2\"", 5.5], ["5½", 5.5], ["1/2", 0.5], ["½", 0.5], ["5 ⅝ in", 5.625], ["3 / 4", 0.75], ["1' 2 1/4\"", 14.25], ["2.54 cm", 1], ["1 200/400", 1.5],
    ])("reads the fraction in %s as inches", (text, expected) => {
        // Act
        const value = typedValue(text, 10, inches, ".");

        // Assert
        expect(value).toBeCloseTo(expected, 9);
    });

    it.each([
        ["1,200", ".", 1200], ["1,200", ",", 1.2], ["1.200", ".", 1.2], ["1.200", ",", 1200], ["7,5", ".", 7.5], ["7.5", ",", 7.5], ["1,234,567", ".", 1234567], ["1.234.567,5", ",", 1234567.5],
        ["1,234.5", ".", 1234.5], ["1 200", ".", 1200], ["1\u00a0200,5", ",", 1200.5], ["1'200", ".", 1200], ["1’200", ".", 1200], [".5", ".", 0.5], [",5", ",", 0.5], ["7.", ".", 7], ["١٢٣", ".", 123], ["١٢٫٥", ",", 12.5],
        ["1,2345", ".", 1.2345],
    ])("reads %s with %s as the decimal mark", (text, mark, expected) => {
        // Act
        const value = typedValue(text, 0, plain, mark);

        // Assert
        expect(value).toBeCloseTo(expected, 9);
    });

    it.each([["180 cm", 1.8], ["6 ft", 1.8288], ["2", 2], ["2 m", 2]])("reads %s where the unit of the value is a word", (text, expected) => {
        // Act
        const value = typedValue(text, 0, { ...plain, unit: "metres" }, ".");

        // Assert
        expect(value).toBeCloseTo(expected, 9);
    });

    it("takes a minus as a negative number where the range has negative numbers", () => {
        // Act & Assert
        expect(typedValue("-30", 10, degrees, ".")).toBe(-30);
        expect(typedValue("30 deg", 10, degrees, ".")).toBe(30);
        expect(typedValue("30°", 10, degrees, ".")).toBe(30);
    });

    it.each(["", "+", "abc", "12 kg", "1/0", "1..2", "5 5", "12 cm 3 kg", "1.2.3", "12/", "--5", "1e3", "5 micrometres", "5 meterss"])("does not guess at %s", (text) => {
        // Act & Assert
        expect(typedValue(text, 160, centimetres, ".")).toBeUndefined();
    });

    it("reads a unit only where the value has one", () => {
        // Act & Assert
        expect(typedValue("12 cm", 0, plain, ".")).toBeUndefined();
        expect(typedValue("12 pcs", 0, { ...plain, unit: "pcs" }, ".")).toBe(12);
        expect(typedValue("12 %", 0, { ...plain, unit: "%" }, ".")).toBe(12);
    });
});

describe("a typed unit", () => {
    it.each([["5 µm", "µm"], ["5 μm", "µm"], ["5 m²", "m²"], ["5 m2", "m²"], ["5kg/m", "kg/m"], ["5 KG/M", "kg/m"], ["5″", "″"], ["5\"", "″"], ["5 N·m", "N·m"], ["5", "m²"]])("reads %s where the value is in %s", (text, unit) => {
        // Act & Assert
        expect(typedValue(text, 0, { ...plain, unit }, ".")).toBe(5);
    });

    it("of another kind is still not guessed at", () => {
        // Act & Assert
        expect(typedValue("5 m", 0, { ...plain, unit: "m²" }, ".")).toBeUndefined();
        expect(typedValue("5 kg", 0, { ...plain, unit: "kg/m" }, ".")).toBeUndefined();
    });
});

describe("the grid of allowed numbers", () => {
    it("counts steps from the lowest number, without the noise of floating point", () => {
        // Act & Assert
        expect(onGrid(0.29, { min: 0, max: 1, step: 0.1, unit: "" })).toBe(0.3);
        expect(onGrid(14, { min: 5, max: 95, step: 10, unit: "" })).toBe(15);
    });

    it("stays inside the range, on the last whole step when the range is no whole number of steps", () => {
        // Act & Assert
        expect(onGrid(500, centimetres)).toBe(220);
        expect(onGrid(-500, centimetres)).toBe(100);
        expect(onGrid(25, { min: 0, max: 25, step: 10, unit: "" })).toBe(20);
        expect(onGrid(5, { min: 0, max: 5, step: 100, unit: "" })).toBe(0);
    });
});

describe("a written number", () => {
    it("has the decimals of the step and the mark of the language", () => {
        // Arrange
        const english = new SceneNumbers("en");
        const german = new SceneNumbers("de");

        // Act & Assert
        expect(english.written(160, centimetres)).toBe("160");
        expect(english.written(7.5, { ...plain, step: 0.25 })).toBe("7.50");
        expect(german.written(7.5, { ...plain, step: 0.25 })).toBe("7,50");
        expect(english.written(1200, plain)).toBe("1200");
        expect(german.decimalMark).toBe(",");
        expect(english.decimalMark).toBe(".");
    });

    it("has fractions where the steps are fractions of an inch, and is read back as the same value", () => {
        // Arrange
        const numbers = new SceneNumbers("de");
        const about: NumberScale = { ...inches, min: -100 };

        // Act
        const texts = [66.375, 66, 0.5, 0, -1.25, 66.3].map((value) => numbers.written(value, about));

        // Assert
        expect(texts).toEqual(["66 3/8", "66", "1/2", "0", "-1 1/4", "66,300"]);
        expect(numbers.written(66.25, { ...inches, step: 1 })).toBe("66,25");
        for (let eighths = 1; eighths < 100; eighths += 7) {
            expect(typedValue(numbers.written(eighths / 8, inches), 10, inches, ",")).toBe(eighths / 8);
        }
    });

    it("shows a number between the steps as it is, up to two decimals", () => {
        // Arrange
        const numbers = new SceneNumbers("en");

        // Act & Assert
        expect(numbers.written(12.5, plain)).toBe("12.5");
        expect(numbers.written(1 / 3, plain)).toBe("0.33");
        expect(numbers.written(1 / 3, { ...plain, step: 1 / 3 })).toBe("0.333");
    });

    it("can be typed back in its own language", () => {
        // Arrange
        const scale: NumberScale = { min: 0, max: 5000, step: 0.25, unit: "cm" };

        for (const language of ["en", "de", "fr", "de-CH", "ar-EG", "hi", "sv"]) {
            // Act
            const numbers = new SceneNumbers(language);
            const text = numbers.written(1234.25, scale);

            // Assert
            expect(typedValue(text, 0, scale, numbers.decimalMark), language).toBe(1234.25);
        }
    });
});
