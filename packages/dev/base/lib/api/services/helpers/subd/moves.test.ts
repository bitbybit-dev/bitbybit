import { describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Inputs from "../../../inputs";
import { eased } from "../geometry/easing";
import { movedPoint } from "../geometry/matrices";
import { subdBox, subdCylinder, subdPlane } from "./create";
import { subdMovePoints, subdPlacePoints, subdSoftMove, subdSoftTransformPoints, subdTransformPoints } from "./moves";
import type { SubdCage } from "./subd-types";
import { expectNear, RUNS, SEED, unitCube } from "./__test__/subd-samples";

const SCALE_TWICE = [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1];
const MOVE_X = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1];
const MIRROR_X = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const MIRROR_Z = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
const ONE_RADIAN_TURN_Y = [Math.cos(1), 0, -Math.sin(1), 0, 0, 1, 0, 0, Math.sin(1), 0, Math.cos(1), 0, 0, 0, 0, 1];
const QUARTER_TURN_Y = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1];
const HALF_TURN_Y = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
const THREE_QUARTER_TURN_Y = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1];
const SINE = Inputs.Math.easeEnum.easeInOutSine;

const moveBy = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

const plane5 = (): SubdCage => subdPlane([0, 0, 0], 4, 4, 4, 4);

const mirrorPartners = (cage: SubdCage): number[] => cage.points.map((point) => cage.points.findIndex((other) => Math.abs(other[0] + point[0]) < 1e-12 && Math.abs(other[1] - point[1]) < 1e-12 && Math.abs(other[2] - point[2]) < 1e-12));

describe("moving points", () => {
    it("should move the points named by the offset and leave the others, the faces and the ids alone", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p0", b: "p1", sharpness: 2 }] };

        // Act
        const moved = subdMovePoints(cage, ["p7", "p6"], [0, 0.5, 0]);

        // Assert
        expect(moved.points[6]).toEqual([1, 1.5, -1]);
        expect(moved.points[7]).toEqual([1, 1.5, 1]);
        expect(moved.points.slice(0, 6)).toEqual(cage.points.slice(0, 6));
        expect(moved.faces).toEqual(cage.faces);
        expect(moved.creases).toEqual(cage.creases);
        expect(cage.points[7]).toEqual([1, 1, 1]);
    });

    it("should move every point when none are named", () => {
        // Act
        const moved = subdMovePoints(unitCube(), undefined, [1, 2, 3]);

        // Assert
        expect(moved.points[0]).toEqual([0, 1, 2]);
        expect(moved.points[7]).toEqual([2, 3, 4]);
    });

    it("should refuse an offset that is not three numbers, an unknown point and a move off every finite place", () => {
        // Arrange
        const far = { ...unitCube(), points: unitCube().points.map((point) => [point[0] * 1e308, point[1], point[2]]) };

        // Act & Assert
        expect(() => subdMovePoints(unitCube(), undefined, [1, 2])).toThrow(expect.objectContaining({ property: "offset", message: "`offset` is not a vector: it needs three finite numbers." }));
        expect(() => subdMovePoints(unitCube(), ["p8"], [0, 1, 0])).toThrow(expect.objectContaining({ property: "ids" }));
        expect(() => subdMovePoints(far, ["p7"], [1e308, 0, 0])).toThrow("Moving the points would place \"p7\" where it is not three finite numbers.");
    });
});

describe("placing points", () => {
    it("should put each named point at its position and leave the others, the faces and the ids alone", () => {
        // Arrange
        const cage = unitCube();
        const places: [number, number, number][] = [[2, 2, 2], [-2, -2, -2]];

        // Act
        const placed = subdPlacePoints(cage, ["p7", "p0"], places);
        places[0]![0] = 9;

        // Assert
        expect(placed.points[7]).toEqual([2, 2, 2]);
        expect(placed.points[0]).toEqual([-2, -2, -2]);
        expect(placed.points.slice(1, 7)).toEqual(cage.points.slice(1, 7));
        expect(placed.faces).toEqual(cage.faces);
        expect(placed.pointIds).toEqual(cage.pointIds);
        expect(cage.points[7]).toEqual([1, 1, 1]);
    });

    it("should refuse a count of positions other than the ids', a position that is not a point and an unknown point", () => {
        // Act & Assert
        expect(() => subdPlacePoints(unitCube(), ["p0", "p1"], [[0, 0, 0]])).toThrow(expect.objectContaining({ property: "points", message: "`ids` names 2 points and `points` holds 1 position; give one position for each id." }));
        expect(() => subdPlacePoints(unitCube(), ["p0"], [[0, 0]])).toThrow(expect.objectContaining({ property: "points" }));
        expect(() => subdPlacePoints(unitCube(), ["p8"], [[0, 0, 0]])).toThrow(expect.objectContaining({ property: "ids" }));
    });
});

describe("transforming points", () => {
    it("should apply the matrices in the order given to the points named", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const moved = subdTransformPoints(cage, ["p7"], [SCALE_TWICE, MOVE_X]);
        const all = subdTransformPoints(cage, undefined, MOVE_X);

        // Assert
        expect(moved.points[7]).toEqual([3, 2, 2]);
        expect(moved.points[0]).toEqual([-1, -1, -1]);
        expect(all.points.map((point) => point[0])).toEqual(cage.points.map((point) => point[0] + 1));
    });

    it("should refuse a transformation that is not matrices", () => {
        // Act & Assert
        expect(() => subdTransformPoints(unitCube(), undefined, [1, 2, 3])).toThrow(expect.objectContaining({ property: "transformation" }));
    });
});

describe("moving points softly", () => {
    it("should move the points inside the radius by the offset scaled along the easing curve, and leave the rest", () => {
        // Arrange
        const cage = unitCube();
        const center: [number, number, number] = [1, 1, 1];
        const radius = 3;

        // Act
        const moved = subdSoftMove(cage, center, radius, [0, 1, 0], Inputs.Math.easeEnum.easeInOutSine);

        // Assert
        expect(moved.points[7]).toEqual([1, 2, 1]);
        expectNear(moved.points[6]!, [1, 1 + eased(Inputs.Math.easeEnum.easeInOutSine, 1 - 2 / radius), -1], 1e-15);
        expectNear(moved.points[1]!, [-1, -1 + eased(Inputs.Math.easeEnum.easeInOutSine, 1 - Math.hypot(2, 2) / radius), 1], 1e-15);
        expect(moved.points[0]).toEqual(cage.points[0]);
    });

    it("should refuse a radius that is not above 0 and an easing curve that does not exist", () => {
        // Act & Assert
        expect(() => subdSoftMove(unitCube(), [0, 0, 0], 0, [0, 1, 0], Inputs.Math.easeEnum.easeInSine)).toThrow("`radius` must be a finite number above 0; it is 0.");
        expect(() => subdSoftMove(unitCube(), [0, 0, 0], 1, [0, 1, 0], "wobble")).toThrow(expect.objectContaining({ property: "ease", message: "`ease` is wobble, which names no easing curve; use one of `math.ease`'s." }));
    });
});

describe("transforming points softly", () => {
    it("should give what transformPoints gives when the radius is 0 and there are no symmetries", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p0", b: "p1", sharpness: 2 }], tags: { top: ["f3"] } };

        // Act
        const soft = subdSoftTransformPoints(cage, ["p7", "p6"], [SCALE_TWICE, MOVE_X], 0, SINE, [], 0.001);

        // Assert
        expect(soft).toEqual(subdTransformPoints(cage, ["p7", "p6"], [SCALE_TWICE, MOVE_X]));
    });

    it("should move the points around a chosen one by the eased share of the way its distance gives", () => {
        // Arrange
        const cage = plane5();
        const radius = 2.5;
        const share = (distance: number): number => eased(Inputs.Math.easeEnum.easeInQuad, 1 - distance / radius);

        // Act
        const moved = subdSoftTransformPoints(cage, ["p12"], moveBy(0, 1, 0), radius, Inputs.Math.easeEnum.easeInQuad, [], 0.001);

        // Assert
        expect(moved.points[12]).toEqual([0, 1, 0]);
        expect(moved.points[13]![1]).toBeCloseTo(share(1), 15);
        expect(moved.points[18]![1]).toBeCloseTo(share(Math.SQRT2), 15);
        expect(moved.points[14]![1]).toBeCloseTo(share(2), 15);
        expect(moved.points[19]![1]).toBeCloseTo(share(Math.hypot(1, 2)), 15);
        expect(moved.points[24]).toEqual(cage.points[24]);
        expect(moved.points.map((point) => point[0])).toEqual(cage.points.map((point) => point[0]));
    });

    it("should leave fixed points where they are, chosen or near, and carry no move from a fixed point to its neighbours", () => {
        // Arrange
        const cage = plane5();

        // Act
        const moved = subdSoftTransformPoints(cage, ["p12", "p0"], moveBy(0, 1, 0), 1.5, SINE, [], 0.001, ["p13", "p0"]);

        // Assert
        expect(moved.points[12]).toEqual([0, 1, 0]);
        expect(moved.points[13]).toEqual(cage.points[13]);
        expect(moved.points[0]).toEqual(cage.points[0]);
        expect(moved.points[1]).toEqual(cage.points[1]);
        expect(moved.points[11]![1]).toBeCloseTo(eased(SINE, 1 - 1 / 1.5), 15);
    });

    it("should refuse fixed points that are not a list of the cage's point ids", () => {
        // Act & Assert
        expect(() => subdSoftTransformPoints(plane5(), ["p12"], moveBy(0, 1, 0), 0, SINE, [], 0.001, "p0")).toThrow(expect.objectContaining({ property: "fixed" }));
        expect(() => subdSoftTransformPoints(plane5(), ["p12"], moveBy(0, 1, 0), 0, SINE, [], 0.001, ["p99"])).toThrow(expect.objectContaining({ property: "fixed" }));
    });

    it("should move a nearby point toward where the nearest chosen point's transformation takes it", () => {
        // Arrange
        const cage = plane5();

        // Act
        const moved = subdSoftTransformPoints(cage, ["p12"], QUARTER_TURN_Y, 2, SINE, [], 0.001);

        // Assert
        const start = cage.points[13]!;
        const turned = movedPoint(QUARTER_TURN_Y, start);
        const share = eased(SINE, 0.5);
        expectNear(moved.points[13]!, [0, 1, 2].map((axis) => start[axis]! + share * (turned[axis]! - start[axis]!)), 1e-15);
    });

    it("should move the mirror image of a chosen point by the mirrored transformation, and keep points on the plane on it", () => {
        // Arrange
        const cage = plane5();

        // Act
        const moved = subdSoftTransformPoints(cage, ["p17"], moveBy(0.5, 1, 0), 2, SINE, [MIRROR_X], 0.001);
        const onPlane = subdSoftTransformPoints(cage, ["p12"], moveBy(1, 1, 0.5), 0, SINE, [MIRROR_X], 0.001);

        // Assert
        expect(moved.points[17]).toEqual([1.5, 1, 0]);
        expect(moved.points[7]).toEqual([-1.5, 1, 0]);
        expect(moved.points[12]![0]).toBe(0);
        expect(moved.points[12]![1]).toBeCloseTo(eased(SINE, 0.5), 15);
        mirrorPartners(cage).forEach((partner, at) => expectNear(moved.points[partner]!, [-moved.points[at]![0], moved.points[at]![1], moved.points[at]![2]], 1e-12));
        expect(onPlane.points[12]).toEqual([0, 1, 0.5]);
    });

    it("should carry a move to each turn of a fourfold rotation about Y, so the cage keeps that symmetry", () => {
        // Arrange
        const cage = plane5();
        const turnOf = (at: number): number => (at % 5) * 5 + (4 - Math.floor(at / 5));

        // Act
        const moved = subdSoftTransformPoints(cage, ["p18"], moveBy(0.5, 1, 0.25), 1.5, SINE, [QUARTER_TURN_Y, HALF_TURN_Y, THREE_QUARTER_TURN_Y], 0.001);

        // Assert
        expect(moved.points[18]).toEqual([1.5, 1, 1.25]);
        moved.points.forEach((point, at) => expectNear(moved.points[turnOf(at)]!, movedPoint(QUARTER_TURN_Y, point), 1e-12));
        expect(moved.points.filter((point) => point[1] === 1)).toHaveLength(4);
    });

    it("should keep the combinations of the symmetries given, so two mirrors also carry a move through the half turn they make together", () => {
        // Arrange
        const cage = plane5();

        // Act
        const moved = subdSoftTransformPoints(cage, ["p18"], moveBy(0, 1, 0), 0, SINE, [MIRROR_X, MIRROR_Z], 0.001);

        // Assert
        expect([moved.points[18], moved.points[8], moved.points[16], moved.points[6]]).toEqual([[1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]]);
        expect(moved.points.filter((point) => point[1] === 1)).toHaveLength(4);
    });

    it.each([3, 8, 12, 24, 64])("should close a turn of a %i-fold cage given in single precision, as a renderer's matrices are", (sides) => {
        // Arrange
        const cage = subdCylinder([0, 0, 0], 10, 2, sides, 1, false);
        const angle = (2 * Math.PI) / sides;
        const turn = [Math.cos(angle), 0, -Math.sin(angle), 0, 0, 1, 0, 0, Math.sin(angle), 0, Math.cos(angle), 0, 0, 0, 0, 1].map(Math.fround);

        // Act
        const moved = subdSoftTransformPoints(cage, [cage.pointIds![0]!], moveBy(0, 1, 0), 0, SINE, [turn], 0.001);

        // Assert
        const lifted = moved.points.filter((point, at) => point[1] > cage.points[at]![1] + 0.5);
        expect(lifted).toHaveLength(sides);
        lifted.forEach((point) => expect(point[1]).toBeCloseTo(cage.points[0]![1] + 1, 6));
    });

    it("should take the nearest point within the tolerance as the image of a chosen point, not the first one listed", () => {
        // Arrange
        const cage = subdMovePoints(plane5(), ["p2"], [0.7, 0, 0]);

        // Act
        const moved = subdSoftTransformPoints(cage, ["p17"], moveBy(0, 1, 0), 0, SINE, [MIRROR_X], 0.5);

        // Assert
        expect(cage.points[2]).toEqual([-1.3, 0, 0]);
        expect(moved.points[7]).toEqual([-1, 1, 0]);
        expect(moved.points[2]).toEqual([-1.3, 0, 0]);
    });

    it("should leave a symmetry out when it takes no chosen point onto a point of the cage", () => {
        // Arrange
        const cage = plane5();
        const offAxis = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.6, 0, 0, 1];

        // Act
        const moved = subdSoftTransformPoints(cage, ["p17"], moveBy(0, 1, 0), 1.5, SINE, [offAxis], 0.001);

        // Assert
        expect(moved).toEqual(subdSoftTransformPoints(cage, ["p17"], moveBy(0, 1, 0), 1.5, SINE, [], 0.001));
    });

    it("should refuse ids that are not a list, a radius below 0, a tolerance of 0, a curve that does not exist, symmetries that are not ones and symmetries that never close", () => {
        // Arrange
        const cage = plane5();
        const flat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];

        // Act & Assert
        expect(() => subdSoftTransformPoints(cage, undefined, MOVE_X, 0, SINE, [], 0.001)).toThrow(expect.objectContaining({ property: "ids", message: "`ids` is not a list of point ids." }));
        expect(() => subdSoftTransformPoints(cage, ["p0"], [1, 2], 0, SINE, [], 0.001)).toThrow(expect.objectContaining({ property: "transformation" }));
        expect(() => subdSoftTransformPoints(cage, ["p0"], MOVE_X, -1, SINE, [], 0.001)).toThrow(expect.objectContaining({ property: "radius" }));
        expect(() => subdSoftTransformPoints(cage, ["p0"], MOVE_X, 1, "wobble", [], 0.001)).toThrow(expect.objectContaining({ property: "ease" }));
        expect(() => subdSoftTransformPoints(cage, ["p0"], MOVE_X, 1, SINE, MIRROR_X[0], 0.001)).toThrow("`symmetries` is not a list of transformations.");
        expect(() => subdSoftTransformPoints(cage, ["p0"], MOVE_X, 1, SINE, [MIRROR_X, [1, 2, 3]], 0.001)).toThrow(expect.objectContaining({ property: "symmetries", message: "`symmetries[1]` is not a matrix of 16 finite numbers, or a list of them." }));
        expect(() => subdSoftTransformPoints(cage, ["p0"], MOVE_X, 1, SINE, [flat], 0.001)).toThrow("`symmetries[0]` flattens space, so nothing undoes it; a symmetry maps the cage onto itself.");
        expect(() => subdSoftTransformPoints(cage, ["p0"], MOVE_X, 1, SINE, [], 0)).toThrow(expect.objectContaining({ property: "tolerance" }));
        expect(() => subdSoftTransformPoints(cage, ["p0"], MOVE_X, 1, SINE, [ONE_RADIAN_TURN_Y], 0.001)).toThrow(expect.objectContaining({ property: "symmetries", message: "`symmetries` and their combinations make more than 1024 transformations; a turn among them must go into a full turn a whole number of times." }));
    });

    it("should keep a cage symmetric about X = 0 symmetric after any move of any of its points, with the mirror as a symmetry", () => {
        // Arrange
        const cages = [plane5(), subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 2, heightSpans: 2, lengthSpans: 2 })];
        const partners = cages.map(mirrorPartners);
        const before = JSON.stringify(cages);
        const vector = fc.double({ min: -1, max: 1, noNaN: true });
        const choice = fc.record({
            which: fc.nat({ max: 1 }),
            mask: fc.array(fc.boolean(), { minLength: 1, maxLength: 9 }),
            by: fc.tuple(vector, vector, vector),
            radius: fc.double({ min: 0, max: 3, noNaN: true }),
            ease: fc.constantFrom(...Object.values(Inputs.Math.easeEnum)),
        });

        // Act & Assert
        expect(partners.every((list) => list.every((partner) => partner >= 0))).toBe(true);
        fc.assert(fc.property(choice, ({ which, mask, by, radius, ease }) => {
            const cage = cages[which]!;
            const ids = cage.pointIds!.filter((_, at) => mask[at % mask.length]);
            const moved = subdSoftTransformPoints(cage, ids, moveBy(...by), radius, ease, [MIRROR_X], 0.001);
            partners[which]!.forEach((partner, at) => expectNear(moved.points[partner]!, [-moved.points[at]![0], moved.points[at]![1], moved.points[at]![2]], 1e-9));
        }), { seed: SEED, numRuns: RUNS });
        expect(JSON.stringify(cages)).toBe(before);
    });
});
