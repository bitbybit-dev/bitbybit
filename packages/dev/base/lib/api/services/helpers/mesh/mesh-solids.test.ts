import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import type { MeshArrays } from "../helper-types";
import { signedVolumeOf } from "./mesh-measures";
import { extrudedSolid, revolvedSolid } from "./mesh-solids";
import type { ExtrusionShape } from "./mesh-solids-types";

type Point2 = Inputs.Base.Point2;

const isClosed = (indices: readonly number[]): boolean => {
    const uses = new Map<string, number>();
    for (let at = 0; at < indices.length; at += 3) {
        for (let corner = 0; corner < 3; corner++) {
            const key = `${indices[at + corner]!}>${indices[at + (corner + 1) % 3]!}`;
            uses.set(key, (uses.get(key) ?? 0) + 1);
        }
    }
    return [...uses].every(([key, count]) => count === 1 && uses.get(key.split(">").reverse().join(">")) === 1);
};

const span = (positions: readonly number[], axis: number): [number, number] => {
    const along = positions.filter((_, at) => at % 3 === axis);
    return [Math.min(...along), Math.max(...along)];
};

const square: Point2[] = [[-2, -2], [2, -2], [2, 2], [-2, 2]];
const shape = (over: Partial<ExtrusionShape>): ExtrusionShape => ({ loops: [square], depth: 6, rounding: 0, twist: 0, segments: 8, ...over });

describe("revolvedSolid", () => {
    it("should close a cylinder whose section stands on the axis, whichever way round it is given", () => {
        // Arrange
        const section: Point2[] = [[0, 0], [3, 0], [3, 5], [0, 5]];

        // Act
        const [one, other] = [revolvedSolid(section, 0, 64), revolvedSolid([...section].reverse(), 0, 64)];

        // Assert
        const area = 64 / 2 * 9 * Math.sin(2 * Math.PI / 64);
        expect([isClosed(one.indices), isClosed(other.indices)]).toEqual([true, true]);
        expect(signedVolumeOf(one.positions, one.indices)).toBeCloseTo(area * 5, 9);
        expect(signedVolumeOf(other.positions, other.indices)).toBeCloseTo(area * 5, 9);
        expect(one.positions).toHaveLength((2 + 2 * 64) * 3);
    });

    it("should close a tube whose section stays off the axis, its hole left open", () => {
        // Act
        const tube = revolvedSolid([[2, 0], [3, 0], [3, 5], [2, 5]], 0, 96);

        // Assert
        expect(isClosed(tube.indices)).toBe(true);
        expect(signedVolumeOf(tube.positions, tube.indices)).toBeCloseTo(96 / 2 * 5 * Math.sin(2 * Math.PI / 96) * 5, 9);
    });

    it("should round the rim and keep the size, the points on the axis staying sharp", () => {
        // Act
        const rounded = revolvedSolid([[0, 0], [3, 0], [3, 5], [0, 5]], 1, 64);

        // Assert
        expect(isClosed(rounded.indices)).toBe(true);
        expect([span(rounded.positions, 0), span(rounded.positions, 2)]).toEqual([[-3, 3], [0, 5]]);
        expect(signedVolumeOf(rounded.positions, rounded.indices)).toBeLessThan(Math.PI * 9 * 5 - 5);
    });
});

describe("the size of a revolved mesh", () => {
    it("should not grow with a rounding far larger than the section has room for", () => {
        // Arrange
        const section: Point2[] = [[0, 0], [3, 0], [3, 5], [0, 5]];

        // Act
        const [fitting, large, huge] = [1.5, 50, 1e9].map(rounding => revolvedSolid(section, rounding, 48));

        // Assert
        expect([large!, huge!].every(({ indices }) => isClosed(indices))).toBe(true);
        expect(huge!.positions).toHaveLength(large!.positions.length);
        expect(large!.positions.length).toBeLessThan(2.5 * fitting!.positions.length);
    });

    it("should take a section of more points than a call takes arguments", () => {
        // Arrange
        const count = 130000;
        const section: Point2[] = [[0, 0], ...Array.from({ length: count }, (_, at): Point2 => [1, at / count]), [0, 1]];

        // Act
        const { positions } = revolvedSolid(section, 0, 3);

        // Assert
        expect(positions).toHaveLength((2 + count * 3) * 3);
    });
});

describe("extrudedSolid", () => {
    it("should raise a square into a box of the right volume", () => {
        // Act
        const box = extrudedSolid(shape({}));

        // Assert
        expect(isClosed(box.indices)).toBe(true);
        expect(signedVolumeOf(box.positions, box.indices)).toBeCloseTo(96, 12);
        expect(box.indices).toHaveLength(12 * 3);
    });

    it("should keep a hole through the whole depth, its wall facing into the hole", () => {
        // Arrange
        const hole: Point2[] = [[-1, -1], [-1, 1], [1, 1], [1, -1]];

        // Act
        const tube = extrudedSolid(shape({ loops: [square, hole], rounding: 0.2 }));
        const plain = extrudedSolid(shape({ loops: [square, hole] }));

        // Assert
        expect([isClosed(tube.indices), isClosed(plain.indices)]).toEqual([true, true]);
        expect(signedVolumeOf(plain.positions, plain.indices)).toBeCloseTo(72, 12);
        expect(signedVolumeOf(tube.positions, tube.indices)).toBeLessThan(72);
    });

    it("should round both rims inside the outline and draw a rounding too large in as far as it fits", () => {
        // Act
        const pillow = extrudedSolid(shape({ depth: 2, rounding: 50 }));
        const pin = extrudedSolid(shape({ depth: 20, rounding: 50 }));

        // Assert
        expect([isClosed(pillow.indices), isClosed(pin.indices)]).toEqual([true, true]);
        expect([span(pillow.positions, 0), span(pillow.positions, 2)]).toEqual([[-2, 2], [0, 2]]);
        expect([span(pin.positions, 0), span(pin.positions, 2)]).toEqual([[-2, 2], [0, 20]]);
        expect(signedVolumeOf(pin.positions, pin.indices)).toBeGreaterThan(0);
    });

    it("should turn the outline on the way up by the twist and keep it closed", () => {
        // Act
        const twisted = extrudedSolid(shape({ twist: 90, rounding: 0.3 }));
        const eighth = extrudedSolid(shape({ twist: 45 }));

        // Assert
        const top = eighth.positions.slice(-12);
        expect(isClosed(twisted.indices)).toBe(true);
        expect([top[0], top[1], top[2]]).toEqual([expect.closeTo(0, 12), expect.closeTo(-Math.hypot(2, 2), 12), 6]);
        expect(signedVolumeOf(twisted.positions, twisted.indices)).toBeGreaterThan(80);
    });

    it("should keep a round outline round however it is twisted, alike to the left and to the right", () => {
        // Arrange
        const round = Array.from({ length: 24 }, (_, at): Point2 => [3 * Math.cos(at * Math.PI / 12), 3 * Math.sin(at * Math.PI / 12)]);
        const nearestOnEdges = ({ positions, indices }: MeshArrays): number => Math.min(...indices.slice(0, -2 * 22 * 3).map((corner, at) => {
            const next = indices[at % 3 === 2 ? at - 2 : at + 1]!;
            return Math.hypot((positions[corner * 3]! + positions[next * 3]!) / 2, (positions[corner * 3 + 1]! + positions[next * 3 + 1]!) / 2);
        }));

        // Act
        const [left, right] = [90, -90].map(twist => extrudedSolid(shape({ loops: [round], twist, segments: 12 })));

        // Assert
        expect([isClosed(left!.indices), isClosed(right!.indices)]).toEqual([true, true]);
        expect(signedVolumeOf(left!.positions, left!.indices)).toBeCloseTo(signedVolumeOf(right!.positions, right!.indices), 9);
        expect([nearestOnEdges(left!), nearestOnEdges(right!)]).toEqual([1, 1].map(() => expect.closeTo(3 * Math.cos(Math.PI / 24), 9)));
    });

    it("should be as large along the way as its scales say, straight between them and the same beyond them", () => {
        // Act
        const tapered = extrudedSolid(shape({ scales: [[0, 1], [1, 0.5]] }));
        const stepped = extrudedSolid(shape({ scales: [[0.25, 1], [0.5, 0.5]] }));

        // Assert
        const slope = 1.5 / 3 * (16 + 4 + 8);
        expect([isClosed(tapered.indices), isClosed(stepped.indices)]).toEqual([true, true]);
        expect(signedVolumeOf(tapered.positions, tapered.indices)).toBeCloseTo(6 / 3 * (16 + 4 + 8), 12);
        expect(signedVolumeOf(stepped.positions, stepped.indices)).toBeCloseTo(1.5 * 16 + slope + 3 * 4, 12);
        expect(span(tapered.positions.slice(-12), 0)).toEqual([-1, 1]);
    });

    it("should stay closed where it is scaled, twisted, rounded and has a hole at once, however small it gets", () => {
        // Arrange
        const hole: Point2[] = [[-1, -1], [-1, 1], [1, 1], [1, -1]];

        // Act
        const needle = extrudedSolid(shape({ loops: [square, hole], twist: 200, rounding: 0.3, scales: [[0, 0.001], [0.01, 0.4], [0.02, 0.7], [0.6, 1], [1, 0.0001]] }));

        // Assert
        expect(isClosed(needle.indices)).toBe(true);
        expect(needle.positions.every(Number.isFinite)).toBe(true);
        expect(signedVolumeOf(needle.positions, needle.indices)).toBeGreaterThan(0);
        expect(span(needle.positions, 2)).toEqual([0, 6]);
    });

    it.each<[string, Point2[], number]>([
        ["halfway", [[0, 1], [0.5, 1], [0.5 + 9e-10, 0.5], [1, 0.5]], 3 * 16 + 3 * 4], ["at the top", [[0, 1], [1 - 1e-10, 1], [1, 0.5]], 6 * 16], ["beside the height a twist or a rounding asks for", [[0, 1], [0.1, 1], [0.1 + 5e-10, 0.5]], 0.6 * 16 + 5.4 * 4],
    ])("should step in where two heights all but meet, not slope on to the next: %s", (_, scales, volume) => {
        // Act
        const [plain, rimmed] = [0, 0.6].map(rounding => extrudedSolid(shape({ scales, rounding })));

        // Assert
        expect([isClosed(plain!.indices), isClosed(rimmed!.indices)]).toEqual([true, true]);
        expect(signedVolumeOf(plain!.positions, plain!.indices)).toBeCloseTo(volume, 6);
        expect(span(rimmed!.positions, 2)).toEqual([0, 6]);
        expect(volume - signedVolumeOf(rimmed!.positions, rimmed!.indices)).toBeLessThan(6);
        expect(span(plain!.positions.slice(-12), 0)).toEqual([-1, 1]);
    });

    it("should turn in steps as small inside a rounded edge as between two", () => {
        // Act
        const [still, turned] = [0, 1080].map(twist => extrudedSolid(shape({ depth: 4, rounding: 2, twist, segments: 24 })));

        // Assert
        const [volume, whole] = [turned!, still!].map(({ positions, indices }) => signedVolumeOf(positions, indices));
        expect(isClosed(turned!.indices)).toBe(true);
        expect(volume! / whole!).toBeGreaterThan(0.97);
        expect(volume! / whole!).toBeLessThan(1.03);
    });

    it("should give the same solid without scales as with a scale of 1 all the way", () => {
        // Arrange
        const over: Partial<ExtrusionShape> = { twist: 70, rounding: 0.4 };

        // Act
        const [plain, scaled] = [extrudedSolid(shape(over)), extrudedSolid(shape({ ...over, scales: [[0, 1], [1, 1]] }))];

        // Assert
        expect(scaled).toEqual(plain);
    });
});
