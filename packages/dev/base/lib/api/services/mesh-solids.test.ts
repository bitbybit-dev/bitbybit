import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();
const volume = (mesh: Inputs.Base.IndexedMesh): number => base.mesh.signedVolume({ mesh: base.mesh.fromIndexed({ mesh }) });
const spanOf = (values: readonly number[], axis: number): [number, number] => {
    const along = values.filter((_, at) => at % 3 === axis);
    return [Math.min(...along), Math.max(...along)];
};
const close = (first: number, second: number): number[] => [expect.closeTo(first, 9) as number, expect.closeTo(second, 9) as number];
const square: Inputs.Base.Point2[] = [[0, 0], [4, 0], [4, 4], [0, 4]];

describe("mesh.revolve", () => {
    it("should stand a cylinder on the origin, up Y, its side smooth and its ends flat", () => {
        // Act
        const cylinder = base.mesh.revolve({ profile: [[0, 0], [3, 0], [3, 5], [0, 5]], segments: 96 });

        // Assert
        const normals = cylinder.normals!;
        const tilted = Array.from({ length: normals.length / 3 }, (_, at) => Math.abs(normals[at * 3 + 1]!)).filter(up => up > 1e-6 && up < 1 - 1e-6);
        expect([spanOf(cylinder.positions, 0), spanOf(cylinder.positions, 1)]).toEqual([close(-3, 3), close(0, 5)]);
        expect(volume(cylinder)).toBeCloseTo(96 / 2 * 9 * Math.sin(2 * Math.PI / 96) * 5, 6);
        expect(tilted).toHaveLength(0);
    });

    it("should stand in the frame it is given, heights along the frame's normal", () => {
        // Act
        const pin = base.mesh.revolve({ profile: [[0, 0], [1, 0], [1, 5], [0, 5]], frame: { origin: [10, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] }, segments: 4 });

        // Assert
        expect([spanOf(pin.positions, 0), spanOf(pin.positions, 1)]).toEqual([close(10, 15), close(-1, 1)]);
    });

    it("should keep the edges of a bar of six sides sharp and shade one of twelve smoothly", () => {
        // Arrange
        const profile: Inputs.Base.Point2[] = [[0, 0], [1, 0], [1, 5], [0, 5]];

        // Act
        const [hexagon, dozen] = [6, 12].map(segments => base.mesh.revolve({ profile, segments }));

        // Assert
        expect(hexagon!.positions).toHaveLength((2 * 7 + 4 * 6) * 3);
        expect(dozen!.positions).toHaveLength((2 * 13 + 2 * 12) * 3);
    });

    it("should refuse a section that reaches past the axis, encloses nothing or is no list of points", () => {
        // Act
        const crossing = (): unknown => base.mesh.revolve({ profile: [[-1, 0], [1, 0], [1, 1]] });
        const flat = (): unknown => base.mesh.revolve({ profile: [[0, 0], [1, 0], [2, 0]] });
        const wrong = (): unknown => base.mesh.revolve({ profile: [[0, 0], [1, NaN], [1, 1]] });

        // Assert
        expect(crossing).toThrow(new InputError("`profile` holds a point with a distance from the axis below 0.", "profile"));
        expect(flat).toThrow(new InputError("`profile` does not enclose an area: its points lie on one line.", "profile"));
        expect(wrong).toThrow("`profile` must be a list of three points or more, of two finite numbers each.");
    });
});

describe("mesh.extrude", () => {
    it("should raise an outline drawn either way round up Y from the ground", () => {
        // Act
        const [box, reversed] = [square, [...square].reverse()].map(outline => base.mesh.extrude({ outline, depth: 2 }));

        // Assert
        expect([volume(box!), volume(reversed!)]).toEqual(close(32, 32));
        expect([spanOf(box!.positions, 0), spanOf(box!.positions, 1), spanOf(box!.positions, 2)]).toEqual([close(0, 4), close(0, 2), close(-4, 0)]);
        expect(box!.positions).toHaveLength(24 * 3);
    });

    it("should leave its holes open, round its corners and edges and keep its size", () => {
        // Arrange
        const hole: Inputs.Base.Point2[] = [[1, 1], [2, 1], [2, 2], [1, 2]];

        // Act
        const plain = base.mesh.extrude({ outline: square, holes: [hole], depth: 2 });
        const rounded = base.mesh.extrude({ outline: square, holes: [hole], depth: 2, cornerRadius: 0.4, rounding: 0.2 });

        // Assert
        expect(volume(plain)).toBeCloseTo(30, 9);
        expect(volume(rounded)).toBeLessThan(30);
        expect(volume(rounded)).toBeGreaterThan(28);
        expect([spanOf(rounded.positions, 0), spanOf(rounded.positions, 1)]).toEqual([close(0, 4), close(0, 2)]);
    });

    it("should keep its flat faces flat beside rounded edges", () => {
        // Act
        const { positions, normals } = base.mesh.extrude({ outline: square, depth: 2, rounding: 0.5 });

        // Assert
        const lid = Array.from({ length: positions.length / 3 }, (_, at) => at).filter(at => positions[at * 3 + 1]! > 2 - 1e-9);
        expect(lid).toHaveLength(4);
        expect(lid.every(at => normals![at * 3 + 1]! > 1 - 1e-3)).toBe(true);
    });

    it("should taper toward the frame's origin and shade a slope of many steps smoothly", () => {
        // Arrange
        const disk = Array.from({ length: 48 }, (_, at): Inputs.Base.Point2 => [3 * Math.cos(at / 24 * Math.PI), 3 * Math.sin(at / 24 * Math.PI)]);
        const dome = Array.from({ length: 13 }, (_, at): Inputs.Base.Point2 => [Math.sin(at / 12 * 1.56) / Math.sin(1.56), Math.cos(at / 12 * 1.56)]);

        // Act
        const cone = base.mesh.extrude({ outline: square, depth: 3, scales: [[0, 1], [1, 0.5]] });
        const ball = base.mesh.extrude({ outline: disk, depth: 3, scales: dome });

        // Assert
        const top = Array.from({ length: cone.positions.length / 3 }, (_, at) => cone.positions.slice(at * 3, at * 3 + 3)).filter(([, up]) => up! > 3 - 1e-9);
        const { positions, normals } = ball;
        const away = Array.from({ length: positions.length / 3 }, (_, at) => at).filter(at => positions[at * 3 + 1]! > 0.3).map(at => [0, 1, 2].reduce((sum, axis) => sum + positions[at * 3 + axis]! * normals![at * 3 + axis]!, 0) / 3);
        expect(volume(cone)).toBeCloseTo(16 + 4 + 8, 9);
        expect(new Set(top.map(([x, , z]) => `${x} ${z}`))).toEqual(new Set(["0 0", "2 0", "2 -2", "0 -2"]));
        expect(volume(ball)).toBeCloseTo(2 / 3 * Math.PI * 27, 0);
        expect(Math.min(...away)).toBeGreaterThan(0.99);
    });

    it.each<[string, unknown, string]>([
        ["is no list", 0.5, "`scales` must be a list of one pair or more, each a height from 0 to 1 and a scale above 0."],
        ["is empty", [], "`scales` must be a list of one pair or more, each a height from 0 to 1 and a scale above 0."],
        ["holds no pair", [[0, 1], [1]], "`scales[1]` must be a height from 0 to 1 and a scale above 0."],
        ["holds a scale of 0", [[0, 1], [1, 0]], "`scales[1]` must be a height from 0 to 1 and a scale above 0."],
        ["holds a height past the top", [[0, 1], [1.2, 1]], "`scales[1]` must be a height from 0 to 1 and a scale above 0."],
        ["goes back down", [[0, 1], [0.5, 2], [0.5, 1]], "`scales[2]` must be higher than the pair before it."],
    ])("should refuse a list of scales that %s", (_, scales, message) => {
        // Act
        const refused = (): unknown => base.mesh.extrude({ outline: square, scales: scales as Inputs.Base.Point2[] });

        // Assert
        expect(refused).toThrow(new InputError(message, "scales"));
    });

    it("should refuse a hole outside the outline, a depth of nothing and an outline that encloses nothing", () => {
        // Act
        const outside = (): unknown => base.mesh.extrude({ outline: square, holes: [[[1, 1], [2, 1], [2, 2]], [[3, 3], [6, 3], [6, 6]]] });
        const thin = (): unknown => base.mesh.extrude({ outline: square, depth: 0 });
        const empty = (): unknown => base.mesh.extrude({ outline: [] });

        // Assert
        expect(outside).toThrow(new InputError("`holes[1]` crosses or touches the outline.", "holes"));
        expect(thin).toThrow("`depth` must be a finite number above 0; it is 0.");
        expect(empty).toThrow(new InputError("`outline` must be a list of three points or more, of two finite numbers each.", "outline"));
    });

    it("should refuse a hole in a corner that its own rounding cuts off, and an outline or section that crosses itself", () => {
        // Act
        const cutOff = (): unknown => base.mesh.extrude({ outline: square, holes: [[[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.1, 0.5]]], cornerRadius: 2 });
        const crossed = (): unknown => base.mesh.extrude({ outline: [[0, 0], [2, 2], [2, 0], [0, 2]] });
        const twisted = (): unknown => base.mesh.revolve({ profile: [[0, 0], [3, 2], [3, 0], [0, 1]] });

        // Assert
        expect(cutOff).toThrow(new InputError("`holes[0]` does not lie inside the outline, once the corners are rounded.", "holes"));
        expect(crossed).toThrow(new InputError("`outline` crosses itself.", "outline"));
        expect(twisted).toThrow(new InputError("`profile` crosses itself.", "profile"));
    });
});
