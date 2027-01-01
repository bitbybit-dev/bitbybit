import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;

interface Repeating {
    readonly name: string;
    readonly implied: readonly Constraint[];
    readonly asked: Constraint;
    readonly still: readonly string[];
}

const placeOf = ({ points }: Drawn, id: string): Inputs.Base.Point2 => points.find(point => point.id === id)!.at;

describe("what comes with the drawing", () => {
    it("should leave a still point where it is drawn, count it as held and never name it", () => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "origin", at: [0, 0] }, { id: "far", at: [3, 4] }],
            constraints: [{ id: "reach", type: "distance", of: ["origin", "far"], value: 10 }],
        };

        // Act
        const found = solvedSketch(sketch, { still: ["origin"] });

        // Assert
        expect(placeOf(found.sketch, "origin")).toStrictEqual([0, 0]);
        expect(placeOf(found.sketch, "far")[0]).toBeCloseTo(6, 9);
        expect(placeOf(found.sketch, "far")[1]).toBeCloseTo(8, 9);
        expect(found).toMatchObject({ solved: true, free: 1, loose: ["far"], repeated: [], conflicts: [] });
    });

    it("should name only the constraint that asks a still point to go elsewhere", () => {
        // Arrange
        const sketch: Drawn = { points: [{ id: "origin", at: [0, 0] }], constraints: [{ id: "away", type: "fixed", of: ["origin"], at: [5, 0] }] };

        // Act
        const found = solvedSketch(sketch, { still: ["origin"] });

        // Assert
        expect(found.solved).toBe(false);
        expect(found.conflicts).toStrictEqual([["away"]]);
    });

    it.each<Repeating>([
        { name: "shorter than", implied: [{ id: "level", type: "horizontal", of: ["base"] }], asked: { id: "again", type: "fixed", of: ["b"], at: [4, 0] }, still: ["a", "b"] },
        { name: "as long as", implied: [{ id: "level", type: "horizontal", of: ["base"] }], asked: { id: "again", type: "horizontal", of: ["base"] }, still: ["a"] },
    ])("should name the constraint asked for as repeated, not the one that comes with the drawing, though it is $name it", ({ implied, asked, still }) => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [4, 0] }],
            lines: [{ id: "base", start: "a", end: "b" }],
            constraints: [asked, ...implied],
        };

        // Act
        const found = solvedSketch(sketch, { still, asked: 1 });

        // Assert
        expect(found.repeated.map(({ constraint }) => constraint)).toStrictEqual(["again"]);
        expect(found.message).toContain("`again`");
    });

    it("should say nothing of a constraint that comes with the drawing and repeats another that does", () => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [4, 1] }],
            lines: [{ id: "base", start: "a", end: "b" }],
            constraints: [{ id: "wide", type: "distanceX", of: ["a", "b"], value: 6 }, { id: "level", type: "horizontal", of: ["base"] }, { id: "levelAgain", type: "horizontal", of: ["base"] }],
        };

        // Act
        const found = solvedSketch(sketch, { still: ["a"], asked: 1 });

        // Assert
        expect(found).toMatchObject({ solved: true, free: 0, repeated: [], message: "Every constraint holds and nothing is left to move." });
        expect(placeOf(found.sketch, "b")).toStrictEqual([6, 0]);
    });

    it("should name what comes with the drawing where it stands against a constraint asked for", () => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [4, 0] }],
            lines: [{ id: "base", start: "a", end: "b" }],
            constraints: [{ id: "climb", type: "distanceY", of: ["a", "b"], value: 2 }, { id: "level", type: "horizontal", of: ["base"] }],
        };

        // Act
        const found = solvedSketch(sketch, { still: ["a"], asked: 1 });

        // Assert
        expect(found.conflicts).toStrictEqual([["climb", "level"]]);
    });

    it("should still tell an arc that loses its round shape beside a still point", () => {
        // Arrange
        const sketch: Drawn = {
            points: [{ id: "center", at: [0, 0] }, { id: "from", at: [5, 0] }, { id: "to", at: [0, 5] }],
            arcs: [{ id: "bow", center: "center", start: "from", end: "to" }],
            constraints: [{ id: "near", type: "fixed", of: ["from"], at: [5, 0] }, { id: "far", type: "fixed", of: ["to"], at: [0, 8] }],
        };

        // Act
        const found = solvedSketch(sketch, { still: ["center"] });

        // Assert
        expect(found.solved).toBe(false);
        expect(found.message).toContain("`bow` losing its round shape");
    });

    describe("what is pulled", () => {
        const rectangleWith = (corners: readonly Inputs.Base.Point2[], constraints: readonly Constraint[]): Drawn => ({
            points: ["a", "b", "c", "d"].map((id, corner) => ({ id, at: corners[corner]! })),
            lines: [{ id: "ab", start: "a", end: "b" }, { id: "bc", start: "b", end: "c" }, { id: "cd", start: "c", end: "d" }, { id: "da", start: "d", end: "a" }],
            constraints: [...constraints],
        });
        const rectangle = (corner: Inputs.Base.Point2, constraints: readonly Constraint[] = []): Drawn =>
            rectangleWith([[0, 0], [40, 0], corner, [0, 20]], [{ type: "horizontal", of: ["ab"] }, { type: "vertical", of: ["bc"] }, { type: "horizontal", of: ["cd"] }, { type: "vertical", of: ["da"] }, ...constraints]);
        const expectNear = (found: Inputs.Base.Point2, wanted: Inputs.Base.Point2): void => {
            expect(found[0]).toBeCloseTo(wanted[0], 6);
            expect(found[1]).toBeCloseTo(wanted[1], 6);
        };

        it("should stay where it is pulled to while what it is tied to gives way", () => {
            // Act
            const { sketch, solved } = solvedSketch(rectangle([50, 33]), { pulled: ["c"] });

            // Assert
            expect(solved).toBe(true);
            expectNear(placeOf(sketch, "c"), [50, 33]);
            expectNear(placeOf(sketch, "b"), [50, 0]);
            expectNear(placeOf(sketch, "d"), [0, 33]);
        });

        it("should share the way between all of them when nothing is pulled", () => {
            // Act
            const { sketch } = solvedSketch(rectangle([50, 33]));

            // Assert
            expectNear(placeOf(sketch, "c"), [45, 26.5]);
        });

        it("should end as near to the pull as the constraints allow", () => {
            // Arrange
            const bar: Drawn = {
                points: [{ id: "pin", at: [0, 0] }, { id: "tip", at: [60, 80] }],
                lines: [{ id: "arm", start: "pin", end: "tip" }],
                constraints: [{ type: "fixed", of: ["pin"], at: [0, 0] }, { type: "length", of: ["arm"], value: 40 }],
            };

            // Act
            const { sketch, solved } = solvedSketch(bar, { pulled: ["tip"] });

            // Assert
            expect(solved).toBe(true);
            expectNear(placeOf(sketch, "tip"), [24, 32]);
            expectNear(placeOf(sketch, "pin"), [0, 0]);
        });

        it("should bend an arc before its other end moves", () => {
            // Arrange
            const arc: Drawn = { points: [{ id: "m", at: [0, 0] }, { id: "a", at: [10, 0] }, { id: "b", at: [2, 14] }], arcs: [{ id: "bow", center: "m", start: "a", end: "b" }] };

            // Act
            const { sketch } = solvedSketch(arc, { pulled: ["b"] });

            // Assert
            expectNear(placeOf(sketch, "b"), [2, 14]);
            expect(Math.hypot(placeOf(sketch, "a")[0] - 10, placeOf(sketch, "a")[1])).toBeLessThan(0.1);
        });

        it("should keep the radius of a pulled circle and move its middle away from what it touches", () => {
            // Arrange
            const wheel: Drawn = {
                points: [{ id: "a", at: [0, 0] }, { id: "b", at: [40, 0] }, { id: "m", at: [20, 10] }],
                lines: [{ id: "ground", start: "a", end: "b" }],
                circles: [{ id: "wheel", center: "m", radius: 14 }],
                constraints: [{ type: "fixed", of: ["a"], at: [0, 0] }, { type: "fixed", of: ["b"], at: [40, 0] }, { type: "tangent", of: ["ground", "wheel"] }],
            };

            // Act
            const { sketch } = solvedSketch(wheel, { pulled: ["wheel"] });

            // Assert
            expect(sketch.circles![0]!.radius).toBeCloseTo(14, 6);
            expectNear(placeOf(sketch, "m"), [20, 14]);
        });

        it.each([2, 5, 20, 40])("should be followed %d away in every direction, however tightly the rest is held", reach => {
            // Arrange
            const plateWith = (end: Inputs.Base.Point2, corner: Inputs.Base.Point2): Drawn => rectangleWith([[0, 0], end, corner, [0, 20]], [
                { type: "fixed", of: ["a"], at: [0, 0] }, { type: "length", of: ["ab"], value: 40 }, { type: "length", of: ["bc"], value: 20 },
            ]);
            const around = Array.from({ length: 24 }, (_, step): Inputs.Base.Point2 => [40 + reach * Math.cos(step * Math.PI / 12), reach * Math.sin(step * Math.PI / 12)]);

            // Act
            const found = around.map(to => ({ to, end: solvedSketch(plateWith(to, [40, 20]), { pulled: ["b"] }), corner: solvedSketch(plateWith([40, 0], [to[0], to[1] + 20]), { pulled: ["c"] }) }));

            // Assert
            expect(found.flatMap(({ end, corner }) => [end.solved, corner.solved])).toStrictEqual(found.flatMap(() => [true, true]));
            for (const { to: [x, y], end } of found) {
                const [endX, endY] = placeOf(end.sketch, "b");
                expect(Math.hypot(endX - x, endY - y) - Math.abs(Math.hypot(x, y) - 40)).toBeLessThan(0.01);
            }
        });

        it("should never break a constraint or count as one", () => {
            // Arrange
            const drawn = rectangle([50, 33], [{ type: "fixed", of: ["a"], at: [0, 0] }, { type: "length", of: ["ab"], value: 40 }, { type: "length", of: ["bc"], value: 20 }]);

            // Act
            const found = solvedSketch(drawn, { pulled: ["c"] });

            // Assert
            expect(found).toMatchObject({ solved: true, free: 0, loose: [], repeated: [], conflicts: [] });
            expectNear(placeOf(found.sketch, "c"), [40, 20]);
        });
    });
});
