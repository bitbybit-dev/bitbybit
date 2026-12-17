import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { nearestWithin } from "./nearest";

type Point3 = Inputs.Base.Point3;

describe("nearestWithin", () => {
    it("should give each point its nearest member closer than the radius, and nothing beyond it", () => {
        // Arrange
        const members: Point3[] = [[0, 0, 0], [4, 0, 0]];
        const points: Point3[] = [[1, 0, 0], [3.5, 0, 0], [2, 3, 0], [0, 2, 0], [0, 0, 0]];

        // Act
        const nearest = nearestWithin(points, members, 2, 1e-9);

        // Assert
        expect(nearest).toEqual([{ distance: 1, members: [0] }, { distance: 0.5, members: [1] }, undefined, undefined, { distance: 0, members: [0] }]);
    });

    it("should count every member within the tolerance of the nearest distance as nearest too, in the members' order", () => {
        // Arrange
        const members: Point3[] = [[1, 0, 0], [-1, 0, 0], [0, 1.0005, 0], [0, 0, 1.5]];

        // Act
        const nearest = nearestWithin([[0, 0, 0]], members, 3, 0.001);

        // Assert
        expect(nearest).toEqual([{ distance: 1, members: [0, 1, 2] }]);
    });

    it("should agree with measuring every member, on scattered points", () => {
        // Arrange
        const points = Array.from({ length: 200 }, (_, at): Point3 => [Math.sin(at * 1.3) * 5, Math.cos(at * 0.7) * 5, Math.sin(at * 0.31) * 5]);
        const members = points.filter((_, at) => at % 7 === 0);
        const radius = 1.5;

        // Act
        const nearest = nearestWithin(points, members, radius, 1e-9);

        // Assert
        nearest.forEach((found, at) => {
            const distances = members.map((member) => Math.hypot(member[0] - points[at]![0], member[1] - points[at]![1], member[2] - points[at]![2]));
            const least = Math.min(...distances);
            expect(found === undefined).toBe(!(least < radius));
            if (found !== undefined) {
                expect(found.distance).toBeCloseTo(least, 12);
                expect(found.members).toEqual(distances.flatMap((distance, member) => (distance <= least + 1e-9 ? [member] : [])));
            }
        });
    });
    it("should find every member of a grid, many sharing each coordinate, from itself and from just beside it, with a radius well below the spacing", () => {
        // Arrange
        const side = 12;
        const members = Array.from({ length: side * side * 2 }, (_, at): Point3 => [at % side, Math.floor(at / side) % side, Math.floor(at / (side * side))]);
        const points = members.flatMap((member): Point3[] => [member, [member[0] + 0.004, member[1] - 0.003, member[2]]]);

        // Act
        const nearest = nearestWithin(points, members, 0.01, 0);

        // Assert
        expect(nearest.map((found) => found?.members)).toEqual(members.flatMap((_, at) => [[at], [at]]));
    });

    it("should find nothing for a point or member that is not finite, or for a radius that is not positive", () => {
        // Arrange
        const members: Point3[] = [[0, 0, 0], [Number.NaN, 0, 0], [Infinity, 1, 0]];

        // Act
        const found = nearestWithin([[0.5, 0, 0], [Number.NaN, 0, 0]], members, 1, 0);
        const none = [0, -1, Number.NaN].map((radius) => nearestWithin([[0.5, 0, 0]], members, radius, 0)[0]);

        // Assert
        expect(found).toEqual([{ distance: 0.5, members: [0] }, undefined]);
        expect(none).toEqual([undefined, undefined, undefined]);
    });

    it("should agree with measuring every member on many points that share a plane, and finish far sooner than measuring every member from every point would", () => {
        // Arrange
        const side = 400;
        const grid = Array.from({ length: side * side }, (_, at): Point3 => [at % side, Math.floor(at / side), 0]);
        const members = grid.filter((_, at) => at % 2 === 0);
        const started = performance.now();

        // Act
        const nearest = nearestWithin(grid, members, 1e9, 1e-9);
        const elapsed = performance.now() - started;

        // Assert
        expect(elapsed).toBeLessThan(5000);
        [0, 1, side + 1, (side * side) / 2 - 1, side * side - 1].forEach((at) => {
            const distances = members.map((member) => Math.hypot(member[0] - grid[at]![0], member[1] - grid[at]![1], member[2] - grid[at]![2]));
            const least = distances.reduce((smallest, distance) => Math.min(smallest, distance), Number.POSITIVE_INFINITY);
            expect(nearest[at]!.distance).toBeCloseTo(least, 12);
            expect(nearest[at]!.members).toEqual(distances.flatMap((distance, member) => (distance <= least + 1e-9 ? [member] : [])));
        });
    });
});
