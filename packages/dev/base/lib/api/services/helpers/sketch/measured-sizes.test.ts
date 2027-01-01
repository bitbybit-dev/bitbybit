import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { sizeIn } from "./measured-sizes";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Dimension = Inputs.Constraints.SketchDimension;

const SKETCH: Drawn = {
    points: [
        { id: "a", at: [0, 0] }, { id: "b", at: [10, 0] }, { id: "c", at: [3, 4] }, { id: "d", at: [13, 4] },
        { id: "m", at: [5, 9] }, { id: "n", at: [25, 9] }, { id: "i", at: [6, 9] }, { id: "s", at: [7, 9] }, { id: "e", at: [5, 11] },
    ],
    lines: [{ id: "base", start: "a", end: "b" }, { id: "slope", start: "a", end: "c" }, { id: "top", start: "c", end: "d" }, { id: "down", start: "c", end: "a" }],
    circles: [{ id: "big", center: "m", radius: 5 }, { id: "far", center: "n", radius: 2 }, { id: "inner", center: "i", radius: 1 }],
    arcs: [{ id: "bend", center: "m", start: "s", end: "e" }, { id: "back", center: "m", start: "s", end: "e", clockwise: true }],
};

describe("what a size measures", () => {
    it.each<Dimension & { readonly is: number }>([
        { type: "distance", of: ["a", "c"], is: 5 },
        { type: "distance", of: ["c", "base"], is: 4 },
        { type: "distance", of: ["base", "c"], is: 4 },
        { type: "distance", of: ["top", "base"], is: 4 },
        { type: "distance", of: ["big", "base"], is: 4 },
        { type: "distance", of: ["base", "big"], far: ["big"], is: 14 },
        { type: "distance", of: ["b", "far"], is: Math.hypot(15, 9) - 2 },
        { type: "distance", of: ["i", "big"], is: 4 },
        { type: "distance", of: ["i", "big"], far: ["big"], is: 6 },
        { type: "distance", of: ["big", "far"], is: 13 },
        { type: "distance", of: ["big", "far"], far: ["big", "far"], is: 27 },
        { type: "distance", of: ["big", "far"], far: ["far"], is: 17 },
        { type: "distance", of: ["inner", "big"], is: 3 },
        { type: "distance", of: ["inner", "big"], far: ["inner"], is: 5 },
        { type: "distance", of: ["big", "inner"], far: ["big"], is: 7 },
        { type: "distance", of: ["big", "inner"], far: ["big", "inner"], is: 5 },
        { type: "distanceX", of: ["b", "c"], is: -7 },
        { type: "distanceY", of: ["b", "c"], is: 4 },
        { type: "length", of: ["slope"], is: 5 },
        { type: "length", of: ["bend"], is: Math.PI },
        { type: "length", of: ["back"], is: 3 * Math.PI },
        { type: "angle", of: ["base", "slope"], is: Math.atan2(4, 3) * 180 / Math.PI },
        { type: "angle", of: ["slope", "base"], is: -Math.atan2(4, 3) * 180 / Math.PI },
        { type: "angle", of: ["b", "a", "c"], is: Math.atan2(4, 3) * 180 / Math.PI },
        { type: "angle", of: ["slope"], is: Math.atan2(4, 3) * 180 / Math.PI },
        { type: "angle", of: ["down"], is: Math.atan2(4, 3) * 180 / Math.PI - 180 },
        { type: "angle", of: ["bend"], is: 90 },
        { type: "angle", of: ["back"], is: 270 },
        { type: "radius", of: ["big"], is: 5 },
        { type: "radius", of: ["bend"], is: 2 },
        { type: "diameter", of: ["big"], is: 10 },
        { type: "diameter", of: ["c", "base"], is: 8 },
        { type: "diameter", of: ["top", "base"], is: 8 },
    ])("should be $is for the $type of $of, far $far", ({ is, ...size }) => {
        // Act
        const measured = sizeIn(SKETCH, size);

        // Assert
        expect(measured).toBeCloseTo(is, 10);
    });
});

describe("constraints that do not hold", () => {
    const drawn = (constraints: Inputs.Constraints.SketchConstraint[]): Drawn => ({
        points: [{ id: "a", at: [0, 0] }, { id: "b", at: [9, 1] }, { id: "c", at: [8, 6] }],
        lines: [{ id: "base", start: "a", end: "b" }, { id: "side", start: "b", end: "c" }],
        constraints: [{ type: "fixed", of: ["a"] }, { type: "horizontal", of: ["base"] }, { type: "vertical", of: ["side"] }, { type: "length", of: ["base"], value: 12 }, { type: "length", of: ["side"], value: 5 }, ...constraints],
    });

    it("should tell what a size that only measures came to, by its id or its place", () => {
        // Act
        const found = solvedSketch(drawn([{ id: "across", type: "distance", of: ["a", "c"], holds: false }, { type: "angle", of: ["base", "side"], holds: false, value: 45 }]));

        // Assert
        expect(found).toMatchObject({ solved: true, free: 0, repeated: [], conflicts: [] });
        expect(found.measured).toStrictEqual([{ constraint: "across", value: expect.closeTo(13, 9) as number }, { constraint: "constraints[6]", value: expect.closeTo(90, 9) as number }]);
    });

    it.each<Inputs.Constraints.SketchConstraint>([
        { type: "length", of: ["side"], value: 50, holds: false },
        { type: "parallel", of: ["base", "side"], holds: false },
        { type: "coincident", of: ["a", "c"], holds: false },
        { type: "on", of: ["c", "base"], holds: false },
        { type: "fixed", of: ["b"], at: [40, 40], holds: false },
        { type: "symmetric", of: ["a", "c"], about: "base", holds: false },
        { type: "angle", of: ["a", "b", "c"], value: 10, holds: false },
    ])("should leave the sketch as it is without $type", constraint => {
        // Arrange
        const without = solvedSketch(drawn([]));

        // Act
        const found = solvedSketch(drawn([constraint]));

        // Assert
        expect(found.sketch.points).toStrictEqual(without.sketch.points);
        expect(found).toMatchObject({ solved: true, free: 0, loose: [], repeated: [], conflicts: [], missed: [], message: without.message });
    });

    it("should name a constraint by its place in the whole list when others before it do not hold", () => {
        // Act
        const found = solvedSketch(drawn([{ type: "length", of: ["side"], value: 50, holds: false }, { type: "length", of: ["side"], value: 6 }]));

        // Assert
        expect(found.solved).toBe(false);
        expect(found.conflicts).toStrictEqual([["constraints[4]", "constraints[6]"]]);
    });
});
