import { describe, expect, it } from "vitest";
import { groupsSharing } from "./rule-groups";

describe("rules that share values", () => {
    it("should be put together, also when only a third rule ties them", () => {
        // Act
        const groups = groupsSharing([[0, 1], [4, 5], [2, 3], [3, 1], [7]]);

        // Assert
        expect(groups).toStrictEqual([[0, 2, 3], [1], [4]]);
    });

    it("should leave out a rule that reads nothing", () => {
        // Act
        const groups = groupsSharing([[], [1]]);

        // Assert
        expect(groups).toStrictEqual([[1]]);
    });

    it("should be told apart by their values alone, however far apart those are numbered", () => {
        // Act
        const groups = groupsSharing([[4e9], [0, 4e9], [7, 7]]);

        // Assert
        expect(groups).toStrictEqual([[0, 1], [2]]);
    });
});
