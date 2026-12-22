import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();

const square = (corners: number[], uvs: number[]): Inputs.Base.IndexedMesh => ({ positions: corners, indices: [0, 1, 2, 0, 2, 3], uvs });

const WALL = [0, 0, 0, 40, 0, 0, 40, 0, 20, 0, 0, 20];

const rounded = (values: readonly number[]): number[] => values.map(value => Math.round(value * 1e9) / 1e9);

describe("mesh: uvStretch", () => {
    it("should give 1 and 1 where the coordinates lay the faces at their own size, however they are turned", () => {
        // Arrange
        const turned = [[0, 0], [40, 0], [40, 20], [0, 20]].flatMap(([u, v]) => [0.6 * u! - 0.8 * v!, 0.8 * u! + 0.6 * v!]);

        // Act
        const [flat, turnedRound] = [[0, 0, 40, 0, 40, 20, 0, 20], turned].map(uvs => base.mesh.uvStretch({ mesh: square(WALL, uvs) }));

        // Assert
        expect(rounded(flat!)).toStrictEqual([1, 1, 1, 1]);
        expect(rounded(turnedRound!)).toStrictEqual([1, 1, 1, 1]);
    });

    it("should give the shortest and the longest length one unit covers, whichever way each runs", () => {
        // Act
        const wide = base.mesh.uvStretch({ mesh: square(WALL, [0, 0, 1, 0, 1, 1, 0, 1]) });
        const tall = base.mesh.uvStretch({ mesh: square(WALL, [0, 0, 80, 0, 80, 5, 0, 5]) });

        // Assert
        expect(rounded(wide)).toStrictEqual([20, 40, 20, 40]);
        expect(rounded(tall)).toStrictEqual([0.5, 4, 0.5, 4]);
    });

    it("should find a slant neither u nor v shows, and read a mirrored triangle as it reads its twin", () => {
        // Arrange
        const golden = (1 + Math.sqrt(5)) / 2;
        const sheared = [0, 0, 10, 0, 20, 10, 10, 10];
        const mirrored = sheared.map((value, at) => at % 2 === 0 ? -value : value);
        const positions = [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0];

        // Act
        const both = [sheared, mirrored].map(uvs => rounded(base.mesh.uvStretch({ mesh: square(positions, uvs) })));

        // Assert
        const expected = rounded([1 / golden, golden, 1 / golden, golden]);
        expect(both).toStrictEqual([expected, expected]);
    });

    it("should give 0 and 0 for a triangle whose corners lie on one line in the texture, and nothing for a mesh with no triangles", () => {
        // Act
        const lined = base.mesh.uvStretch({ mesh: { positions: WALL, indices: [0, 1, 2, 0, 2, 3], uvs: [0, 0, 1, 1, 2, 2, 0, 1] } });
        const empty = base.mesh.uvStretch({ mesh: { positions: [], indices: [], uvs: [] } });

        // Assert
        expect(lined.slice(0, 2)).toStrictEqual([0, 0]);
        expect(lined[2]!).toBeGreaterThan(0);
        expect(empty).toStrictEqual([]);
    });

    it("should refuse a mesh without texture coordinates", () => {
        // Act
        const measured = (): number[] => base.mesh.uvStretch({ mesh: { positions: WALL, indices: [0, 1, 2, 0, 2, 3] } });

        // Assert
        expect(measured).toThrow(InputError);
        expect(measured).toThrow("`mesh` holds no `uvs`");
    });
});
