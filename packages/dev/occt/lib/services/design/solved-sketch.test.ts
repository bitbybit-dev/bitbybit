import { describe, expect, it } from "vitest";
import type * as Models from "../../api/models";
import type { Piece, Vec2 } from "../sketch/outline";
import type { Command, Constraint, Sketch } from "./__test__/drawn-pens";
import { piecesOf, sketchOf, valuesOf } from "./__test__/drawn-pens";
import { DesignProblem } from "./problems";
import { drawnWhereConstrained, holdsWhereDrawn, solvedSketchFeature } from "./solved-sketch";

const NEAR = 9;
const NOWHERE = "/features/0";

const cornersOf = (sketch: Pick<Sketch, "start" | "pen">, values = valuesOf()): Vec2[] => piecesOf(sketch, values).map(({ from }) => from);

const expectPlaces = (found: readonly Vec2[], wanted: readonly (readonly [number, number])[]): void => {
    expect(found.length).toBe(wanted.length);
    found.forEach(([x, y], index) => {
        expect(x, `corner ${index} along x`).toBeCloseTo(wanted[index]![0], NEAR);
        expect(y, `corner ${index} along y`).toBeCloseTo(wanted[index]![1], NEAR);
    });
};

const rectangle: Command[] = [{ type: "hLine", id: "base", length: 41 }, { type: "vLine", id: "right", length: 19 }, { type: "hLine", id: "top", length: -39 }, { type: "close", id: "left" }];

describe("a sketch solved by its constraints", () => {
    it("should size a rectangle drawn roughly, keep it at the origin and leave the document's numbers plain", () => {
        // Arrange
        const sketch = sketchOf(rectangle, [{ type: "length", of: ["base"], value: "width" }, { type: "length", of: ["right"], value: 20 }, { type: "vertical", of: ["left"] }]);

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf({ width: 60 }));

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0, loose: [], repeated: [], conflicts: [] });
        expect(feature.pen).toStrictEqual([{ type: "hLine", id: "base", length: 60 }, { type: "vLine", id: "right", length: 20 }, { type: "hLine", id: "top", length: -60 }, { type: "close", id: "left" }]);
        expect(feature).toMatchObject({ id: "outline", constraints: sketch.constraints });
        expect(feature.start).toBeUndefined();
    });

    it("should hold every expression of the pen and move only the plain numbers", () => {
        // Arrange
        const sketch = sketchOf([{ type: "line", id: "base", to: ["width", 0] }, { type: "line", id: "side", to: [38, 21] }, { type: "line", id: "top", to: [1, "height"] }, { type: "close", id: "left" }], [
            { type: "vertical", of: ["side"] }, { type: "horizontal", of: ["base"] }, { type: "horizontal", of: ["top"] }, { type: "vertical", of: ["left"] },
        ]);

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf({ width: 50, height: 20 }));

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0 });
        expect(feature.pen).toStrictEqual([{ type: "line", id: "base", to: ["width", 0] }, { type: "line", id: "side", to: [50, 20] }, { type: "line", id: "top", to: [0, "height"] }, { type: "close", id: "left" }]);
    });

    it("should say in how many ways the sketch can still move and which parts can", () => {
        // Act
        const { solution } = solvedSketchFeature(sketchOf(rectangle, [{ type: "length", of: ["base"], value: 40 }, { type: "vertical", of: ["left"] }]), NOWHERE, valuesOf());

        // Assert
        expect(solution.free).toBe(1);
        expect(solution.loose).toStrictEqual(["right.end", "top.end", "right", "top", "left"]);
    });

    it("should leave a sketch that already fits exactly as it is written", () => {
        // Arrange
        const sketch = sketchOf([{ type: "line", id: "base", to: [100 / 3, 0] }, { type: "line", id: "slope", relative: true, to: [-7.3, 12.9] }, { type: "close" }], [{ type: "horizontal", of: ["base"] }], { start: [0.1, 0] });

        // Act
        const { feature } = solvedSketchFeature(sketch, NOWHERE, valuesOf());

        // Assert
        expect(feature).toStrictEqual(sketch);
    });

    it("should place holes by the outline, its middle and the sketch's own axes, across loops", () => {
        // Arrange
        const sketch: Sketch = {
            id: "plate", type: "sketch", on: { plane: "XY" },
            loops: [
                { start: [-29, -14], pen: [{ type: "hLine", id: "base", length: 61 }, { type: "vLine", id: "right", length: 31 }, { type: "hLine", id: "top", length: -58 }, { type: "close", id: "left" }] },
                { pen: [{ type: "circle", id: "bore", centre: [1, 2], radius: 4 }] },
                { pen: [{ type: "circle", id: "small", centre: [18, 9], radius: "hole / 2" }] },
            ],
            constraints: [
                { type: "vertical", of: ["left"] }, { type: "length", of: ["base"], value: 60 }, { type: "length", of: ["right"], value: 30 },
                { type: "symmetric", of: ["base.start", "base.end"], about: "yAxis" }, { type: "distance", of: ["base", "xAxis"], value: 15 },
                { type: "coincident", of: ["bore.centre", "origin"] }, { type: "diameter", of: ["bore"], value: 10 },
                { type: "distance", of: ["small.centre", "right"], value: 8 }, { type: "distance", of: ["small.centre", "top"], value: 6 },
            ],
        };

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf({ hole: 5 }));

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0, repeated: [] });
        expectPlaces(cornersOf(feature.loops![0]!), [[-30, -15], [30, -15], [30, 15], [-30, 15]]);
        expect(feature.loops![1]!.pen).toStrictEqual([{ type: "circle", id: "bore", centre: [0, 0], radius: 5 }]);
        expect(feature.loops![2]!.pen).toStrictEqual([{ type: "circle", id: "small", centre: [22, 9], radius: "hole / 2" }]);
    });

    it("should let guides carry a hole on a bolt circle and give them back beside the outline", () => {
        // Arrange
        const sketch = sketchOf([{ type: "circle", id: "hole", centre: [9, 11], radius: 2 }], [
            { type: "concentric", of: ["bolts", "bolts2"] }, { type: "coincident", of: ["bolts.centre", "origin"] }, { type: "radius", of: ["bolts"], value: 15 }, { type: "radius", of: ["bolts2"], value: 3 },
            { type: "coincident", of: ["ray.start", "origin"] }, { type: "angle", of: ["xAxis", "ray"], value: 60 }, { type: "coincident", of: ["ray.end", "hole.centre"] }, { type: "on", of: ["hole.centre", "bolts"] },
        ], { guides: [{ pen: [{ type: "circle", id: "bolts", centre: [1, 1], radius: 14 }] }, { pen: [{ type: "circle", id: "bolts2", centre: [1, 1], radius: 4 }] }, { start: [1, 0], pen: [{ type: "line", id: "ray", to: [8, 9] }] }] });

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf());

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 1, loose: ["hole"] });
        const { centre } = feature.pen![0] as Models.OCCT.DesignCircleCommand;
        expect(centre[0]).toBeCloseTo(7.5, NEAR);
        expect(centre[1]).toBeCloseTo(15 * Math.sin(Math.PI / 3), NEAR);
        expect(feature.guides).toHaveLength(3);
        expect(feature.guides![0]).toStrictEqual({ pen: [{ type: "circle", id: "bolts", centre: [0, 0], radius: 15 }] });
    });

    it("should measure to the sharp corner and round it afterwards", () => {
        // Arrange
        const rounded: Command[] = [rectangle[0]!, { type: "filletCorner", id: "round", radius: "r" }, rectangle[1]!, { type: "chamferCorner", distance: 2 }, rectangle[2]!, rectangle[3]!, { type: "filletCorner", radius: 1 }];
        const sketch = sketchOf(rounded, [{ type: "length", of: ["base"], value: 10 }, { type: "length", of: ["right"], value: 8 }, { type: "vertical", of: ["left"] }]);

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf({ r: 3 }));

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0 });
        expect(feature.pen![0]).toMatchObject({ length: 10 });
        expect(feature.pen![1]).toStrictEqual({ type: "filletCorner", id: "round", radius: "r" });
        expect(piecesOf(feature, valuesOf({ r: 3 })).map(({ kind }) => kind)).toStrictEqual(["line", "arc", "line", "line", "line", "line", "arc"]);
    });

    it("should name what the pen holds beside the constraint that stands against it", () => {
        // Act
        const { solution } = solvedSketchFeature(sketchOf([{ type: "hLine", id: "base", length: "width" }, { type: "vLine", id: "right", length: 5 }, { type: "close" }], [{ id: "wide", type: "length", of: ["base"], value: 30 }]), NOWHERE, valuesOf({ width: 40 }));

        // Assert
        expect(solution.solved).toBe(false);
        expect(solution.conflicts).toStrictEqual([["wide", "base.length"]]);
        expect(solution.message).toContain("No way was found for these to hold together: `wide` and `base.length`.");
    });

    it("should name a constraint that repeats what the pen says already", () => {
        // Act
        const { solution } = solvedSketchFeature(sketchOf(rectangle, [{ type: "horizontal", of: ["base"] }]), NOWHERE, valuesOf());

        // Assert
        expect(solution.repeated).toStrictEqual([{ constraint: "constraints[0]", by: ["base.type"] }]);
    });

    it("should take a curve's own points along with its ends, unless a constraint names them", () => {
        // Arrange
        const pen: Command[] = [{ type: "hLine", id: "base", length: 10 }, { type: "cubic", id: "wave", control1: [12, 4], control2: [16, 4], to: [18, 0] }, { type: "quadratic", id: "hook", relative: true, control: [2, 3], to: [4, 0] }];
        const further: Constraint[] = [{ type: "length", of: ["base"], value: 20 }, { type: "distanceX", of: ["wave.start", "wave.end"], value: 8 }, { type: "distanceX", of: ["hook.start", "hook.end"], value: 8 }, { type: "horizontal", of: ["base.end", "wave.end"] }, { type: "horizontal", of: ["base.end", "hook.end"] }];

        // Act
        const carried = solvedSketchFeature(sketchOf(pen, further), NOWHERE, valuesOf()).feature;
        const named = solvedSketchFeature(sketchOf(pen, [...further, { type: "fixed", of: ["wave.control1"], at: [21, 5] }]), NOWHERE, valuesOf()).feature;

        // Assert
        expect(carried.pen).toStrictEqual([{ type: "hLine", id: "base", length: 20 }, { type: "cubic", id: "wave", control1: [22, 4], control2: [26, 4], to: [28, 0] }, { type: "quadratic", id: "hook", relative: true, control: [4, 6], to: [8, 0] }]);
        expect(named.pen![1]).toStrictEqual({ type: "cubic", id: "wave", control1: [21, 5], control2: [26, 4], to: [28, 0] });
    });

    it("should let a curve arrive the way a tangent line after it has to go", () => {
        // Arrange
        const pen: Command[] = [{ type: "quadratic", id: "bend", control: [10, 1], to: [12, 8] }, { type: "tangentLine", id: "on", length: 5 }];

        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf(pen, [{ type: "vertical", of: ["on"] }]), NOWHERE, valuesOf());

        // Assert
        const [bend, on] = piecesOf(feature) as [Extract<Piece, { kind: "quadratic" }>, Piece];
        expect(solution.solved).toBe(true);
        expect(bend.control[0]).toBeCloseTo(bend.to[0], NEAR);
        expect(on.to[0]).toBeCloseTo(on.from[0], NEAR);
        expect(on.to[1]).toBeGreaterThan(on.from[1]);
    });

    it("should place a gear and a rack, and leave their sizes alone", () => {
        // Arrange
        const gear: Command = { type: "gear", id: "wheel", centre: [3, "lift"], teeth: 12, module: 1 };
        const rack: Command = { type: "rack", id: "bar", start: [1, 2], teeth: 5, module: 1, height: 4 };
        const loops = [{ pen: [gear] }, { pen: [rack] }] as Models.OCCT.DesignLoop[];

        // Act
        const { feature, solution } = solvedSketchFeature({ id: "drive", type: "sketch", on: { plane: "XY" }, loops, constraints: [{ type: "distanceX", of: ["bar.start", "wheel.centre"], value: 10 }, { type: "coincident", of: ["bar.start", "origin"] }] }, NOWHERE, valuesOf({ lift: 7 }));

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0 });
        expect(feature.loops).toStrictEqual([{ pen: [{ ...gear, centre: [10, "lift"] }] }, { pen: [{ ...rack, start: [0, 0] }] }]);
    });

    it("should hold a radius that is an expression and move the center alone", () => {
        // Arrange
        const circle: Command = { type: "circle", id: "bore", centre: [5, 1], radius: "size" };

        // Act
        const fits = solvedSketchFeature(sketchOf([circle], [{ type: "tangent", of: ["xAxis", "bore"] }]), NOWHERE, valuesOf({ size: 3 }));
        const against = solvedSketchFeature(sketchOf([circle], [{ type: "diameter", of: ["bore"], value: 8 }]), NOWHERE, valuesOf({ size: 3 }));

        // Assert
        expect(fits.feature.pen).toStrictEqual([{ type: "circle", id: "bore", centre: [5, 3], radius: "size" }]);
        expect(against.solution).toMatchObject({ solved: false, conflicts: [["constraints[0]", "bore.radius"]] });
    });

    it("should keep the start on its expressions and carry a plain start to where it belongs", () => {
        // Arrange
        const pen: Command[] = [{ type: "hLine", id: "base", length: 10 }];
        const constraints: Constraint[] = [{ type: "fixed", of: ["base.end"], at: ["far", 4] }];

        // Act
        const plain = solvedSketchFeature(sketchOf(pen, [...constraints, { type: "length", of: ["base"], value: 12 }], { start: [1, 1] }), NOWHERE, valuesOf({ far: 30 }));
        const held = solvedSketchFeature(sketchOf(pen, constraints, { start: ["far - 14", 1] }), NOWHERE, valuesOf({ far: 30 }));

        // Assert
        expect(plain.feature).toMatchObject({ start: [18, 4], pen: [{ type: "hLine", id: "base", length: 12 }] });
        expect(held.feature).toMatchObject({ start: ["far - 14", 4], pen: [{ type: "hLine", id: "base", length: 14 }] });
    });

    it("should say that it draws nothing yet when there is no pen command", () => {
        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf([], []), NOWHERE, valuesOf());

        // Assert
        expect(feature.pen).toStrictEqual([]);
        expect(solution).toStrictEqual({ solved: true, free: 0, loose: [], repeated: [], conflicts: [], missed: [], measured: [], message: "The sketch draws nothing yet." });
    });

    it("should keep the turn an angle is written with and the way a negative length runs", () => {
        // Arrange
        const pen: Command[] = [{ type: "polarLine", id: "arm", length: 10, angle: 350 }, { type: "polarLine", id: "back", length: -4, angle: 730 }];

        // Act
        const { feature } = solvedSketchFeature(sketchOf(pen, [{ type: "angle", of: ["xAxis", "arm"], value: -30 }, { type: "angle", of: ["xAxis", "back"], value: 200 }, { type: "length", of: ["back"], value: 5 }]), NOWHERE, valuesOf());

        // Assert
        const [arm, back] = feature.pen as [Models.OCCT.SketchPolarLineCommand, Models.OCCT.SketchPolarLineCommand];
        expect(arm.angle).toBeCloseTo(330, NEAR);
        expect(back.angle).toBeCloseTo(740, NEAR);
        expect(back.length).toBeCloseTo(-5, NEAR);
    });

    it("should turn a corner to the angle between its two sides, named by three points", () => {
        // Arrange
        const pen: Command[] = [{ type: "line", id: "base", to: [10, 0] }, { type: "line", id: "slope", to: [6, 9] }];

        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf(pen, [
            { type: "horizontal", of: ["base"] }, { type: "length", of: ["base"], value: 10 }, { type: "length", of: ["slope"], value: 8 }, { type: "angle", of: ["slope.end", "base.end", "base.start"], value: 60 },
        ]), NOWHERE, valuesOf());

        // Assert
        expect(solution.solved).toBe(true);
        const [base, slope] = feature.pen as [Models.OCCT.SketchLineCommand, Models.OCCT.SketchLineCommand];
        expect(base.to[0] - slope.to[0]).toBeCloseTo(4, NEAR);
        expect(slope.to[1] - base.to[1]).toBeCloseTo(8 * Math.sin(Math.PI / 3), NEAR);
    });

    it("should leave the point an arc passes through where it is written while the arc stays, and move it off the ends when it moves", () => {
        // Arrange
        const nearStart = Math.atan2(3, -4) - 1e-6;
        const start: [number, number] = [3.1, 2.7];
        const arc: Command = { type: "threePointArc", id: "bow", through: [7.1 + 5 * Math.cos(nearStart), -0.3 + 5 * Math.sin(nearStart)], to: [11.1, 2.7] };
        const level: Constraint = { type: "horizontal", of: ["bow.start", "bow.end"] };
        const radii = [5.3, 6.1, 7.7, 9.9];

        // Act
        const still = solvedSketchFeature(sketchOf([arc], [level], { start }), NOWHERE, valuesOf()).feature;
        const moved = radii.map(value => solvedSketchFeature(sketchOf([arc], [level, { type: "radius", of: ["bow"], value }], { start }), NOWHERE, valuesOf()).feature);

        // Assert
        expect(still.pen).toStrictEqual([arc]);
        moved.forEach((feature, index) => {
            expect((piecesOf(feature)[0] as Extract<Piece, { kind: "arc" }>).radius).toBeCloseTo(radii[index]!, NEAR);
        });
    });

    it("should start from where an arc is drawn, though the point it passes through is counted from its start", () => {
        // Arrange
        const sketch = sketchOf([{ type: "threePointArc", id: "bow", relative: true, through: [8, "4"], to: [10, 0] }], [{ type: "radius", of: ["bow"], value: 5 }, { type: "horizontal", of: ["bow.start", "bow.end"] }, { type: "fixed", of: ["bow.start"] }, { type: "distance", of: ["bow.start", "bow.end"], value: 10 }], { start: [100, 0] });

        // Act
        const { feature } = solvedSketchFeature(sketch, NOWHERE, valuesOf());

        // Assert
        expect(feature.pen).toStrictEqual(sketch.pen);
    });

    it("should tell only of parts a constraint can name as loose", () => {
        // Act
        const { solution } = solvedSketchFeature(sketchOf([{ type: "sagittaArc", id: "bow", to: [10, 0], sagitta: "rise" }], [{ type: "horizontal", of: ["bow.start", "bow.end"] }]), NOWHERE, valuesOf({ rise: 3 }));

        // Assert
        expect(solution).toMatchObject({ free: 1, loose: ["bow.end", "bow.centre", "bow"] });
    });

    it("should give a sketch back as it was, and say so, when its pen cannot draw what was solved", () => {
        // Arrange
        const arcTo = (y: number): Command => ({ type: "sagittaArc", id: "bow", to: [100, y], sagitta: -0.5 });
        const tooFlat = sketchOf([arcTo(0)], [{ type: "fixed", of: ["bow.end"], at: [100, 0] }, { type: "radius", of: ["bow"], value: 1e8 }]);
        const noArc = sketchOf([arcTo(-18)], [{ type: "horizontal", of: ["bow.start", "bow.end"] }, { type: "tangent", of: ["xAxis", "bow"] }]);
        const elsewhere = sketchOf([{ type: "line", id: "in", to: [7.9, -12.4] }, { type: "threePointArc", id: "bow", through: ["-5.1", "-9"], to: [-10.3, -11.9] }, { type: "tangentLine", id: "out", length: 8.9 }], [{ type: "fixed", of: ["in.end"], at: [7.2, -10.9] }, { type: "radius", of: ["bow"], value: 6.3 }, { type: "fixed", of: ["out.end"] }], { start: [9.4, 3.3] });

        // Act
        const answers = [tooFlat, noArc, elsewhere].map(sketch => solvedSketchFeature(sketch, NOWHERE, valuesOf()));

        // Assert
        expect(answers.map(({ feature }) => feature)).toEqual([tooFlat, noArc, elsewhere]);
        expect(answers.map(({ solution }) => [solution.solved, solution.message])).toEqual([
            [false, "No way was found to draw `bow` where its constraints put it."],
            [false, expect.stringMatching(/^No way was found to draw the sketch where its constraints put it: .+`bow`.+ draws no arc/)],
            [false, "No way was found to draw `out` where its constraints put it."],
        ]);
    });

    it("should solve an outline that its last line closes again from what it stored", () => {
        // Arrange
        const pen: Command[] = [{ type: "hLine", id: "under", length: 41 }, { type: "vLine", id: "side", length: 22 }, { type: "line", id: "nose", to: [1, 2] }];
        const sketch = sketchOf(pen, [{ type: "coincident", of: ["nose.end", "under.start"] }, { type: "length", of: ["under"], value: "width" }, { type: "length", of: ["side"], value: 30 }]);

        // Act
        const first = solvedSketchFeature(sketch, NOWHERE, valuesOf({ width: 40 }));
        const again = solvedSketchFeature(first.feature, NOWHERE, valuesOf({ width: 40 }));
        const wider = solvedSketchFeature(first.feature, NOWHERE, valuesOf({ width: 60 }));

        // Assert
        expect([first, again, wider].map(({ solution }) => [solution.solved, solution.free])).toEqual([[true, 0], [true, 0], [true, 0]]);
        expect(again.feature).toStrictEqual(first.feature);
        expectPlaces(cornersOf(wider.feature), [[0, 0], [60, 0], [60, 30]]);
        expectPlaces([piecesOf(wider.feature).at(-1)!.to], [[0, 0]]);
    });

    it("should keep an outline closed that a line without a constraint closes, or leave it alone", () => {
        // Arrange
        const pen: Command[] = [{ type: "line", id: "up", to: [0, 5] }, { type: "line", id: "over", to: [10, 5] }, { type: "threePointArc", id: "bow", through: ["12.5", "2.5"], to: [10, 0] }, { type: "tangentLine", id: "back", length: 10 }];
        const held: Constraint[] = [{ type: "vertical", of: ["over.end", "bow.end"] }, { type: "fixed", of: ["over.end"], at: [10, 6] }];

        // Act
        const moved = solvedSketchFeature(sketchOf(pen, held), NOWHERE, valuesOf());
        const astray = solvedSketchFeature(sketchOf(pen, [{ type: "fixed", of: ["over.end"], at: [14, 3] }, { type: "radius", of: ["bow"], value: 2 }]), NOWHERE, valuesOf());

        // Assert
        expect(moved.solution.solved).toBe(true);
        expectPlaces([piecesOf(moved.feature).at(-1)!.to, piecesOf(moved.feature)[2]!.from], [[0, 0], [10, 6]]);
        expect(astray.solution).toMatchObject({ solved: false, message: "No way was found to draw `back` where its constraints put it." });
        expect(astray.feature.pen).toStrictEqual(pen);
    });

    it("should keep outlines and guides that hold nothing yet where they are", () => {
        // Arrange
        const base: Command = { type: "hLine", id: "base", length: 9 };
        const ray: Command = { type: "line", id: "ray", to: [4, 3] };
        const wide: Constraint = { type: "length", of: ["base"], value: 10 };

        // Act
        const guided = solvedSketchFeature(sketchOf([base], [wide], { guides: [{ start: [7, 7], pen: [] }, { pen: [ray] }] }), NOWHERE, valuesOf()).feature;
        const looped = solvedSketchFeature({ id: "outline", type: "sketch", on: { plane: "XY" }, loops: [{ pen: [base] }, { start: [3, 3], pen: [] }, { pen: [{ type: "circle", id: "bore", centre: [5, 1], radius: 1 }] }], guides: [{ pen: [ray] }], constraints: [wide] }, NOWHERE, valuesOf()).feature;
        const undrawn = solvedSketchFeature(sketchOf([], [{ type: "length", of: ["ray"], value: 10 }], { start: [2, 2], guides: [{ pen: [ray] }] }), NOWHERE, valuesOf()).feature;

        // Assert
        expect(guided).toMatchObject({ pen: [{ length: 10 }], guides: [{ start: [7, 7], pen: [] }, { pen: [ray] }] });
        expect(looped).toMatchObject({ loops: [{ pen: [{ length: 10 }] }, { start: [3, 3], pen: [] }, { pen: [{ id: "bore", centre: [5, 1] }] }], guides: [{ pen: [ray] }] });
        expect(undrawn).toMatchObject({ start: [2, 2], pen: [], guides: [{ pen: [{ to: [8, 6] }] }] });
    });

    it("should never let a curve shrink to nothing to meet a constraint", () => {
        // Arrange
        const curves: Command[] = [{ type: "quadratic", id: "curve", control: [5, 5], to: [10, 0] }, { type: "bulgeArc", id: "curve", bulge: 0.4, to: [10, 0] }, { type: "tangentArc", id: "curve", to: [20, 6] }];

        // Act
        const answers = curves.map(curve => solvedSketchFeature(sketchOf(curve.type === "tangentArc" ? [{ type: "hLine", id: "before", length: 10 }, curve] : [curve], [{ type: "coincident", of: ["curve.start", "curve.end"] }]), NOWHERE, valuesOf()).solution);

        // Assert
        for (const { solved, conflicts, message } of answers) {
            expect(solved).toBe(false);
            expect(conflicts.flat()).toContain("constraints[0]");
            expect(message).toMatch(/`coincident` of `(curve.start|before.end)` and `curve.end`/);
        }
    });

    it("should turn a tangent arc the other way when its center is asked for there", () => {
        // Arrange
        const pen: Command[] = [{ type: "hLine", id: "in", length: 10 }, { type: "tangentArc", id: "turn", to: [15, 5] }];

        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf(pen, [{ type: "fixed", of: ["turn.centre"], at: [10, -4] }, { type: "fixed", of: ["turn.end"], at: [14, -4] }]), NOWHERE, valuesOf());

        // Assert
        expect(solution).toMatchObject({ solved: true, free: 0 });
        expect(feature.pen).toStrictEqual([{ type: "hLine", id: "in", length: 10 }, { type: "tangentArc", id: "turn", to: [14, -4] }]);
    });

    it.each(["sagitta", "bulge"] as const)("should draw a nearly flat arc by its %s as exactly as a round one", shape => {
        // Arrange
        const bow: Command = shape === "sagitta" ? { type: "sagittaArc", id: "bow", to: [100, 0], sagitta: 0.5 } : { type: "bulgeArc", id: "bow", to: [100, 0], bulge: 0.01 };
        const flat = 1e6;

        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf([bow], [{ type: "fixed", of: ["bow.end"], at: [100, 0] }, { type: "radius", of: ["bow"], value: flat }]), NOWHERE, valuesOf());

        // Assert
        expect(solution.solved).toBe(true);
        expect((piecesOf(feature)[0] as Extract<Piece, { kind: "arc" }>).radius / flat).toBeCloseTo(1, NEAR - 2);
    });

    it("should fail at the first written constraint of a conflict, or at the sketch when none is named", () => {
        // Arrange
        const problemAt = (constraints: Constraint[], pen: Command[], more: Partial<Sketch> = {}): string => {
            try {
                drawnWhereConstrained(sketchOf(pen, constraints, more), NOWHERE, { parameters: valuesOf(), notes: [] });
            } catch (error) {
                expect(error).toBeInstanceOf(DesignProblem);
                return (error as DesignProblem).path;
            }
            return "nothing was thrown";
        };
        const fits: Constraint = { type: "length", of: ["right"], value: 20 };
        const bent: Command[] = [{ type: "threePointArc", id: "bow", through: [15, -2], to: ["-9", 7] }, { type: "tangentArc", id: "turn", relative: true, to: [-5, 11.7] }, { type: "tangentLine", id: "out", length: 25 }];
        const rise: Partial<Sketch> = { start: ["5", 13], guides: [{ start: [5, "10"], pen: [{ type: "sagittaArc", id: "rise", to: [8.4, 23], sagitta: "2" }] }] };

        // Act
        const paths = [
            problemAt([fits, { id: "wide", type: "length", of: ["base"], value: 40 }, { id: "narrow", type: "length", of: ["base"], value: 30 }], rectangle),
            problemAt([fits, { type: "vertical", of: ["base"] }], rectangle),
            problemAt([{ type: "radius", of: ["bow"], value: 1e8 }, { type: "fixed", of: ["bow.end"], at: [100, 0] }], [{ type: "sagittaArc", id: "bow", to: [100, 0], sagitta: -0.5 }]),
        ];
        const crowded = problemAt([{ type: "fixed", of: ["turn.centre"], at: [-16.95501123334908, 12.39275339577102] }, { type: "midpoint", of: ["rise.centre", "out"] }], bent, rise);

        // Assert
        expect(paths).toEqual(["/features/0/constraints/1", "/features/0/constraints/1", "/features/0"]);
        expect(crowded).toMatch(/^\/features\/0(\/constraints\/[01])?$/);
    });

    it("should point at the constraint or the pen that is wrong", () => {
        // Arrange
        const problemOf = (pen: Command[], constraints: Constraint[], values: Record<string, number> = {}): [string, string] => {
            try {
                solvedSketchFeature(sketchOf(pen, constraints), NOWHERE, valuesOf(values));
            } catch (error) {
                expect(error).toBeInstanceOf(DesignProblem);
                return [(error as DesignProblem).path, (error as DesignProblem).message];
            }
            return ["", "nothing was thrown"];
        };

        // Act
        const negative = problemOf(rectangle, [{ type: "vertical", of: ["left"] }, { type: "length", of: ["base"], value: "width" }], { width: -1 });
        const unknown = problemOf(rectangle, [{ type: "length", of: ["base"], value: "height" }]);
        const none = problemOf([{ type: "circle", id: "bore", centre: [0, 0], radius: "width" }], [{ type: "fixed", of: ["bore.centre"] }], { width: 0 });
        const undrawable = problemOf([{ type: "hLine", id: "base", length: "width" }], [{ type: "horizontal", of: ["base"] }], { width: 0 });

        // Assert
        expect(negative[0]).toBe("/features/0/constraints/1/value");
        expect(unknown).toStrictEqual(["/features/0/constraints/0/value", "\"height\" is not a parameter"]);
        expect(none).toStrictEqual(["/features/0/pen/0/radius", "a circle's radius is more than 0"]);
        expect(undrawable[0]).toBe("/features/0/pen");
        expect(undrawable[1]).toContain("`base`");
    });
});

describe("sizes to an edge, along a bend and only for reading", () => {
    const plate: Command[] = [{ type: "hLine", id: "base", length: 60 }, { type: "vLine", id: "right", length: 30 }, { type: "sagittaArc", id: "top", to: [0, 30], sagitta: 6 }, { type: "close", id: "left" }];
    const SIZED: Constraint[] = [{ type: "length", of: ["base"], value: 60 }, { type: "length", of: ["right"], value: 30 }, { type: "horizontal", of: ["right.end", "left.start"] }, { type: "vertical", of: ["left"] }];
    const hole: Command = { type: "circle", id: "hole", centre: [22, 13], radius: 4 };
    const withHole = (constraints: Constraint[]): Sketch => ({ id: "outline", type: "sketch", on: { plane: "XY" }, loops: [{ pen: plate }, { pen: [hole] }], constraints });

    it("should keep walls beside a hole whatever size the hole gets", () => {
        // Arrange
        const sketch = withHole([...SIZED, { type: "radius", of: ["hole"], value: "hole" }, { type: "distance", of: ["base", "hole"], value: 5 }, { type: "distance", of: ["hole", "left"], value: 30, far: ["hole"] }]);

        // Act
        const holes = [4, 7].map(size => solvedSketchFeature(sketch, NOWHERE, valuesOf({ hole: size })).feature.loops![1]!.pen[0]);

        // Assert
        expect(holes).toStrictEqual([{ type: "circle", id: "hole", centre: [26, 9], radius: 4 }, { type: "circle", id: "hole", centre: [23, 12], radius: 7 }]);
    });

    it.each([
        { name: "less than half round", asked: { type: "angle", of: ["top"], value: 90 }, sweep: Math.PI / 2 },
        { name: "past half round", asked: { type: "angle", of: ["top"], value: 210 }, sweep: 7 * Math.PI / 6 },
        { name: "by its length", asked: { type: "length", of: ["top"], value: 60 * Math.PI / 2 }, sweep: Math.PI },
    ] satisfies { name: string; asked: Constraint; sweep: number }[])("should bend a side $name, the way it is drawn", ({ asked, sweep }) => {
        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf(plate, [...SIZED, asked]), NOWHERE, valuesOf());

        // Assert
        const bend = piecesOf(feature).find(piece => piece.kind === "arc")!;
        expect(solution.solved, solution.message).toBe(true);
        expect(Math.abs((bend).sweep)).toBeCloseTo(sweep, 9);
        expect(Math.sign((bend).sweep)).toBe(Math.sign((piecesOf({ pen: plate }).find(piece => piece.kind === "arc") as Extract<Piece, { kind: "arc" }>).sweep));
    });

    it("should mirror an arc about a guide, its ends changing places", () => {
        // Arrange
        const pen: Command[] = [{ type: "bulgeArc", id: "one", to: [21, 19], bulge: 0.5 }, { type: "line", id: "across", to: [41, 21] }, { type: "bulgeArc", id: "other", to: [58, 1], bulge: 0.4 }, { type: "close", id: "base" }];
        const guides = [{ start: [31, 0] as [number, number], pen: [{ type: "vLine", id: "middle", length: 30 } satisfies Command] }];

        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf(pen, [{ type: "fixed", of: ["one"] }, { type: "distanceX", of: ["origin", "middle.start"], value: 30 }, { type: "symmetric", of: ["one", "other"], about: "middle" }], { guides }), NOWHERE, valuesOf());

        // Assert
        expect(solution.solved, solution.message).toBe(true);
        expect(feature.pen![0]).toStrictEqual(pen[0]);
        expectPlaces(cornersOf(feature), [[0, 0], [21, 19], [39, 19], [60, 0]]);
        expect((feature.pen![2] as Extract<Command, { type: "bulgeArc" }>).bulge).toBeCloseTo(0.5, NEAR);
    });

    it("should read a size where the sketch was solved, and where it is drawn when it cannot be", () => {
        // Arrange
        const read: Constraint[] = [{ id: "across", type: "distance", of: ["base.start", "right.end"], holds: false }, { type: "length", of: ["right"], value: "width", holds: false }];

        // Act
        const [solved, failed] = [read, [...read, { type: "length", of: ["base"], value: 10 } as Constraint]].map(more => solvedSketchFeature(sketchOf([{ type: "hLine", id: "base", length: 38 }, ...plate.slice(1)], [...SIZED.map(one => ("value" in one && one.of[0] === "base" ? { ...one, value: 40 } : one)), ...more]), NOWHERE, valuesOf({ width: 7 })).solution);

        // Assert
        expect(solved!.solved, solved!.message).toBe(true);
        expect(solved!.measured).toStrictEqual([{ constraint: "across", value: expect.closeTo(50, NEAR) as number }, { constraint: "constraints[5]", value: expect.closeTo(30, NEAR) as number }]);
        expect(failed!.solved).toBe(false);
        expect(failed!.measured).toStrictEqual([{ constraint: "across", value: expect.closeTo(Math.hypot(38, 30), NEAR) as number }, { constraint: "constraints[5]", value: expect.closeTo(30, NEAR) as number }]);
    });

    it("should let a relation that is switched off go", () => {
        // Act
        const { feature, solution } = solvedSketchFeature(sketchOf([{ type: "line", id: "base", to: [40, 3] }, { type: "line", id: "side", to: [41, 20] }], [{ type: "horizontal", of: ["base"], holds: false }, { type: "vertical", of: ["side"] }]), NOWHERE, valuesOf());

        // Assert
        expect(solution.solved).toBe(true);
        expect(cornersOf(feature)[1]![1]).toBe(3);
    });

    it("should not let a pull move what is held whole", () => {
        // Arrange
        const sketch = withHole([{ type: "fixed", of: ["base"] }, { type: "fixed", of: ["top"] }, { type: "fixed", of: ["hole"] }]);
        const pulled = { "base.end": [70, 5], "top.end": [3, 40], "top.centre": [30, 0], "hole.centre": [30, 20], hole: [40, 13] } as const;

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, NOWHERE, valuesOf(), pulled);

        // Assert
        expect(solution.solved, solution.message).toBe(true);
        expect(feature.loops).toStrictEqual(sketch.loops);
    });
});

describe("whether a sketch holds just as it is drawn", () => {
    const box: Command[] = [{ type: "line", id: "base", to: [40, 0] }, { type: "line", id: "side", to: [40, 20] }, { type: "line", id: "top", to: [0, 20] }, { type: "close", id: "left" }];
    const near = (size: number): number => Math.min(1e-5 * size, 0.005);
    const holds = (constraints: Constraint[], pen = box, more: Partial<Sketch> = {}): boolean => holdsWhereDrawn(sketchOf(pen, constraints, more), valuesOf({ width: 40 }), near);

    it("should say yes where every point stays, though the numbers were rounded or the sketch can still move", () => {
        // Arrange
        const ring: Command[] = [{ type: "circle", id: "ring", centre: [0, 0], radius: 9 }];

        // Act
        const [held, loose, rounded, byName] = [
            holds([{ type: "length", of: ["base"], value: 40 }, { type: "horizontal", of: ["base"] }]),
            holds([{ type: "vertical", of: ["side"] }]),
            holds([{ type: "length", of: ["base"], value: 40.0000001 }]),
            holds([{ type: "length", of: ["base"], value: "width" }]),
        ];
        const aroundTheOrigin = holds([{ type: "distanceX", of: ["origin", "ring.centre"], value: 1e-9 }], ring);

        // Assert
        expect([held, loose, rounded, byName, aroundTheOrigin]).toStrictEqual([true, true, true, true, true]);
    });

    it("should say no where a point has to move, a circle has to grow, or nothing can hold", () => {
        // Arrange
        const ring: Command[] = [{ type: "circle", id: "ring", centre: [5, 5], radius: 3 }];

        // Act
        const [moved, grown, impossible, kept] = [
            holds([{ type: "length", of: ["base"], value: 40.01 }]),
            holds([{ type: "radius", of: ["ring"], value: 3.01 }], ring),
            holds([{ type: "length", of: ["base"], value: 40 }, { type: "length", of: ["base"], value: 30 }]),
            holds([{ type: "radius", of: ["ring"], value: 3 }], ring),
        ];

        // Assert
        expect([moved, grown, impossible, kept]).toStrictEqual([false, false, false, true]);
    });

    it.each([0, 5000, 100000])("should judge how far a point moves by the size of the sketch, drawn %d from the origin", far => {
        // Arrange
        const pen: Command[] = [{ type: "hLine", id: "base", length: 10 }, { type: "vLine", id: "side", length: 10 }, { type: "hLine", id: "top", length: -10 }, { type: "close", id: "left" }];

        // Act
        const [same, longer] = [10, 10.01].map(value => holds([{ type: "length", of: ["base"], value }], pen, { start: [far, 0] }));

        // Assert
        expect([same, longer]).toStrictEqual([true, false]);
    });

    it("should say no where the places drawn give a constraint no direction to begin with", () => {
        // Arrange
        const guides: Sketch["guides"] = [{ pen: [{ type: "circle", id: "mark", centre: [40, 0], radius: 3 }] }];

        // Act
        const found = holds([{ type: "angle", of: ["base.start", "mark.centre", "side.start"], value: 90 }], box, { guides });

        // Assert
        expect(found).toBe(false);
    });
});
