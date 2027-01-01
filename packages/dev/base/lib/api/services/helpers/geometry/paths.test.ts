import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { measuredPath, miterOffset, pathLength3, pathTangents, placeAlongPath, roundedPath3, sweepMatrices, transportedAxes } from "./paths";

const L_PATH: Inputs.Base.Point3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0]];
const SQUARE_PATH: Inputs.Base.Point3[] = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]];

const repeatedPositions = (points: readonly Inputs.Base.Point3[]): number[] =>
    points.flatMap((point, at) => (at > 0 && point.every((value, axis) => value === points[at - 1]![axis]) ? [at] : []));

function near(values: readonly number[]): unknown[] {
    return values.map((value) => expect.closeTo(value, 9));
}

describe("pathLength3", () => {
    it("should add up the lengths of a path's segments, a lone point or no point measuring nothing", () => {
        // Act
        const lengths = [pathLength3([[0, 0, 0], [3, 4, 0], [3, 4, 12]]), pathLength3([[1, 1, 1]]), pathLength3([])];

        // Assert
        expect(lengths).toEqual([17, 0, 0]);
    });
});

describe("measuredPath and placeAlongPath", () => {
    it("should walk the length it is given, whatever the points are and however often one repeats", () => {
        // Arrange
        const coordinate = fc.integer({ min: -20, max: 20 });
        const points = fc.array(fc.tuple(coordinate, coordinate, coordinate), { minLength: 2, maxLength: 9 }).filter((all) => all.some((point) => point.join() !== all[0]!.join()));

        // Act
        const property = fc.property(points, fc.boolean(), fc.double({ min: 0, max: 1, noNaN: true }), (all, closed, share) => {
            const path = measuredPath(all, closed)!;
            const { point, direction } = placeAlongPath(path, share * path.total);
            const passed = path.points.filter((_, at) => path.lengths[at]! <= share * path.total);
            const back = pathLength3([...passed, point]);
            return Math.abs(back - share * path.total) < 1e-9 && Math.abs(Math.hypot(...direction) - 1) < 1e-12 && Math.abs(path.total - pathLength3(closed ? [...all, all[0]!] : all)) < 1e-9;
        });

        // Assert
        fc.assert(property);
    });

    it("should be nothing for points in one place", () => {
        // Act
        const paths = [measuredPath([], true), measuredPath([[1, 2, 3]], true), measuredPath([[1, 2, 3], [1, 2, 3]], false)];

        // Assert
        expect(paths).toEqual([undefined, undefined, undefined]);
    });

    it("should leave out a point so near the one before it that the length does not grow", () => {
        // Arrange
        const path = measuredPath([[0, 0, 0], [1, 0, 0], [1, 1e-17, 0]], false)!;

        // Act
        const place = placeAlongPath(path, 1);

        // Assert
        expect(place).toEqual({ point: [1, 0, 0], direction: [1, 0, 0] });
    });
});

describe("pathTangents and transportedAxes", () => {
    it("should point along each segment at the ends and halfway between the segments at a corner", () => {
        // Act
        const tangents = pathTangents(L_PATH);

        // Assert
        expect(tangents).toEqual([near([1, 0, 0]), near([Math.SQRT1_2, Math.SQRT1_2, 0]), near([0, 1, 0])]);
    });

    it("should take the end tangents it is given, as a curve's own tangents, instead of its first and last segments", () => {
        // Act
        const tangents = pathTangents(L_PATH, [2, 0, 0], [0, 0, 3]);

        // Assert
        expect([tangents[0], tangents[2]]).toEqual([[1, 0, 0], [0, 0, 1]]);
    });

    it("should keep the next segment's direction where a path turns straight back, and carry an axis unturned along a straight path", () => {
        // Arrange
        const back: Inputs.Base.Point3[] = [[0, 0, 0], [1, 0, 0], [0, 0, 0]];
        const straight: Inputs.Base.Point3[] = [[0, 0, 0], [1, 0, 0], [2, 0, 0]];

        // Act
        const tangents = pathTangents(back);
        const axes = transportedAxes(straight, pathTangents(straight), [0, 1, 0]);
        const matrices = sweepMatrices(back, tangents, transportedAxes(back, tangents, [0, 1, 0]));

        // Assert
        expect(tangents[1]).toEqual(near([-1, 0, 0]));
        expect(axes).toEqual([near([0, 1, 0]), near([0, 1, 0]), near([0, 1, 0])]);
        expect(matrices).toHaveLength(3);
    });

    it("should carry an axis round a turn without twisting it, keeping one square to a flat path where it is", () => {
        // Arrange
        const tangents = pathTangents(L_PATH);

        // Act
        const inPlane = transportedAxes(L_PATH, tangents, [0, 1, 0]);
        const upright = transportedAxes(L_PATH, tangents, [0, 0, 1]);

        // Assert
        expect(inPlane.at(-1)).toEqual(near([-1, 0, 0]));
        expect(upright).toEqual([near([0, 0, 1]), near([0, 0, 1]), near([0, 0, 1])]);
    });

    it("should carry an axis up a helix by the rotation-minimising frame, turning back against the torsion", () => {
        // Arrange
        const radius = 2;
        const rise = 0.5;
        const steps = 400;
        const along = Math.hypot(radius, rise);
        const turns = Array.from({ length: steps + 1 }, (_, at) => 2 * Math.PI * at / steps);
        const points = turns.map((t): Inputs.Base.Point3 => [radius * Math.cos(t), radius * Math.sin(t), rise * t]);
        const tangents = turns.map((t): Inputs.Base.Vector3 => [-radius * Math.sin(t) / along, radius * Math.cos(t) / along, rise / along]);
        const minimising = turns.map((t): number[] => {
            const twist = rise * t / along;
            const normal = [-Math.cos(t), -Math.sin(t), 0];
            const binormal = [rise * Math.sin(t) / along, -rise * Math.cos(t) / along, radius / along];
            return normal.map((value, axis) => Math.cos(twist) * value - Math.sin(twist) * binormal[axis]!);
        });

        // Act
        const axes = transportedAxes(points, tangents, [-1, 0, 0]);

        // Assert
        expect(axes).toEqual(minimising.map(axis => axis.map(value => expect.closeTo(value, 7))));
    });

    it("should square a first axis that leans along the path, and pick one when it lies along it", () => {
        // Arrange
        const tangents = pathTangents(L_PATH);

        // Act
        const [leaning] = transportedAxes(L_PATH, tangents, [1, 1, 0]);
        const [along] = transportedAxes(L_PATH, tangents, [2, 0, 0]);

        // Assert
        expect(leaning).toEqual(near([0, 1, 0]));
        expect(along?.[0]).toBeCloseTo(0, 12);
    });
});

describe("sweepMatrices", () => {
    it("should place each section square to the path and stretch a corner's section across the bend so a tube keeps its width", () => {
        // Arrange
        const tangents = pathTangents(L_PATH);

        // Act
        const [start, corner] = sweepMatrices(L_PATH, tangents, transportedAxes(L_PATH, tangents, [0, 0, 1]));

        // Assert
        expect(start).toEqual(near([0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]));
        expect(corner?.slice(0, 3)).toEqual(near([0, 0, 1]));
        expect(Math.hypot(corner![4], corner![5], corner![6])).toBeCloseTo(Math.SQRT2, 9);
        expect(corner?.slice(8, 15)).toEqual(near([Math.SQRT1_2, Math.SQRT1_2, 0, 0, 1, 0, 0]));
    });
});

describe("roundedPath3", () => {
    it("should round a corner by an arc of the radius, meeting both segments where they are tangent to it", () => {
        // Act
        const rounded = roundedPath3(L_PATH, 0.5, () => 4);

        // Assert
        expect(rounded[0]).toEqual([0, 0, 0]);
        expect(rounded.slice(1, 6).map(([x, y]) => Math.hypot(x - 0.5, y - 0.5))).toEqual(near([0.5, 0.5, 0.5, 0.5, 0.5]));
        expect(rounded[1]).toEqual(near([0.5, 0, 0]));
        expect(rounded[5]).toEqual(near([1, 0.5, 0]));
        expect(rounded.at(-1)).toEqual([1, 1, 0]);
    });

    it("should shrink a radius too large for its segments, and keep a straight path or a radius of nothing as it is", () => {
        // Act
        const tight = roundedPath3(L_PATH, 10, () => 2);
        const straight = roundedPath3([[0, 0, 0], [1, 0, 0], [2, 0, 0]], 1, () => 4);
        const sharp = roundedPath3(L_PATH, 0, () => 4);

        // Assert
        expect(tight[1]).toEqual(near([0.5, 0, 0]));
        expect(tight[3]).toEqual(near([1, 0.5, 0]));
        expect(straight).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0]]);
        expect(sharp).toEqual(L_PATH);
    });

    it("should give the point where two shrunk arcs meet halfway along their segment once, not once for each arc", () => {
        // Act
        const rounded = roundedPath3(SQUARE_PATH, 100, () => 4);

        // Assert
        expect(repeatedPositions(rounded)).toEqual([]);
        expect(rounded).toHaveLength(11);
        expect(rounded[5]).toEqual([10, 5, 0]);
    });
});

describe("miterOffset", () => {
    it("should move a point the distance along one side, and out along the bisector at a corner so it keeps the distance from both", () => {
        // Act
        const alone = miterOffset([[1, 0, 0]], 2);
        const corner = miterOffset([[1, 0, 0], [0, 1, 0]], 1);

        // Assert
        expect(alone).toEqual([2, 0, 0]);
        expect(corner).toEqual(near([1, 1, 0]));
    });

    it("should reach at most four times the distance at a sharp corner, follow the first side when the sides cancel, and give nothing for no sides", () => {
        // Act
        const sharp = miterOffset([[1, 0, 0], [-0.96, 0.28, 0]], 1)!;
        const opposite = miterOffset([[1, 0, 0], [-1, 0, 0]], 3);
        const none = miterOffset([], 1);

        // Assert
        expect(Math.hypot(...sharp)).toBeCloseTo(4, 12);
        expect(sharp[1]).toBeGreaterThan(0);
        expect(opposite).toEqual([3, 0, 0]);
        expect(none).toBeUndefined();
    });
});
