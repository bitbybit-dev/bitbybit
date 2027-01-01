import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;
type Point = Inputs.Base.Point2;

const placeOf = ({ points }: Drawn, id: string): Point => points.find(point => point.id === id)!.at;
const across = ([x, y]: Point): Point => [-x, y];
const opposite = ([x, y]: Point): Point => [-x, -y];

const DRAWN: Drawn = {
    points: [
        { id: "low", at: [0, -20] }, { id: "high", at: [0, 20] }, { id: "middle", at: [0, 0] },
        { id: "a", at: [5, 2] }, { id: "b", at: [9, 8] }, { id: "c", at: [-5.5, 2.4] }, { id: "d", at: [-8, 8.5] },
        { id: "m", at: [12, 4] }, { id: "s", at: [15, 4] }, { id: "e", at: [12, 7] },
        { id: "n", at: [-12.4, 4.2] }, { id: "t", at: [-12.2, 7.3] }, { id: "f", at: [-15.6, 4.4] },
    ],
    lines: [{ id: "axis", start: "low", end: "high" }, { id: "right", start: "a", end: "b" }, { id: "left", start: "c", end: "d" }, { id: "leftBack", start: "d", end: "c" }],
    circles: [{ id: "one", center: "m", radius: 3 }, { id: "two", center: "n", radius: 2 }],
    arcs: [{ id: "bend", center: "m", start: "s", end: "e" }, { id: "twin", center: "n", start: "t", end: "f" }, { id: "twinBack", center: "n", start: "f", end: "t", clockwise: true }],
};
const HELD: readonly Constraint[] = ["low", "high", "middle"].map(id => ({ type: "fixed", of: [id] }));
const solved = (constraints: readonly Constraint[]): Inputs.Constraints.SketchSolution => solvedSketch({ ...DRAWN, constraints: [...HELD, ...constraints] });

describe("parts that mirror each other", () => {
    it.each([
        { name: "lines drawn the same way", of: ["right", "left"], pairs: [["a", "c"], ["b", "d"]] },
        { name: "lines drawn from opposite ends", of: ["right", "leftBack"], pairs: [["a", "c"], ["b", "d"]] },
        { name: "arcs that run the same way round", of: ["bend", "twin"], pairs: [["m", "n"], ["s", "f"], ["e", "t"]] },
        { name: "arcs that run opposite ways round", of: ["bend", "twinBack"], pairs: [["m", "n"], ["s", "f"], ["e", "t"]] },
        { name: "circles", of: ["one", "two"], pairs: [["m", "n"]] },
        { name: "a circle and an arc", of: ["one", "twin"], pairs: [["m", "n"]] },
    ])("should keep $name mirrored about a line", ({ of, pairs }) => {
        // Act
        const found = solved([{ type: "symmetric", of, about: "axis" }]);

        // Assert
        expect(found.solved, found.message).toBe(true);
        for (const [first, second] of pairs) {
            const [x, y] = across(placeOf(found.sketch, first!));
            expect(placeOf(found.sketch, second!)[0]).toBeCloseTo(x, 9);
            expect(placeOf(found.sketch, second!)[1]).toBeCloseTo(y, 9);
        }
        expect(found).toMatchObject({ repeated: [], conflicts: [] });
    });

    it("should make mirrored circles one size", () => {
        // Act
        const { sketch } = solved([{ type: "symmetric", of: ["one", "two"], about: "axis" }]);

        // Assert
        expect(sketch.circles![0]!.radius).toBeCloseTo(sketch.circles![1]!.radius, 9);
    });

    it("should keep two points opposite each other about a point", () => {
        // Act
        const found = solved([{ type: "symmetric", of: ["a", "c"], about: "middle" }]);

        // Assert
        const [x, y] = opposite(placeOf(found.sketch, "a"));
        expect(found.solved).toBe(true);
        expect(placeOf(found.sketch, "c")[0]).toBeCloseTo(x, 9);
        expect(placeOf(found.sketch, "c")[1]).toBeCloseTo(y, 9);
    });

    it("should turn an arc half round a point, its start opposite the start of the other", () => {
        // Act
        const found = solved([{ type: "symmetric", of: ["bend", "twin"], about: "middle" }]);

        // Assert
        expect(found.solved, found.message).toBe(true);
        for (const [first, second] of [["m", "n"], ["s", "t"], ["e", "f"]]) {
            const [x, y] = opposite(placeOf(found.sketch, first!));
            expect(placeOf(found.sketch, second!)[0]).toBeCloseTo(x, 9);
            expect(placeOf(found.sketch, second!)[1]).toBeCloseTo(y, 9);
        }
    });
});

describe("parts that stay where they are drawn", () => {
    it.each([
        { name: "a line", of: ["right"], points: ["a", "b"] },
        { name: "an arc", of: ["bend"], points: ["m", "s", "e"] },
        { name: "a circle", of: ["one"], points: ["m"] },
    ])("should hold all of $name with one constraint", ({ of, points }) => {
        // Act
        const found = solvedSketch({ ...DRAWN, constraints: [{ id: "held", type: "fixed", of }] });

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(points.map(id => placeOf(found.sketch, id))).toStrictEqual(points.map(id => placeOf(DRAWN, id)));
        expect(found.loose).not.toContain(of[0]);
        expect(found).toMatchObject({ repeated: [], conflicts: [] });
    });

    it("should refuse another size to a circle that is held", () => {
        // Act
        const found = solvedSketch({ ...DRAWN, constraints: [{ id: "held", type: "fixed", of: ["one"] }, { id: "larger", type: "radius", of: ["one"], value: 5 }] });

        // Assert
        expect(found.solved).toBe(false);
        expect(found.conflicts).toStrictEqual([["held", "larger"]]);
    });
});

describe("a line square to a circle", () => {
    it.each([{ of: ["right", "one"] }, { of: ["one", "right"] }, { of: ["right", "bend"] }])("should send the line through the center for $of", ({ of }) => {
        // Act
        const found = solvedSketch({ ...DRAWN, constraints: [{ type: "fixed", of: ["m"] }, { type: "fixed", of: ["a"] }, { type: "perpendicular", of }] });

        // Assert
        const [[x, y], [otherX, otherY]] = [placeOf(found.sketch, "b"), placeOf(found.sketch, "m")];
        expect(found.solved, found.message).toBe(true);
        expect((x - 5) * (otherY - 2) - (y - 2) * (otherX - 5)).toBeCloseTo(0, 8);
    });

    it("should tell in lengths, not degrees, how far it misses", () => {
        // Act
        const found = solvedSketch({ ...DRAWN, constraints: [{ type: "fixed", of: ["m"] }, { type: "fixed", of: ["right"] }, { id: "square", type: "perpendicular", of: ["right", "one"] }] });

        // Assert
        expect(found.solved).toBe(false);
        expect(found.message).not.toContain("degrees");
    });
});
