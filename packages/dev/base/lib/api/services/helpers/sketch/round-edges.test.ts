import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;
type Point = Inputs.Base.Point2;

interface Row {
    readonly name: string;
    readonly of: string[];
    readonly far?: string[];
    readonly value: number;
    readonly middle: Point;
    readonly other?: readonly [Point, number];
    readonly between: number;
}

const HOLE = 3;
const placeOf = ({ points }: Drawn, id: string): Point => points.find(point => point.id === id)!.at;
const held = (id: string): Constraint => ({ type: "fixed", of: [id] });

const drawn = ({ of, far, value, middle, other = [[40, 0], 2] }: Row): Drawn => ({
    points: [{ id: "a", at: [0, 0] }, { id: "b", at: [20, 0] }, { id: "m", at: middle }, { id: "o", at: other[0] }],
    lines: [{ id: "base", start: "a", end: "b" }],
    circles: [{ id: "hole", center: "m", radius: HOLE }, { id: "ring", center: "o", radius: other[1] }],
    constraints: [held("a"), held("b"), held("o"), { type: "radius", of: ["hole"], value: HOLE }, { type: "radius", of: ["ring"], value: other[1] }, { id: "gap", type: "distance", of, value, ...far && { far } }],
});

describe("a distance to the edge of a circle", () => {
    it.each<Row>([
        { name: "a line, to the near side", of: ["hole", "base"], value: 5, middle: [10, 9], between: 8 },
        { name: "a line named first", of: ["base", "hole"], value: 5, middle: [10, 9], between: 8 },
        { name: "a line above it", of: ["hole", "base"], value: 5, middle: [10, -9], between: -8 },
        { name: "a line, to the far side", of: ["hole", "base"], far: ["hole"], value: 12, middle: [10, 8], between: 9 },
    ])("should hold it to $name", row => {
        // Act
        const found = solvedSketch(drawn(row));

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(placeOf(found.sketch, "m")[1]).toBeCloseTo(row.between, 9);
    });

    it.each<Row>([
        { name: "a point outside", of: ["a", "hole"], value: 6, middle: [10, 0], between: 9 },
        { name: "a point outside, named last", of: ["hole", "a"], value: 6, middle: [10, 0], between: 9 },
        { name: "a point outside, to the far side", of: ["a", "hole"], far: ["hole"], value: 14, middle: [10, 0], between: 11 },
        { name: "a point inside it", of: ["a", "hole"], value: 2, middle: [1.5, 0], between: 1 },
        { name: "a point inside it, to the far side", of: ["a", "hole"], far: ["hole"], value: 5, middle: [1.5, 0], between: 2 },
    ])("should hold it to $name", row => {
        // Act
        const found = solvedSketch(drawn(row));

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(Math.hypot(...placeOf(found.sketch, "m"))).toBeCloseTo(row.between, 9);
    });

    it.each<Row>([
        { name: "between two circles", of: ["hole", "ring"], value: 7, middle: [25, 0], between: 12 },
        { name: "over both of them", of: ["hole", "ring"], far: ["hole", "ring"], value: 20, middle: [25, 0], between: 15 },
        { name: "from the far side of the first", of: ["hole", "ring"], far: ["hole"], value: 20, middle: [25, 0], between: 19 },
        { name: "from the far side of the second", of: ["hole", "ring"], far: ["ring"], value: 20, middle: [25, 0], between: 21 },
        { name: "as the wall between a hole and the round it lies in", of: ["hole", "ring"], value: 4, middle: [36, 0], other: [[40, 0], 10], between: 3 },
        { name: "as that wall, the round named first", of: ["ring", "hole"], value: 4, middle: [36, 0], other: [[40, 0], 10], between: 3 },
        { name: "from the far side of the hole to the wall next to it", of: ["hole", "ring"], far: ["hole"], value: 9, middle: [36, 0], other: [[40, 0], 10], between: 4 },
        { name: "from the hole to the opposite wall", of: ["hole", "ring"], far: ["ring"], value: 15, middle: [36, 0], other: [[40, 0], 10], between: 2 },
        { name: "past the hole to the opposite wall", of: ["hole", "ring"], far: ["hole", "ring"], value: 9, middle: [36, 0], other: [[40, 0], 10], between: 2 },
        { name: "from circles drawn across each other, nearly apart", of: ["hole", "ring"], value: 1, middle: [36, 0], between: 6 },
        { name: "from circles drawn across each other, nearly one inside the other", of: ["hole", "ring"], value: 1, middle: [31, 0], other: [[40, 0], 10], between: 6 },
    ])("should hold it $name", row => {
        // Act
        const found = solvedSketch(drawn(row));

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(40 - placeOf(found.sketch, "m")[0]).toBeCloseTo(row.between, 9);
        expect(placeOf(found.sketch, "m")[1]).toBeCloseTo(0, 9);
    });

    it("should give a pipe its wall when both its circles share a center", () => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "m", at: [2, 1] }],
            circles: [{ id: "bore", center: "m", radius: 6 }, { id: "outside", center: "m", radius: 7 }],
            constraints: [{ type: "diameter", of: ["outside"], value: 20 }, { id: "wall", type: "distance", of: ["bore", "outside"], value: 2.5 }],
        };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(found.sketch.circles!.map(({ radius }) => radius)).toStrictEqual([expect.closeTo(7.5, 9), expect.closeTo(10, 9)]);
        expect(found).toMatchObject({ free: 2, repeated: [], conflicts: [] });
    });

    it("should go by the circle an arc is part of", () => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [20, 0] }, { id: "m", at: [10, 8] }, { id: "s", at: [14, 8] }, { id: "e", at: [6, 8] }],
            lines: [{ id: "base", start: "a", end: "b" }],
            arcs: [{ id: "top", center: "m", start: "s", end: "e" }],
            constraints: [held("a"), held("b"), { type: "radius", of: ["top"], value: 5 }, { type: "distance", of: ["base", "top"], value: 15, far: ["top"] }],
        };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(placeOf(found.sketch, "m")[1]).toBeCloseTo(10, 9);
    });

    it("should say that a wall as thick as the whole round leaves no room for the hole", () => {
        // Act
        const found = solvedSketch(drawn({ name: "", of: ["hole", "ring"], value: 8, middle: [36, 0], other: [[40, 0], 10], between: 0 }));

        // Assert
        expect(found.solved).toBe(false);
        expect(found.conflicts.flat()).toContain("gap");
    });
});
