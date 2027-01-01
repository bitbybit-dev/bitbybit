import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { measuredMiss } from "./__test__/measured";
import { drawnRandomly, jittered, quarterTurned, seenInMirror } from "./__test__/sketches";
import { solvedSketch } from "./solve-sketch";

interface SketchCase {
    readonly name: string;
    readonly sketch: Inputs.Constraints.ConstrainedSketch;
    readonly expect: {
        readonly solved: boolean;
        readonly free: number;
        readonly loose?: string[];
        readonly at?: Record<string, [number, number]>;
        readonly radii?: Record<string, number>;
        readonly repeated?: Inputs.Constraints.RepeatedConstraint[];
        readonly conflicts?: string[][];
    };
}

const CASES = JSON.parse(readFileSync(new URL("sketch-cases.golden.json", import.meta.url), "utf8")) as SketchCase[];
const caseOf = (name: string): SketchCase => CASES.find(one => one.name === name)!;
const placeOf = ({ points }: Inputs.Constraints.ConstrainedSketch, id: string): Inputs.Base.Point2 => points.find(point => point.id === id)!.at;
const worstMiss = (sketch: Inputs.Constraints.ConstrainedSketch): number => (sketch.constraints ?? []).reduce((worst, constraint) => Math.max(worst, measuredMiss(sketch, constraint)), 0);

describe("the sketches every version of the solver has to agree on", () => {
    it.each(CASES)("should solve $name", ({ sketch, expect: wanted }) => {
        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect({ solved: found.solved, free: found.free, repeated: found.repeated, conflicts: found.conflicts }).toStrictEqual({ solved: wanted.solved, free: wanted.free, repeated: wanted.repeated ?? [], conflicts: wanted.conflicts ?? [] });
        expect(worstMiss(found.sketch) < 1e-7).toBe(wanted.solved);
        expect(found.missed.length === 0).toBe(wanted.solved);
        if (wanted.loose !== undefined || wanted.free === 0) {
            expect(found.loose).toStrictEqual(wanted.loose ?? []);
        }
        for (const [id, [x, y]] of Object.entries(wanted.at ?? {})) {
            expect(placeOf(found.sketch, id)[0], `${id} along X`).toBeCloseTo(x, 8);
            expect(placeOf(found.sketch, id)[1], `${id} along Y`).toBeCloseTo(y, 8);
        }
        for (const [id, radius] of Object.entries(wanted.radii ?? {})) {
            expect(found.sketch.circles!.find(circle => circle.id === id)!.radius, id).toBeCloseTo(radius, 8);
        }
    });

    it.each(CASES)("should mirror and turn its answer with the drawing for $name", ({ sketch }) => {
        // Arrange
        const straight = solvedSketch(sketch);

        // Act
        const [mirrored, turned] = [solvedSketch(seenInMirror(sketch)), solvedSketch(quarterTurned(sketch))];

        // Assert
        for (const [seen, move] of [[mirrored, seenInMirror], [turned, quarterTurned]] as const) {
            expect(seen).toMatchObject({ solved: straight.solved, free: straight.free, loose: straight.loose, repeated: straight.repeated, conflicts: straight.conflicts });
            move(straight.sketch).points.forEach(({ id, at }) => {
                expect(placeOf(seen.sketch, id)[0], `${id} along X`).toBeCloseTo(at[0], 6);
                expect(placeOf(seen.sketch, id)[1], `${id} along Y`).toBeCloseTo(at[1], 6);
            });
        }
    });

    it.each(CASES)("should come to the same answer for $name in any order of its constraints", ({ sketch, expect: wanted }) => {
        // Act
        const [found, straight] = [solvedSketch({ ...sketch, constraints: [...sketch.constraints!].reverse() }), solvedSketch(sketch)];

        // Assert
        expect({ solved: found.solved, free: found.free, repeats: found.repeated.length }).toStrictEqual({ solved: wanted.solved, free: wanted.free, repeats: wanted.repeated?.length ?? 0 });
        for (const { id, at } of straight.sketch.points) {
            expect(placeOf(found.sketch, id)[0], `${id} along X`).toBeCloseTo(at[0], 5);
            expect(placeOf(found.sketch, id)[1], `${id} along Y`).toBeCloseTo(at[1], 5);
        }
    });

    it.each(CASES.filter(({ expect: { solved } }) => solved))("should leave its own answer for $name where it is", ({ sketch }) => {
        // Arrange
        const first = solvedSketch(sketch);

        // Act
        const second = solvedSketch(first.sketch);

        // Assert
        expect(second).toMatchObject({ solved: true, free: first.free, loose: first.loose });
        for (const { id, at } of first.sketch.points) {
            expect(Math.hypot(placeOf(second.sketch, id)[0] - at[0], placeOf(second.sketch, id)[1] - at[1]), id).toBeLessThan(1e-4);
        }
    });
});

describe("a sketch solved", () => {
    it("should leave a sketch without constraints exactly as it is", () => {
        // Arrange
        const sketch: Inputs.Constraints.ConstrainedSketch = { points: [{ id: "a", at: [0.1, 0.2] }, { id: "b", at: [7.3, -1e-7] }, { id: "c", at: [-7.1, -1e-7] }], circles: [{ id: "k", center: "a", radius: 0.3 }], arcs: [{ id: "bend", center: "a", start: "b", end: "c" }] };

        // Act
        const found = solvedSketch(sketch);

        // Assert
        expect(found.sketch).toStrictEqual(sketch);
        expect(found).toMatchObject({ solved: true, free: 6, loose: ["a", "b", "c", "k", "bend"], message: "Every constraint holds; 6 ways to move are left." });
    });

    it("should not change what it is given, and give the same answer to the bit each time", () => {
        // Arrange
        const { sketch } = caseOf("a plate with rounded corners and a hole");
        const before = structuredClone(sketch);

        // Act
        const [first, second] = [solvedSketch(sketch), solvedSketch(sketch)];

        // Assert
        expect(sketch).toStrictEqual(before);
        expect(second).toStrictEqual(first);
    });

    it("should stay as near to the drawing as the constraints allow", () => {
        // Arrange
        const sketch: Inputs.Constraints.ConstrainedSketch = { points: [{ id: "a", at: [0, 0] }, { id: "b", at: [8, 0] }], constraints: [{ type: "distance", of: ["a", "b"], value: 10 }] };

        // Act
        const { sketch: found } = solvedSketch(sketch);

        // Assert
        expect(placeOf(found, "a")[0]).toBeCloseTo(-1, 9);
        expect(placeOf(found, "b")[0]).toBeCloseTo(9, 9);
    });

    it("should share the way out among points that are joined, each counting once", () => {
        // Arrange
        const sketch: Inputs.Constraints.ConstrainedSketch = { points: [{ id: "a", at: [0, 0] }, { id: "b", at: [3, 0] }, { id: "c", at: [9, 0] }], constraints: [{ type: "coincident", of: ["a", "b"] }, { type: "coincident", of: ["b", "c"] }] };

        // Act
        const { sketch: found } = solvedSketch(sketch);

        // Assert
        expect(found.points.map(({ at }) => at[0])).toStrictEqual([4, 4, 4]);
    });

    it("should solve a small sketch far from the origin as well as one beside it", () => {
        // Arrange
        const far = 5e6;
        const { sketch } = caseOf("a triangle by its three sides");
        const moved = { ...sketch, points: sketch.points.map(({ id, at }) => ({ id, at: [at[0] + far, at[1] - far] as Inputs.Base.Point2 })) };

        // Act
        const found = solvedSketch(moved);

        // Assert
        expect(found.solved).toBe(true);
        expect(placeOf(found.sketch, "c")[0] - far).toBeCloseTo(3.8, 6);
        expect(placeOf(found.sketch, "c")[1] + far).toBeCloseTo(3.249615361854384, 6);
    });

    it.each([1e-4, 1, 1e5])("should come to the same shape at a size of %s", scale => {
        // Arrange
        const { sketch } = caseOf("a kite that mirrors across its axis");
        const scaled: Inputs.Constraints.ConstrainedSketch = {
            ...sketch,
            points: sketch.points.map(({ id, at }) => ({ id, at: [at[0] * scale, at[1] * scale] })),
            constraints: sketch.constraints!.map(constraint => ("value" in constraint && constraint.value !== undefined ? { ...constraint, value: constraint.value * scale } : constraint)),
        };

        // Act
        const found = solvedSketch(scaled);

        // Assert
        expect(found).toMatchObject({ solved: true, free: 0 });
        expect(placeOf(found.sketch, "p")[0] / scale).toBeCloseTo(-15, 7);
        expect(placeOf(found.sketch, "p")[1] / scale).toBeCloseTo(20, 7);
    });

    it("should say in words what repeats, by name or by what it says", () => {
        // Arrange
        const { sketch } = caseOf("a rectangle that is told its sides are parallel once more");
        const nameless = { ...sketch, constraints: sketch.constraints!.map(({ id, ...constraint }) => (id === "again" ? { id, ...constraint } : constraint)) as Inputs.Constraints.SketchConstraint[] };

        // Act
        const [named, unnamed] = [solvedSketch(sketch), solvedSketch(nameless)];

        // Assert
        expect(named.message).toBe("Every constraint holds and nothing is left to move. `again` only repeats what `bottom level` and `top level` already say.");
        expect(unnamed.message).toBe("Every constraint holds and nothing is left to move. `again` only repeats what `horizontal` of `ab` and `horizontal` of `cd` already say.");
        expect(unnamed.repeated).toStrictEqual([{ constraint: "again", by: ["constraints[1]", "constraints[3]"] }]);
    });

    it("should say in words what does not go together and by how much it is missed", () => {
        // Act
        const { message, missed } = solvedSketch(caseOf("a triangle whose sides do not reach").sketch);

        // Assert
        expect(message).toBe("No way was found for these to hold together: `base length`, `left` and `right`. `base length` is off by 0.1667.");
        expect(missed.map(({ constraint }) => constraint)).toStrictEqual(["base length", "left", "right"]);
    });

    it("should tell the miss of an angle in degrees", () => {
        // Arrange
        const sketch: Inputs.Constraints.ConstrainedSketch = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [10, 0] }, { id: "c", at: [0, 10] }], lines: [{ id: "x", start: "a", end: "b" }, { id: "y", start: "a", end: "c" }],
            constraints: [...["a", "b", "c"].map(id => ({ type: "fixed" as const, of: [id] })), { id: "corner", type: "angle", of: ["x", "y"], value: 80 }],
        };

        // Act
        const { sketch: found, missed, conflicts, message } = solvedSketch(sketch);

        // Assert
        const by = measuredMiss(found, sketch.constraints!.at(-1)!);
        expect(conflicts).toStrictEqual([["constraints[0]", "constraints[1]", "constraints[2]", "corner"]]);
        expect(by).toBeGreaterThan(0.5);
        expect(missed.find(({ constraint }) => constraint === "corner")!.by).toBeCloseTo(by, 9);
        expect(message).toContain("`corner`");
    });

    it("should name no more than a few in words and count the rest", () => {
        // Arrange
        const count = 9;
        const ids = Array.from({ length: count }, (_, at) => `p${at}`);
        const sketch: Inputs.Constraints.ConstrainedSketch = {
            points: ids.map((id, at) => ({ id, at: [at * 10, 0] })),
            constraints: [...ids.slice(1).map((id, at) => ({ type: "distanceX" as const, of: [ids[at]!, id], value: 10 })), { id: "whole", type: "distanceX", of: ["p0", "p8"], value: 80 }],
        };

        // Act
        const { message, repeated } = solvedSketch(sketch);

        // Assert
        expect(repeated[0]!.by).toHaveLength(8);
        expect(message).toContain("`distanceX` 10 of `p5` and `p6` and 2 more already say.");
    });
});

describe("a sketch that is drawn far off, or in a size other than its own", () => {
    const TRIANGLE: Inputs.Constraints.ConstrainedSketch = {
        points: [{ id: "a", at: [0, 0] }, { id: "b", at: [10, 1] }, { id: "c", at: [5, 8] }],
        constraints: [{ type: "distance", of: ["a", "b"], value: 10 }, { type: "distance", of: ["b", "c"], value: 9 }, { type: "distance", of: ["a", "c"], value: 8 }, { type: "horizontal", of: ["a", "b"] }],
    };

    it("should be solved as finely as one beside the place it is held at", () => {
        // Arrange
        const far = 1e9;

        // Act
        const found = solvedSketch({ ...TRIANGLE, constraints: [{ type: "fixed", of: ["a"], at: [far, far] }, ...TRIANGLE.constraints!] });

        // Assert
        expect(found).toMatchObject({ solved: true, free: 0 });
        expect(placeOf(found.sketch, "a")).toStrictEqual([far, far]);
        expect(worstMiss(found.sketch)).toBeLessThan(1e-6);
    });

    it("should be held where a point was drawn when nothing else is said, however often its answer is made finer", () => {
        // Arrange
        const points: Inputs.Constraints.ConstrainedSketch["points"] = [{ id: "a", at: [3e6, 1] }, { id: "b", at: [-3e6, 2] }];

        // Act
        const found = solvedSketch({ points, constraints: [{ type: "fixed", of: ["a"] }, { type: "distance", of: ["a", "b"], value: 2 }, { type: "horizontal", of: ["a", "b"] }] });

        // Assert
        expect(found.solved).toBe(true);
        expect(placeOf(found.sketch, "a")).toStrictEqual([3e6, 1]);
        expect(placeOf(found.sketch, "b")[0]).toBeCloseTo(3e6 - 2, 8);
        expect(found.sketch).toHaveProperty("constraints", [{ type: "fixed", of: ["a"] }, { type: "distance", of: ["a", "b"], value: 2 }, { type: "horizontal", of: ["a", "b"] }]);
    });

    it("should grow to sizes a thousand times those it was drawn in", () => {
        // Act
        const found = solvedSketch({ ...TRIANGLE, points: TRIANGLE.points.map(({ id, at: [x, y] }) => ({ id, at: [x / 1000, y / 1000] })) });

        // Assert
        expect(found).toMatchObject({ solved: true, free: 2 });
        expect(worstMiss(found.sketch)).toBeLessThan(1e-8);
    });

    it("should not have its contradictions lost beside a stray point far away", () => {
        // Arrange
        const points: Inputs.Constraints.ConstrainedSketch["points"] = [{ id: "a", at: [0, 0] }, { id: "b", at: [10, 0] }, { id: "stray", at: [1e7, 0] }];

        // Act
        const { solved, conflicts, sketch } = solvedSketch({ points, constraints: [{ id: "one", type: "distance", of: ["a", "b"], value: 10 }, { id: "other", type: "distance", of: ["b", "a"], value: 10.008 }] });

        // Assert
        expect({ solved, conflicts }).toStrictEqual({ solved: false, conflicts: [["one", "other"]] });
        expect(placeOf(sketch, "stray")).toStrictEqual([1e7, 0]);
    });
});

describe("what a sketch says when it cannot be", () => {
    const LINE = { points: [{ id: "a", at: [0, 0] }, { id: "b", at: [10, 1] }], lines: [{ id: "ab", start: "a", end: "b" }] } satisfies Inputs.Constraints.ConstrainedSketch;

    it("should name the line that would have to lose its length", () => {
        // Act
        const { solved, conflicts, message } = solvedSketch({ ...LINE, constraints: [{ type: "fixed", of: ["a"] }, { id: "level", type: "horizontal", of: ["ab"] }, { id: "upright", type: "vertical", of: ["ab"] }] });

        // Assert
        expect({ solved, conflicts }).toStrictEqual({ solved: false, conflicts: [["level", "upright"]] });
        expect(message).toMatch(/^No way was found for these to hold together without `ab` losing its length: `level` and `upright`\. `upright` is off by 0\.\d+\.$/);
    });

    it.each([
        ["the ends of a line", { ...LINE, constraints: [{ type: "coincident", of: ["a", "b"] }] }, "No way was found for `coincident` of `a` and `b` to hold without `ab` losing its length. "],
        ["a circle and its own center", { points: LINE.points, circles: [{ id: "k", center: "a", radius: 3 }], constraints: [{ id: "rim", type: "on", of: ["a", "k"] }] }, "No way was found for `rim` to hold without `k` losing its radius. "],
        ["an angle and one of its points on the other", { points: [{ id: "a", at: [9, 0] }, { id: "o", at: [0, 0] }, { id: "c", at: [4, 6] }], constraints: [{ id: "tilt", type: "angle", of: ["a", "o", "c"], value: 60 }, { id: "met", type: "coincident", of: ["o", "c"] }] }, "No way was found for `met` to hold without `o` and `c` falling on one place. "],
        ["a middle and an end of one line", { ...LINE, constraints: [{ type: "midpoint", of: ["a", "ab"] }] }, "No way was found for `midpoint` of `a` and `ab` to hold without `ab` losing its length. "],
    ] satisfies [string, Inputs.Constraints.ConstrainedSketch, string][])("should say that one constraint alone cannot hold: %s", (_, sketch, sentence) => {
        // Act
        const { conflicts, message } = solvedSketch(sketch);

        // Assert
        expect(conflicts).toHaveLength(1);
        expect(message.startsWith(sentence), message).toBe(true);
    });

    it.each([
        ["free", [], ["up", "over"]],
        ["held at one end", [{ id: "still", type: "fixed", of: ["a"] }], ["up"]],
    ] satisfies [string, Inputs.Constraints.SketchConstraint[], string[]][])("should name every constraint a corner cannot meet at once, and no other, when it is %s", (_, held, lost) => {
        // Arrange
        const points: Inputs.Constraints.SketchPoint[] = [{ id: "a", at: [0, 0] }, { id: "b", at: [0, 20] }, { id: "c", at: [30, 20] }];
        const lines = [{ id: "up", start: "a", end: "b" }, { id: "over", start: "b", end: "c" }];
        const constraints: Inputs.Constraints.SketchConstraint[] = [...held, { id: "upright", type: "vertical", of: ["up"] }, { id: "level", type: "horizontal", of: ["over"] }, { id: "along", type: "parallel", of: ["up", "over"] }];

        // Act
        const { solved, conflicts, message } = solvedSketch({ points, lines, constraints });

        // Assert
        expect({ solved, conflicts }).toStrictEqual({ solved: false, conflicts: [["upright", "level", "along"]] });
        expect(message).toContain(` without ${lost.map(line => `\`${line}\` losing its length`).join(" and ")}: `);
    });

    it("should name a circle that would have to shrink to nothing", () => {
        // Act
        const { message } = solvedSketch(caseOf("two circles too near each other to touch from outside").sketch);

        // Assert
        expect(message).toMatch(/^No way was found for these to hold together without `n` losing its radius: `held`, `moved`, `size` and `touching`\. /);
    });

    it("should give a turn that is missed in degrees between lines, and in length where it stands for one", () => {
        // Arrange
        const held = ["a", "b"].map(id => ({ type: "fixed" as const, of: [id] }));
        const lines: Inputs.Constraints.ConstrainedSketch = { points: [{ id: "a", at: [0, 0] }, { id: "b", at: [10, 0] }, { id: "c", at: [0, 5] }, { id: "d", at: [10, 6] }], lines: [{ id: "low", start: "a", end: "b" }, { id: "high", start: "c", end: "d" }] };

        // Act
        const alike = solvedSketch({ ...lines, constraints: [...held, { id: "along", type: "parallel", of: ["low", "high"] }, { id: "across", type: "perpendicular", of: ["low", "high"] }] });
        const apart = solvedSketch({ ...lines, constraints: [...held, { id: "gap", type: "distance", of: ["low", "high"], value: 5 }, { id: "lean", type: "angle", of: ["low", "high"], value: 20 }] });

        // Assert
        expect(alike.conflicts).toStrictEqual([["along", "across"]]);
        expect(alike.message).toMatch(/is off by 45 degrees\.$/);
        expect(apart.conflicts).toStrictEqual([["gap", "lean"]]);
        expect(apart.missed.map(({ constraint }) => constraint)).toStrictEqual(["gap", "lean"]);
        const { at: [startX, startY] } = apart.sketch.points[2]!;
        const { at: [endX, endY] } = apart.sketch.points[3]!;
        const lean = Math.atan2(endY - startY, endX - startX);
        expect(apart.missed[0]!.by).toBeCloseTo(lean * Math.min(10, Math.hypot(endX - startX, endY - startY)), 5);
        expect(apart.missed[1]!.by).toBeCloseTo(20 - lean * 180 / Math.PI, 5);
    });

    it("should tell what changes nothing, and what mirrors about which line", () => {
        // Arrange
        const { sketch } = caseOf("two arcs that run into each other at the end they share");
        const kite = caseOf("a kite that mirrors across its axis").sketch;

        // Act
        const idle = solvedSketch({ ...sketch, constraints: [...sketch.constraints!, { id: "idle", type: "on", of: ["q", "first"] }] });
        const mirroring = solvedSketch({ ...kite, constraints: [...kite.constraints!, { type: "symmetric", of: ["q", "p"], about: "axis" }] });

        // Assert
        expect(idle.repeated).toStrictEqual([{ constraint: "idle", by: [] }]);
        expect(idle.message).toBe("Every constraint holds and nothing is left to move. `idle` changes nothing.");
        expect(mirroring.message).toBe("Every constraint holds and nothing is left to move. `symmetric` of `q` and `p` about `axis` only repeats what `symmetric` of `p` and `q` about `axis` already says.");
    });

    it("should name what a touch relies on when it repeats something", () => {
        // Arrange
        const { sketch } = caseOf("a line that runs into an arc where their ends are joined");
        const lines = [...sketch.lines!, { id: "spoke", start: "m", end: "s" }];
        const constraints = sketch.constraints!.map(constraint => ({ ...constraint, id: constraint.type }));

        // Act
        const { repeated } = solvedSketch({ ...sketch, lines, constraints: [...constraints.filter(({ type }) => type !== "tangent"), { id: "square", type: "perpendicular", of: ["run", "spoke"] }, { id: "touch", type: "tangent", of: ["run", "bend"] }] });

        // Assert
        expect(repeated.map(({ constraint }) => constraint)).toStrictEqual(["touch"]);
        expect(repeated[0]!.by).toEqual(expect.arrayContaining(["coincident", "square"]));
    });

    it.each([
        ["joined", { type: "coincident", of: ["b", "s"] }],
        ["on the line", { type: "on", of: ["s", "ab"] }],
    ] as const)("should name what makes a touch of a line and an arc whose end is %s, though every point is held", (_, meeting) => {
        // Arrange
        const points = [{ id: "a", at: [0, 0] }, { id: "b", at: [10, 0] }, { id: "s", at: [10, 0] }, { id: "m", at: [10, 5] }, { id: "e", at: [15, 5] }] satisfies Inputs.Constraints.SketchPoint[];
        const held = ["a", "b", "m"].map(id => ({ id: `held ${id}`, type: "fixed" as const, of: [id] }));

        // Act
        const { repeated } = solvedSketch({
            points, lines: [{ id: "ab", start: "a", end: "b" }], arcs: [{ id: "bend", center: "m", start: "s", end: "e" }],
            constraints: [...held, { id: "meeting", ...meeting, of: [...meeting.of] }, { id: "across", type: "vertical", of: ["m", "s"] }, { id: "touch", type: "tangent", of: ["ab", "bend"] }],
        });

        // Assert
        expect(repeated.find(({ constraint }) => constraint === "touch")!.by).toContain("meeting");
    });

    it("should stay short however much is wrong and however long the names are", () => {
        // Arrange
        const long = "x".repeat(500);
        const count = 12;
        const points = Array.from({ length: 2 * count }, (_, at) => ({ id: `${long}${at}`, at: [10 * at, 0] as Inputs.Base.Point2 }));
        const constraints = Array.from({ length: count }, (_, at) => [9, 11].map(value => ({ type: "distance" as const, of: [points[2 * at]!.id, points[2 * at + 1]!.id], value }))).flat();

        // Act
        const { message, conflicts } = solvedSketch({ points, constraints });

        // Assert
        expect(conflicts).toHaveLength(count);
        expect(message).toContain(" And 6 conflicts more. ");
        expect(message.length).toBeLessThan(3000);
    });
});

describe("random sketches", () => {
    it.each([[6, 2], [6, 10], [12, 2], [12, 10]])("should be solved with %i points drawn up to %i off", (count, off) => {
        // Arrange
        const seeds = Array.from({ length: 40 }, (_, at) => at + 1);

        // Act
        const failed = seeds.filter(seed => {
            const found = solvedSketch(drawnRandomly(count, off, seed));
            return !found.solved || worstMiss(found.sketch) > 1e-6;
        });

        // Assert
        expect(failed).toStrictEqual([]);
    });

    it.each([[24, 10, 101], [12, 30, 71], [12, 30, 455], [24, 30, 51]])("should be solved from a second look where the first comes to rest too early: %i points drawn up to %i off, number %i", (count, off, seed) => {
        // Act
        const found = solvedSketch(drawnRandomly(count, off, seed));

        // Assert
        expect(found.solved).toBe(true);
        expect(worstMiss(found.sketch)).toBeLessThan(1e-6);
    });

    it("should count the free ways the way a hand count does, whatever the shape", () => {
        // Arrange
        const seeds = Array.from({ length: 30 }, (_, at) => at + 1);
        const chainOf = (seed: number): Inputs.Constraints.ConstrainedSketch => {
            const links = 2 + seed % 7;
            return jittered({
                points: Array.from({ length: links + 1 }, (_, at) => ({ id: `p${at}`, at: [at * 10, at % 2 * 4] })),
                constraints: Array.from({ length: links }, (_, at) => ({ type: "distance", of: [`p${at}`, `p${at + 1}`], value: 11 })),
            }, 1, seed);
        };

        // Act
        const free = seeds.map(seed => solvedSketch(chainOf(seed)).free);

        // Assert
        expect(free).toStrictEqual(seeds.map(seed => 2 * (3 + seed % 7) - (2 + seed % 7)));
    });

    it("should name a distance measured on the solved sketch as repeated exactly when it leaves nothing new to say", () => {
        // Arrange
        const seeds = Array.from({ length: 30 }, (_, at) => at + 1);

        // Act
        const wrong = seeds.filter(seed => {
            const before = solvedSketch(drawnRandomly(6, 2, seed));
            const [first, second] = [before.sketch.points[1 + seed % 5]!, before.sketch.points[(3 + seed) % 5]!];
            if (first.id === second.id) {
                return false;
            }
            const value = Math.hypot(first.at[0] - second.at[0], first.at[1] - second.at[1]);
            const after = solvedSketch({ ...before.sketch, constraints: [...before.sketch.constraints!, { id: "measured", type: "distance", of: [first.id, second.id], value }] });
            return !after.solved || after.repeated.some(({ constraint }) => constraint === "measured") !== (after.free === before.free);
        });

        // Assert
        expect(wrong).toStrictEqual([]);
    });
});
