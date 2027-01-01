import { describe, expect, it } from "vitest";
import type * as Inputs from "../../inputs";
import { InputError } from "../../kernel-calls";
import { BaseBitByBit } from "../base-bitbybit";

const { constraints: { sketch }, mesh } = new BaseBitByBit();
const CORNER: Inputs.Constraints.ConstrainedSketch = {
    points: [{ id: "a", at: [0, 0] }, { id: "b", at: [9, 1] }, { id: "c", at: [8, 6] }],
    lines: [{ id: "base", start: "a", end: "b" }, { id: "side", start: "b", end: "c" }],
    constraints: [
        { type: "fixed", of: ["a"] },
        { type: "horizontal", of: ["base"] },
        { type: "perpendicular", of: ["base", "side"] },
        { type: "length", of: ["base"], value: 10 },
        { type: "length", of: ["side"], value: 5 },
    ],
};

describe("constraints.sketch.solve", () => {
    it("should move the points to where the constraints want them", () => {
        // Act
        const solution = sketch.solve({ sketch: CORNER });

        // Assert
        expect(solution).toStrictEqual({
            sketch: { ...CORNER, points: [{ id: "a", at: [0, 0] }, { id: "b", at: [10, 0] }, { id: "c", at: [10, 5] }] },
            solved: true, free: 0, loose: [], repeated: [], conflicts: [], missed: [], measured: [],
            message: "Every constraint holds and nothing is left to move.",
        });
    });

    it("should refuse a sketch that makes no sense, naming the input and the place", () => {
        // Arrange
        const wrong: Inputs.Constraints.ConstrainedSketch = { ...CORNER, constraints: [{ type: "length", of: ["top"], value: 10 }] };

        // Act
        const solve = (): unknown => sketch.solve({ sketch: wrong });

        // Assert
        expect(solve).toThrow(InputError);
        expect(solve).toThrow("`sketch` cannot be used: `constraints[0].of` names `top`, which the sketch does not have.");
    });

    it("should leave what was pulled where it is and move the rest", () => {
        // Arrange
        const pulled: Inputs.Constraints.ConstrainedSketch = { points: [{ id: "a", at: [0, 0] }, { id: "b", at: [13, 0] }], lines: [{ id: "base", start: "a", end: "b" }], constraints: [{ type: "length", of: ["base"], value: 10 }] };

        // Act
        const { sketch: { points } } = sketch.solve({ sketch: pulled, pulled: ["b"] });

        // Assert
        expect(points.map(({ at: [x] }) => x)).toStrictEqual([expect.closeTo(3, 6), expect.closeTo(13, 6)]);
    });

    it.each([
        ["what is no list", "a", "`pulled` must be a list of ids of points or circles."],
        ["what is no id", [3], "`pulled` must be a list of ids of points or circles."],
        ["what the sketch does not have or cannot be pulled by itself", ["a", "base", "top"], "`pulled` names `base`, which is no point or circle of the sketch."],
    ])("should refuse to pull %s", (_, pulled, message) => {
        // Act
        const solve = (): unknown => sketch.solve({ sketch: CORNER, pulled: pulled as string[] });

        // Assert
        expect(solve).toThrow(InputError);
        expect(solve).toThrow(message);
    });
});

describe("constraints.sketch.check", () => {
    it("should list what is wrong without throwing, and nothing for a sound sketch", () => {
        // Act
        const [sound, wrong] = [sketch.check({ sketch: CORNER }), sketch.check({ sketch: { ...CORNER, points: [] } })];

        // Assert
        expect(sound).toStrictEqual([]);
        expect(wrong[0]).toStrictEqual({ path: "points", message: "must be a list of at least one" });
    });
});

describe("constraints.sketch.measure", () => {
    const PLATE: Inputs.Constraints.ConstrainedSketch = {
        points: [{ id: "a", at: [0, 0] }, { id: "b", at: [40, 0] }, { id: "m", at: [20, 12] }, { id: "s", at: [30, 12] }, { id: "e", at: [20, 22] }],
        lines: [{ id: "base", start: "a", end: "b" }],
        circles: [{ id: "hole", center: "m", radius: 4 }],
        arcs: [{ id: "bend", center: "m", start: "s", end: "e" }],
        constraints: [{ type: "length", of: ["base"], value: 50 }],
    };

    it.each([
        ["to the near edge of a circle, distance being what is measured when nothing else is asked", { of: ["base", "hole"] }, 8],
        ["to its far edge", { of: ["hole", "base"], far: ["hole"] }, 16],
        ["to its center", { of: ["m", "base"] }, 12],
        ["along an arc", { type: "length", of: ["bend"] }, 5 * Math.PI],
        ["how far an arc goes round", { type: "angle", of: ["bend"] }, 90],
        ["a line as it is drawn, whatever its constraints ask", { type: "length", of: ["base"] }, 40],
    ] as [string, Omit<Inputs.Constraints.MeasureSketchDto, "sketch">, number][])("should measure %s", (_, asked, size) => {
        // Act
        const measured = sketch.measure({ sketch: PLATE, ...asked });

        // Assert
        expect(measured).toBeCloseTo(size, 12);
    });

    it.each([
        ["what is no size", { type: "horizontal", of: ["base"] }, "`type` must be one of distance, distanceX, distanceY, length, angle, radius, diameter."],
        ["parts it cannot be about", { type: "radius", of: ["base"] }, "`of` does not suit `radius`, which takes a circle or arc."],
        ["a part the sketch does not have", { of: ["base", "top"] }, "`of` names `top`, which the sketch does not have."],
        ["a far edge of a line", { of: ["base", "hole"], far: ["base"] }, "`far` must be a list of ids of circles and arcs that `of` names, or be left out."],
        ["a far edge of a length", { type: "length", of: ["base"], far: ["base"] }, "`far` is not a property of a `length` constraint, which has id, type, of, holds, value."],
    ])("should refuse %s", (_, asked, message) => {
        // Act
        const measure = (): unknown => sketch.measure({ sketch: PLATE, ...asked } as Inputs.Constraints.MeasureSketchDto);

        // Assert
        expect(measure).toThrow(InputError);
        expect(measure).toThrow(message);
    });
});

describe("constraints.sketch.toPolylines", () => {
    const ROUNDED: Inputs.Constraints.ConstrainedSketch = {
        points: [{ id: "a", at: [1, 0] }, { id: "b", at: [3, 0] }, { id: "m", at: [0, 0] }, { id: "top", at: [0, 1] }],
        lines: [{ id: "line", start: "a", end: "b" }],
        circles: [{ id: "circle", center: "b", radius: 2 }],
        arcs: [{ id: "arc", center: "m", start: "a", end: "top" }],
    };
    const rounded = (polylines: Inputs.Base.Polyline3[]): Inputs.Base.Polyline3[] =>
        polylines.map(({ points, isClosed = false }) => ({ points: points.map(point => point.map(part => Math.round(part * 1e9) / 1e9 + 0) as Inputs.Base.Point3), isClosed }));

    it("should lay a sketch on the ground, Y away along minus Z, one polyline per line, circle and arc", () => {
        // Act
        const polylines = rounded(sketch.toPolylines({ sketch: ROUNDED, segments: 4 }));

        // Assert
        expect(polylines).toStrictEqual([
            { points: [[1, 0, 0], [3, 0, 0]], isClosed: false },
            { points: [[5, 0, 0], [3, 0, -2], [1, 0, 0], [3, 0, 2]], isClosed: true },
            { points: [[1, 0, 0], [0, 0, -1]], isClosed: false },
        ]);
    });

    it("should lay a sketch in the frame it is given", () => {
        // Act
        const [line] = sketch.toPolylines({ sketch: ROUNDED, frame: { origin: [0, 0, 5], normal: [1, 0, 0], direction: [0, 1, 0] } });

        // Assert
        expect(rounded([line!])).toStrictEqual([{ points: [[0, 1, 5], [0, 3, 5]], isClosed: false }]);
    });

    it("should put an outline where mesh.extrude puts it", () => {
        // Arrange
        const outline: Inputs.Base.Point2[] = [[0, 0], [4, 0], [4, 3]];
        const ids = ["a", "b", "c"];
        const drawn: Inputs.Constraints.ConstrainedSketch = {
            points: outline.map((at, index) => ({ id: ids[index]!, at })),
            lines: ids.map((id, index) => ({ id: `${id}-side`, start: id, end: ids[(index + 1) % ids.length]! })),
        };

        // Act
        const corners = sketch.toPolylines({ sketch: drawn }).map(({ points }) => points[0]!);
        const { positions } = mesh.extrude({ outline, depth: 1 });

        // Assert
        const bottom = new Set(Array.from({ length: positions.length / 3 }, (_, at) => [...positions.slice(3 * at, 3 * at + 3)].map(part => part + 0).join()).filter(text => text.split(",")[1] === "0"));
        expect(new Set(corners.map(corner => corner.map(part => part + 0).join()))).toStrictEqual(bottom);
    });

    it.each([
        ["counterclockwise", false, 3, [[1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 0, 1]]],
        ["clockwise", true, 1, [[1, 0, 0], [0, 0, 1]]],
    ] satisfies [string, boolean, number, Inputs.Base.Point3[]][])("should follow an arc %s and give it its share of the pieces", (_, clockwise, pieces, expected) => {
        // Arrange
        const drawn: Inputs.Constraints.ConstrainedSketch = {
            points: [{ id: "m", at: [0, 0] }, { id: "a", at: [1, 0] }, { id: "b", at: [0, -1] }],
            arcs: [{ id: "arc", center: "m", start: "a", end: "b", clockwise }],
        };

        // Act
        const [arc] = rounded(sketch.toPolylines({ sketch: drawn, segments: 4 }));

        // Assert
        expect(arc!.points).toHaveLength(pieces + 1);
        expect(arc!.points).toStrictEqual(expected);
    });

    it("should go once round for an arc that ends where it starts", () => {
        // Arrange
        const drawn: Inputs.Constraints.ConstrainedSketch = {
            points: [{ id: "m", at: [0, 0] }, { id: "a", at: [1, 0] }],
            arcs: [{ id: "arc", center: "m", start: "a", end: "a" }],
        };

        // Act
        const [arc] = rounded(sketch.toPolylines({ sketch: drawn, segments: 4 }));

        // Assert
        expect(arc!.points).toStrictEqual([[1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 0, 1], [1, 0, 0]]);
    });

    it("should join both ends of an arc drawn with ends unequally far from its center", () => {
        // Arrange
        const drawn: Inputs.Constraints.ConstrainedSketch = {
            points: [{ id: "m", at: [0, 0] }, { id: "a", at: [1, 0] }, { id: "b", at: [-3, 0] }],
            arcs: [{ id: "arc", center: "m", start: "a", end: "b" }],
        };

        // Act
        const [arc] = rounded(sketch.toPolylines({ sketch: drawn, segments: 4 }));

        // Assert
        expect(arc!.points).toStrictEqual([[1, 0, 0], [0, 0, -2], [-3, 0, 0]]);
    });

    it.each([
        ["a sketch that makes no sense", { sketch: { ...ROUNDED, points: [] } }, "`sketch` cannot be used"],
        ["a frame without a direction", { sketch: ROUNDED, frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [0, 1, 0] } }, "`frame` is not a frame"],
        ["fewer than three pieces round a circle", { sketch: ROUNDED, segments: 2 }, "`segments`"],
    ] satisfies [string, Inputs.Constraints.SketchPolylinesDto, string][])("should refuse %s", (_, inputs, message) => {
        // Act
        const convert = (): unknown => sketch.toPolylines(inputs);

        // Assert
        expect(convert).toThrow(InputError);
        expect(convert).toThrow(message);
    });
});
