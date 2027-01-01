import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { sizeIn } from "./measured-sizes";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;
type Point = Inputs.Base.Point2;

const at = (degrees: number, radius: number): Point => [radius * Math.cos(degrees * Math.PI / 180), radius * Math.sin(degrees * Math.PI / 180)];
const radiusOf = ({ circles = [] }: Drawn, id: string): number => circles.find(circle => circle.id === id)!.radius;

const twoRounds = ({ middles, radii, constraints }: { readonly middles: readonly [Point, Point], readonly radii: readonly [number, number], readonly constraints: readonly Constraint[] }): Drawn => ({
    points: [{ id: "m", at: middles[0] }, { id: "o", at: middles[1] }],
    circles: [{ id: "hole", center: "m", radius: radii[0] }, { id: "ring", center: "o", radius: radii[1] }],
    constraints: [{ type: "fixed", of: ["m"] }, { type: "fixed", of: ["o"] }, ...constraints],
});

const across = (value: number, far: string[]): Constraint => ({ id: "across", type: "distance", of: ["hole", "ring"], far, value });
const round = (part: string, value: number): Constraint => ({ type: "radius", of: [part], value });

describe("a distance to a far edge", () => {
    it.each([
        { far: ["hole"], asked: "hole", grown: 10, other: "ring", left: 3 },
        { far: ["ring"], asked: "ring", grown: 4, other: "hole", left: 13 },
    ])("should measure what it asked for when the circles end up the other way round, over the far side of $far", ({ far, asked, grown, other, left }) => {
        // Arrange
        const drawn = twoRounds({ middles: [[2, 0], [0, 0]], radii: [5, 8], constraints: [round(asked, grown), across(15, far)] });

        // Act
        const found = solvedSketch(drawn);

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(radiusOf(found.sketch, other)).toBeCloseTo(left, 8);
        expect(sizeIn(found.sketch, { type: "distance", of: ["hole", "ring"], far })).toBeCloseTo(15, 8);
    });

    it("should keep the wall between two circles that end up the other way round", () => {
        // Arrange
        const drawn = twoRounds({ middles: [[0, 0], [0, 0]], radii: [5, 8], constraints: [round("hole", 10), round("ring", 6), across(4, [])] });

        // Act
        const found = solvedSketch(drawn);

        // Assert
        expect(found).toMatchObject({ solved: true, conflicts: [], repeated: [{ constraint: "across" }] });
    });

    it("should go over both circles when one has its middle on the other, wherever it lies round it", () => {
        // Arrange
        const places = Array.from({ length: 24 }, (_, step) => at(15 * step, 30));
        const drawn = places.map(place => ({
            ...twoRounds({ middles: [place, [0, 0]], radii: [5, 30], constraints: [{ type: "on", of: ["m", "ring"] }, round("hole", 5), across(65, ["hole", "ring"])] }),
        }));

        // Act
        const sizes = drawn.map(sketch => sizeIn(sketch, { type: "distance", of: ["hole", "ring"], far: ["hole", "ring"] }));
        const found = drawn.map(sketch => solvedSketch(sketch));

        // Assert
        expect(sizes).toStrictEqual(places.map(() => expect.closeTo(65, 9)));
        expect(found.map(({ solved, sketch }) => ({ solved, radius: radiusOf(sketch, "ring") }))).toStrictEqual(places.map(() => ({ solved: true, radius: expect.closeTo(30, 8) })));
    });

    it.each([
        { name: "across the other", between: 9.5, overRing: 16.5, overHole: 2.5, overBoth: 22.5 },
        { name: "within the other and touching it", between: 7, overRing: 20, overHole: 6, overBoth: 14 },
        { name: "well within the other", between: 5, overRing: 18, overHole: 8, overBoth: 12 },
    ])("should tell how far it is over a circle drawn $name", ({ between, overRing, overHole, overBoth }) => {
        // Arrange
        const drawn = twoRounds({ middles: [[between, 0], [0, 0]], radii: [3, 10], constraints: [] });

        // Act
        const sizes = [["hole", "ring"], ["ring", "hole"]].map(of => [["ring"], ["hole"], ["hole", "ring"]].map(far => sizeIn(drawn, { type: "distance", of, far })));

        // Assert
        expect(sizes).toStrictEqual([[overRing, overHole, overBoth], [overRing, overHole, overBoth]]);
    });

    it("should read two circles of one size the same whichever is named first", () => {
        // Arrange
        const drawn = twoRounds({ middles: [[4, 0], [0, 0]], radii: [10, 10], constraints: [] });

        // Act
        const sizes = [["hole", "ring"], ["ring", "hole"]].map(of => sizeIn(drawn, { type: "distance", of, far: ["hole"] }));

        // Assert
        expect(sizes).toStrictEqual([4, 4]);
    });

    it("should name a size that no place gives, and say how far off it stays", () => {
        // Arrange
        const { constraints = [], ...drawn } = twoRounds({ middles: [[5, 0], [0, 0]], radii: [3, 10], constraints: [round("hole", 3), round("ring", 10), across(17, ["hole", "ring"])] });

        // Act
        const found = solvedSketch({ ...drawn, constraints: constraints.slice(1) });

        // Assert
        expect(found.solved).toBe(false);
        expect(found.conflicts.flat()).toContain("across");
        expect(found.missed.map(({ constraint }) => constraint)).toContain("across");
        expect(found.message).toContain("`across`");
    });
});
