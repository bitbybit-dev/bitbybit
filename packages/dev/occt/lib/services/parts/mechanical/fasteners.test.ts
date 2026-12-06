import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../../occ-service";
import type * as Inputs from "../../../api/inputs";
import { BaseBitByBit, InputError, Inputs as BaseInputs } from "@bitbybit-dev/base";
import type * as Models from "../../../api/models";

const M = BaseInputs.Engineering.isoThreadSizeEnum;

describe("OCCT parts: fasteners", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        const kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const box = (shape: TopoDS_Shape): Inputs.Base.Point3 => {
        const measured = occt.analysis.measure.tightBoundingBox({ shape });
        return [measured.max[0] - measured.min[0], measured.max[2] - measured.min[2], measured.max[1] - measured.min[1]];
    };

    const namesEveryFaceOnce = (made: Models.OCCT.ShapeWithRoles<TopoDS_Shape>): boolean => {
        const faces = occt.shapes.face.getFaces({ shape: made.shape }).length;
        const named = Object.values(made.roles).flat().sort((a, b) => a - b);
        return JSON.stringify(named) === JSON.stringify(Array.from({ length: faces }, (_, index) => index));
    };

    const heightRangeOf = (made: Models.OCCT.ShapeWithRoles<TopoDS_Shape>, role: string): [number, number] => {
        const boxes = (made.roles[role] ?? []).map(index => occt.analysis.measure.tightBoundingBox({ shape: occt.shapes.face.getFace({ shape: made.shape, index }) }));
        return [Math.min(...boxes.map(each => each.min[1])), Math.max(...boxes.map(each => each.max[1]))];
    };

    describe("socket head cap screws", () => {
        it("should make an ISO 4762 M5 screw 40 long: an 8.5 head 5 high above its frame and the shank below", () => {
            // Act
            const screw = occt.parts.mechanical.fasteners.iso.socketHeadCapScrew({ size: M.m5, length: 40 });

            // Assert
            const [width, depth, height] = box(screw);
            expect(occt.shapeFix.isValid({ shape: screw })).toBe(true);
            expect(width).toBeCloseTo(8.5, 3);
            expect(depth).toBeCloseTo(8.5, 3);
            expect(height).toBeCloseTo(45, 3);
        });

        it("should name every face once, threading the last 22 from the tip and leaving the shank above it plain", () => {
            // Act
            const made = occt.parts.mechanical.fasteners.iso.socketHeadCapScrewWithRoles({ size: M.m5, length: 40 });

            // Assert
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(Object.keys(made.roles).sort()).toEqual(["end", "head", "recess", "seat", "shank", "thread"]);
            expect(made.roles["recess"]).toHaveLength(7);
            const [threadFrom, threadTo] = heightRangeOf(made, "thread");
            expect(threadTo - threadFrom).toBeCloseTo(22 - 0.4906, 2);
            expect(heightRangeOf(made, "shank")[1]).toBeCloseTo(0, 6);
        });

        it("should thread a short screw to its head, leaving no shank", () => {
            // Act
            const made = occt.parts.mechanical.fasteners.iso.socketHeadCapScrewWithRoles({ size: M.m5, length: 16 });

            // Assert
            expect(made.roles["shank"]).toBeUndefined();
            expect(heightRangeOf(made, "thread")[1]).toBeCloseTo(0, 6);
        });

        it("should model a cap screw's thread when asked, keeping its head and its recess", () => {
            // Arrange
            const cosmetic = occt.parts.mechanical.fasteners.iso.socketHeadCapScrewWithRoles({ size: M.m4, length: 12 });

            // Act
            const modelled = occt.parts.mechanical.fasteners.iso.socketHeadCapScrewWithRoles({ size: M.m4, length: 12, modelledThread: true });

            // Assert
            expect(occt.shapeFix.isValid({ shape: modelled.shape })).toBe(true);
            expect(namesEveryFaceOnce(modelled)).toBe(true);
            expect(occt.shapes.solid.getSolidVolume({ shape: modelled.shape })).toBeLessThan(occt.shapes.solid.getSolidVolume({ shape: cosmetic.shape }));
            expect(modelled.roles["recess"]?.length).toBe(cosmetic.roles["recess"]?.length);
            expect(modelled.roles["seat"]?.length).toBe(1);
        }, 120_000);

        it("should sit on its frame, the head along the normal and its seat the frame itself", () => {
            // Arrange
            const frame: Inputs.Base.Frame = { origin: [1, 2, 3], normal: [0, 1, 0], direction: [1, 0, 0] };

            // Act
            const made = occt.parts.mechanical.fasteners.iso.socketHeadCapScrewWithRoles({ size: M.m3, length: 10, frame });

            // Assert
            const measured = occt.analysis.measure.tightBoundingBox({ shape: made.shape });
            expect(measured.min[1]).toBeCloseTo(2 - 10, 3);
            expect(measured.max[1]).toBeCloseTo(2 + 3, 3);
            expect(made.frames["seat"]).toEqual(frame);
        });
    });

    describe("flat head screws", () => {
        const U = BaseInputs.Engineering.ansiThreadSizeEnum;

        it("should make an ISO 10642 M6 screw 20 long overall, its 13.44 head lying below its frame and the shank below that", () => {
            // Act
            const screw = occt.parts.mechanical.fasteners.iso.flatHeadScrew({ size: M.m6, length: 20 });

            // Assert
            const [width, depth, height] = box(screw);
            const measured = occt.analysis.measure.tightBoundingBox({ shape: screw });
            expect(occt.shapeFix.isValid({ shape: screw })).toBe(true);
            expect([width, depth, height].map(each => Number(each.toFixed(3)))).toEqual([13.44, 13.44, 20]);
            expect(measured.max[1]).toBeCloseTo(0, 6);
        });

        it("should name every face once: the flat top, the recess, the cone it seats on, the plain shank and the last 24 threaded", () => {
            // Act
            const made = occt.parts.mechanical.fasteners.iso.flatHeadScrewWithRoles({ size: M.m6, length: 40 });

            // Assert
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(Object.keys(made.roles).sort()).toEqual(["end", "recess", "seat", "shank", "thread", "top"]);
            expect([made.roles["top"]?.length, made.roles["recess"]?.length, made.roles["seat"]?.length]).toEqual([1, 7, 1]);
            expect(heightRangeOf(made, "seat").map(each => Number(each.toFixed(6)))).toEqual([-3.72, 0]);
            expect(heightRangeOf(made, "shank").map(each => Number(each.toFixed(6)))).toEqual([-16, -3.72]);
            expect(heightRangeOf(made, "thread")[1]).toBeCloseTo(-16, 6);
        });

        it("should make an ASME B18.3 5/16 screw 1 long threaded to its head, its head 0.656 across with an 82 degree cone down to the 0.3125 body, not to the 0.198 the table rounds its height to", () => {
            // Arrange
            const seatDepth = (0.656 - 0.3125) / 2 / Math.tan(new BaseBitByBit().math.degToRad({ number: 41 }));

            // Act
            const made = occt.parts.mechanical.fasteners.ansi.flatHeadScrewWithRoles({ size: U.in5_16, length: 1 });

            // Assert
            const [width, , height] = box(made.shape);
            expect([width, height].map(each => Number(each.toFixed(6)))).toEqual([0.656, 1]);
            expect(made.roles["shank"]).toBeUndefined();
            expect(heightRangeOf(made, "seat")).toEqual([expect.closeTo(-seatDepth, 9), expect.closeTo(0, 9)]);
            expect(heightRangeOf(made, "thread")[1]).toBeCloseTo(-seatDepth, 9);
        });

        it("should model a flat head screw's thread when asked, keeping its top, its recess and its seat", () => {
            // Arrange
            const cosmetic = occt.parts.mechanical.fasteners.iso.flatHeadScrewWithRoles({ size: M.m4, length: 12 });

            // Act
            const modelled = occt.parts.mechanical.fasteners.iso.flatHeadScrewWithRoles({ size: M.m4, length: 12, modelledThread: true });

            // Assert
            expect(occt.shapeFix.isValid({ shape: modelled.shape })).toBe(true);
            expect(namesEveryFaceOnce(modelled)).toBe(true);
            expect(occt.shapes.solid.getSolidVolume({ shape: modelled.shape })).toBeLessThan(occt.shapes.solid.getSolidVolume({ shape: cosmetic.shape }));
            expect([modelled.roles["top"]?.length, modelled.roles["recess"]?.length, modelled.roles["seat"]?.length]).toEqual([1, 7, 1]);
        }, 120_000);

        it("should lie with its top on its frame, the shank along the normal's opposite and its top frame the frame itself", () => {
            // Arrange
            const frame: Inputs.Base.Frame = { origin: [1, 2, 3], normal: [0, 1, 0], direction: [1, 0, 0] };

            // Act
            const made = occt.parts.mechanical.fasteners.iso.flatHeadScrewWithRoles({ size: M.m3, length: 10, frame });

            // Assert
            const measured = occt.analysis.measure.tightBoundingBox({ shape: made.shape });
            expect([measured.min[1], measured.max[1]].map(each => Number(each.toFixed(6)))).toEqual([2 - 10, 2]);
            expect(made.frames["top"]).toEqual(frame);
        });

        it("should refuse a screw too short for its head and its tip, and a size the table does not give", () => {
            // Arrange
            const base = new BaseBitByBit();
            const thread = base.engineering.mechanical.threads.iso.thread({ size: M.m6 });
            const shortest = base.math.roundAndRemoveTrailingZeros({ number: 3.72 + thread.diameter - thread.minorDiameter, decimalPlaces: 6 });

            // Act
            const short = (): unknown => occt.parts.mechanical.fasteners.iso.flatHeadScrew({ size: M.m6, length: 4 });
            const small = (): unknown => occt.parts.mechanical.fasteners.ansi.flatHeadScrew({ size: U.n2, length: 0.5 });

            // Assert
            expect(short).toThrow(InputError);
            expect(short).toThrow(`\`length\` is too short for the head and the chamfer at the tip: make it more than ${String(shortest)}.`);
            expect(small).toThrow("`size` is #2, and flat head cap screws here come in #4, #5, #6, #8, #10, 1/4, 5/16, 3/8, 7/16, 1/2, 5/8, 3/4.");
        });
    });

    describe("hexagon bolts, nuts and washers", () => {
        it("should make an M8 bolt's head 13 across its flats with a flat facing the frame's direction, threaded to the head unless asked otherwise", () => {
            // Act
            const full = occt.parts.mechanical.fasteners.iso.hexBoltWithRoles({ size: M.m8, length: 40 });
            const part = occt.parts.mechanical.fasteners.iso.hexBoltWithRoles({ size: M.m8, length: 40, fullyThreaded: false });

            // Assert
            const [width, depth, height] = box(full.shape);
            expect(width).toBeCloseTo(13, 3);
            expect(depth).toBeCloseTo(13 * 2 / Math.sqrt(3), 2);
            expect(height).toBeCloseTo(45.3, 3);
            expect(namesEveryFaceOnce(full) && namesEveryFaceOnce(part)).toBe(true);
            expect(full.roles["shank"]).toBeUndefined();
            expect(heightRangeOf(part, "shank")).toEqual([expect.closeTo(-18, 3), expect.closeTo(0, 6)]);
        });

        it("should model the thread when asked, cutting only the threaded length, so a bolt not threaded to its head shows its plain shank", () => {
            // Arrange
            const slab = (from: number, to: number): TopoDS_Shape => occt.shapes.solid.createBox({ width: 20, length: 20, height: to - from, center: [0, (from + to) / 2, 0], originOnCenter: true });
            const within = (shape: TopoDS_Shape, from: number, to: number): number => occt.shapes.solid.getSolidVolume({ shape: occt.booleans.intersection({ shapes: [shape, slab(from, to)], keepEdges: false }) });
            const cosmetic = occt.parts.mechanical.fasteners.iso.hexBolt({ size: M.m5, length: 30, fullyThreaded: false });

            // Act
            const full = occt.parts.mechanical.fasteners.iso.hexBoltWithRoles({ size: M.m5, length: 30, modelledThread: true });
            const part = occt.parts.mechanical.fasteners.iso.hexBoltWithRoles({ size: M.m5, length: 30, fullyThreaded: false, modelledThread: true });

            // Assert
            expect(occt.shapeFix.isValid({ shape: full.shape }) && occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
            expect(namesEveryFaceOnce(full) && namesEveryFaceOnce(part)).toBe(true);
            expect(full.roles["shank"]).toBeUndefined();
            const [shankFrom, shankTo] = heightRangeOf(part, "shank");
            expect(shankFrom).toBeLessThanOrEqual(-14 + 1e-6);
            expect(shankFrom).toBeGreaterThan(-14 - 0.8);
            expect(shankTo).toBeCloseTo(0, 6);
            expect(heightRangeOf(part, "thread")).toEqual([expect.closeTo(-30, 1), expect.closeTo(-14, 6)]);
            expect(heightRangeOf(part, "end")[1]).toBeLessThan(-29.5);
            expect((part.roles["thread"] ?? []).length).toBeGreaterThan(1);
            expect(within(part.shape, -13.9, -0.1)).toBeCloseTo(within(cosmetic, -13.9, -0.1), 6);
            expect(within(full.shape, -13.9, -0.1)).toBeLessThan(within(cosmetic, -13.9, -0.1));
            expect(within(full.shape, 0, 10)).toBeCloseTo(within(cosmetic, 0, 10), 6);
            expect(within(part.shape, -29, -15)).toBeLessThan(within(cosmetic, -29, -15));
        }, 120_000);

        it("should make an M8 nut 6.8 high with its hole at the nominal diameter, so the bolt of its size runs through it without a clash", () => {
            // Arrange
            const bolt = occt.parts.mechanical.fasteners.iso.hexBolt({ size: M.m8, length: 40 });

            // Act
            const made = occt.parts.mechanical.fasteners.iso.hexNutWithRoles({ size: M.m8, frame: { origin: [0, -30, 0], normal: [0, 1, 0], direction: [1, 0, 0] } });

            // Assert
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(Object.keys(made.roles).sort()).toEqual(["seat", "side", "thread", "top"]);
            expect(box(made.shape)[2]).toBeCloseTo(6.8, 3);
            const common = occt.booleans.intersection({ shapes: [bolt, made.shape], keepEdges: false });
            const shared = occt.shapes.solid.getSolids({ shape: common }).reduce((sum, solid) => sum + occt.shapes.solid.getSolidVolume({ shape: solid }), 0);
            expect(shared).toBeLessThan(1e-6);
        });

        it("should make an M8 washer of the size ISO 7089 gives it", () => {
            // Act
            const made = occt.parts.mechanical.fasteners.iso.washerWithRoles({ size: M.m8 });

            // Assert
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(occt.shapes.solid.getSolidVolume({ shape: made.shape })).toBeCloseTo(Math.PI * (8 * 8 - 4.2 * 4.2) * 1.6, 3);
            expect(Object.fromEntries(Object.entries(made.roles).map(([role, faces]) => [role, faces.length]))).toEqual({ seat: 1, top: 1, bore: 1, rim: 1 });
        });
    });

    describe("flange bolts and nuts", () => {
        const U = BaseInputs.Engineering.ansiThreadSizeEnum;
        const rounded = (values: number[]): number[] => values.map(each => Number(each.toFixed(6)));
        const seatArea = (made: Models.OCCT.ShapeWithRoles<TopoDS_Shape>): number => occt.shapes.face.getFaceArea({ shape: occt.shapes.face.getFace({ shape: made.shape, index: made.roles["seat"]![0]! }) });

        it("should make an ISO 4162 M8 bolt 30 long: a 10 hexagon on a 17 flange, 38.5 tall, plain for the 8 under its flange above the 22 of thread", () => {
            // Act
            const made = occt.parts.mechanical.fasteners.iso.flangeBoltWithRoles({ size: M.m8, length: 30 });

            // Assert
            expect(occt.shapeFix.isValid({ shape: made.shape })).toBe(true);
            expect(rounded(box(made.shape))).toEqual([17, 17, 38.5]);
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(Object.keys(made.roles).sort()).toEqual(["end", "head", "seat", "shank", "thread"]);
            expect(made.roles["seat"]).toHaveLength(1);
            expect(seatArea(made)).toBeCloseTo(Math.PI * (8.5 * 8.5 - 4 * 4), 6);
            expect(rounded(heightRangeOf(made, "shank"))).toEqual([-8, 0]);
            expect(heightRangeOf(made, "thread")[1]).toBeCloseTo(-8, 6);
            expect(heightRangeOf(made, "head")[1]).toBeCloseTo(8.5, 6);
        });

        it("should thread a flange bolt to its flange when asked, and model its thread keeping the flange's face its one seat", () => {
            // Arrange
            const cosmetic = occt.parts.mechanical.fasteners.iso.flangeBolt({ size: M.m6, length: 16 });

            // Act
            const full = occt.parts.mechanical.fasteners.iso.flangeBoltWithRoles({ size: M.m6, length: 40, fullyThreaded: true });
            const modelled = occt.parts.mechanical.fasteners.iso.flangeBoltWithRoles({ size: M.m6, length: 16, modelledThread: true });

            // Assert
            expect(full.roles["shank"]).toBeUndefined();
            expect(heightRangeOf(full, "thread")[1]).toBeCloseTo(0, 6);
            expect(occt.shapeFix.isValid({ shape: modelled.shape })).toBe(true);
            expect(namesEveryFaceOnce(modelled)).toBe(true);
            expect(occt.shapes.solid.getSolidVolume({ shape: modelled.shape })).toBeLessThan(occt.shapes.solid.getSolidVolume({ shape: cosmetic }));
            expect(modelled.roles["seat"]).toHaveLength(1);
        }, 120_000);

        it("should make an ISO 4161 M8 nut 8 high on a 17.9 flange, its seat the frame, which the flange bolt of its size runs through without a clash", () => {
            // Arrange
            const bolt = occt.parts.mechanical.fasteners.iso.flangeBolt({ size: M.m8, length: 30 });
            const frame: Inputs.Base.Frame = { origin: [0, -20, 0], normal: [0, 1, 0], direction: [1, 0, 0] };

            // Act
            const made = occt.parts.mechanical.fasteners.iso.flangeNutWithRoles({ size: M.m8, frame });

            // Assert
            expect(occt.shapeFix.isValid({ shape: made.shape })).toBe(true);
            expect(rounded(box(made.shape))).toEqual([17.9, 17.9, 8]);
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(Object.keys(made.roles).sort()).toEqual(["seat", "side", "thread", "top"]);
            expect(seatArea(made)).toBeCloseTo(Math.PI * (8.95 * 8.95 - 4 * 4), 6);
            expect(made.frames["seat"]).toEqual(frame);
            const common = occt.booleans.intersection({ shapes: [bolt, made.shape], keepEdges: false });
            const shared = occt.shapes.solid.getSolids({ shape: common }).reduce((sum, solid) => sum + occt.shapes.solid.getSolidVolume({ shape: solid }), 0);
            expect(shared).toBeLessThan(1e-6);
        });

        it("should make an ASME 5/16 flange screw 1 long, its flange 0.68 across and 1.32 tall overall, and the 5/16 flange nut 0.283 high", () => {
            // Act
            const screw = occt.parts.mechanical.fasteners.ansi.flangeBoltWithRoles({ size: U.in5_16, length: 1 });
            const nut = occt.parts.mechanical.fasteners.ansi.flangeNutWithRoles({ size: U.in5_16 });

            // Assert
            expect(occt.shapeFix.isValid({ shape: screw.shape }) && occt.shapeFix.isValid({ shape: nut.shape })).toBe(true);
            expect(rounded(box(screw.shape))).toEqual([0.68, 0.68, 1.32]);
            expect(rounded(box(nut.shape))).toEqual([0.68, 0.68, 0.283]);
            expect(namesEveryFaceOnce(screw) && namesEveryFaceOnce(nut)).toBe(true);
            expect([screw.roles["seat"]?.length, nut.roles["seat"]?.length]).toEqual([1, 1]);
        });

        it("should thread an ASME 5/16 flange screw 2 long for the 0.875 a hex cap screw has, or to its flange when asked", () => {
            // Act
            const partly = occt.parts.mechanical.fasteners.ansi.flangeBoltWithRoles({ size: U.in5_16, length: 2 });
            const fully = occt.parts.mechanical.fasteners.ansi.flangeBoltWithRoles({ size: U.in5_16, length: 2, fullyThreaded: true });

            // Assert
            expect(rounded(heightRangeOf(partly, "shank"))).toEqual([-1.125, 0]);
            expect(heightRangeOf(partly, "thread")[1]).toBeCloseTo(-1.125, 6);
            expect(fully.roles["shank"]).toBeUndefined();
            expect(heightRangeOf(fully, "thread")[1]).toBeCloseTo(0, 6);
        });

        it("should make the M8 bolt 10 long and the M8 nut when given nothing", () => {
            // Act
            const bolt = occt.parts.mechanical.fasteners.iso.flangeBolt({});
            const nut = occt.parts.mechanical.fasteners.iso.flangeNut({});

            // Assert
            expect(rounded(box(bolt))).toEqual([17, 17, 18.5]);
            expect(rounded(box(nut))).toEqual([17.9, 17.9, 8]);
        });

        it("should refuse a size the flange tables do not give", () => {
            // Act
            const bolt = (): unknown => occt.parts.mechanical.fasteners.iso.flangeBolt({ size: M.m20, length: 40 });
            const nut = (): unknown => occt.parts.mechanical.fasteners.iso.flangeNut({ size: M.m4 });
            const screw = (): unknown => occt.parts.mechanical.fasteners.ansi.flangeBolt({ size: U.n10, length: 1 });
            const inchNut = (): unknown => occt.parts.mechanical.fasteners.ansi.flangeNut({ size: U.n4 });

            // Assert
            expect(bolt).toThrow("`size` is M20, and hexagon flange bolts here run from M5 to M16.");
            expect(nut).toThrow("`size` is M4, and hexagon nuts with flange here run from M5 to M20.");
            expect(screw).toThrow("`size` is #10, and hex flange screws here run from 1/4 to 3/4.");
            expect(inchNut).toThrow("`size` is #4, and hex flange nuts here run from #6 to 3/4.");
        });
    });

    describe("set screws and dowel pins", () => {
        it("should make an M4 set screw threaded its whole length with a recess in its top end, and refuse one too short for them", () => {
            // Act
            const made = occt.parts.mechanical.fasteners.iso.setScrewWithRoles({ size: M.m4, length: 6 });

            // Assert
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(Object.keys(made.roles).sort()).toEqual(["end", "recess", "thread", "top"]);
            expect(box(made.shape)[2]).toBeCloseTo(6, 3);
            expect(() => occt.parts.mechanical.fasteners.iso.setScrew({ size: M.m4, length: 2 })).toThrow("`length`");
        });

        it.each(["flat", "cone", "dog", "cup"] as const)("should make an M5 set screw 10 long with a %s point, valid, its point the bottom of the screw", point => {
            // Act
            const made = occt.parts.mechanical.fasteners.iso.setScrewWithRoles({ size: M.m5, length: 10, point: BaseInputs.Engineering.isoSetScrewPointEnum[point] });

            // Assert
            expect(occt.shapeFix.isValid({ shape: made.shape })).toBe(true);
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(box(made.shape)[2]).toBeCloseTo(10, 3);
            expect(heightRangeOf(made, "end")[0]).toBeCloseTo(-10, 3);
        });

        it("should give a dog point its dog, a cup its recess and a cone its taper, each taking a different share of the screw", () => {
            // Act
            const volumes = (["flat", "cone", "dog", "cup"] as const).map(point => occt.shapes.solid.getSolidVolume({ shape: occt.parts.mechanical.fasteners.iso.setScrew({ size: M.m5, length: 10, point: BaseInputs.Engineering.isoSetScrewPointEnum[point] }) }));
            const dog = occt.parts.mechanical.fasteners.iso.setScrewWithRoles({ size: M.m5, length: 10, point: BaseInputs.Engineering.isoSetScrewPointEnum.dog });

            // Assert
            expect(new Set(volumes.map(volume => volume.toFixed(3))).size).toBe(4);
            expect(volumes[1]).toBeLessThan(volumes[0]!);
            expect(box(occt.shapes.face.getFace({ shape: dog.shape, index: dog.roles["end"]![0]! }))[0]).toBeLessThanOrEqual(3.5 + 1e-6);
        });

        it("should make the M8 ISO 7090 washer chamfered on the face away from its seat, and refuse a chamfered M4", () => {
            // Act
            const plain = occt.parts.mechanical.fasteners.iso.washer({ size: M.m8 });
            const made = occt.parts.mechanical.fasteners.iso.washerWithRoles({ size: M.m8, chamfered: true });
            const small = (): unknown => occt.parts.mechanical.fasteners.iso.washer({ size: M.m4, chamfered: true });

            // Assert
            expect(occt.shapeFix.isValid({ shape: made.shape })).toBe(true);
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(occt.shapes.solid.getSolidVolume({ shape: made.shape })).toBeLessThan(occt.shapes.solid.getSolidVolume({ shape: plain }));
            expect(made.roles["rim"]).toHaveLength(2);
            expect(small).toThrow("ISO 7090 starts at M5");
        });

        it("should make a dowel pin with chamfered ends, its side one face", () => {
            // Act
            const made = occt.parts.mechanical.fasteners.dowelPinWithRoles({ diameter: 4, length: 16 });

            // Assert
            expect(namesEveryFaceOnce(made)).toBe(true);
            expect(made.roles["side"]).toHaveLength(1);
            expect(occt.shapes.solid.getSolidVolume({ shape: made.shape })).toBeLessThan(Math.PI * 4 * 16);
            expect(occt.shapes.solid.getSolidVolume({ shape: made.shape })).toBeGreaterThan(Math.PI * 4 * 15);
        });
    });

    describe("refusals", () => {
        it("should refuse a size it does not know and a length of 0", () => {
            // Act & Assert
            expect(() => occt.parts.mechanical.fasteners.iso.hexNut({ size: "M7" as BaseInputs.Engineering.isoThreadSizeEnum })).toThrow("`size`");
            expect(() => occt.parts.mechanical.fasteners.iso.socketHeadCapScrew({ size: M.m3, length: 0 })).toThrow("`length`");
            expect(() => occt.parts.mechanical.fasteners.dowelPin({ diameter: 4, length: 0.5 })).toThrow("`length`");
        });
    });

    describe("kernel objects left after a refusal or a failure", () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("should refuse a modelled thread that is not a flag before it builds the screw, leaving no solid behind", () => {
            // Arrange
            const solids: TopoDS_Shape[] = [];
            const fromFaces = occt.shapes.solid.fromFaces.bind(occt.shapes.solid);
            vi.spyOn(occt.shapes.solid, "fromFaces").mockImplementation(inputs => {
                const made = fromFaces(inputs);
                solids.push(made);
                return made;
            });
            const notAFlag: unknown = "yes";

            // Act
            const refused = (): unknown => occt.parts.mechanical.fasteners.iso.socketHeadCapScrew({ size: M.m3, length: 10, modelledThread: notAFlag as boolean });

            // Assert
            expect(refused).toThrow(InputError);
            expect(refused).toThrow("modelledThread");
            expect(solids.filter(shape => !shape.isDeleted())).toEqual([]);
        });

        it("should release a nut's turned profile when its hexagon cannot be made", () => {
            // Arrange
            const turned: TopoDS_Shape[] = [];
            const revolve = occt.operations.revolve.bind(occt.operations);
            vi.spyOn(occt.operations, "revolve").mockImplementation(inputs => {
                const made = revolve(inputs);
                turned.push(made);
                return made;
            });
            vi.spyOn(occt.operations, "extrude").mockImplementationOnce(() => {
                throw new Error("no prism this time");
            });

            // Act
            const failed = (): unknown => occt.parts.mechanical.fasteners.iso.hexNut({ size: M.m8 });

            // Assert
            expect(failed).toThrow("no prism this time");
            expect(turned).toHaveLength(1);
            expect(turned.filter(shape => !shape.isDeleted())).toEqual([]);
        });

        it("should release a socket screw's head rim when its socket cannot be drawn", () => {
            // Arrange
            const circles: TopoDS_Shape[] = [];
            const createCircleWire = occt.shapes.wire.createCircleWire.bind(occt.shapes.wire);
            vi.spyOn(occt.shapes.wire, "createCircleWire").mockImplementation(inputs => {
                const made = createCircleWire(inputs);
                circles.push(made);
                return made;
            });
            vi.spyOn(occt.shapes.wire, "createPolygonWire").mockImplementationOnce(() => {
                throw new Error("no hexagon this time");
            });

            // Act
            const failed = (): unknown => occt.parts.mechanical.fasteners.iso.socketHeadCapScrew({ size: M.m3, length: 10 });

            // Assert
            expect(failed).toThrow("no hexagon this time");
            expect(circles).toHaveLength(1);
            expect(circles.filter(shape => !shape.isDeleted())).toEqual([]);
        });

        it("should release a flange bolt's head when its shank cannot be turned", () => {
            // Arrange
            const made: TopoDS_Shape[] = [];
            const revolve = occt.operations.revolve.bind(occt.operations);
            const getSolids = occt.shapes.solid.getSolids.bind(occt.shapes.solid);
            let turns = 0;
            vi.spyOn(occt.operations, "revolve").mockImplementation(inputs => {
                turns += 1;
                if (turns === 3) {
                    throw new Error("no shank this time");
                }
                const shape = revolve(inputs);
                made.push(shape);
                return shape;
            });
            vi.spyOn(occt.shapes.solid, "getSolids").mockImplementation(inputs => {
                const solids = getSolids(inputs);
                made.push(...solids);
                return solids;
            });

            // Act
            const failed = (): unknown => occt.parts.mechanical.fasteners.iso.flangeBolt({ size: M.m8, length: 30 });

            // Assert
            expect(failed).toThrow("no shank this time");
            expect(made.length).toBeGreaterThan(2);
            expect(made.filter(shape => !shape.isDeleted())).toEqual([]);
        });

        it("should release a flange nut's hexagon and its flange when the two cannot be joined", () => {
            // Arrange
            const made: TopoDS_Shape[] = [];
            const revolve = occt.operations.revolve.bind(occt.operations);
            const getSolids = occt.shapes.solid.getSolids.bind(occt.shapes.solid);
            vi.spyOn(occt.operations, "revolve").mockImplementation(inputs => {
                const shape = revolve(inputs);
                made.push(shape);
                return shape;
            });
            vi.spyOn(occt.shapes.solid, "getSolids").mockImplementation(inputs => {
                const solids = getSolids(inputs);
                made.push(...solids);
                return solids;
            });
            vi.spyOn(occt.booleans, "union").mockImplementationOnce(() => {
                throw new Error("no union this time");
            });

            // Act
            const failed = (): unknown => occt.parts.mechanical.fasteners.iso.flangeNut({ size: M.m8 });

            // Assert
            expect(failed).toThrow("no union this time");
            expect(made.length).toBeGreaterThan(2);
            expect(made.filter(shape => !shape.isDeleted())).toEqual([]);
        });

        it("should release every face of a part it names when naming one of them fails", () => {
            // Arrange
            const listed: TopoDS_Shape[] = [];
            const getFaces = occt.shapes.face.getFaces.bind(occt.shapes.face);
            vi.spyOn(occt.shapes.face, "getFaces").mockImplementation(inputs => {
                const faces = getFaces(inputs);
                listed.push(...faces);
                return faces;
            });
            vi.spyOn(occt.analysis.surfaces, "surfaceType").mockImplementationOnce(() => {
                throw new Error("no surface this time");
            });

            // Act
            const failed = (): unknown => occt.parts.mechanical.fasteners.iso.washer({ size: M.m8 });

            // Assert
            expect(failed).toThrow("no surface this time");
            expect(listed.length).toBeGreaterThan(1);
            expect(listed.filter(face => !face.isDeleted())).toEqual([]);
        });
    });

    describe("units", () => {
        const inch = BaseInputs.Base.unitOfLengthEnum.inch;
        const volume = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });

        it("should make each ISO fastener in inches as its millimetre twin scaled down by 25.4, a modelled thread included", () => {
            // Arrange
            const fasteners = occt.parts.mechanical.fasteners.iso;
            const pairs: [TopoDS_Shape, TopoDS_Shape][] = [
                [fasteners.socketHeadCapScrew({ size: M.m5, length: 20 }), fasteners.socketHeadCapScrew({ size: M.m5, length: 20 / 25.4, unit: inch })],
                [fasteners.hexBolt({ size: M.m8, length: 30, modelledThread: true }), fasteners.hexBolt({ size: M.m8, length: 30 / 25.4, modelledThread: true, unit: inch })],
                [fasteners.hexNut({ size: M.m8 }), fasteners.hexNut({ size: M.m8, unit: inch })],
                [fasteners.flatHeadScrew({ size: M.m6, length: 20 }), fasteners.flatHeadScrew({ size: M.m6, length: 20 / 25.4, unit: inch })],
                [fasteners.flangeBolt({ size: M.m8, length: 30 }), fasteners.flangeBolt({ size: M.m8, length: 30 / 25.4, unit: inch })],
                [fasteners.flangeNut({ size: M.m8 }), fasteners.flangeNut({ size: M.m8, unit: inch })],
                [fasteners.washer({ size: M.m8, chamfered: true }), fasteners.washer({ size: M.m8, chamfered: true, unit: inch })],
                [fasteners.setScrew({ size: M.m5, length: 10, point: BaseInputs.Engineering.isoSetScrewPointEnum.cone }), fasteners.setScrew({ size: M.m5, length: 10 / 25.4, point: BaseInputs.Engineering.isoSetScrewPointEnum.cone, unit: inch })],
            ];

            // Act
            const ratios = pairs.map(([millimetres, inches]) => [...box(inches).map((side, axis) => side * 25.4 / box(millimetres)[axis]!), volume(inches) * 25.4 ** 3 / volume(millimetres)]);

            // Assert
            ratios.flat().forEach(ratio => expect(ratio).toBeCloseTo(1, 4));
            pairs.flat().forEach(shape => shape.delete());
        });
    });
});
