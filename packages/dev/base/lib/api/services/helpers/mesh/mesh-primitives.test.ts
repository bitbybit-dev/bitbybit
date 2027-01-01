import { describe, expect, it } from "vitest";
import { signedVolumeOf } from "./mesh-measures";
import { ballMesh, frustum, icosphere, placedMesh, rodMesh } from "./mesh-primitives";

function edgeUses(indices: readonly number[]): Map<string, number> {
    const uses = new Map<string, number>();
    for (let at = 0; at < indices.length; at += 3) {
        const corners = [indices[at]!, indices[at + 1]!, indices[at + 2]!];
        corners.forEach((from, corner) => {
            const key = `${from}>${corners[(corner + 1) % 3]!}`;
            uses.set(key, (uses.get(key) ?? 0) + 1);
        });
    }
    return uses;
}

function isClosed(indices: readonly number[]): boolean {
    const uses = edgeUses(indices);
    return [...uses].every(([key, count]) => {
        const [from, to] = key.split(">");
        return count === 1 && uses.get(`${to}>${from}`) === 1;
    });
}

describe("icosphere", () => {
    it("should start from an icosahedron of twelve corners on the unit sphere, closed and facing out", () => {
        // Act
        const mesh = icosphere(0);

        // Assert
        expect([mesh.positions.length / 3, mesh.indices.length / 3]).toEqual([12, 20]);
        expect(isClosed(mesh.indices)).toBe(true);
        expect(signedVolumeOf(mesh.positions, mesh.indices)).toBeGreaterThan(2.5);
    });

    it("should split every face into four at each level, sharing the new corners, keeping them on the sphere and the volume just inside it", () => {
        // Act
        const mesh = icosphere(2);

        // Assert
        const lengths = Array.from({ length: mesh.positions.length / 3 }, (_, vertex) => Math.hypot(mesh.positions[vertex * 3]!, mesh.positions[vertex * 3 + 1]!, mesh.positions[vertex * 3 + 2]!));
        expect([mesh.positions.length / 3, mesh.indices.length / 3]).toEqual([162, 320]);
        expect(lengths.every((length) => Math.abs(length - 1) < 1e-12)).toBe(true);
        expect(isClosed(mesh.indices)).toBe(true);
        const share = signedVolumeOf(mesh.positions, mesh.indices) / (4 / 3 * Math.PI);
        expect(share).toBeGreaterThan(0.96);
        expect(share).toBeLessThan(1);
    });
});

describe("frustum", () => {
    it("should close a ring at the base and a narrower one at the top, facing out, with the volume of its prism", () => {
        // Act
        const mesh = frustum(4, 1, 0.5, 2);

        // Assert
        const area = (radius: number): number => 2 * radius * radius;
        const expected = 2 / 3 * (area(1) + area(0.5) + Math.sqrt(area(1) * area(0.5)));
        expect([mesh.positions.length / 3, mesh.indices.length / 3]).toEqual([10, 16]);
        expect(isClosed(mesh.indices)).toBe(true);
        expect(signedVolumeOf(mesh.positions, mesh.indices)).toBeCloseTo(expected, 12);
    });
});

describe("placedMesh, rodMesh and ballMesh", () => {
    const spans = (positions: readonly number[]): number[][] => [0, 1, 2].map(axis => {
        const along = positions.filter((_, at) => at % 3 === axis);
        return [Math.min(...along), Math.max(...along)];
    });

    it("should move a mesh to other axes and leave the one it was given as it was", () => {
        // Arrange
        const given = frustum(4, 1, 1, 2);
        const before = [...given.positions];

        // Act
        const mesh = placedMesh(given, { origin: [10, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] });

        // Assert
        expect(mesh.positions.slice(0, 6)).toEqual([10, 0, 0, 12, 0, 0]);
        expect(mesh.indices).toEqual(given.indices);
        expect(given.positions).toEqual(before);
    });

    it("should make a closed rod from one point to the other, facing out, and none between a point and itself", () => {
        // Act
        const rod = rodMesh([1, 2, 3], [1, 2, 8], 0.5, 64)!;
        const none = rodMesh([1, 2, 3], [1, 2, 3], 0.5, 64);

        // Assert
        expect(spans(rod.positions)[2]).toEqual([3, 8]);
        expect(isClosed(rod.indices)).toBe(true);
        expect(signedVolumeOf(rod.positions, rod.indices)).toBeCloseTo(Math.PI * 0.25 * 5, 1);
        expect(none).toBeUndefined();
    });

    it("should make a rod along any line, its corners as far from the line as the radius and its two ends square to it", () => {
        // Arrange
        const [start, along] = [[1, 2, 3], [2 / 3, 1 / 3, -2 / 3]] as const;

        // Act
        const rod = rodMesh([1, 2, 3], [7, 5, -3], 0.5, 8)!;

        // Assert
        const corners = Array.from({ length: rod.positions.length / 3 }, (_, at) => start.map((from, axis) => rod.positions[at * 3 + axis]! - from));
        const places = corners.map(corner => {
            const way = corner.reduce((sum, each, axis) => sum + each * along[axis]!, 0);
            return [way, Math.hypot(...corner.map((each, axis) => each - way * along[axis]!))].map(each => Math.round(each * 1e9) / 1e9 + 0);
        });
        expect(new Set(places.map(([way]) => way))).toEqual(new Set([0, 9]));
        expect(places.filter(([, away]) => away === 0.5)).toHaveLength(16);
        expect(isClosed(rod.indices)).toBe(true);
        expect(signedVolumeOf(rod.positions, rod.indices)).toBeCloseTo(4 * Math.SQRT1_2 * 0.25 * 9, 9);
    });

    it("should make a ball around its center", () => {
        // Act
        const ball = ballMesh([5, 0, 0], 2, 1);

        // Assert
        const distances = Array.from({ length: ball.positions.length / 3 }, (_, at) => Math.hypot(ball.positions[at * 3]! - 5, ball.positions[at * 3 + 1]!, ball.positions[at * 3 + 2]!));
        distances.forEach(distance => { expect(distance).toBeCloseTo(2, 12); });
        expect(signedVolumeOf(ball.positions, ball.indices)).toBeGreaterThan(24);
    });
});
