import { describe, expect, it } from "vitest";
import { compressedLists } from "./compressed-lists";

describe("compressed lists", () => {
    it("should group the values by owner in the order they come, with an empty run for an owner of none", () => {
        // Arrange
        const owners = [2, 0, 2, 3, 0];
        const values = [10, 11, 12, 13, 14];

        // Act
        const [start, listed] = compressedLists(4, owners, at => values[at]!);

        // Assert
        expect(Array.from(start)).toEqual([0, 2, 2, 4, 5]);
        expect(Array.from(listed)).toEqual([11, 14, 10, 12, 13]);
    });
});
