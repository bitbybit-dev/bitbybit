import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();
const SQUARE: Inputs.Base.Point2[] = [[0, 0], [4, 0], [4, 4], [0, 4]];
const TEN: Inputs.Base.Point2[] = [[0, 0], [10, 0], [10, 10], [0, 10]];

describe("polyline on flat outlines", () => {
    it("should give a counter-clockwise outline a positive area and the same outline reversed a negative one", () => {
        // Act
        const forward = base.polyline.signedArea2d({ points: SQUARE });
        const backward = base.polyline.signedArea2d({ points: [...SQUARE].reverse() });

        // Assert
        expect([forward, backward]).toEqual([16, -16]);
    });

    it("should measure around an outline, its closing side included", () => {
        // Act
        const around = base.polyline.perimeter2d({ points: [[0, 0], [3, 0], [3, 4]] });

        // Assert
        expect(around).toBe(12);
    });

    it("should find a point in the arm of an L inside and one in its notch outside", () => {
        // Arrange
        const ell: Inputs.Base.Point2[] = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6]];

        // Act
        const arm = base.polyline.isPointInside2d({ points: ell, point: [1, 5] });
        const notch = base.polyline.isPointInside2d({ points: ell, point: [4, 4] });

        // Assert
        expect([arm, notch]).toEqual([true, false]);
    });

    it("should reverse an outline only when it runs the other way than asked", () => {
        // Arrange
        const clockwise: Inputs.Base.Point2[] = [[0, 0], [0, 4], [4, 4], [4, 0]];

        // Act
        const turned = base.polyline.orient2d({ points: clockwise, counterClockwise: true });
        const kept = base.polyline.orient2d({ points: clockwise, counterClockwise: false });

        // Assert
        expect(turned).toEqual([[4, 0], [4, 4], [0, 4], [0, 0]]);
        expect(kept).toEqual(clockwise);
    });

    it("should round each corner of a square, a single straight piece per quarter cutting a 2 by 2 corner off each", () => {
        // Act
        const rounded = base.polyline.roundCorners2d({ points: TEN, radius: 2, segments: 1 });

        // Assert
        expect(rounded).toHaveLength(8);
        expect(base.polyline.signedArea2d({ points: rounded })).toBeCloseTo(92, 9);
    });

    it("should take a radius per corner, leaving a corner with radius 0 sharp", () => {
        // Act
        const rounded = base.polyline.roundCorners2d({ points: TEN, radiusList: [0, 2, 0, 0], segments: 4 });

        // Assert
        expect(rounded).toHaveLength(8);
        expect(rounded[0]).toEqual([0, 0]);
    });

    it("should round a square whose arcs fill its sides into an outline it takes again", () => {
        // Act
        const rounded = base.polyline.roundCorners2d({ points: SQUARE, radius: 2, segments: 8 });
        const again = base.polyline.roundCorners2d({ points: rounded, radius: 0.1, segments: 2 });

        // Assert
        expect(rounded).toHaveLength(32);
        expect(base.polyline.signedArea2d({ points: again })).toBeCloseTo(base.polyline.signedArea2d({ points: rounded }), 3);
    });

    it("should refuse a radius that does not fit beside its corner and a radius list of the wrong length", () => {
        // Act
        const tooLarge = (): unknown => base.polyline.roundCorners2d({ points: TEN, radius: 11 });
        const shortList = (): unknown => base.polyline.roundCorners2d({ points: TEN, radiusList: [1, 1] });

        // Assert
        expect(tooLarge).toThrow(InputError);
        expect(tooLarge).toThrow(/^`radius` is too large for a corner: /);
        expect(shortList).toThrow("`radiusList` does not hold one radius of 0 or more for each point.");
    });

    it("should refuse a single radius below 0 or not a number in words about `radius` alone", () => {
        // Act
        const negative = (): unknown => base.polyline.roundCorners2d({ points: TEN, radius: -1 });
        const notANumber = (): unknown => base.polyline.roundCorners2d({ points: TEN, radius: Number.NaN });

        // Assert
        expect(negative).toThrow("`radius` is not a number of 0 or more.");
        expect(notANumber).toThrow("`radius` is not a number of 0 or more.");
    });

    it("should refuse radii whose arcs overlap on a side and an outline that repeats a point", () => {
        // Act
        const overlapping = (): unknown => base.polyline.roundCorners2d({ points: [[0, 0], [10, 0], [10, 4], [0, 4]], radius: 2.5 });
        const repeated = (): unknown => base.polyline.roundCorners2d({ points: [[0, 0], [10, 0], [10, 0], [10, 10]], radius: 1 });

        // Assert
        expect(overlapping).toThrow("`radius` is too large for a corner: the arcs at the points at positions 1 and 2 need 5 of the side between them, which is 4 long.");
        expect(repeated).toThrow(InputError);
        expect(repeated).toThrow("`points` holds the same point at positions 1 and 2, so the corner between them has no sides: remove one of them.");
    });

    it("should keep the half of a square left of a line up its middle, and the right half when asked", () => {
        // Act
        const left = base.polyline.clipByLine2d({ points: SQUARE, point: [2, 0], direction: [0, 1] });
        const right = base.polyline.clipByLine2d({ points: SQUARE, point: [2, 0], direction: [0, 1], keepLeft: false });

        // Assert
        expect(left).toEqual([[0, 0], [2, 0], [2, 4], [0, 4]]);
        expect(right).toEqual([[2, 0], [4, 0], [4, 4], [2, 4]]);
    });

    it("should refuse a line with no direction", () => {
        // Act
        const still = (): unknown => base.polyline.clipByLine2d({ points: SQUARE, point: [2, 0], direction: [0, 0] });

        // Assert
        expect(still).toThrow(InputError);
        expect(still).toThrow("`direction` is not a vector of two finite numbers with a length.");
    });

    it("should refuse an outline of fewer than three points", () => {
        // Act
        const refused = (): unknown => base.polyline.signedArea2d({ points: [[0, 0], [1, 1]] });

        // Assert
        expect(refused).toThrow("`points` does not hold an outline of at least three points of two finite numbers.");
    });

    it("should stretch an outline round points in any order, without those inside or on a side", () => {
        // Act
        const hull = base.polyline.convexHull2d({ points: [[4, 4], [2, 1], [0, 0], [0, 4], [4, 0], [2, 0]] });

        // Assert
        expect(hull).toEqual(SQUARE);
        expect(base.polyline.convexHull2d({ points: [[1, 1], [3, 3], [2, 2]] })).toEqual([[1, 1], [3, 3]]);
        expect(base.polyline.convexHull2d({ points: [] })).toEqual([]);
        expect(() => base.polyline.convexHull2d({ points: [[0, Number.NaN]] })).toThrow(InputError);
    });

    it("should give an outline of its own, so changing it leaves the points it went round as they are", () => {
        // Arrange
        const points: Inputs.Base.Point2[] = [[0, 0], [4, 0], [4, 4]];
        const hull = base.polyline.convexHull2d({ points });

        // Act
        hull.forEach(point => {
            point[0] = 9;
        });

        // Assert
        expect(points).toEqual([[0, 0], [4, 0], [4, 4]]);
    });

    it("should name what keeps an outline and its holes from being one flat piece, and nothing when they are one", () => {
        // Arrange
        const corner: Inputs.Base.Point2[] = [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.1, 0.5]];

        // Act
        const [whole, cutOff] = [0, 2].map(cornerRadius => base.polyline.checkOutline2d({ outline: SQUARE, holes: [corner], cornerRadius }));
        const crossed = base.polyline.checkOutline2d({ outline: [[0, 0], [2, 2], [2, 0], [0, 2]] });

        // Assert
        expect(whole).toEqual([]);
        expect(cutOff).toEqual([{ path: "holes[0]", message: "does not lie inside the outline, once the corners are rounded" }]);
        expect(crossed).toEqual([{ path: "outline", message: "crosses itself" }]);
        expect(() => base.polyline.checkOutline2d({ outline: SQUARE, cornerRadius: -1 })).toThrow(new InputError("`cornerRadius` must be a finite number 0 or more; it is -1.", "cornerRadius"));
        expect(() => base.polyline.checkOutline2d({ outline: SQUARE, segments: 0.5 })).toThrow("`segments` must be a whole number 1 or more; it is 0.5.");
    });

    it("should check the scales an outline is to be raised with too, whatever is wrong with the outline", () => {
        // Act
        const [fine, wrong, none, crossed] = [[[0, 1], [0.5, 2], [1, 0.5]], [[0, 1], [0.5, 0], [0.4, 1], [0.4, 1], [2, 1]], []].map(scales => base.polyline.checkOutline2d({ outline: SQUARE, scales: scales as Inputs.Base.Point2[] }))
            .concat([base.polyline.checkOutline2d({ outline: [[0, 0], [2, 2], [2, 0], [0, 2]], scales: [[0, -1]] })]);

        // Assert
        const pair = "must be a height from 0 to 1 and a scale above 0";
        expect(fine).toEqual([]);
        expect(wrong).toEqual([{ path: "scales[1]", message: pair }, { path: "scales[3]", message: "must be higher than the pair before it" }, { path: "scales[4]", message: pair }]);
        expect(none).toEqual([{ path: "scales", message: "must be a list of one pair or more, each a height from 0 to 1 and a scale above 0" }]);
        expect(crossed).toEqual([{ path: "outline", message: "crosses itself" }, { path: "scales[0]", message: pair }]);
    });
});
