import { describe, expect, it } from "vitest";
import type { Base } from "@bitbybit-dev/base";
import { supportSides } from "./balance";
import { along } from "./geometry";
import type { SupportSide } from "./kinematics-types";

type Vec3 = Base.Vector3;

const UPS: readonly Vec3[] = [[0, 1, 0], [0, 0, 1]];
const roomAt = (sides: readonly SupportSide[], point: Vec3): number => Math.min(...sides.map(({ normal, offset }) => along(point, normal) - offset));

describe("the area a mechanism stands on", () => {
    it.each(UPS)("should stand on the area around its feet, whatever their order, with up along (%d, %d, %d)", (...up) => {
        // Arrange
        const lay = (x: number, y: number): Vec3 => (up[1] === 1 ? [x, 0, y] : [x, y, 0]);
        const feet = [lay(1, 1), lay(0, 0), lay(1, 0), lay(0.5, 0.5), lay(0, 1), lay(0.5, 0)];

        // Act
        const sides = supportSides(feet, up)!;

        // Assert
        expect(sides).toHaveLength(4);
        expect(roomAt(sides, lay(0.5, 0.5))).toBeCloseTo(0.5, 12);
        expect(roomAt(sides, lay(0.9, 0.5))).toBeCloseTo(0.1, 12);
        expect(roomAt(sides, lay(1.2, 0.5))).toBeCloseTo(-0.2, 12);
    });

    it("should give no area for points on one line", () => {
        // Act & Assert
        expect(supportSides([[0, 0, 0], [1, 0, 1], [2, 0, 2]], [0, 1, 0])).toBeUndefined();
        expect(supportSides([[0, 0, 0]], [0, 1, 0])).toBeUndefined();
        expect(supportSides([[0, 0, 0], [0.1, 0, 0.3], [0.2, 0, 0.6], [0.7, 0, 2.1]], [0, 1, 0])).toBeUndefined();
    });
});
