import { describe, expect, it } from "vitest";
import { followed } from "./shape-lists";

describe("the lists of a shape while one of its points is held", () => {
    it.each([
        ["the number under the hand, whatever the application answers", [[10, 25, 30]], [[10, 99, 30]], [[10, 20, 30]], [[10, 25, 30]]],
        ["a number the application changes", [[10, 25, 30]], [[10, 20, 35]], [[10, 20, 30]], [[10, 25, 35]]],
        ["a number the application has yet to take over", [[15, 25, 30]], [[10, 20, 30]], [[10, 20, 30]], [[15, 25, 30]]],
        ["every number of a list that got longer, but the one under the hand", [[15, 25, 30]], [[10, 20, 30, 40]], [[10, 20, 30]], [[10, 25, 30, 40]]],
        ["the numbers of a list that got shorter", [[15, 25, 30]], [[10]], [[10, 20, 30]], [[10]]],
        ["both lists on their own", [[10, 25], [1, 2]], [[10, 20], [3, 2]], [[10, 20], [1, 2]], [[10, 25], [3, 2]]],
    ])("keep %s", (_, lists, described, before, wanted) => {
        // Act
        const found = followed(lists, described, before, 1);

        // Assert
        expect(found).toEqual(wanted);
    });
});
