import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;
type Point = Inputs.Base.Point2;

const FULL_TURN = 360;
const at = (degrees: number, radius: number): Point => [radius * Math.cos(degrees * Math.PI / 180), radius * Math.sin(degrees * Math.PI / 180)];
const placeOf = ({ points }: Drawn, id: string): Point => points.find(point => point.id === id)!.at;
const headingOf = (from: Point, to: Point): number => Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI;

const bend = (sweep: number, constraints: readonly Constraint[], clockwise = false): Drawn => ({
    points: [{ id: "m", at: [0, 0] }, { id: "s", at: at(0, 10) }, { id: "e", at: at(clockwise ? -sweep : sweep, 10) }],
    arcs: [{ id: "bend", center: "m", start: "s", end: "e", clockwise }],
    constraints: [{ type: "fixed", of: ["m"] }, { type: "fixed", of: ["s"] }, ...constraints],
});

const sweepOf = (sketch: Drawn, clockwise = false): number => {
    const [center, start, end] = ["m", "s", "e"].map(id => placeOf(sketch, id)) as [Point, Point, Point];
    const turn = (headingOf(center, end) - headingOf(center, start)) * (clockwise ? -1 : 1);
    return (turn % FULL_TURN + FULL_TURN) % FULL_TURN;
};

describe("a size of one part of a sketch", () => {
    it.each([
        { drawnAs: 60, asked: 75, clockwise: false },
        { drawnAs: 60, asked: 75, clockwise: true },
        { drawnAs: 200, asked: 250, clockwise: false },
        { drawnAs: 300, asked: 350, clockwise: true },
        { drawnAs: 170, asked: 190, clockwise: false },
        { drawnAs: 30, asked: 5, clockwise: false },
        { drawnAs: 15, asked: 230, clockwise: false },
        { drawnAs: 10, asked: 355, clockwise: true },
        { drawnAs: 350, asked: 20, clockwise: false },
    ])("should open an arc drawn $drawnAs degrees wide to $asked, clockwise $clockwise", ({ drawnAs, asked, clockwise }) => {
        // Act
        const found = solvedSketch(bend(drawnAs, [{ type: "angle", of: ["bend"], value: asked }], clockwise));

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(sweepOf(found.sketch, clockwise)).toBeCloseTo(asked, 8);
        expect(found.free).toBe(0);
    });

    it.each([
        { drawnAs: 60, asked: 12, clockwise: false },
        { drawnAs: 60, asked: 12, clockwise: true },
        { drawnAs: 170, asked: 40, clockwise: false },
        { drawnAs: 300, asked: 60, clockwise: false },
        { drawnAs: 330, asked: 62, clockwise: true },
        { drawnAs: 40, asked: 0.5, clockwise: false },
        { drawnAs: 90, asked: 52, clockwise: false },
        { drawnAs: 10, asked: 60, clockwise: true },
        { drawnAs: 350, asked: 3, clockwise: false },
    ])("should make an arc drawn $drawnAs degrees wide $asked long along its bend, clockwise $clockwise", ({ drawnAs, asked, clockwise }) => {
        // Act
        const found = solvedSketch(bend(drawnAs, [{ type: "length", of: ["bend"], value: asked }], clockwise));

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(sweepOf(found.sketch, clockwise) * Math.PI / 180 * 10).toBeCloseTo(asked, 8);
        expect(found.free).toBe(0);
    });

    it("should find the radius from how long and how wide an arc is", () => {
        // Arrange
        const sketch = bend(80, [{ type: "length", of: ["bend"], value: 30 }, { type: "angle", of: ["bend"], value: 90 }]);

        // Act
        const found = solvedSketch({ ...sketch, constraints: sketch.constraints!.slice(0, 1).concat(sketch.constraints!.slice(2)) });

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(Math.hypot(...placeOf(found.sketch, "s"))).toBeCloseTo(60 / Math.PI, 8);
    });

    it.each([200, 215, 250, 300, 340])("should find the radius of an arc drawn narrow that is 50 long and %d degrees wide", asked => {
        // Arrange
        const { constraints = [], ...drawn } = bend(30, [{ type: "length", of: ["bend"], value: 50 }, { type: "angle", of: ["bend"], value: asked }]);

        // Act
        const found = solvedSketch({ ...drawn, constraints: [constraints[0]!, ...constraints.slice(2)] });

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(sweepOf(found.sketch)).toBeCloseTo(asked, 7);
        expect(Math.hypot(...placeOf(found.sketch, "s"))).toBeCloseTo(50 / (asked * Math.PI / 180), 7);
    });

    it.each([200, 210, 270, 330])("should bend an arc between two points that stay as far as %d degrees", asked => {
        // Arrange
        const { constraints: _none, ...drawn } = bend(20, []);
        const chord = Math.hypot(...drawn.points[2]!.at.map((value, way) => value - drawn.points[1]!.at[way]!));
        const half = asked * Math.PI / 360;
        const length = chord * half / Math.sin(half);

        // Act
        const found = solvedSketch({ ...drawn, constraints: [{ type: "fixed", of: ["s"] }, { type: "fixed", of: ["e"] }, { type: "length", of: ["bend"], value: length }] });

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(sweepOf(found.sketch)).toBeCloseTo(asked, 6);
    });

    it.each([200, 300])("should keep the outline an arc closes on its own side when it opens to %d degrees", asked => {
        // Arrange
        const { constraints: _none, ...drawn } = bend(15, []);
        const sketch: Drawn = { ...drawn, lines: [{ id: "base", start: "s", end: "e" }], constraints: [{ type: "fixed", of: ["s"] }, { type: "vertical", of: ["base"] }, { type: "length", of: ["base"], value: 2 }, { type: "angle", of: ["bend"], value: asked }] };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(placeOf(found.sketch, "e")[1]).toBeCloseTo(2, 8);
    });

    it("should not let an arc go round more than once to be long enough", () => {
        // Act
        const found = solvedSketch(bend(300, [{ id: "long", type: "length", of: ["bend"], value: 80 }]));

        // Assert
        expect(found.solved).toBe(false);
        expect(found.conflicts.flat()).toContain("long");
    });

    it.each([
        { name: "up from X", end: [9, 2], value: 30 },
        { name: "down from X", end: [9, 2], value: -30 },
        { name: "back along X", end: [-8, 3], value: 180 },
        { name: "past half a turn, read as below X", end: [-5, -6], value: 230 },
        { name: "turned by far", end: [9, -1], value: 135 },
    ] as const)("should turn a line $name", ({ end, value }) => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [end[0], end[1]] }],
            lines: [{ id: "slope", start: "a", end: "b" }],
            constraints: [{ type: "fixed", of: ["a"] }, { type: "angle", of: ["slope"], value }],
        };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found.solved, found.message).toBe(true);
        const off = headingOf([0, 0], placeOf(found.sketch, "b")) - value;
        expect(off - FULL_TURN * Math.round(off / FULL_TURN)).toBeCloseTo(0, 8);
        expect(found.free).toBe(1);
    });

    it("should tell a slope that a level line says already", () => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [9, 1] }],
            lines: [{ id: "base", start: "a", end: "b" }],
            constraints: [{ id: "level", type: "horizontal", of: ["base"] }, { id: "slope", type: "angle", of: ["base"], value: 0 }],
        };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found).toMatchObject({ solved: true, repeated: [{ constraint: "slope", by: ["level"] }] });
    });

    it.each([
        { name: "a corner", of: ["c", "axis"] },
        { name: "a corner, the axis named first", of: ["axis", "c"] },
        { name: "a side", of: ["side", "axis"] },
    ])("should give a turned part its diameter at $name", ({ of }) => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [20, 0] }, { id: "c", at: [2, 9] }, { id: "d", at: [12, 9.5] }],
            lines: [{ id: "axis", start: "a", end: "b" }, { id: "side", start: "c", end: "d" }],
            constraints: [{ type: "fixed", of: ["a"] }, { type: "fixed", of: ["b"] }, { type: "diameter", of, value: 24 }],
        };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(placeOf(found.sketch, "c")[1]).toBeCloseTo(12, 9);
    });
});
