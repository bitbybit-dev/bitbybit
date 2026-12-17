import { describe, expect, it } from "vitest";
import * as Inputs from "./index";

describe("OCCT input enums", () => {
    it("should hold the same continuities as base's surface continuity, so one value serves both", () => {
        // Act
        const occt = Object.entries(Inputs.OCCT.continuityEnum);
        const base = Object.entries(Inputs.Base.surfaceContinuityEnum);

        // Assert
        expect(occt).toEqual(base);
    });
});
