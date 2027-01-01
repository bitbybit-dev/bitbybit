import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { outlineIssues2 } from "./outline-checks";

type Point2 = Inputs.Base.Point2;

const box = (left: number, low: number, width: number, height = width): Point2[] => [[left, low], [left + width, low], [left + width, low + height], [left, low + height]];
const check = (outline: unknown, holes?: unknown, cornerRadius = 0): string[] => outlineIssues2({ outline, holes, cornerRadius, segments: 8 }).map(({ path, message }) => `${path} ${message}`);

const HOOK: Point2[] = [[0, 0], [6, 0], [6, 6], [0, 6], [0, 4], [4, 4], [4, 2], [0, 2]];

describe("outlineIssues2", () => {
    it("should pass an outline with holes apart from each other, in either direction and with repeated corners", () => {
        // Arrange
        const outline: Point2[] = [...box(0, 0, 10), [0, 0]];
        const holes = [box(1, 1, 2), box(4, 1, 2).reverse(), box(1, 4, 8, 5)];

        // Act & Assert
        expect(check(outline, holes)).toEqual([]);
        expect(check([...outline].reverse(), holes, 0.5)).toEqual([]);
        expect(check(outline)).toEqual([]);
    });

    it.each<[string, unknown]>([
        ["whose halves would cancel out", [[0, 0], [2, 2], [2, 0], [0, 2]]],
        ["whose area is left over", [[0, 0], [3, 2], [3, 0], [0, 1]]],
    ])("should name an outline that crosses itself, %s", (_, outline) => {
        // Act & Assert
        expect(check(outline)).toEqual(["outline crosses itself"]);
    });

    it("should name an outline whose points lie on one line, also when they only nearly do", () => {
        // Act & Assert
        expect(check([[0, 0], [1, 0], [2, 0]])).toEqual(["outline does not enclose an area: its points lie on one line"]);
        expect(check([[0, 0], [0.1, 0.3], [0.7, 2.1]])).toEqual(["outline does not enclose an area: its points lie on one line"]);
        expect(check([[1, 1], [1, 1], [1, 1]])).toEqual(["outline does not enclose an area: its points lie on one line"]);
    });

    it("should name every list that is no outline", () => {
        // Act & Assert
        expect(check(undefined)).toEqual(["outline must be a list of three points or more, of two finite numbers each"]);
        expect(check(box(0, 0, 4), [box(1, 1, 1), [[0, 0], [1, NaN], [1, 1]], "hole"]).map(issue => issue.split(" ")[0])).toEqual(["holes[1]", "holes[2]"]);
        expect(check(box(0, 0, 4), 3)).toEqual(["holes must be a list of outlines"]);
    });

    it("should name a hole that reaches past the outline, also where all its corners lie inside", () => {
        // Act & Assert
        expect(check(box(0, 0, 4), [box(3, 1, 2)])).toEqual(["holes[0] crosses or touches the outline"]);
        expect(check(HOOK, [box(0.5, 1, 1, 4)])).toEqual(["holes[0] crosses or touches the outline"]);
        expect(check(box(0, 0, 4), [box(7, 7, 1)])).toEqual(["holes[0] does not lie inside the outline"]);
    });

    it.each<[string, Point2[]]>([
        ["along a side", box(0, 1, 1)],
        ["along another side", box(3, 1, 1)],
        ["at a corner", [[4, 2], [3, 3], [3, 1]]],
        ["within what is rounded off a number", box(1e-13, 1, 1)],
    ])("should name a hole that touches the outline %s", (_, hole) => {
        // Act & Assert
        expect(check(box(0, 0, 4), [hole])).toEqual(["holes[0] crosses or touches the outline"]);
    });

    it("should name holes that cross, touch or lie inside each other", () => {
        // Act & Assert
        expect(check(box(0, 0, 9), [box(1, 1, 3), box(3, 3, 3)])).toEqual(["holes[1] crosses or touches `holes[0]`"]);
        expect(check(box(0, 0, 9), [box(1, 1, 3), box(4, 1, 3)])).toEqual(["holes[1] crosses or touches `holes[0]`"]);
        expect(check(box(0, 0, 9), [box(2, 2, 1), box(1, 1, 3)])).toEqual(["holes[0] lies inside `holes[1]`"]);
    });

    it("should name a hole in a corner that the rounding cuts off", () => {
        // Arrange
        const hole = box(0.1, 0.1, 0.4);

        // Act & Assert
        expect(check(box(0, 0, 4), [hole])).toEqual([]);
        expect(check(box(0, 0, 4), [hole], 2)).toEqual(["holes[0] does not lie inside the outline, once the corners are rounded"]);
    });

    it("should look at an outline of many points without comparing every side with every other", () => {
        // Arrange
        const count = 20000;
        const ring = Array.from({ length: count }, (_, at): Point2 => [Math.cos(at / count * 2 * Math.PI), Math.sin(at / count * 2 * Math.PI)]);

        // Act
        const start = performance.now();
        const issues = check(ring, [box(-0.1, -0.1, 0.2)]);

        // Assert
        expect(issues).toEqual([]);
        expect(performance.now() - start).toBeLessThan(2000);
    });
});
