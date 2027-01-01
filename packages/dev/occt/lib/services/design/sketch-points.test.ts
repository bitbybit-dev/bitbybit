import { describe, expect, it } from "vitest";
import { occtDtoRegistry } from "../../api/dto-registry";
import type * as Models from "../../api/models";
import type { Constraint, Sketch } from "./__test__/drawn-pens";
import { sketchOf, valuesOf } from "./__test__/drawn-pens";
import { documentIssues } from "./document-check";
import { holdsWhereDrawn, solvedSketchFeature } from "./solved-sketch";

type Issue = [path: string, message: string];
type Points = NonNullable<Sketch["points"]>;

const IDS = "a point's id is distinct among the points and commands of its sketch, starts with a letter or _ and holds letters, digits, _ and -";
const POINTS = "points is a list of { id, at }, places of their own in the sketch";
const NOWHERE = "/features/0";

const onlyPoints = (points: Points, constraints: Constraint[] = []): Sketch => ({ id: "places", type: "sketch", on: { plane: "XY" }, points, constraints });

const placesOf = ({ points = [] }: Sketch): Record<string, unknown> => Object.fromEntries(points.map(({ id, at }) => [id, at]));

const issuesOf = (sketch: Record<string, unknown>, ...more: Record<string, unknown>[]): Issue[] =>
    documentIssues({ schemaVersion: 1, parameters: { width: 40 }, features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, ...sketch }, ...more] }, occtDtoRegistry).map(({ path, message }) => [path, message]);

describe("the points of a sketch in the design document check", () => {
    it("should accept points beside an outline and points alone, and constraints that name them", () => {
        // Act
        const beside = issuesOf({
            pen: [{ type: "circle", id: "rim", centre: [0, 0], radius: 9 }], guides: [{ pen: [{ type: "line", id: "ray", to: [9, 9] }] }], points: [{ id: "left", at: [-10, "width / 8"] }, { id: "right", at: [10, 5] }],
            constraints: [{ type: "distance", of: ["left", "right"], value: "width / 2" }, { type: "on", of: ["left", "rim"] }, { type: "symmetric", of: ["left", "right"], about: "yAxis" }, { type: "coincident", of: ["right", "ray.end"] }, { type: "fixed", of: ["left"] }],
        });
        const alone = issuesOf({ points: [{ id: "middle", at: [0, 0] }] });

        // Assert
        expect(beside).toStrictEqual([]);
        expect(alone).toStrictEqual([]);
    });

    it.each<[string, Record<string, unknown>, string, string]>([
        ["points that are no list", { points: {} }, "/points", POINTS],
        ["no point at all", { points: [] }, "/points", POINTS],
        ["a point without an id", { points: [{ at: [0, 0] }] }, "/points/0/id", IDS],
        ["a point named as another one", { points: [{ id: "a", at: [0, 0] }, { id: "a", at: [1, 0] }] }, "/points/1/id", IDS],
        ["a point named as a command", { pen: [{ type: "line", id: "a", to: [4, 0] }], points: [{ id: "a", at: [0, 0] }] }, "/points/0/id", IDS],
        ["a point named as a helper line", { guides: [{ pen: [{ type: "line", id: "a", to: [4, 0] }] }], points: [{ id: "a", at: [0, 0] }] }, "/points/0/id", IDS],
        ["a point named as a gear", { pen: [{ type: "gear", id: "a", centre: [0, 0], teeth: 12, module: 1 }], points: [{ id: "a", at: [0, 0] }] }, "/points/0/id", IDS],
        ["a point named as the origin", { points: [{ id: "origin", at: [0, 0] }] }, "/points/0/id", "\"origin\" is the sketch's own origin in its constraints: give the point another id"],
        ["a point named as an axis", { points: [{ id: "xAxis", at: [0, 0] }] }, "/points/0/id", "\"xAxis\" is the sketch's own axis in its constraints: give the point another id"],
        ["a point without its place", { points: [{ id: "a" }] }, "/points/0/at", "a point of a sketch is two numbers or expressions, X and Y"],
        ["a point in space", { points: [{ id: "a", at: [0, 0, 0] }] }, "/points/0/at", "a point of a sketch is two numbers or expressions, X and Y"],
        ["a place no parameter gives", { points: [{ id: "a", at: ["height", 0] }] }, "/points/0/at/0", "\"height\" is not a parameter of this document"],
        ["a word of its own", { points: [{ id: "a", at: [0, 0], size: 2 }] }, "/points/0/size", "\"size\" is not a property here: use id, at"],
        ["a constraint about an end of a point", { points: [{ id: "a", at: [0, 0] }], constraints: [{ type: "fixed", of: ["a.start"] }] }, "/constraints/0/of/0", "\"a.start\" is not a part of this sketch: a part is named by its command's id, an end as \"<id>.start\" or \"<id>.end\", the middle of a circle, an arc or a gear as \"<id>.centre\", a point by its own id, or it is the sketch's origin, xAxis or yAxis"],
        ["a length of a point", { points: [{ id: "a", at: [0, 0] }], constraints: [{ type: "length", of: ["a"], value: 3 }] }, "/constraints/0/of", "does not suit `length`, which takes a line, or an arc"],
    ])("should refuse %s", (_what, sketch, path, message) => {
        // Act
        const [issue] = issuesOf(sketch);

        // Assert
        expect(issue).toStrictEqual([`/features/0${path}`, message]);
    });

    it("should not take a point for an edge a swept face could come from", () => {
        // Act
        const issues = issuesOf(
            { pen: [{ type: "circle", id: "rim", centre: [0, 0], radius: 9 }], points: [{ id: "middle", at: [0, 0] }] },
            { id: "disc", type: "extrude", profile: "outline", distance: 4 },
            { id: "open", type: "shell", body: "disc", thickness: 1, open: { of: "disc", role: "side", from: "outline.middle", count: 1 } },
        );

        // Assert
        expect(issues.map(([path]) => path)).toStrictEqual(["/features/2/open/from"]);
    });
});

describe("the points of a sketch moved by its constraints", () => {
    it("should put points where the constraints want them, with nothing else in the sketch", () => {
        // Arrange
        const sketch = onlyPoints([{ id: "left", at: [-9, 1] }, { id: "right", at: [12, -2] }], [
            { type: "symmetric", of: ["left", "right"], about: "origin" }, { type: "horizontal", of: ["left", "right"] }, { type: "distance", of: ["left", "right"], value: "width" },
        ]);

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf({ width: 30 }));

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0, loose: [] });
        expect(placesOf(feature)).toStrictEqual({ left: [-15, 0], right: [15, 0] });
        expect(Object.keys(feature)).toStrictEqual(Object.keys(sketch));
    });

    it("should tie points to the outline, keep an expression as it is written and name what can still move", () => {
        // Arrange
        const sketch = sketchOf([{ type: "line", id: "base", to: [40, 0] }, { type: "line", id: "slope", to: [0, 30] }, { type: "close", id: "left" }], [
            { type: "fixed", of: ["base"] }, { type: "fixed", of: ["slope"] }, { type: "midpoint", of: ["half", "slope"] }, { type: "on", of: ["foot", "base"] },
        ], { points: [{ id: "half", at: [18, 18] }, { id: "foot", at: ["width / 4", 2] }, { id: "free", at: [5, 5] }] });

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf({ width: 40 }));

        // Assert
        expect(placesOf(feature)).toStrictEqual({ half: [20, 15], foot: ["width / 4", 0], free: [5, 5] });
        expect(solution).toMatchObject({ solved: true, free: 2, loose: ["free"] });
        expect(feature.pen).toStrictEqual(sketch.pen);
    });

    it("should place the outline by a point and swap nothing when helper lines are there too", () => {
        // Arrange
        const sketch: Sketch = {
            ...onlyPoints([{ id: "peg", at: [20, 10] }], [{ type: "fixed", of: ["peg"] }, { type: "coincident", of: ["rim.centre", "peg"] }, { type: "coincident", of: ["ray.end", "peg"] }]),
            pen: [{ type: "circle", id: "rim", centre: [18, 9], radius: 4 }], guides: [{ pen: [{ type: "line", id: "ray", to: [15, 15] }] }],
        };

        // Act
        const { feature } = solvedSketchFeature(sketch, NOWHERE, valuesOf());

        // Assert
        expect(feature).toStrictEqual({ ...sketch, pen: [{ type: "circle", id: "rim", centre: [20, 10], radius: 4 }], guides: [{ pen: [{ type: "line", id: "ray", to: [20, 10] }] }] });
    });

    it("should pull a point to where a hand holds it", () => {
        // Arrange
        const sketch = onlyPoints([{ id: "peg", at: [10, 0] }], [{ type: "distance", of: ["origin", "peg"], value: 10 }]);

        // Act
        const { feature } = solvedSketchFeature(sketch, NOWHERE, valuesOf(), { peg: [0, 40] });

        // Assert
        const [x, y] = feature.points![0]!.at as [number, number];
        expect([x, y].map(value => Number(value.toFixed(6)))).toStrictEqual([0, 10]);
    });

    it("should say that points which cannot hold clash and leave them where they were", () => {
        // Arrange
        const sketch = onlyPoints([{ id: "peg", at: [10, 0] }], [{ id: "near", type: "distance", of: ["origin", "peg"], value: 10 }, { id: "away", type: "distance", of: ["origin", "peg"], value: 12 }]);

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf());

        // Assert
        expect(solution.solved).toBe(false);
        expect(solution.conflicts).toStrictEqual([["near", "away"]]);
        expect(feature).toBe(sketch);
    });

    it("should still say that a sketch with neither lines nor points draws nothing", () => {
        // Act
        const { solution } = solvedSketchFeature(sketchOf([], []), NOWHERE, valuesOf());

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0, message: "The sketch draws nothing yet." });
    });

    it.each<[string, Models.OCCT.DesignSketchPoint["at"], boolean]>([["where it was drawn", [20, 0], true], ["elsewhere", [20, 0.5], false]])("should tell a point that holds %s", (_where, at, holds) => {
        // Arrange
        const sketch = onlyPoints([{ id: "peg", at }], [{ type: "horizontal", of: ["peg", "origin"] }]);

        // Act
        const found = holdsWhereDrawn(sketch, valuesOf(), () => 1e-6);

        // Assert
        expect(found).toBe(holds);
    });
});
