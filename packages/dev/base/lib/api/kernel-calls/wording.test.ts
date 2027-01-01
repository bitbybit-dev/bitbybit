import { describe, expect, it } from "vitest";
import { counted, plural } from "./wording";

describe("wording", () => {
    it("should pick the singular for one and the plural for any other count", () => {
        // Act
        const words = [0, 1, 2].map(count => plural(count, "knot", "knots"));

        // Assert
        expect(words).toEqual(["knots", "knot", "knots"]);
    });

    it("should write a count before its noun, adding an s for any count but one", () => {
        // Act
        const written = [0, 1, 7].map(count => counted(count, "row"));

        // Assert
        expect(written).toEqual(["0 rows", "1 row", "7 rows"]);
    });
});
