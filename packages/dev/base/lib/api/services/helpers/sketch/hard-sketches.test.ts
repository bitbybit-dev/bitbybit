import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { measuredMiss } from "./__test__/measured";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;

const pointsAt = (places: Readonly<Record<string, Inputs.Base.Point2>>): Drawn["points"] => Object.entries(places).map(([id, at]) => ({ id, at }));
const placeOf = ({ points }: Drawn, id: string): Inputs.Base.Point2 => points.find(point => point.id === id)!.at;
const worstMiss = (sketch: Drawn): number => (sketch.constraints ?? []).reduce((worst, constraint) => Math.max(worst, measuredMiss(sketch, constraint)), 0);
const enlarged = (sketch: Drawn, scale: number): Drawn => ({
    ...sketch,
    points: sketch.points.map(({ id, at: [x, y] }) => ({ id, at: [x * scale, y * scale] })),
    ...sketch.constraints && { constraints: sketch.constraints.map(constraint => ("value" in constraint && constraint.value !== undefined && constraint.type !== "angle" ? { ...constraint, value: constraint.value * scale } : constraint)) },
});

const CORNER: Drawn = {
    points: pointsAt({ a: [250, 150], b: [70, 370], c: [360, 170] }),
    lines: [{ id: "l", start: "c", end: "a" }, { id: "n", start: "b", end: "a" }],
    constraints: [{ id: "corner", type: "angle", of: ["n", "l"], value: -115 }, { id: "across", type: "distance", of: ["c", "b"], value: 3.5 }],
};
const HALVED: Drawn = {
    points: pointsAt({ a: [0, 0], m: [5, 0.2], b: [10, 0] }),
    lines: [{ id: "whole", start: "a", end: "b" }, { id: "half", start: "a", end: "m" }],
};
const UNREACHED: Drawn = {
    points: pointsAt({ a: [0, 0], b: [10, 1], c: [5, 8] }),
    constraints: [{ id: "ab", type: "distance", of: ["a", "b"], value: 10 }, { id: "bc", type: "distance", of: ["b", "c"], value: 3 }, { id: "ca", type: "distance", of: ["a", "c"], value: 4 }],
};

describe("sketches that are hard to solve", () => {
    it("should stay beside the drawing when more is said than there are places to find", () => {
        // Arrange
        const sketch: Drawn = {
            points: pointsAt({ o: [4.02, 4], a: [1.98, 2], b: [2.76, 2.37], c: [3.03, 1.98] }),
            lines: [{ id: "ab", start: "a", end: "b" }, { id: "ca", start: "c", end: "a" }, { id: "cb", start: "c", end: "b" }],
            constraints: [
                { type: "length", of: ["ca"], value: 1 }, { type: "length", of: ["cb"], value: 0.410797630539 }, { type: "distance", of: ["a", "b"], value: 0.860176406195 },
                { type: "angle", of: ["cb", "ca"], value: 58.5352530196 }, { type: "angle", of: ["ab", "ca"], value: 155.961401819633 },
                { type: "distanceX", of: ["c", "a"], value: -1 }, { type: "length", of: ["ab"], value: 0.860176406195 }, { type: "distanceX", of: ["a", "o"], value: 2 },
            ],
        };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found).toMatchObject({ solved: true, free: 3 });
        for (const { id, at } of sketch.points) {
            expect(Math.hypot(placeOf(found.sketch, id)[0] - at[0], placeOf(found.sketch, id)[1] - at[1]), id).toBeLessThan(0.05);
        }
    });

    it("should be solved when they are drawn a hundred times too large", () => {
        // Act
        const found = solvedSketch(CORNER);

        // Assert
        expect(found).toMatchObject({ solved: true, free: 4, missed: [] });
        expect(worstMiss(found.sketch)).toBeLessThan(1e-6);
    });

    it("should keep every circle a radius above 0, as it was drawn, however small the turns on the way make it", () => {
        // Arrange
        const sketch: Drawn = {
            points: pointsAt({ middle: [20, 48], from: [-24, 28], to: [41, 21], apart: [31, 23] }),
            circles: [{ id: "small", center: "apart", radius: 2 }, { id: "large", center: "to", radius: 7 }],
            arcs: [{ id: "bend", center: "middle", start: "from", end: "to" }],
            constraints: [{ type: "distance", of: ["small", "large"], value: 35 }, { type: "angle", of: ["bend"], value: 89 }],
        };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found.solved).toBe(true);
        expect(found.sketch.circles!.every(({ radius }) => radius > 1e-5)).toBe(true);
        expect(worstMiss(found.sketch)).toBeLessThan(1e-6);
    });

    it("should be solved about the place a point is held at when they are drawn a hundred times too large", () => {
        // Act
        const found = solvedSketch({ ...CORNER, constraints: [{ type: "fixed", of: ["a"], at: [-20, 30] }, ...CORNER.constraints!] });

        // Assert
        expect(found).toMatchObject({ solved: true, free: 2, missed: [] });
        expect(placeOf(found.sketch, "a")).toStrictEqual([-20, 30]);
        expect(worstMiss(found.sketch)).toBeLessThan(1e-6);
    });

    it.each([1e90, -1e90, 3e12 + 40])("should take an angle of %s degrees for what is left of it after its full turns", value => {
        // Arrange
        const angled = (degrees: number): Drawn => ({ points: pointsAt({ a: [0, 0], b: [1, 0], c: [2, 1] }), lines: [{ id: "l", start: "a", end: "b" }, { id: "n", start: "a", end: "c" }], constraints: [{ type: "angle", of: ["l", "n"], value: degrees }] });

        // Act
        const [far, plain] = [solvedSketch(angled(value)), solvedSketch(angled(value % 360))];

        // Assert
        expect(far).toMatchObject({ solved: true, free: 5 });
        expect(far.sketch.points).toStrictEqual(plain.sketch.points);
    });
});

describe("what a sketch leaves free", () => {
    it("should count what no constraint sees when the sketch cannot be solved, though a curve would feel it", () => {
        // Arrange
        const sketch: Drawn = {
            points: pointsAt({ c: [0, 0], s: [3, 0], e: [0, 3] }), arcs: [{ id: "k", center: "c", start: "s", end: "e" }],
            constraints: [{ id: "across", type: "distanceX", of: ["c", "s"], value: 3.4 }, { id: "size", type: "radius", of: ["k"], value: 3.2 }],
        };

        // Act
        const { solved, free, conflicts, loose } = solvedSketch(sketch);

        // Assert
        expect({ solved, free, conflicts, loose }).toStrictEqual({ solved: false, free: 3, conflicts: [["across", "size"]], loose: ["c", "s", "e", "k"] });
    });

    it("should tell a circle as loose when only its size is, and an arc when only its center is", () => {
        // Arrange
        const circle: Drawn = { points: pointsAt({ m: [0, 0] }), circles: [{ id: "k", center: "m", radius: 1 }], constraints: [{ type: "fixed", of: ["m"] }] };
        const arc: Drawn = { points: pointsAt({ m: [0, 0], s: [3, 0], e: [0, 3] }), arcs: [{ id: "k", center: "m", start: "s", end: "e" }], constraints: [{ type: "fixed", of: ["s"] }, { type: "fixed", of: ["e"] }] };

        // Act
        const found = [circle, arc].map(sketch => solvedSketch(sketch));

        // Assert
        expect(found.map(({ free, loose }) => ({ free, loose }))).toStrictEqual([{ free: 1, loose: ["k"] }, { free: 1, loose: ["m", "k"] }]);
    });
});

describe("what a sketch repeats", () => {
    it("should be the constraint that says less, whichever of the two is written first", () => {
        // Arrange
        const straight: Inputs.Constraints.SketchConstraint = { id: "straight", type: "collinear", of: ["half", "whole"] };
        const middle: Inputs.Constraints.SketchConstraint = { id: "middle", type: "midpoint", of: ["m", "whole"] };

        // Act
        const found = [[straight, middle], [middle, straight]].map(constraints => solvedSketch({ ...HALVED, constraints }));

        // Assert
        for (const { solved, free, repeated } of found) {
            expect({ solved, free, repeated }).toStrictEqual({ solved: true, free: 4, repeated: [{ constraint: "straight", by: ["middle"] }] });
        }
    });

    it("should name only what says it already, not what has no part in it", () => {
        // Arrange
        const sketch: Drawn = {
            points: pointsAt({ m: [3, 2], s: [1, 1] }), lines: [{ id: "spoke", start: "m", end: "s" }], arcs: [{ id: "k", center: "m", start: "s", end: "s" }],
            constraints: [{ id: "held", type: "fixed", of: ["s"] }, { id: "size", type: "radius", of: ["k"], value: 0.5 }, { id: "length", type: "length", of: ["spoke"], value: 0.5 }],
        };

        // Act
        const { solved, repeated } = solvedSketch(sketch);

        // Assert
        expect({ solved, repeated }).toStrictEqual({ solved: true, repeated: [{ constraint: "length", by: ["size"] }] });
    });
});

describe("what a sketch reports as missed", () => {
    it("should be the round shape an arc loses, not the constraints that hold", () => {
        // Arrange
        const sketch: Drawn = {
            points: pointsAt({ m: [0.001, 0.002], s: [0.002, 0.002], e: [0, 0.001] }), lines: [{ id: "low", start: "m", end: "e" }, { id: "high", start: "s", end: "e" }],
            arcs: [{ id: "bend", center: "m", start: "s", end: "e" }],
            constraints: [{ id: "back", type: "angle", of: ["low", "high"], value: 180 }],
        };

        // Act
        const { solved, missed, conflicts, message, sketch: found } = solvedSketch(sketch);

        // Assert
        const [center, start, end] = ["m", "s", "e"].map(id => placeOf(found, id)) as [Inputs.Base.Point2, Inputs.Base.Point2, Inputs.Base.Point2];
        const uneven = Math.abs(Math.hypot(start[0] - center[0], start[1] - center[1]) - Math.hypot(end[0] - center[0], end[1] - center[1]));
        expect({ solved, missed, conflicts }).toStrictEqual({ solved: false, missed: [], conflicts: [["back"]] });
        expect(uneven).toBeGreaterThan(1e-5);
        expect(message).toMatch(/^No way was found for `back` to hold without .*`bend` losing its round shape\. One end of `bend` is 0\.\d+ farther from its center than the other\.$/);
        expect(Number(/is (0\.\d+) farther/.exec(message)![1])).toBeCloseTo(uneven, 6);
    });

    it("should be how far a point is off, not how far it is off along X or along Y", () => {
        // Arrange
        const constraints: Inputs.Constraints.SketchConstraint[] = [{ id: "held", type: "fixed", of: ["a"] }, { id: "on", type: "coincident", of: ["a", "b"] }, { id: "apart", type: "distance", of: ["a", "b"], value: 1 }];

        // Act
        const { missed, sketch } = solvedSketch({ points: pointsAt({ a: [0, 0], b: [0.6, 0.8] }), constraints });

        // Assert
        const [x, y] = placeOf(sketch, "b");
        expect(missed.map(({ constraint }) => constraint)).toStrictEqual(["on", "apart"]);
        expect(missed[0]!.by).toBeCloseTo(Math.hypot(x, y), 9);
        expect(missed[0]!.by).toBeCloseTo(0.5, 9);
    });

    it("should be how far a held line is off where it is off most, not both its ends added up", () => {
        // Arrange
        const points = pointsAt({ a: [0, 0], b: [10, 0], p: [5, 1] });
        const lines = [{ id: "ab", start: "a", end: "b" }];
        const others: Inputs.Constraints.SketchConstraint[] = [{ id: "stays", type: "fixed", of: ["p"] }, { type: "on", of: ["p", "ab"] }];

        // Act
        const { missed, sketch } = solvedSketch({ points, lines, constraints: [{ id: "held", type: "fixed", of: ["ab"] }, ...others] });

        // Assert
        const moves = ["a", "b"].map(id => Math.hypot(...placeOf(sketch, id).map((value, way) => value - points.find(point => point.id === id)!.at[way]!)));
        expect(moves[0]).toBeGreaterThan(0.1);
        expect(missed.find(({ constraint }) => constraint === "held")!.by).toBeCloseTo(Math.max(...moves), 9);
    });

    it.each([1e-6, 1.37, 1e6])("should be the same at a size of %s", scale => {
        // Arrange
        const plain = solvedSketch(UNREACHED);

        // Act
        const found = solvedSketch(enlarged(UNREACHED, scale));

        // Assert
        expect({ solved: found.solved, free: found.free, loose: found.loose, conflicts: found.conflicts }).toStrictEqual({ solved: false, free: 3, loose: ["a", "b", "c"], conflicts: [["ab", "bc", "ca"]] });
        found.missed.forEach(({ constraint, by }, at) => {
            expect(constraint).toBe(plain.missed[at]!.constraint);
            expect(by / scale, constraint).toBeCloseTo(plain.missed[at]!.by, 7);
        });
        found.sketch.points.forEach(({ id, at }) => at.forEach((place, axis) => expect(place / scale, id).toBeCloseTo(placeOf(plain.sketch, id)[axis]!, 7)));
    });

    it("should leave out a constraint that holds though another at the same line cannot", () => {
        // Arrange
        const sketch: Drawn = {
            points: pointsAt({ a: [0, 0], b: [1, 3] }), lines: [{ id: "ab", start: "a", end: "b" }],
            constraints: [{ id: "upright", type: "vertical", of: ["ab"] }, { id: "mirror", type: "symmetric", of: ["a", "b"], about: "ab" }],
        };

        // Act
        const { conflicts, missed } = solvedSketch(sketch);

        // Assert
        expect(conflicts).toStrictEqual([["mirror"]]);
        expect(missed.map(({ constraint }) => constraint)).toStrictEqual(["mirror"]);
    });

    it("should name every part that would lose its size, though one of them does so only when the other is kept", () => {
        // Arrange
        const sketch: Drawn = {
            points: pointsAt({ m: [1, 3], b: [2, 3] }), lines: [{ id: "ab", start: "b", end: "m" }], circles: [{ id: "k", center: "m", radius: 3 }],
            constraints: [{ id: "touch", type: "tangent", of: ["ab", "k"] }, { id: "upright", type: "vertical", of: ["ab"] }],
        };

        // Act
        const { conflicts, message } = solvedSketch(sketch);

        // Assert
        expect(conflicts).toStrictEqual([["touch", "upright"]]);
        expect(message).toContain("without `ab` losing its length and `k` losing its radius: `touch` and `upright`.");
    });

    it("should tell constraints that say the same apart by their place in the list", () => {
        // Arrange
        const same: Inputs.Constraints.SketchConstraint = { type: "distance", of: ["a", "b"], value: 2 };

        // Act
        const { message } = solvedSketch({ points: pointsAt({ a: [0, 0], b: [2, 0] }), constraints: [same, { ...same }] });

        // Assert
        expect(message).toBe("Every constraint holds; 3 ways to move are left. `distance` 2 of `a` and `b` (`constraints[1]`) only repeats what `distance` 2 of `a` and `b` (`constraints[0]`) already says.");
    });
});
