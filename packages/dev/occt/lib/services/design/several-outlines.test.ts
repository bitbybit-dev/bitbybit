import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";

type Loop = Models.OCCT.DesignLoop;
type Feature = Models.OCCT.DesignFeature;
type Placement = Models.OCCT.DesignSketchPlacement;

const SIZE = 40;
const HEIGHT = 10;

const square = (id: string, x: number, y: number, size: number): Loop => ({
    start: [x, y],
    pen: [{ type: "hLine", id, length: size }, { type: "vLine", length: size }, { type: "hLine", length: -size }, { type: "close" }],
});

const circle = (id: string, x: number, y: number, radius: number): Loop => ({ pen: [{ type: "circle", id, centre: [x, y], radius }] });

const sketch = (id: string, on: Placement, ...loops: Loop[]): Feature => ({ id, type: "sketch", on, loops });

const PLATE: readonly Feature[] = [sketch("base", { plane: "XY" }, square("front", 0, 0, SIZE)), { id: "plate", type: "extrude", profile: "base", distance: HEIGHT }];

describe("design sweeps of a sketch with several outlines", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const built = (...features: Feature[]): Models.OCCT.DesignBuildResult<TopoDS_Shape> => occt.design.build({ document: { schemaVersion: 1, features } });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolids({ shape }).reduce((sum, solid) => sum + occt.shapes.solid.getSolidVolume({ shape: solid }), 0);
    const solidsOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolids({ shape }).length;
    const facesNamed = (part: Models.OCCT.DesignBuiltPart<TopoDS_Shape>, name: string): number => part.faceNames.filter(names => names.includes(name)).length;

    describe("extrude", () => {
        it("should start one body of all the outlines, holes included, each side named by the command that drew it", () => {
            // Arrange
            const profile = sketch("base", { plane: "XY" }, square("left", 0, 0, 10), circle("bore", 5, 5, 2), circle("post", 30, 5, 3));

            // Act
            const result = built(profile, { id: "feet", type: "extrude", profile: "base", distance: 4 });

            // Assert
            const part = result.parts[0]!;
            expect(result.report.map(entry => entry.status)).toEqual(["ok", "ok"]);
            expect(solidsOf(part.shape)).toBe(2);
            expect(volumeOf(part.shape)).toBeCloseTo(4 * (100 - Math.PI * 4 + Math.PI * 9), 6);
            expect(["feet:start", "feet:end", "feet:side:base.left", "feet:side:base.bore", "feet:side:base.post"].map(name => facesNamed(part, name))).toEqual([2, 2, 1, 1, 1]);
        });

        it("should cut every outline at once, so the holes of one sketch are one feature with a wall each", () => {
            // Arrange
            const bolts = sketch("bolts", { plane: "XY" }, circle("a", 10, 10, 2), circle("b", 30, 10, 2), circle("c", 30, 30, 2), circle("d", 10, 30, 2));

            // Act
            const result = built(...PLATE, bolts, { id: "holes", type: "extrude", profile: "bolts", distance: HEIGHT, body: "plate", join: "cut" });

            // Assert
            const part = result.parts[0]!;
            expect(result.report[3]!.messages).toEqual([]);
            expect(volumeOf(part.shape)).toBeCloseTo(HEIGHT * (SIZE * SIZE - 4 * Math.PI * 4), 6);
            expect(["a", "b", "c", "d"].map(id => facesNamed(part, `holes:side:bolts.${id}`))).toEqual([1, 1, 1, 1]);
            expect(facesNamed(part, "plate:end")).toBe(1);
        });

        it("should sweep an island in a hole as a solid of its own, in whatever order the loops are drawn", () => {
            // Arrange
            const profile = sketch("base", { plane: "XY" }, circle("island", 10, 10, 2), square("rim", 0, 0, 20), circle("hole", 10, 10, 5));

            // Act
            const result = built(profile, { id: "tray", type: "extrude", profile: "base", distance: 3 });

            // Assert
            expect(solidsOf(result.parts[0]!.shape)).toBe(2);
            expect(volumeOf(result.parts[0]!.shape)).toBeCloseTo(3 * (400 - 25 * Math.PI + 4 * Math.PI), 6);
        });

        it("should make outlines that share an edge one solid", () => {
            // Act
            const result = built(sketch("base", { plane: "XY" }, square("left", 0, 0, 10), square("right", 10, 0, 10)), { id: "bar", type: "extrude", profile: "base", distance: 4 });

            // Assert
            expect(solidsOf(result.parts[0]!.shape)).toBe(1);
            expect(volumeOf(result.parts[0]!.shape)).toBeCloseTo(800, 6);
        });

        it("should refuse outlines that cross where the sketch's own check misses it, rather than count what they share twice", () => {
            // Arrange
            const bar = (id: string, x: number, y: number, width: number, height: number): Loop => ({ start: [x, y], pen: [{ type: "hLine", id, length: width }, { type: "vLine", length: height }, { type: "hLine", length: -width }, { type: "close" }] });
            const plus = sketch("plus", { plane: "XY" }, bar("across", 0, 28, 60, 4), bar("up", 28, 0, 4, 60));

            // Act
            const result = built(plus, { id: "cross", type: "extrude", profile: "plus", distance: 5 });

            // Assert
            expect(result.report.map(entry => entry.status)).toEqual(["ok", "failed"]);
            expect(result.report[1]!.messages).toEqual(["/features/1/profile: outlines of the sketch \"plus\" cross each other: draw them as one outline"]);
        });

        it("should add every outline to a body, those standing on it and one apart from it alike", () => {
            // Arrange
            const posts = sketch("posts", { plane: "XY", offset: HEIGHT }, circle("on", 10, 10, 2), circle("off", 60, 10, 2));

            // Act
            const result = built(...PLATE, posts, { id: "pins", type: "extrude", profile: "posts", distance: 5, body: "plate" });

            // Assert
            const part = result.parts[0]!;
            expect(solidsOf(part.shape)).toBe(2);
            expect(volumeOf(part.shape)).toBeCloseTo(HEIGHT * SIZE * SIZE + 2 * Math.PI * 4 * 5, 6);
        });

        it.each([
            { join: "cut", offset: HEIGHT, distance: -HEIGHT, note: "1 of its tool's 3 pieces removed nothing from the body: such a piece does not reach it, or lies wholly in a hole" },
            { join: "add", offset: 2, distance: 3, note: "2 of its tool's 3 pieces added nothing to the body: such a piece lies wholly inside it" },
        ] as const)("should say how many outlines a join of $join left without effect", ({ join, offset, distance, note }) => {
            // Arrange
            const marks = sketch("marks", { plane: "XY", offset }, circle("a", 10, 10, 2), circle("b", 30, 10, 2), circle("apart", 60, 30, 2));

            // Act
            const result = built(...PLATE, marks, { id: "marked", type: "extrude", profile: "marks", distance, body: "plate", join });

            // Assert
            expect(result.report[3]).toMatchObject({ status: "ok", messages: [note] });
        });

        it("should say once that a cut whose outlines all miss the body removed nothing", () => {
            // Arrange
            const marks = sketch("marks", { plane: "XY" }, circle("a", 60, 10, 2), circle("b", 70, 10, 2));

            // Act
            const result = built(...PLATE, marks, { id: "missed", type: "extrude", profile: "marks", distance: HEIGHT, body: "plate", join: "cut" });

            // Assert
            expect(result.report[3]!.messages).toEqual(["its tool removed nothing from the body: the tool does not reach it, or lies wholly in a hole"]);
            expect(volumeOf(result.parts[0]!.shape)).toBeCloseTo(HEIGHT * SIZE * SIZE, 6);
        });
    });

    describe("sweep", () => {
        const upright: Feature = { id: "spine", type: "sketch", on: { plane: "XZ" }, pen: [{ type: "vLine", length: 20 }] };
        const sweep: Feature = { id: "tube", type: "sweep", profile: "base", path: "spine" };

        it("should carry the holes of a sketch along the path, each wall named by the command that drew it", () => {
            // Arrange
            const profile = sketch("base", { plane: "XY" }, circle("bore", 0, 0, 2), square("wall", -5, -5, 10));

            // Act
            const result = built(profile, upright, sweep);

            // Assert
            const part = result.parts[0]!;
            expect(result.report.map(entry => entry.status)).toEqual(["ok", "ok", "ok"]);
            expect(volumeOf(part.shape)).toBeCloseTo(20 * (100 - 4 * Math.PI), 6);
            expect(["tube:start", "tube:end", "tube:side:base.bore", "tube:side:base.wall", "tube:side"].map(name => facesNamed(part, name))).toEqual([1, 1, 1, 1, 5]);
        });

        it("should sweep every outline at once, and join those that share an edge", () => {
            // Arrange
            const profile = sketch("base", { plane: "XY" }, square("left", 0, 0, 5), square("right", 5, 0, 5), circle("apart", 30, 0, 2));

            // Act
            const result = built(profile, upright, sweep);

            // Assert
            const part = result.parts[0]!;
            expect(result.report[2]!.messages).toEqual([]);
            expect(solidsOf(part.shape)).toBe(2);
            expect(volumeOf(part.shape)).toBeCloseTo(20 * (50 + 4 * Math.PI), 6);
            expect(facesNamed(part, "tube:side:base.apart")).toBe(1);
        });

        it("should refuse a path of several outlines", () => {
            // Arrange
            const rings = { ...sketch("spine", { plane: "XZ" }, circle("a", 10, 0, 10), circle("b", 40, 0, 10)) };

            // Act
            const result = built(sketch("base", { plane: "XY" }, circle("rod", 0, 0, 2)), rings, sweep);

            // Assert
            expect(result.report[2]!.messages).toEqual(["/features/2/path: the sketch \"spine\" draws 2 separate outlines and this feature takes one: draw the others in sketches of their own"]);
        });
    });

    describe("loft", () => {
        const loft: Feature = { id: "duct", type: "loft", profiles: ["low", "high"] };
        const section = (id: string, offset: number, ...loops: Loop[]): Feature => sketch(id, { plane: "XY", offset }, ...loops);

        it("should run the holes of its sketches through it, each wall named by both sketches", () => {
            // Arrange
            const low = section("low", 0, square("rim", -5, -5, 10), square("bore", -2, -2, 4));
            const high = section("high", 10, square("rim", -3, -3, 6), square("bore", -1, -1, 2));

            // Act
            const result = built(low, high, loft);

            // Assert
            const part = result.parts[0]!;
            const cone = (bottom: number, top: number): number => (10 / 3) * (bottom * bottom + bottom * top + top * top);
            expect(result.report[2]!.messages).toEqual([]);
            expect(volumeOf(part.shape)).toBeCloseTo(cone(10, 6) - cone(4, 2), 4);
            expect(["duct:start", "duct:end", "duct:side", "duct:side:low.bore", "duct:side:high.bore"].map(name => facesNamed(part, name))).toEqual([1, 1, 8, 1, 1]);
            expect(part.faceNames.filter(names => names.includes("duct:side:low.bore") && names.includes("duct:side:high.bore"))).toHaveLength(1);
        });

        it("should run each outline and hole to the one in its place, though the sketches draw them in another order", () => {
            // Arrange
            const low = section("low", 0, square("rim", 0, 0, 20), circle("left", 5, 10, 1), circle("right", 15, 10, 2), square("post", 30, 0, 4));
            const high = section("high", 10, square("post", 30, 0, 4), circle("right", 15, 10, 2), circle("left", 5, 10, 1), square("rim", 0, 0, 20));

            // Act
            const result = built(low, high, loft);

            // Assert
            const part = result.parts[0]!;
            expect(result.report[2]!.messages).toEqual([]);
            expect(volumeOf(part.shape)).toBeCloseTo((400 - 5 * Math.PI + 16) * 10, 4);
            expect(["rim", "left", "right", "post"].map(id => part.faceNames.filter(names => names.includes(`duct:side:low.${id}`) && names.includes(`duct:side:high.${id}`)).length)).toEqual([1, 1, 1, 1]);
        });

        const ring = (id: string, outer: number, inner: number, x = 0): Loop[] => [circle(`${id}Rim`, x, 0, outer), circle(`${id}Bore`, x, 0, inner)];
        const disc = (radius: number, x: number): Loop => circle(`disc${radius}At${x}`, x, 0, radius);

        it.each<{ what: string; outer: Loop[]; inner: Loop[]; area: number }>([
            { what: "a disc in a ring", outer: ring("outer", 10, 8), inner: [disc(4, 0)], area: 100 - 64 + 16 },
            { what: "a ring in a ring", outer: ring("outer", 10, 8), inner: ring("inner", 6, 3), area: 100 - 64 + 36 - 9 },
        ])("should keep $what apart, whichever of them either sketch draws first", ({ outer, inner, area }) => {
            // Arrange
            const orders = [[...outer, ...inner], [...inner, ...outer]];
            const pairs = orders.flatMap(low => orders.map(high => [section("low", 0, ...low), section("high", 10, ...high)] as const));

            // Act
            const results = pairs.map(([low, high]) => built(low, high, loft));

            // Assert
            expect(results.map(result => result.report[2]!.messages)).toEqual(pairs.map(() => []));
            expect(results.map(({ parts }) => [solidsOf(parts[0]!.shape), volumeOf(parts[0]!.shape)])).toEqual(pairs.map(() => [2, expect.closeTo(area * Math.PI * 10, 4)]));
        });

        it.each<{ what: string; low: Loop[]; high: Loop[]; solids: number; area: number }>([
            { what: "a ring that moves across the ring around it", low: [...ring("outer", 10, 8), ...ring("inner", 6, 3, 1)], high: [...ring("outer", 10, 8), ...ring("inner", 6, 3, -1)], solids: 2, area: 100 - 64 + 36 - 9 },
            { what: "two discs that change their sizes", low: [disc(4, 0), disc(1, 10)], high: [disc(1, 0), disc(4, 10)], solids: 2, area: 2 * (16 + 4 + 1) / 3 },
            { what: "two holes that move as far as they stand apart", low: [disc(20, 0), disc(2, -6), disc(2, 0)], high: [disc(20, 0), disc(2, 0), disc(2, 6)], solids: 1, area: 400 - 8 },
        ])("should not run one outline through another: $what", ({ low, high, solids, area }) => {
            // Act
            const result = built(section("low", 0, ...low), section("high", 10, ...high), loft);

            // Assert
            const { shape } = result.parts[0]!;
            expect(result.report[2]!.messages).toEqual([]);
            expect([solidsOf(shape), volumeOf(shape)]).toEqual([solids, expect.closeTo(area * Math.PI * 10, 4)]);
        });

        it.each([1, -1])("should turn a duct a quarter without a twist, its end sketch facing %s along the way", facing => {
            // Arrange
            const start = section("low", 0, square("rim", -5, -5, 10));
            const end = sketch("high", { frame: { origin: [20, 0, 20], normal: [facing, 0, 0], direction: [0, 1, 0] } }, square("rim", -5, -5, 10));

            // Act
            const result = built(start, end, loft);

            // Assert
            expect(result.report[2]!.messages).toEqual([]);
            expect(volumeOf(result.parts[0]!.shape)).toBeCloseTo(2000, 4);
        });

        it.each<{ what: string; loops: Loop[] }>([
            { what: "no hole", loops: [square("rim", -3, -3, 6)] },
            { what: "a second outline", loops: [square("rim", -3, -3, 6), circle("apart", 30, 0, 2)] },
        ])("should name the sketch that has $what where the first has one hole", ({ loops }) => {
            // Act
            const result = built(section("low", 0, square("rim", -5, -5, 10), circle("bore", 0, 0, 2)), section("high", 10, ...loops), loft);

            // Assert
            expect(result.report[2]!.messages).toEqual(["/features/2/profiles/1: the sketch \"high\" has not as many holes or separate outlines as \"low\": draw the same number of them in every sketch of the loft"]);
        });
    });

    it("should point a pocket at the extrude that takes every outline", () => {
        // Arrange
        const bolts = sketch("bolts", { face: { of: "plate", role: "end" } }, circle("a", 10, 10, 2), circle("b", 30, 10, 2));

        // Act
        const result = built(...PLATE, bolts, { id: "holes", type: "pocket", profile: "bolts", body: "plate", through: true });

        // Assert
        expect(result.report[3]!.messages).toEqual(["/features/3/profile: the sketch \"bolts\" draws 2 separate outlines and this feature takes one: draw the others in sketches of their own, or use an extrude, which takes them all"]);
    });

    describe("revolve", () => {
        const axis = { origin: [0, 0, 0] as [number, number, number], direction: [0, 1, 0] as [number, number, number] };

        it("should turn every outline about the axis into one body", () => {
            // Arrange
            const profile = sketch("base", { plane: "XY" }, square("low", 10, 0, 2), square("high", 10, 6, 2));

            // Act
            const result = built(profile, { id: "rings", type: "revolve", profile: "base", axis });

            // Assert
            const part = result.parts[0]!;
            expect(solidsOf(part.shape)).toBe(2);
            expect(volumeOf(part.shape)).toBeCloseTo(2 * Math.PI * (144 - 100) * 2, 5);
            expect(["rings:side:base.low", "rings:side:base.high"].map(name => facesNamed(part, name))).toEqual([1, 1]);
        });

        it("should fuse outlines that turn through the same space, so their volume counts once", () => {
            // Arrange
            const profile = sketch("base", { plane: "XY" }, square("right", 10, 0, 2), square("left", -13, 1, 2));

            // Act
            const result = built(profile, { id: "ring", type: "revolve", profile: "base", axis });

            // Assert
            const part = result.parts[0]!;
            const shared = Math.PI * (144 - 121);
            expect(result.report[1]!.status).toBe("ok");
            expect(solidsOf(part.shape)).toBe(1);
            expect(volumeOf(part.shape)).toBeCloseTo(2 * Math.PI * (144 - 100) + 2 * Math.PI * (169 - 121) - shared, 4);
        });

        it.each([180, 200, 270, -180, -270])("should close the ring two outlines across the axis make together over %d degrees", angle => {
            // Arrange
            const profile = sketch("base", { plane: "XY" }, square("right", 10, 0, 2), square("left", -12, 0, 2));

            // Act
            const result = built(profile, { id: "ring", type: "revolve", profile: "base", axis, angle });

            // Assert
            const { shape } = result.parts[0]!;
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(solidsOf(shape)).toBe(1);
            expect(volumeOf(shape)).toBeCloseTo(2 * Math.PI * (144 - 100), 4);
        });

        it("should cut the ring two half turns close from a plate, leaving the disc inside it", () => {
            // Arrange
            const plate: Feature[] = [sketch("base", { plane: "XZ" }, square("rim", -20, -20, SIZE)), { id: "plate", type: "extrude", profile: "base", distance: 2, direction: [0, 1, 0] }];
            const halves = sketch("halves", { plane: "XY" }, square("right", 10, 0, 2), square("left", -12, 0, 2));

            // Act
            const result = built(...plate, halves, { id: "cut", type: "revolve", profile: "halves", axis, angle: 180, body: "plate", join: "cut" });

            // Assert
            expect(result.report[3]!.messages).toEqual([]);
            expect(solidsOf(result.parts[0]!.shape)).toBe(2);
            expect(volumeOf(result.parts[0]!.shape)).toBeCloseTo(2 * SIZE * SIZE - 2 * Math.PI * (144 - 100), 4);
        });

        it("should cut the rings of several outlines from a body, what they share once", () => {
            // Arrange
            const shaft: Feature[] = [sketch("round", { plane: "XZ" }, circle("rim", 0, 0, 12)), { id: "shaft", type: "extrude", profile: "round", distance: 20 }];
            const grooves = sketch("grooves", { plane: "XY" }, square("first", 10, 4, 3), square("second", -13, 5, 3));

            // Act
            const result = built(...shaft, grooves, { id: "cut", type: "revolve", profile: "grooves", axis, body: "shaft", join: "cut" });

            // Assert
            expect(result.report[3]!.messages).toEqual([]);
            expect(volumeOf(result.parts[0]!.shape)).toBeCloseTo(Math.PI * 144 * 20 - Math.PI * (144 - 100) * 4, 4);
        });
    });
});
