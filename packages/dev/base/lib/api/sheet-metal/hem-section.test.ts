import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { hemSection } from "./hem-section";
import type { BendDirection, HemPosition, HemSectionSpec, HemStyle } from "./sheet-metal-types";

const CLOSED: HemSectionSpec = {
    thickness: 1,
    style: "closed",
    direction: "up",
    position: "inside",
    gap: 0,
    radius: 1.5,
    angle: 225,
    bendSegments: 2,
};

const near = (point: Inputs.Base.Point2): Inputs.Base.Point2 => [expect.closeTo(point[0], 9) as number, expect.closeTo(point[1], 9) as number];

const last = (points: readonly Inputs.Base.Point2[]): Inputs.Base.Point2 => points[points.length - 1]!;

describe("hem sections", () => {
    describe("closed and open hems", () => {
        it("should fold back over the sheet a tenth of the thickness above it, five times the thickness long when the length is left out", () => {
            // Act
            const section = hemSection(CLOSED);

            // Assert
            expect(section.setback).toBeCloseTo(1.05, 12);
            expect(section.bends).toEqual([{ centre: near([-1.05, 0.05]), innerRadius: 0.05, angle: 180, direction: "up" }]);
            expect(section.runs).toEqual([expect.closeTo(3.95, 12) as number]);
            expect(section.end.origin).toEqual(near([-5, 0.1]));
            expect(section.end.along).toEqual(near([-1, 0]));
            expect(last(section.outside)).toEqual(near([-5, 1.1]));
        });

        it("should keep an inside hem's outer face flush with the edge, and start an outside one at the edge", () => {
            // Act
            const inside = hemSection(CLOSED);
            const outside = hemSection({ ...CLOSED, position: "outside" });

            // Assert
            expect(Math.max(...inside.outside.map(point => point[0]))).toBeCloseTo(0, 12);
            expect(outside.setback).toBe(0);
            expect(outside.inside[0]).toEqual([0, 0]);
            expect(Math.max(...outside.outside.map(point => point[0]))).toBeCloseTo(1.05, 12);
        });

        it("should read a length of 0 as left out, and measure a given one from the fold's outer face", () => {
            // Act
            const zero = hemSection({ ...CLOSED, length: 0 });
            const short = hemSection({ ...CLOSED, length: 4 });

            // Assert
            expect(zero.runs).toEqual([expect.closeTo(3.95, 12) as number]);
            expect(short.end.origin[0]).toBeCloseTo(-4, 12);
        });

        it.each([1, 0.0598])("should reach five times a thickness of %s when the length is left out, in every style that takes a length", (thickness) => {
            // Arrange
            const styles = ["closed", "open", "double"] as const;

            // Act
            const left = styles.map(style => hemSection({ ...CLOSED, thickness, style, gap: thickness / 2 }));
            const given = styles.map(style => hemSection({ ...CLOSED, thickness, style, gap: thickness / 2, length: 5 * thickness }));

            // Assert
            expect(left).toEqual(given);
        });

        it("should reach as far as the folds when a wide gap takes them past five thicknesses and the length is left out", () => {
            // Act
            const double = hemSection({ ...CLOSED, style: "double", gap: 2 });
            const doubleToReach = hemSection({ ...CLOSED, style: "double", gap: 2, length: 5.5 });
            const open = hemSection({ ...CLOSED, style: "open", gap: 10 });
            const openToReach = hemSection({ ...CLOSED, style: "open", gap: 10, length: 6 });

            // Assert
            expect(double).toEqual(doubleToReach);
            expect(double.runs).toEqual([0, 0]);
            expect(open).toEqual(openToReach);
            expect(open.runs).toEqual([0]);
        });

        it("should hold an open hem's layers the gap apart", () => {
            // Act
            const section = hemSection({ ...CLOSED, style: "open", gap: 2 });

            // Assert
            expect(section.bends[0]!.innerRadius).toBe(1);
            expect(section.end.origin).toEqual(near([-5, 2]));
        });

        it("should fold down under the sheet, its outside layer a tenth of the thickness below the sheet's", () => {
            // Act
            const section = hemSection({ ...CLOSED, direction: "down" });

            // Assert
            expect(section.bends[0]!.direction).toBe("down");
            expect(last(section.outside)).toEqual(near([-5, -1.1]));
            expect(section.end.origin).toEqual(near([-5, -2.1]));
        });
    });

    describe("teardrop and rolled hems", () => {
        it("should run a teardrop with no length as far as fits, ending a tenth of the thickness above the sheet", () => {
            // Act
            const section = hemSection({ ...CLOSED, style: "teardrop" });

            // Assert
            const fit = (1.5 * (1 + Math.SQRT1_2) - 0.1) / Math.SQRT1_2;
            expect(section.runs).toEqual([expect.closeTo(fit, 12) as number]);
            expect(section.end.origin[1]).toBeCloseTo(0.1, 12);
            expect(section.end.along).toEqual(near([-Math.SQRT1_2, -Math.SQRT1_2]));
        });

        it("should take a teardrop length up to the fit and refuse a longer one by the fit", () => {
            // Act
            const shorter = hemSection({ ...CLOSED, style: "teardrop", length: 2 });
            const longer = (): unknown => hemSection({ ...CLOSED, style: "teardrop", length: 4 });

            // Assert
            expect(shorter.runs).toEqual([2]);
            expect(longer).toThrow("`length`, 4, runs past 3.479899, the longest teardrop run that fits before it meets the sheet; give a shorter one, a larger `radius`, or leave it out.");
        });

        it("should fit a teardrop folded past three quarters of a turn by its outside layer, which comes down first", () => {
            // Act
            const section = hemSection({ ...CLOSED, style: "teardrop", radius: 2, angle: 300 });

            // Assert
            const fit = (2 - 1.5 - 0.1) / Math.sin(Math.PI / 3);
            expect(section.runs).toEqual([expect.closeTo(fit, 12) as number]);
        });

        it("should roll a fold of the radius and angle with no run, whatever the length", () => {
            // Act
            const section = hemSection({ ...CLOSED, style: "rolled", radius: 2, angle: 270, length: 30 });

            // Assert
            expect(section.bends).toEqual([{ centre: near([-3, 2]), innerRadius: 2, angle: 270, direction: "up" }]);
            expect(section.runs).toEqual([0]);
            expect(section.end.origin).toEqual(near([-5, 2]));
        });

        it("should refuse a teardrop of a half turn or less, a fold that comes back onto the sheet and a radius of 0", () => {
            // Act
            const halfTurn = (): unknown => hemSection({ ...CLOSED, style: "teardrop", angle: 180 });
            const backOntoSheet = (): unknown => hemSection({ ...CLOSED, style: "rolled", radius: 0.1, angle: 300 });
            const flat = (): unknown => hemSection({ ...CLOSED, style: "rolled", radius: 0 });

            // Assert
            expect(halfTurn).toThrow("`angle` is not more than 180 degrees; a teardrop hem folds past a half turn.");
            expect(backOntoSheet).toThrow("The hem's fold comes back onto the sheet; give `angle` a smaller value or `radius` a larger one.");
            expect(flat).toThrow("`radius` is not more than 0; a teardrop or rolled hem needs one.");
        });

        it("should refuse a rolled fold whose outside layer comes back onto the sheet, and one of no turn", () => {
            // Act
            const outsideOnSheet = (): unknown => hemSection({ ...CLOSED, style: "rolled", radius: 1, angle: 330 });
            const noTurn = (): unknown => hemSection({ ...CLOSED, style: "rolled", angle: 0 });

            // Assert
            expect(outsideOnSheet).toThrow("The hem's fold comes back onto the sheet; give `angle` a smaller value or `radius` a larger one.");
            expect(noTurn).toThrow("`angle` does not lie between 0 and 360 degrees.");
        });
    });

    describe("double hems", () => {
        it("should roll the edge over twice, three layers each a tenth of the thickness apart", () => {
            // Act
            const section = hemSection({ ...CLOSED, style: "double" });

            // Assert
            expect(section.setback).toBeCloseTo(1.6, 12);
            expect(section.bends.map(bend => bend.innerRadius)).toEqual([expect.closeTo(0.6, 12) as number, expect.closeTo(0.05, 12) as number]);
            expect(section.runs).toEqual([expect.closeTo(2.35, 12) as number, expect.closeTo(2.25, 12) as number]);
            expect(section.end.origin[1]).toBeCloseTo(1.1, 12);
            expect(last(section.outside)[1]).toBeCloseTo(0.1, 12);
            expect(section.end.along).toEqual(near([1, 0]));
        });

        it("should space the layers by a gap wider than the clearance", () => {
            // Act
            const section = hemSection({ ...CLOSED, style: "double", gap: 0.5 });

            // Assert
            expect(last(section.outside)[1]).toBeCloseTo(0.5, 12);
            expect(section.end.origin[1]).toBeCloseTo(1.5, 12);
        });
    });

    describe("refusals", () => {
        it("should refuse a hem shorter than its folds reach, by how far they reach", () => {
            // Act
            const closed = (): unknown => hemSection({ ...CLOSED, length: 0.5 });
            const double = (): unknown => hemSection({ ...CLOSED, style: "double", length: 2 });

            // Assert
            expect(closed).toThrow("`length`, 0.5, is shorter than the hem's folds reach, 1.05.");
            expect(double).toThrow("`length`, 2, is shorter than the hem's folds reach, 2.65.");
        });

        it("should refuse an open hem with no gap, a gap or length below 0 and a bad count of segments", () => {
            // Act
            const noGap = (): unknown => hemSection({ ...CLOSED, style: "open" });
            const negativeGap = (): unknown => hemSection({ ...CLOSED, gap: -1 });
            const negativeLength = (): unknown => hemSection({ ...CLOSED, length: -1 });
            const segments = (): unknown => hemSection({ ...CLOSED, bendSegments: 0.5 });

            // Assert
            expect(noGap).toThrow("`gap` is not more than 0; an open hem needs one.");
            expect(negativeGap).toThrow("`gap` is below 0.");
            expect(negativeLength).toThrow("`length` is below 0.");
            expect(segments).toThrow("`bendSegments` is not a whole number from 1 to 360.");
        });

        it("should refuse a style, direction or position that is not one of its choices", () => {
            // Act
            const style = (): unknown => hemSection({ ...CLOSED, style: "flat" as HemStyle });
            const direction = (): unknown => hemSection({ ...CLOSED, direction: "UP" as BendDirection });
            const position = (): unknown => hemSection({ ...CLOSED, position: "within" as HemPosition });

            // Assert
            expect(style).toThrow("`style` is not one of closed, open, teardrop, rolled, double.");
            expect(direction).toThrow("`direction` is not one of up, down.");
            expect(position).toThrow("`position` is not one of inside, outside.");
        });

        it("should refuse a thickness of 0 and a length that is not a number", () => {
            // Act
            const flat = (): unknown => hemSection({ ...CLOSED, thickness: 0 });
            const notNumber = (): unknown => hemSection({ ...CLOSED, length: Number.NaN });

            // Assert
            expect(flat).toThrow("`thickness` is not more than 0.");
            expect(notNumber).toThrow("`length` is NaN; a bend is made of finite numbers.");
        });
    });
});
