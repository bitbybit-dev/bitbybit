import { describe, it, expect } from "vitest";
import { OCCTSheetMetalCreate } from "./create";
import * as Inputs from "../../../api/inputs";

describe("sheet metal pieces made one at a time", () => {
    const create = new OCCTSheetMetalCreate();

    it("should make a bend table row of the defaults when nothing is given", () => {
        // Act
        const row = create.bendTableRow({});

        // Assert
        expect(row).toEqual({ thickness: 2, radius: 2, angle: 90, gives: Inputs.OCCT.sheetMetalBendTableValueEnum.kFactor, value: 0.5 });
    });

    it("should make a bend table row of the given values, as a new object", () => {
        // Arrange
        const given = { thickness: 3, radius: 4, angle: 45, gives: Inputs.OCCT.sheetMetalBendTableValueEnum.deduction, value: 1.2 };

        // Act
        const row = create.bendTableRow(given);

        // Assert
        expect(row).toEqual(given);
        expect(row).not.toBe(given);
    });

    it("should make a flange segment of the defaults, with no bend radius of its own", () => {
        // Act
        const segment = create.flangeSegment({});

        // Assert
        expect(segment).toEqual({ angle: 90, length: 10 });
        expect(Object.keys(segment)).toEqual(["angle", "length"]);
    });

    it("should make a flange segment that keeps its own bend radius", () => {
        // Act
        const segment = create.flangeSegment({ angle: -45, length: 12, bendRadius: 3 });

        // Assert
        expect(segment).toEqual({ angle: -45, length: 12, bendRadius: 3 });
    });
});
