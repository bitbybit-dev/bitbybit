import { describe, expect, it } from "vitest";
import type { IsoSetScrewPoint } from "./fastener-types";
import { isoChamferedWasherSizes, isoClearanceHoleDiameter, isoFlangeBoltSizes, isoFlangeNutSizes, isoFlatHeadScrewSizes, isoHexBoltSizes, isoHexNutSizes, isoSetScrewSizes, isoSocketHeadCapScrewSizes, isoWasherSizes } from "./iso-fasteners";
import { isoThread, isoThreadSizes } from "../threads/iso-threads";
import { radiansOf } from "../services/helpers/geometry/scalars";
import type { IsoThreadSize } from "../threads/thread-types";

const listedOnly = <T>(sizes: readonly IsoThreadSize[], make: (size: IsoThreadSize) => T): T[] => sizes.flatMap(size => { try { return [make(size)]; } catch { return []; } });

describe("iso fasteners", () => {
    describe("holes and heads", () => {
        it("should give ISO 273's close, normal and loose clearance holes", () => {
            // Act & Assert
            expect([isoClearanceHoleDiameter("M6", "close"), isoClearanceHoleDiameter("M6", "normal"), isoClearanceHoleDiameter("M6", "loose")]).toEqual([6.4, 6.6, 7]);
            expect(() => isoClearanceHoleDiameter("M6", "snug" as "close")).toThrow("`fit`");
        });

        it("should size an M5 socket head cap screw's head, its socket, its thread and the counterbore for it", () => {
            // Act
            const screw = isoSocketHeadCapScrewSizes("M5");

            // Assert
            expect(screw).toEqual({ headDiameter: 8.5, headHeight: 5, socketSize: 4, socketDepth: 2.5, counterboreDiameter: 10, threadLength: 22, counterboreDepth: 5.5 });
        });

        it("should size an M6 countersunk head screw's 90 degree head, its socket, its thread and the countersink that takes it flush", () => {
            // Act
            const screw = isoFlatHeadScrewSizes("M6");

            // Assert
            expect(screw).toEqual({ headDiameter: 13.44, headHeight: 3.72, headAngle: 90, socketSize: 4, socketDepth: 2.2, threadLength: 24, countersinkDiameter: 13.44, countersinkAngle: 90 });
        });

        it("should give countersunk head screws the minimum socket depths and the thread lengths of ISO 10642's table, the non-preferred M14 among them", () => {
            // Act
            const read = (["M4", "M5", "M8", "M10", "M14", "M16", "M20"] as const).map(size => isoFlatHeadScrewSizes(size));

            // Assert
            expect(read.map(screw => screw.socketDepth)).toEqual([1.5, 1.9, 3, 3.6, 4.5, 4.8, 5.6]);
            expect(read.map(screw => screw.threadLength)).toEqual([20, 22, 28, 32, 40, 44, 52]);
            expect(isoFlatHeadScrewSizes("M14")).toEqual({ headDiameter: 30.8, headHeight: 8.4, headAngle: 90, socketSize: 10, socketDepth: 4.5, threadLength: 40, countersinkDiameter: 30.8, countersinkAngle: 90 });
        });

        it("should give every countersunk head screw from M3 to M20 a head whose cone runs from its diameter down to the thread's at its angle, and refuse the sizes outside", () => {
            // Arrange
            const listed = listedOnly(isoThreadSizes(), size => [size, isoFlatHeadScrewSizes(size)] as const);

            // Act
            const offCone = listed.map(([size, head]) => Math.abs(head.headHeight - (head.headDiameter - isoThread(size).diameter) / 2 / Math.tan(radiansOf(head.headAngle / 2))));

            // Assert
            expect(listed.map(([size]) => size)).toEqual(["M3", "M4", "M5", "M6", "M8", "M10", "M12", "M14", "M16", "M20"]);
            expect(Math.max(...offCone)).toBeLessThan(0.01);
            expect(() => isoFlatHeadScrewSizes("M2.5")).toThrow("`size` is M2.5, and countersunk head screws here run from M3 to M20.");
        });

        it("should thread more of a longer ISO 4014 bolt", () => {
            // Act
            const lengths = [100, 150, 250].map(length => isoHexBoltSizes("M10", length).threadLength);

            // Assert
            expect(lengths).toEqual([26, 32, 45]);
            expect(isoHexBoltSizes("M10", 50).acrossFlats).toBe(16);
            expect(() => isoHexBoltSizes("M10", 0)).toThrow("`length`");
        });

        it("should size an M12 nut and washer, and an M6 set screw's socket as deep as ISO gives a long screw and a short one", () => {
            // Act & Assert
            expect(isoHexNutSizes("M12")).toEqual({ acrossFlats: 18, height: 10.8 });
            expect(isoWasherSizes("M12")).toEqual({ innerDiameter: 13, outerDiameter: 24, thickness: 2.5 });
            expect(isoSetScrewSizes("M6", "flat").socketSize).toBe(3);
            expect(isoSetScrewSizes("M6", "flat").socketDepth).toBe(3.5);
            expect(isoSetScrewSizes("M6", "flat", 6).socketDepth).toBe(2);
        });

        it("should thread the M1.6 cap screw 15 long and the M8 28", () => {
            // Act & Assert
            expect(isoSocketHeadCapScrewSizes("M1.6").threadLength).toBe(15);
            expect(isoSocketHeadCapScrewSizes("M8").threadLength).toBe(28);
        });
    });

    describe("set screw points", () => {
        it.each([
            ["flat", 10, { pointDiameter: 3.5, pointAngle: 90, shortUpTo: 5 }],
            ["cone", 10, { pointDiameter: 1.25, pointAngle: 90, shortUpTo: 6 }],
            ["cone", 5, { pointDiameter: 1.25, pointAngle: 120, shortUpTo: 6 }],
            ["dog", 10, { pointDiameter: 3.5, pointAngle: 90, shortUpTo: 6 }],
            ["cup", 10, { pointDiameter: 2.5, pointAngle: 120, shortUpTo: 5 }],
        ] as const)("should give an M5 set screw's %s point at length %i as ISO 4026 to 4029 have it", (point, length, expected) => {
            // Act
            const sizes = isoSetScrewSizes("M5", point, length);

            // Assert
            expect(sizes).toMatchObject(expected);
            expect(sizes.pointLength).toBeGreaterThan(0);
        });

        it("should give a long dog its long length, a short one its short length, and a cup the depth its sharp rim gives", () => {
            // Arrange
            const root = isoThread("M5").minorDiameter;

            // Act
            const long = isoSetScrewSizes("M5", "dog", 10);
            const short = isoSetScrewSizes("M5", "dog", 6);
            const cup = isoSetScrewSizes("M5", "cup", 10);

            // Assert
            expect(long.pointLength).toBeCloseTo((root - 3.5) / 2 + 2.5, 5);
            expect(short.pointLength).toBeCloseTo((root - 3.5) / 2 + 1.25, 5);
            expect(cup.pointLength).toBeCloseTo(2.5 / 2 / Math.tan(Math.PI / 3), 5);
        });

        it("should refuse an M14 set screw, which ISO does not list", () => {
            // Act & Assert
            expect(() => isoSetScrewSizes("M14", "flat")).toThrow("`size` is M14, which ISO 4026 to 4029 give no set screw for.");
        });

        it("should refuse a point other than the four ISO gives", () => {
            // Act & Assert
            expect(() => isoSetScrewSizes("M5", "foo" as IsoSetScrewPoint)).toThrow("`point` is not one of flat, cone, dog, cup.");
        });
    });

    describe("chamfered washers", () => {
        it("should give an ISO 7090 washer the ISO 7089 sizes and a chamfer a quarter of its thickness high, and refuse one below M5", () => {
            // Act
            const washer = isoChamferedWasherSizes("M8");
            const small = (): unknown => isoChamferedWasherSizes("M4");

            // Assert
            expect(washer).toEqual({ innerDiameter: 8.4, outerDiameter: 16, thickness: 1.6, chamferHeight: 0.4, chamferWidth: 0.23094 });
            expect(small).toThrow("`size` is M4; ISO 7090 starts at M5.");
        });
    });
    describe("flange bolts and nuts", () => {
        it("should size an ISO 4162 M8 flange bolt's hexagon, flange and head, threading it as ISO 4014 threads a bolt", () => {
            // Act
            const short = isoFlangeBoltSizes("M8", 40);
            const long = isoFlangeBoltSizes("M8", 150);

            // Assert
            expect(short).toEqual({ acrossFlats: 10, flangeDiameter: 17, flangeThickness: 1.2, headHeight: 8.5, threadLength: 22 });
            expect(long.threadLength).toBe(28);
        });

        it("should size an ISO 4161 M8 nut with flange", () => {
            // Act
            const nut = isoFlangeNutSizes("M8");

            // Assert
            expect(nut).toEqual({ acrossFlats: 13, flangeDiameter: 17.9, flangeThickness: 1.2, height: 8 });
        });

        it("should give every listed flange bolt and nut a flange wider than its hexagon's corners and thinner than it is high", () => {
            // Arrange
            const sizes = isoThreadSizes();

            // Act
            const bolts = listedOnly(sizes, size => isoFlangeBoltSizes(size, 40));
            const nuts = listedOnly(sizes, isoFlangeNutSizes);

            // Assert
            expect([bolts.length, nuts.length]).toEqual([7, 8]);
            expect(bolts.every(bolt => bolt.flangeDiameter > bolt.acrossFlats * 2 / Math.sqrt(3) && bolt.flangeThickness < bolt.headHeight)).toBe(true);
            expect(nuts.every(nut => nut.flangeDiameter > nut.acrossFlats * 2 / Math.sqrt(3) && nut.flangeThickness < nut.height)).toBe(true);
        });

        it("should refuse a flange bolt or nut in a size its standard does not list, and a bolt no length long", () => {
            // Act & Assert
            expect(() => isoFlangeBoltSizes("M4", 20)).toThrow("`size` is M4, and hexagon flange bolts here run from M5 to M16.");
            expect(() => isoFlangeBoltSizes("M20", 40)).toThrow("M5 to M16");
            expect(() => isoFlangeBoltSizes("M8", 0)).toThrow("`length` is not more than 0.");
            expect(() => isoFlangeNutSizes("M24")).toThrow("`size` is M24, and hexagon nuts with flange here run from M5 to M20.");
        });
    });
});
