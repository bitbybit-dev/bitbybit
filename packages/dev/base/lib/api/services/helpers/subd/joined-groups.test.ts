import { describe, expect, it } from "vitest";
import { groupsOf, joinRoots, rootOf, separateRoots } from "./joined-groups";

describe("joined groups", () => {
    it("should start every member in a group of its own", () => {
        // Act
        const roots = separateRoots(4);

        // Assert
        expect(groupsOf(roots, [0, 1, 2, 3])).toEqual([[0], [1], [2], [3]]);
    });

    it("should join groups under their lowest member, whichever way a join is named, and list each group in the order its members are given", () => {
        // Arrange
        const roots = separateRoots(6);

        // Act
        joinRoots(roots, 4, 2);
        joinRoots(roots, 5, 4);
        joinRoots(roots, 1, 3);
        joinRoots(roots, 3, 1);

        // Assert
        expect([rootOf(roots, 5), rootOf(roots, 3)]).toEqual([2, 1]);
        expect(groupsOf(roots, [5, 0, 3, 4, 2, 1])).toEqual([[5, 4, 2], [0], [3, 1]]);
    });

    it("should find the root of a long chain without recursion", () => {
        // Arrange
        const count = 200_000;
        const roots = separateRoots(count);

        // Act
        for (let member = count - 1; member > 0; member--) {
            roots[member] = member - 1;
        }

        // Assert
        expect(rootOf(roots, count - 1)).toBe(0);
    });

    it("should shorten the path it walks, so a later find from the far end takes about half the steps", () => {
        // Arrange
        const count = 1_000;
        const roots = separateRoots(count);
        for (let member = count - 1; member > 0; member--) {
            roots[member] = member - 1;
        }
        const stepsFrom = (member: number): number => {
            let steps = 0;
            for (let at = member; roots[at] !== at; at = roots[at]!) {
                steps++;
            }
            return steps;
        };

        // Act
        rootOf(roots, count - 1);

        // Assert
        expect(stepsFrom(count - 1)).toBe(count / 2);
    });
});
