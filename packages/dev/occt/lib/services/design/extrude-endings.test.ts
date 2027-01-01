import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import { IDLE_CUT_NOTE, NOTHING_LEFT_NOTE } from "./helpers";

type Feature = Models.OCCT.DesignFeature;
type Placement = Models.OCCT.DesignSketchPlacement;
type Extrude = Omit<Models.OCCT.DesignExtrudeFeature, "id" | "type" | "profile">;
type Built = Models.OCCT.DesignBuildResult<TopoDS_Shape>;
type Point = [number, number, number];

const PIN = Math.PI;

const square = (id: string, on: Placement, size = 20): Feature => ({
    id, type: "sketch", on, start: [-size / 2, -size / 2],
    pen: [{ type: "hLine", length: size }, { type: "vLine", length: size }, { type: "hLine", length: -size }, { type: "close" }],
});
const plate = (id: string, z: number, thickness: number): Feature[] => [square(`${id}Base`, { plane: "XY", offset: z }), { id, type: "extrude", profile: `${id}Base`, distance: thickness }];
const circle = (id: string, on: Placement, centre: [number, number] = [0, 0], radius = 1): Feature => ({ id, type: "sketch", on, pen: [{ type: "circle", id: "wall", centre, radius }] });
const alongX = (id: string, z: number, radius: number, extrude: Partial<Extrude> = {}): Feature[] => [
    circle(`${id}Base`, { frame: { origin: [-10, 0, z], normal: [1, 0, 0], direction: [0, 1, 0] } }, [0, 0], radius), { id, type: "extrude", profile: `${id}Base`, distance: 20, ...extrude },
];
const face = (of: string, role: string): Models.OCCT.DesignFaceReference => ({ of, role });
const pin = (extrude: Extrude): Feature => ({ id: "pin", type: "extrude", profile: "round", ...extrude });

const cone: Feature[] = [
    { id: "slice", type: "sketch", on: { plane: "XZ" }, start: [0, 0], pen: [{ type: "line", to: [10, 0] }, { type: "line", id: "slope", to: [0, -10] }, { type: "close" }] },
    { id: "cone", type: "revolve", profile: "slice", axis: { origin: [0, 0, 0], direction: [0, 0, 1] } },
];
const floor = plate("floor", 0, 5);
const roof = plate("roof", 20, 5);
const onFloor = circle("round", { face: face("floor", "end") });
const tilted: Feature[] = [...roof, { id: "tilt", type: "transform", body: "roof", rotate: [30, 0, 0], pivot: [0, 0, 20] }];
const bored: Feature[] = [...plate("block", 0, 20), ...alongX("bore", 10, 4, { body: "block", join: "cut" })];

describe("where a design extrude ends", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const build = (...features: Feature[]): Built => occt.design.build({ document: { schemaVersion: 1, features } });
    const partOf = (result: Built, id: string): Built["parts"][number] => result.parts.find(part => part.id === id)!;
    const volumeOf = (result: Built, id: string): number => occt.shapes.solid.getSolidsVolumes({ shapes: occt.shapes.solid.getSolids({ shape: partOf(result, id).shape }) }).reduce((sum, volume) => sum + volume, 0);
    const countsOf = (result: Built, id: string, ...names: string[]): number[] => names.map(name => partOf(result, id).faceNames.filter(faceNames => faceNames.includes(name)).length);
    const messagesOf = (result: Built): string[] => result.report.flatMap(({ id, messages }) => messages.map(message => `${id}: ${message}`));
    const problemsOf = (...features: Feature[]): string[] => occt.design.validate({ document: { schemaVersion: 1, features } }).map(({ path, message }) => `${path}: ${message}`);
    const spanOf = (result: Built, id: string, axis: 0 | 1 | 2): number[] => {
        const { min, max } = occt.analysis.measure.tightBoundingBox({ shape: partOf(result, id).shape });
        return [min[axis], max[axis]];
    };

    describe("until a face", () => {
        it("should reach a flat face of another body, naming its ends and its side", () => {
            // Act
            const result = build(...floor, ...roof, onFloor, pin({ until: face("roof", "start") }));

            // Assert
            expect(messagesOf(result)).toStrictEqual([]);
            expect(volumeOf(result, "pin")).toBeCloseTo(15 * PIN, 6);
            expect(countsOf(result, "pin", "pin:start", "pin:end", "pin:side:round.wall")).toStrictEqual([1, 1, 1]);
            expect(occt.shapeFix.isValid({ shape: partOf(result, "pin").shape })).toBe(true);
        });

        it("should be cut to the slope of a tilted face", () => {
            // Act
            const result = build(...floor, ...tilted, circle("round", { face: face("floor", "end") }, [0, 6]), pin({ until: face("roof", "start") }));

            // Assert
            const height = 15 + 6 * Math.tan(Math.PI / 6);
            expect(volumeOf(result, "pin")).toBeCloseTo(height * PIN, 6);
            expect(spanOf(result, "pin", 2)[1]).toBeCloseTo(20 + 7 * Math.tan(Math.PI / 6), 5);
        });

        it("should follow a round face, whichever side of it the sketch is on", () => {
            // Arrange
            const below = circle("round", { plane: "XY" });
            const inside = circle("round", { plane: "XY", offset: 20 });

            // Act
            const [onto, within] = [below, inside].map(drawn => volumeOf(build(...alongX("tube", 20, 5), drawn, pin({ until: face("tube", "side") })), "pin"));

            // Assert
            const roundEnd = 5 * PIN - within!;
            expect(onto).toBeCloseTo(15 * PIN + roundEnd, 5);
            expect(roundEnd).toBeGreaterThan(0.05);
            expect(roundEnd).toBeLessThan(0.1 * PIN);
        });

        it.each<{ what: string; features: Feature[]; reach: number }>([
            { what: "the bottom of a round groove from above it", features: [...plate("block", 0, 20), ...alongX("groove", 20, 5, { body: "block", join: "cut" }), circle("round", { plane: "XY", offset: 30 }), pin({ until: face("groove", "side"), flip: true })], reach: 15 },
            { what: "a round groove as it goes on past the block's end", features: [...plate("block", 0, 20), ...alongX("groove", 20, 5, { body: "block", join: "cut" }), circle("round", { plane: "XY", offset: 30 }, [14, 0]), pin({ until: face("groove", "side"), flip: true })], reach: 15 },
            { what: "the slope of a cone from above its tip", features: [...cone, circle("round", { plane: "XY", offset: 30 }, [3, 0]), pin({ until: { of: "cone", role: "side", from: "slice.slope" }, flip: true })], reach: 6 },
        ])("should end at $what, not at a part of its surface the body does not have", ({ features, reach }) => {
            // Act
            const result = build(...features);

            // Assert
            expect(messagesOf(result)).toStrictEqual([]);
            expect(spanOf(result, "pin", 2)).toStrictEqual([expect.closeTo(reach, 4), expect.closeTo(30, 5)]);
            expect(occt.shapeFix.isValid({ shape: partOf(result, "pin").shape })).toBe(true);
        });

        it.each([{ z: 40, flip: true }, { z: 0, flip: false }])("should end in one face on a rod it meets from z $z, wherever the rod's seam runs", ({ z, flip }) => {
            // Act
            const result = build(...alongX("rod", 20, 5), square("round", { plane: "XY", offset: z }, 8), pin({ until: face("rod", "side"), ...(flip ? { flip } : {}) }));

            // Assert
            expect(messagesOf(result)).toStrictEqual([]);
            expect(countsOf(result, "pin", "pin:start", "pin:end")).toStrictEqual([1, 1]);
        });

        const slotted = (tilt: number): Feature[] => [...roof, ...alongX("slot", 20, 3, { body: "roof", join: "cut" }), { id: "tilt", type: "transform", body: "roof", rotate: [tilt, 0, 0], pivot: [0, 0, 20] }];

        it.each<{ what: string; features: Feature[]; height: number }>([
            { what: "one of two faces in one plane", features: [...slotted(45), circle("round", { plane: "XY", offset: 20 }, [0, 5])], height: 5 },
            { what: "the other of two faces in one plane", features: [...slotted(-45), circle("round", { plane: "XY", offset: 20 }, [0, -5])], height: 5 },
            { what: "a tilted face that only goes on above the sketch", features: [square("roofBase", { plane: "XY", offset: 20 }, 10), { id: "roof", type: "extrude", profile: "roofBase", distance: 5 }, { id: "tilt", type: "transform", body: "roof", rotate: [45, 0, 0], pivot: [0, 0, 20] }, circle("round", { plane: "XY", offset: 24 }, [0, 20])], height: 16 },
        ])("should reach $what", ({ features, height }) => {
            // Act
            const result = build(...features, pin({ until: face("roof", "start") }));

            // Assert
            expect(messagesOf(result)).toStrictEqual([]);
            expect(volumeOf(result, "pin")).toBeCloseTo(height * PIN, 5);
        });

        it("should end at the face as it goes on past its own edges, when the sketch is wider", () => {
            // Arrange
            const wide = square("round", { plane: "XY" }, 60);

            // Act
            const result = build(...roof, wide, pin({ until: face("roof", "start") }));

            // Assert
            expect(volumeOf(result, "pin")).toBeCloseTo(60 * 60 * 20, 4);
            expect(countsOf(result, "pin", "pin:end")).toStrictEqual([1]);
        });

        it("should go against the sketch's normal with flip, and along a direction of its own", () => {
            // Arrange
            const under = circle("round", { plane: "XY", offset: 18 });

            // Act
            const down = build(...floor, under, pin({ until: face("floor", "end"), flip: true }));
            const slanted = build(...roof, circle("round", { plane: "XY" }), pin({ until: face("roof", "start"), direction: [1, 0, 1] }));

            // Assert
            expect(volumeOf(down, "pin")).toBeCloseTo(13 * PIN, 6);
            expect(volumeOf(slanted, "pin")).toBeCloseTo(20 * PIN, 6);
            expect(spanOf(slanted, "pin", 0).map(value => Number(value.toFixed(4)))).toStrictEqual([-1, 21]);
        });

        it("should end every outline of the sketch at the face, each at its own height", () => {
            // Arrange
            const two: Feature = { id: "round", type: "sketch", on: { face: face("floor", "end") }, loops: [-4, 4].map((y, index) => ({ pen: [{ type: "circle", id: `hole${index}`, centre: [0, y], radius: 1 }] })) };

            // Act
            const result = build(...floor, ...tilted, two, pin({ until: face("roof", "start") }));

            // Assert
            const lower = 15 - 4 * Math.tan(Math.PI / 6);
            const upper = 15 + 4 * Math.tan(Math.PI / 6);
            expect(volumeOf(result, "pin")).toBeCloseTo((lower + upper) * PIN, 6);
            expect(countsOf(result, "pin", "pin:end", "pin:side:round.hole0", "pin:side:round.hole1")).toStrictEqual([2, 1, 1]);
        });

        it("should join the body the face belongs to, and be built again when that body moves", () => {
            // Arrange
            const post = (z: number): Built => build(...floor, ...plate("shelf", z, 5), onFloor, pin({ until: face("shelf", "start"), body: "floor" }));

            // Act
            const [low, high] = [post(10), post(30)].map(result => volumeOf(result, "floor"));

            // Assert
            expect([low, high]).toStrictEqual([2000 + 5 * PIN, 2000 + 25 * PIN].map(value => expect.closeTo(value, 5)));
        });

        it("should take several faces that lie in one plane as one", () => {
            // Arrange
            const split = [...roof, ...alongX("slot", 20, 3, { body: "roof", join: "cut" })];

            // Act
            const result = build(...floor, ...split, onFloor, pin({ until: face("roof", "start") }));

            // Assert
            expect(countsOf(result, "roof", "roof:start")).toStrictEqual([2]);
            expect(volumeOf(result, "pin")).toBeCloseTo(15 * PIN, 6);
        });

        it.each<{ what: string; features: Feature[]; problem: string }>([
            { what: "a face behind the sketch", features: [...floor, ...roof, onFloor, pin({ until: face("roof", "start"), flip: true })], problem: "/features/5/until: the face lies on the other side of the sketch, or in its plane: leave flip out to go to the other side" },
            { what: "the face the sketch lies on", features: [...floor, onFloor, pin({ until: face("floor", "end") })], problem: "/features/3/until: the face lies on the other side of the sketch, or in its plane: set flip to go to the other side" },
            { what: "a face along the way it goes", features: [...floor, circle("round", { plane: "XY" }), pin({ until: { of: "floor", role: "side", filter: { select: "extreme", direction: [1, 0, 0] } } })], problem: "/features/3/until: the face runs along the extrude, so the extrude never meets it" },
            { what: "a round face the sketch reaches past", features: [...alongX("tube", 20, 5), square("round", { plane: "XY" }), pin({ until: face("tube", "side") })], problem: "/features/3/until: the face, extended as far as it goes, does not stop the whole sketch" },
            { what: "a face that crosses the sketch", features: [...alongX("tube", 2, 5), square("round", { plane: "XY" }), pin({ until: face("tube", "side") })], problem: "/features/3/until: the face, extended, runs through the sketch itself: draw the sketch to one side of it" },
            { what: "a direction that runs along the sketch", features: [...roof, circle("round", { plane: "XY" }), pin({ until: face("roof", "start"), direction: [1, 0, 0] })], problem: "/features/3/direction: the direction runs along the sketch, so the extrude would never leave its plane" },
            { what: "a sketch with no closed outline", features: [...roof, { id: "round", type: "sketch", on: { plane: "XY" }, start: [-3, 0], face: false, pen: [{ type: "hLine", length: 6 }] }, pin({ until: face("roof", "start") })], problem: "/features/3/profile: only a closed outline can end at a face: close the sketch \"round\", or give a distance" },
        ])("should refuse $what", ({ features, problem }) => {
            // Act
            const result = build(...features);

            // Assert
            expect(messagesOf(result)).toStrictEqual([`pin: ${problem}`]);
        });
    });

    describe("until the next faces", () => {
        it.each<{ from: string; on: Placement; removed: number; messages: string[] }>([
            { from: "the top of a block down into the hole across it", on: { face: face("block", "end") }, removed: 6, messages: [] },
            { from: "a plane above it, taking nothing but air, and say so", on: { plane: "XY", offset: 30 }, removed: 0, messages: [`pin: ${IDLE_CUT_NOTE}`] },
        ])("should cut from $from", ({ on, removed, messages }) => {
            // Arrange
            const whole = volumeOf(build(...bored), "block");

            // Act
            const result = build(...bored, circle("round", on), pin({ untilNext: true, flip: true, body: "block", join: "cut" }));

            // Assert
            const cut = whole - volumeOf(result, "block");
            expect(cut).toBeGreaterThanOrEqual(removed * PIN - 1e-6);
            expect(cut).toBeLessThan((removed + 0.1) * PIN);
            expect(messagesOf(result)).toStrictEqual(messages);
        });

        it("should go on round an opening narrower than the sketch, to what stops all of it", () => {
            // Arrange
            const through = build(...bored, circle("round", { face: face("block", "end") }, [0, 0], 6), pin({ through: true, flip: true, body: "block", join: "cut" }));

            // Act
            const next = build(...bored, circle("round", { face: face("block", "end") }, [0, 0], 6), pin({ untilNext: true, flip: true, body: "block", join: "cut" }));

            // Assert
            expect(volumeOf(next, "block")).toBeCloseTo(volumeOf(through, "block"), 5);
        });

        it("should say so when an intersection leaves nothing of the body", () => {
            // Act
            const result = build(...floor, circle("round", { plane: "XY", offset: -3 }), pin({ untilNext: true, body: "floor", join: "intersect" }));

            // Assert
            expect(messagesOf(result)).toStrictEqual([`pin: ${NOTHING_LEFT_NOTE}`]);
        });

        it("should cut the part of a sketch that lies over the body and leave the rest", () => {
            // Act
            const result = build(...floor, circle("round", { face: face("floor", "end") }, [10, 0], 2), pin({ untilNext: true, flip: true, body: "floor", join: "cut" }));

            // Assert
            expect(messagesOf(result)).toStrictEqual([]);
            expect(volumeOf(result, "floor")).toBeCloseTo(2000 - 5 * 2 * PIN, 5);
        });

        it("should name the walls it leaves on each of two legs it cuts at once", () => {
            // Arrange
            const outlined = (id: string, on: Placement, [left, bottom]: [number, number], [right, top]: [number, number]): Feature => ({
                id, type: "sketch", on, start: [left, bottom],
                pen: [{ type: "line", id: "bottom", to: [right, bottom] }, { type: "line", id: "right", to: [right, top] }, { type: "line", id: "top", to: [left, top] }, { type: "line", id: "left", to: [left, bottom] }, { type: "close" }],
            });
            const legs: Feature[] = [...plate("block", 0, 20), outlined("slotBase", { frame: { origin: [0, 0, 0], normal: [0, -1, 0], direction: [1, 0, 0] } }, [-2, 5], [2, 20]), { id: "slot", type: "extrude", profile: "slotBase", distance: 40, symmetric: true, body: "block", join: "cut" }];

            // Act
            const result = build(...legs, outlined("round", { plane: "XY", offset: 10 }, [-6, -3], [6, 3]), pin({ untilNext: true, body: "block", join: "cut" }));

            // Assert
            expect(messagesOf(result)).toStrictEqual([]);
            expect(volumeOf(result, "block")).toBeCloseTo(20 * 20 * 20 - 4 * 15 * 20 - 2 * 4 * 6 * 10, 5);
            expect(countsOf(result, "block", "pin:start", "pin:side:round.left", "pin:side:round.right", "pin:side:round.top", "pin:side:round.bottom")).toStrictEqual([2, 1, 1, 2, 2]);
        });

        it("should take only its own sweep where the body has a bevelled hole beside it", () => {
            // Arrange
            const corners: [number, number][] = [[42, 0], [42, 6], [30, 6], [30, 33], [12, 33], [12, 6], [0, 6]];
            const stand: Feature[] = [
                { id: "outline", type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [0, -1, 0], direction: [1, 0, 0] } }, start: [0, 0], pen: [...corners.map((to, index) => ({ type: "line" as const, id: `side${index}`, to })), { type: "close" }] },
                { id: "stand", type: "extrude", profile: "outline", distance: 14 },
            ];
            const drilled = (id: string, origin: Point, normal: Point, direction: Point): Feature[] =>
                [circle(`${id}Outline`, { frame: { origin, normal, direction } }), { id, type: "extrude", profile: `${id}Outline`, untilNext: true, flip: true, body: "stand", join: "cut" }];

            const foot = drilled("foot", [6, -7, 6], [0, 0, 1], [1, 0, 0]);
            const bevel: Feature = { id: "bevel", type: "chamfer", body: "stand", distance: 0.5, edges: { between: [{ of: "stand", role: "side", from: "outline.side6" }, { of: "foot", role: "side" }], count: 1 } };

            // Act
            const [before, result] = [[], drilled("post", [12, -7, 25], [-1, 0, 0], [0, 0, 1])].map(extra => build(...stand, ...foot, bevel, ...extra));

            // Assert
            expect(messagesOf(result!)).toStrictEqual([]);
            expect(volumeOf(before!, "stand") - volumeOf(result!, "stand")).toBeCloseTo(18 * PIN, 5);
        });

        it("should grow across a gap to the far wall and join the two", () => {
            // Arrange
            const channel: Feature[] = [...plate("block", 0, 20), square("gapBase", { plane: "XY", offset: 5 }, 10), { id: "gap", type: "extrude", profile: "gapBase", distance: 8, body: "block", join: "cut" }];

            // Act
            const [open, filled] = [[], [circle("round", { plane: "XY", offset: 5 }), pin({ untilNext: true, body: "block" })]].map(extra => volumeOf(build(...channel, ...extra), "block"));

            // Assert
            expect(filled! - open!).toBeCloseTo(8 * PIN, 5);
        });

        it.each<{ what: string; features: Feature[]; problem: string }>([
            { what: "a body wholly behind it", features: [...floor, onFloor, pin({ untilNext: true, body: "floor", join: "cut" })], problem: "/features/3/untilNext: the whole body lies on the other side of the sketch: set flip to go that way" },
            { what: "a sketch with nothing ahead of it", features: [...floor, circle("round", { plane: "XY", offset: -3 }, [40, 0]), pin({ untilNext: true, body: "floor", join: "cut" })], problem: "/features/3/untilNext: nothing of the body lies ahead of the sketch to stop at: set flip to go the other way, or give a distance" },
            { what: "a boss with part of its sketch past the body's edge", features: [...floor, circle("round", { plane: "XY", offset: -3 }, [10, 0]), pin({ untilNext: true, body: "floor" })], problem: "/features/3/untilNext: part of the sketch has nothing of the body ahead of it to stop at: draw it within the body's outline, or give a distance" },
        ])("should refuse $what", ({ features, problem }) => {
            // Act
            const result = build(...features);

            // Assert
            expect(messagesOf(result)).toStrictEqual([`pin: ${problem}`]);
        });
    });

    describe("to both sides", () => {
        it.each([{ distance: 7, span: [-3, 7] }, { distance: -7, span: [-7, 3] }])("should go a second distance the other way from $distance", ({ distance, span }) => {
            // Act
            const result = build(circle("round", { plane: "XY" }), pin({ distance, secondDistance: 3 }));

            // Assert
            expect(volumeOf(result, "pin")).toBeCloseTo(10 * PIN, 6);
            expect(spanOf(result, "pin", 2)).toStrictEqual(span.map(value => expect.closeTo(value, 5)));
            expect(countsOf(result, "pin", "pin:start", "pin:end")).toStrictEqual([1, 1]);
        });

        it("should go a second distance back while it goes through the body", () => {
            // Act
            const result = build(...plate("block", 0, 20), circle("round", { plane: "XY", offset: 12 }), pin({ through: true, secondDistance: 4, body: "block", join: "cut" }));

            // Assert
            expect(volumeOf(result, "block")).toBeCloseTo(8000 - 12 * PIN, 5);
        });

        it("should refuse a second distance that is not above 0", () => {
            // Act
            const result = build(circle("round", { plane: "XY" }), pin({ distance: 7, secondDistance: -3 }));

            // Assert
            expect(messagesOf(result)).toStrictEqual(["pin: /features/1/secondDistance: the second distance is above 0, not -3: it goes the other way from the first by itself"]);
        });

        const ring = (turn: Partial<Models.OCCT.DesignRevolveFeature>): Feature[] => [circle("round", { plane: "XZ" }, [5, 0]), { id: "ring", type: "revolve", profile: "round", axis: { origin: [1, 0, 0], direction: [0, 0, 1] }, ...turn }];
        const at = (degrees: number, radius: number): Point => [1 + radius * Math.cos(degrees * Math.PI / 180), radius * Math.sin(degrees * Math.PI / 180), 0];

        it.each([
            { turn: { angle: 90, symmetric: true }, from: -45, to: 45 },
            { turn: { angle: 60, secondAngle: 30 }, from: -30, to: 60 },
            { turn: { angle: -60, secondAngle: 30 }, from: -60, to: 30 },
        ])("should turn from $from to $to degrees for $turn", ({ turn, from, to }) => {
            // Act
            const result = build(...ring(turn));

            // Assert
            const { shape } = partOf(result, "ring");
            const inside = [from + 1, to - 1, from - 1, to + 1].map(degrees => occt.shapes.solid.filterSolidPoints({ shape, points: [at(degrees, 4)], keepIn: true, keepOn: false, keepOut: false, keepUnknown: false }).length);
            expect(inside).toStrictEqual([1, 1, 0, 0]);
            expect(volumeOf(result, "ring")).toBeCloseTo(90 / 360 * 2 * Math.PI * 4 * PIN, 6);
            expect(countsOf(result, "ring", "ring:start", "ring:end")).toStrictEqual([1, 1]);
        });

        it.each([-30, 350])("should refuse a second angle of %d beside an angle of 60", secondAngle => {
            // Act
            const result = build(...ring({ angle: 60, secondAngle }));

            // Assert
            expect(messagesOf(result)).toStrictEqual([`ring: /features/1/secondAngle: the second angle is above 0 and at most a whole turn together with the first, not ${secondAngle}: it turns the other way from the first by itself`]);
        });

        it("should refuse a second angle beside a whole turn or a symmetric one, before it builds", () => {
            // Act
            const found = [{ secondAngle: 30 }, { angle: 90, secondAngle: 30, symmetric: true }].flatMap(turn => problemsOf(...ring(turn)));

            // Assert
            expect(found).toStrictEqual([
                "/features/1/secondAngle: without an angle a revolve is a whole turn, which leaves nothing for a second: give the angle too",
                "/features/1/secondAngle: a revolve that is symmetric turns as far to both sides: give a second angle or symmetric, not both",
            ]);
        });
    });

    it.each<{ what: string; extrude: Extrude; problem: string }>([
        { what: "the next faces of no body", extrude: { untilNext: true }, problem: "untilNext: an extrude ends at the next faces of the body it changes: name the body, or end it at one face with until" },
        { what: "a face to both sides", extrude: { until: face("floor", "start"), symmetric: true }, problem: "symmetric: an extrude that ends at a face goes one way from its sketch: leave symmetric out" },
        { what: "a second distance beside a face", extrude: { until: face("floor", "start"), secondDistance: 2 }, problem: "secondDistance: an extrude that ends at a face goes one way from its sketch: add another extrude for the other side" },
        { what: "a second distance beside symmetric", extrude: { distance: 4, secondDistance: 2, symmetric: true }, problem: "secondDistance: an extrude that is symmetric goes as far to both sides: give a second distance or symmetric, not both" },
    ])("should refuse $what before it builds", ({ extrude, problem }) => {
        // Act
        const found = problemsOf(...floor, onFloor, pin(extrude));

        // Assert
        expect(found).toStrictEqual([`/features/3/${problem}`]);
    });

    it("should refuse to repeat an extrude that ends at the next faces", () => {
        // Act
        const found = problemsOf(...bored, circle("round", { face: face("block", "end") }), pin({ untilNext: true, flip: true, body: "block", join: "cut" }), { id: "row", type: "linearPattern", body: "block", features: ["pin"], direction: [0, 1, 0], spacing: 3, count: 2 });

        // Assert
        expect(found).toStrictEqual(["/features/6/features/0: \"pin\" cannot be repeated: it ends at a face, which its copies do not have: give it a distance"]);
    });
});
