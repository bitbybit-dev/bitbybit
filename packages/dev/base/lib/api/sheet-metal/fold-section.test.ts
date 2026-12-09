import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { foldSection } from "./fold-section";
import type { BendDirection, FoldPosition, FoldSectionSpec } from "./sheet-metal-types";

const SQUARE: FoldSectionSpec = {
    thickness: 1,
    innerRadius: 1,
    angle: 90,
    kFactor: 0.5,
    direction: "up",
    position: "centerline",
    offset: 0,
    bendSegments: 2,
};

const SQUARE_ALLOWANCE = 0.75 * Math.PI;
const JOG_RISE = 3 * (1 - Math.SQRT1_2);
const JOG_ALLOWANCE = 0.375 * Math.PI;

const near = (point: Inputs.Base.Point2): Inputs.Base.Point2 => [expect.closeTo(point[0], 9) as number, expect.closeTo(point[1], 9) as number];

describe("fold sections", () => {
    describe("a fold", () => {
        it("should take the bend allowance of flat material, centred on the line", () => {
            // Act
            const section = foldSection(SQUARE);

            // Assert
            expect(section.band).toBeCloseTo(SQUARE_ALLOWANCE, 12);
            expect(section.from).toBeCloseTo(-SQUARE_ALLOWANCE / 2, 12);
            expect(section.inside[0]).toEqual(near([-SQUARE_ALLOWANCE / 2, 0]));
            expect(section.runs).toEqual([0]);
        });

        it("should start the bend at the line when the material lies outside it", () => {
            // Act
            const section = foldSection({ ...SQUARE, position: "bendOutside" });

            // Assert
            expect(section.from).toBe(0);
            expect(section.bends).toEqual([{ centre: near([0, 1]), innerRadius: 1, angle: 90, direction: "up" }]);
            expect(section.end.origin).toEqual(near([1, 1]));
        });

        it("should turn the side that moves up, its inside face toward the side that stays", () => {
            // Act
            const section = foldSection({ ...SQUARE, position: "bendOutside" });

            // Assert
            expect(section.end.along).toEqual(near([0, 1]));
            expect(section.end.normal).toEqual(near([1, 0]));
        });

        it("should turn the side that moves down about an axis below the sheet", () => {
            // Act
            const section = foldSection({ ...SQUARE, position: "bendOutside", direction: "down" });

            // Assert
            expect(section.bends).toEqual([{ centre: near([0, -2]), innerRadius: 1, angle: 90, direction: "down" }]);
            expect(section.end.origin).toEqual(near([2, -2]));
            expect(section.end.along).toEqual(near([0, -1]));
        });

        it("should take more flat material for a larger K-factor", () => {
            // Act
            const section = foldSection({ ...SQUARE, kFactor: 1 });

            // Assert
            expect(section.band).toBeCloseTo(Math.PI, 12);
        });
    });

    describe("a jog", () => {
        it("should turn back with a second bend, the side that moves running flat at the offset", () => {
            // Act
            const section = foldSection({ ...SQUARE, angle: 45, offset: 6, position: "bendOutside" });

            // Assert
            expect(section.bends.map(bend => bend.direction)).toEqual(["up", "down"]);
            expect(section.end.origin[1]).toBeCloseTo(6, 12);
            expect(section.end.along).toEqual(near([1, 0]));
            expect(section.end.normal).toEqual(near([0, -1]));
        });

        it("should take both bends' allowances and the run between them, centred on the line", () => {
            // Act
            const section = foldSection({ ...SQUARE, angle: 45, offset: 6 });

            // Assert
            const run = (6 - JOG_RISE) / Math.SQRT1_2;
            expect(section.runs).toEqual([expect.closeTo(run, 12) as number, 0]);
            expect(section.band).toBeCloseTo(2 * JOG_ALLOWANCE + run, 12);
            expect(section.from).toBeCloseTo(-section.band / 2, 12);
        });

        it("should make an offset of exactly the bends' rise with no run between them", () => {
            // Act
            const section = foldSection({ ...SQUARE, angle: 45, offset: JOG_RISE });

            // Assert
            expect(section.runs).toEqual([0, 0]);
            expect(section.band).toBeCloseTo(2 * JOG_ALLOWANCE, 12);
        });
    });

    describe("refusals", () => {
        it("should refuse an offset smaller than the jog's bends rise, by that rise", () => {
            // Act
            const low = (): unknown => foldSection({ ...SQUARE, angle: 45, offset: 0.5 });

            // Assert
            expect(low).toThrow("`offset`, 0.5, is smaller than the jog's two bends rise, 0.87868.");
        });

        it("should refuse a direction or position that is not one of its choices", () => {
            // Act
            const direction = (): unknown => foldSection({ ...SQUARE, direction: "UP" as BendDirection });
            const position = (): unknown => foldSection({ ...SQUARE, position: "middle" as FoldPosition });

            // Assert
            expect(direction).toThrow("`direction` is not one of up, down.");
            expect(position).toThrow("`position` is not one of centerline, bendOutside.");
        });

        it("should refuse a flat or folded-back bend, a radius of 0, an offset below 0, a K-factor past 1 and a bad count of segments", () => {
            // Act
            const flat = (): unknown => foldSection({ ...SQUARE, angle: 0 });
            const folded = (): unknown => foldSection({ ...SQUARE, angle: 180 });
            const sharp = (): unknown => foldSection({ ...SQUARE, innerRadius: 0 });
            const below = (): unknown => foldSection({ ...SQUARE, offset: -1 });
            const kFactor = (): unknown => foldSection({ ...SQUARE, kFactor: 1.5 });
            const segments = (): unknown => foldSection({ ...SQUARE, bendSegments: 0 });

            // Assert
            expect(flat).toThrow("`angle` does not lie between 0 and 180 degrees.");
            expect(folded).toThrow("`angle` does not lie between 0 and 180 degrees.");
            expect(sharp).toThrow("`innerRadius` is not more than 0.");
            expect(below).toThrow("`offset` is below 0.");
            expect(kFactor).toThrow("`kFactor` does not lie between 0 and 1.");
            expect(segments).toThrow("`bendSegments` is not a whole number from 1 to 360.");
        });
    });
});
