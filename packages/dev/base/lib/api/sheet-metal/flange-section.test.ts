import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { flangeSection } from "./flange-section";
import type { BendDirection, FlangeLengthReference, FlangePosition, FlangeSectionSpec } from "./sheet-metal-types";

const SQUARE: FlangeSectionSpec = {
    thickness: 1,
    innerRadius: 1,
    angle: 90,
    direction: "up",
    length: 10,
    lengthReference: "outerSharp",
    position: "materialInside",
    bendSegments: 2,
};

const near = (point: Inputs.Base.Point2): Inputs.Base.Point2 => [expect.closeTo(point[0], 9) as number, expect.closeTo(point[1], 9) as number];

describe("flange sections", () => {
    describe("a square flange", () => {
        it("should cut the sheet back by the outside setback and keep the flange's outer face flush with the edge", () => {
            // Act
            const section = flangeSection(SQUARE);

            // Assert
            expect(section.setback).toBeCloseTo(2, 12);
            expect(section.inside).toEqual([near([-2, 0]), near([-2 + Math.SQRT1_2, 1 - Math.SQRT1_2]), near([-1, 1]), near([-1, 9])]);
            expect(section.outside).toEqual([near([-2, -1]), near([-2 + 2 * Math.SQRT1_2, 1 - 2 * Math.SQRT1_2]), near([0, 1]), near([0, 9])]);
        });

        it("should measure the length from the outer sharp, where the sheet's outer face meets the flange's", () => {
            // Act
            const section = flangeSection(SQUARE);

            // Assert
            const outerSharp: Inputs.Base.Point2 = [0, -1];
            expect(section.outside[section.outside.length - 1]![1] - outerSharp[1]).toBeCloseTo(10, 12);
            expect(section.runs).toEqual([expect.closeTo(8, 12) as number]);
        });

        it("should end with the material running up and the outside layer toward the edge", () => {
            // Act
            const section = flangeSection(SQUARE);

            // Assert
            expect(section.end.origin).toEqual(near([-1, 9]));
            expect(section.end.along).toEqual(near([0, 1]));
            expect(section.end.normal).toEqual(near([1, 0]));
            expect(section.bends).toEqual([{ centre: near([-2, 1]), innerRadius: 1, angle: 90, direction: "up" }]);
        });

        it("should keep the two layers a thickness apart at every point", () => {
            // Act
            const section = flangeSection({ ...SQUARE, angle: 60, bendSegments: 7, profile: [{ angle: -120, length: 10, bendRadius: 2.5 }] });

            // Assert
            const gaps = section.inside.map((point, index) => Math.hypot(point[0] - section.outside[index]![0], point[1] - section.outside[index]![1]));
            expect(section.inside).toHaveLength(section.outside.length);
            expect(gaps.every(gap => Math.abs(gap - 1) < 1e-9)).toBe(true);
        });
    });

    describe("positions and references", () => {
        it("should put the inner face flush with the edge for material outside, and start the bend at the edge for bend outside", () => {
            // Act
            const outside = flangeSection({ ...SQUARE, position: "materialOutside" });
            const bend = flangeSection({ ...SQUARE, position: "bendOutside" });

            // Assert
            expect(outside.setback).toBeCloseTo(1, 12);
            expect(outside.inside[2]).toEqual(near([0, 1]));
            expect(bend.setback).toBe(0);
            expect(bend.inside[0]).toEqual([0, 0]);
        });

        it("should run the whole length past the tangent line when lengths are measured to it, and past the inside setback to the inner sharp", () => {
            // Act
            const tangent = flangeSection({ ...SQUARE, lengthReference: "tangent" });
            const inner = flangeSection({ ...SQUARE, lengthReference: "innerSharp" });

            // Assert
            expect(tangent.runs).toEqual([10]);
            expect(tangent.end.origin).toEqual(near([-1, 11]));
            expect(inner.runs).toEqual([expect.closeTo(9, 12) as number]);
        });
    });

    describe("bending down", () => {
        it("should turn away from the inside face, which becomes the convex one and stays flush with the edge", () => {
            // Act
            const section = flangeSection({ ...SQUARE, direction: "down" });

            // Assert
            expect(section.bends[0]!.centre).toEqual(near([-2, -2]));
            expect(section.inside[2]).toEqual(near([0, -2]));
            expect(section.outside[2]).toEqual(near([-1, -2]));
            expect(section.end.origin).toEqual(near([0, -10]));
            expect(section.end.normal).toEqual(near([-1, 0]));
        });
    });

    describe("profiles", () => {
        it("should turn a negative segment back the other way, sharing the reach of the bend between the runs it joins", () => {
            // Act
            const section = flangeSection({ ...SQUARE, profile: [{ angle: -90, length: 5 }] });

            // Assert
            expect(section.runs).toEqual([expect.closeTo(6, 12) as number, expect.closeTo(3, 12) as number]);
            expect(section.bends.map(bend => bend.direction)).toEqual(["up", "down"]);
            expect(section.bends[1]!.centre).toEqual(near([1, 7]));
            expect(section.end.origin).toEqual(near([4, 9]));
            expect(section.end.along).toEqual(near([1, 0]));
        });

        it("should bend a segment with its own radius, or the flange's when it gives none or 0", () => {
            // Act
            const own = flangeSection({ ...SQUARE, profile: [{ angle: 90, length: 10, bendRadius: 3 }] });
            const inherited = flangeSection({ ...SQUARE, profile: [{ angle: 90, length: 10, bendRadius: 0 }] });

            // Assert
            expect(own.bends[1]!.innerRadius).toBe(3);
            expect(inherited.bends[1]!.innerRadius).toBe(1);
        });
    });

    describe("refusals", () => {
        it("should take a length the bend's reach uses up, and refuse a shorter one by how far the bend reaches", () => {
            // Act
            const exact = flangeSection({ ...SQUARE, length: 2 });

            // Assert
            expect(exact.runs).toEqual([0]);
            expect(exact.inside).toHaveLength(3);
            expect(() => flangeSection({ ...SQUARE, length: 1.5 })).toThrow("`length`, 1.5, is shorter than the bends at its ends reach from `lengthReference`, 2.");
            expect(() => flangeSection({ ...SQUARE, profile: [{ angle: 90, length: 1 }] })).toThrow("`profile[0].length`, 1,");
        });

        it("should refuse a flat or folded first bend, a radius of 0, no length and a bad count of segments", () => {
            // Act & Assert
            expect(() => flangeSection({ ...SQUARE, angle: 180 })).toThrow("`angle` does not lie between 0 and 180 degrees.");
            expect(() => flangeSection({ ...SQUARE, angle: 0 })).toThrow("`angle` does not lie between 0 and 180 degrees.");
            expect(() => flangeSection({ ...SQUARE, innerRadius: 0 })).toThrow("`innerRadius` is not more than 0.");
            expect(() => flangeSection({ ...SQUARE, length: 0 })).toThrow("`length` is not more than 0.");
            expect(() => flangeSection({ ...SQUARE, thickness: -1 })).toThrow("`thickness` is not more than 0.");
            expect(() => flangeSection({ ...SQUARE, bendSegments: 0.5 })).toThrow("`bendSegments` is not a whole number from 1 to 360.");
            expect(() => flangeSection({ ...SQUARE, bendSegments: 361 })).toThrow("`bendSegments` is not a whole number from 1 to 360.");
        });

        it("should refuse a direction, length reference or position that is not one of its choices", () => {
            // Act
            const direction = (): unknown => flangeSection({ ...SQUARE, direction: "UP" as BendDirection });
            const reference = (): unknown => flangeSection({ ...SQUARE, lengthReference: "outer" as FlangeLengthReference });
            const position = (): unknown => flangeSection({ ...SQUARE, position: "inside" as FlangePosition });

            // Assert
            expect(direction).toThrow("`direction` is not one of up, down.");
            expect(reference).toThrow("`lengthReference` is not one of outerSharp, innerSharp, tangent.");
            expect(position).toThrow("`position` is not one of materialInside, materialOutside, bendOutside.");
        });

        it("should refuse a profile segment that does not bend, runs backwards or has a negative radius, naming it", () => {
            // Act & Assert
            expect(() => flangeSection({ ...SQUARE, profile: [{ angle: 0, length: 5 }] })).toThrow("`profile[0].angle` does not lie between 0 and 180 degrees either way.");
            expect(() => flangeSection({ ...SQUARE, profile: [{ angle: 90, length: 5 }, { angle: -180, length: 5 }] })).toThrow("`profile[1].angle`");
            expect(() => flangeSection({ ...SQUARE, profile: [{ angle: 90, length: -1 }] })).toThrow("`profile[0].length` is below 0.");
            expect(() => flangeSection({ ...SQUARE, profile: [{ angle: 90, length: 5, bendRadius: -1 }] })).toThrow("`profile[0].bendRadius` is below 0.");
            expect(() => flangeSection({ ...SQUARE, profile: [{ angle: Number.NaN, length: 5 }] })).toThrow("`profile[0].angle` is NaN; a bend is made of finite numbers.");
        });
    });
});
