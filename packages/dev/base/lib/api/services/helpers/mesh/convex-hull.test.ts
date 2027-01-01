import { describe, expect, it } from "vitest";
import { convexHullOf } from "./convex-hull";
import { convexHull2 } from "../geometry/hulls";
import { signedVolumeOf } from "./mesh-measures";
import { icosphere } from "./mesh-primitives";

type Vec = [number, number, number];

const CUBE: Vec[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];

const random = (seed: number): () => number => {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return state / 4294967296;
    };
};

const turned = ([x, y, z]: Vec): Vec => [0.8 * x - 0.6 * y, 0.6 * (0.6 * x + 0.8 * y) - 0.8 * z, 0.8 * (0.6 * x + 0.8 * y) + 0.6 * z];

const cornersOf = ({ positions }: { positions: number[] }): Vec[] => Array.from({ length: positions.length / 3 }, (_, at) => [positions[at * 3]!, positions[at * 3 + 1]!, positions[at * 3 + 2]!]);

const farthestOutside = (points: readonly Vec[], { positions, indices }: { positions: number[]; indices: number[] }): number => {
    const corners = cornersOf({ positions });
    let most = -Infinity;
    for (let at = 0; at < indices.length; at += 3) {
        const [a, b, c] = [corners[indices[at]!]!, corners[indices[at + 1]!]!, corners[indices[at + 2]!]!];
        const [u, v] = [b.map((value, axis) => value - a[axis]!), c.map((value, axis) => value - a[axis]!)] as [Vec, Vec];
        const normal: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const length = Math.hypot(...normal);
        points.forEach(point => { most = Math.max(most, normal.reduce((sum, value, axis) => sum + value * (point[axis]! - a[axis]!), 0) / length); });
    }
    return most;
};

const areaOf = (outline: readonly (readonly [number, number])[]): number =>
    outline.reduce((sum, [x, y], at) => sum + (x * outline[(at + 1) % outline.length]![1] - y * outline[(at + 1) % outline.length]![0]) / 2, 0);

const seenFromAbove = ({ positions, indices }: { positions: number[]; indices: number[] }): number => {
    const corners = cornersOf({ positions }).map(([x, y]): [number, number] => [x, y]);
    return Array.from({ length: indices.length / 3 }, (_, at) => areaOf([0, 1, 2].map(corner => corners[indices[at * 3 + corner]!]!))).filter(area => area > 0).reduce((sum, area) => sum + area, 0);
};

const isClosed = (indices: readonly number[]): boolean => {
    const edges = new Set<string>();
    for (let at = 0; at < indices.length; at += 3) {
        [0, 1, 2].forEach(corner => { edges.add(`${indices[at + corner]!}>${indices[at + (corner + 1) % 3]!}`); });
    }
    return edges.size === indices.length && [...edges].every(edge => edges.has(edge.split(">").reverse().join(">")));
};

describe("convexHullOf", () => {
    it("should wrap a cube in its eight corners, closed and facing outwards", () => {
        // Act
        const hull = convexHullOf(CUBE);

        // Assert
        expect(hull.positions).toHaveLength(24);
        expect(hull.indices).toHaveLength(36);
        expect(isClosed(hull.indices)).toBe(true);
        expect(signedVolumeOf(hull.positions, hull.indices)).toBeCloseTo(1, 12);
    });

    it("should leave out what lies inside, on the faces and on the edges, and what is there twice", () => {
        // Arrange
        const grid = Array.from({ length: 11 ** 3 }, (_, at): Vec => [at % 11 / 10, Math.floor(at / 11) % 11 / 10, Math.floor(at / 121) / 10]);

        // Act
        const hull = convexHullOf([...grid, ...CUBE, ...CUBE]);

        // Assert
        expect(cornersOf(hull).map(corner => corner.join(" ")).sort()).toStrictEqual(CUBE.map(corner => corner.join(" ")).sort());
        expect(signedVolumeOf(hull.positions, hull.indices)).toBeCloseTo(1, 12);
    });

    it("should hold every point of many random clouds, closed, however flat, long, far or small they are", () => {
        // Arrange
        const next = random(7);
        const clouds = Array.from({ length: 300 }, (_, run) => {
            const size = [1, 1e-4, 1e5][run % 3]!;
            const stretch: Vec = [1, [1, 0.01, 1][run % 3]!, [1, 1, 1e-3][Math.floor(run / 3) % 3]!];
            const away: Vec = run % 2 === 0 ? [0, 0, 0] : [size * 10, -size * 20, size * 30];
            return { size, points: Array.from({ length: 5 + Math.floor(next() * 120) }, (): Vec => [0, 1, 2].map(axis => away[axis]! + size * stretch[axis]! * (next() - 0.5)) as Vec) };
        });

        // Act
        const hulls = clouds.map(({ points }) => convexHullOf(points));

        // Assert
        hulls.forEach((hull, run) => {
            const { points, size } = clouds[run]!;
            expect(isClosed(hull.indices), `cloud ${run} is closed`).toBe(true);
            expect(farthestOutside(points, hull) / size, `cloud ${run}`).toBeLessThan(1e-7);
            expect(signedVolumeOf(hull.positions, hull.indices)).toBeGreaterThan(0);
        });
    });

    it("should wrap round shapes with rows of points in one plane", () => {
        // Arrange
        const ring = Array.from({ length: 48 }, (_, at): Vec[] => [0, 0.3, 1].map(height => [Math.cos(at / 24 * Math.PI), Math.sin(at / 24 * Math.PI), height])).flat();
        const ball = cornersOf(icosphere(2));

        // Act
        const [cylinder, round] = [convexHullOf(ring), convexHullOf(ball)];

        // Assert
        expect(cylinder.positions).toHaveLength(96 * 3);
        expect(signedVolumeOf(cylinder.positions, cylinder.indices)).toBeCloseTo(24 * Math.sin(Math.PI / 24), 9);
        expect(round.positions).toHaveLength(ball.length * 3);
        expect([cylinder, round].map(({ indices }) => isClosed(indices))).toStrictEqual([true, true]);
    });

    it.each([["standing", (point: Vec): Vec => point], ["turned", turned]])("should wrap a finely cut round bar soon, %s", (_, placed) => {
        // Arrange
        const count = 2048;
        const ring = Array.from({ length: count }, (_value, at): Vec[] => [0, 1].map(height => placed([Math.cos(at / count * 2 * Math.PI), Math.sin(at / count * 2 * Math.PI), height]))).flat();
        const start = performance.now();

        // Act
        const hull = convexHullOf(ring);

        // Assert
        expect(performance.now() - start).toBeLessThan(3000);
        expect(hull.positions).toHaveLength(2 * count * 3);
        expect(isClosed(hull.indices)).toBe(true);
        expect(signedVolumeOf(hull.positions, hull.indices)).toBeCloseTo(count / 2 * Math.sin(2 * Math.PI / count), 9);
    });

    it("should stop at the corners it may have and take the farthest first, never going outside the points", () => {
        // Arrange
        const ball = cornersOf(icosphere(3));

        // Act
        const hulls = [16, 64, Infinity].map(most => convexHullOf(ball, most));

        // Assert
        const [few, more, all] = hulls.map(({ positions, indices }) => signedVolumeOf(positions, indices)) as Vec;
        expect(hulls.map(({ positions }) => positions.length / 3)).toStrictEqual([16, 64, ball.length]);
        expect(few).toBeLessThan(more);
        expect(more).toBeLessThan(all);
        expect(more / all).toBeGreaterThan(0.85);
        expect(hulls.map(({ indices }) => isClosed(indices))).toStrictEqual([true, true, true]);
    });

    it("should take the farthest point outside a face, whatever comes before it in the list", () => {
        // Arrange
        const towers = [1.1, 1.2, 1.3, 5, 1.4].map((height): Vec => [0.5, 0.5, height]);

        // Act
        const hull = convexHullOf([...CUBE, ...towers], 6);

        // Assert
        expect(cornersOf(hull).map(([, , height]) => height)).toContain(5);
        expect(cornersOf(hull).filter(([, , height]) => height > 1 && height < 5)).toStrictEqual([]);
    });

    it("should stay closed and whole round points that lie a hair off the planes they are meant to lie in", () => {
        // Arrange
        const next = random(12345);
        const quarters = (): number => Math.round(next() * 4) / 4;
        const walls = [1e-16, 1e-9, 3e-9, 1e-8].flatMap(noise => Array.from({ length: 500 }, (_, run) => {
            const exact = Array.from({ length: run % 2 === 0 ? 80 : 4 + run % 9 }, (): Vec => [next() > 0.5 ? 1 : 0, quarters(), quarters()]);
            return { noise, exact, measured: exact.map(point => point.map(value => value + noise * (next() - 0.5)) as Vec) };
        }));

        // Act
        const hulls = walls.map(({ exact, measured }) => [exact, measured].map(points => convexHullOf(points)));

        // Assert
        hulls.forEach((pair, run) => {
            const [whole, near] = pair.map(({ positions, indices }) => signedVolumeOf(positions, indices));
            expect(pair.map(({ indices }) => isClosed(indices)), `walls ${run} are closed`).toStrictEqual([true, true]);
            expect(Math.abs(near! - whole!), `volume of ${run}`).toBeLessThan(10 * walls[run]!.noise + 1e-12);
        });
    });

    it("should stay closed round points that crowd within a hair of each corner", () => {
        // Arrange
        const crowds = [9913, 22747, 30513, 35677, 41022, 46079].map(random).map(next => Array.from({ length: 6 + Math.floor(next() * 80) }, (): Vec => {
            const near = (): number => Math.round(next()) + 4e-9 * (next() - 0.5);
            return [near(), near(), near()];
        }));

        // Act
        const hulls = crowds.map(points => convexHullOf(points));

        // Assert
        hulls.forEach(({ indices }) => { expect(isClosed(indices)).toBe(true); });
    });

    it("should keep the whole outline of a sheet that is ten million times as wide as it is thick", () => {
        // Arrange
        const next = random(999);
        const sheets = Array.from({ length: 500 }, () => Array.from({ length: 12 + Math.floor(next() * 40) }, (): Vec => [next(), next(), 1e-7 * (next() - 0.5)]));

        // Act
        const hulls = sheets.map(points => convexHullOf(points));

        // Assert
        hulls.forEach((hull, run) => { expect(seenFromAbove(hull)).toBeCloseTo(areaOf(convexHull2(sheets[run]!.map(([x, y]) => [x, y]))), 12); });
    });

    it("should see the eight corners of a turned box however finely its faces are divided", () => {
        // Arrange
        const steps = Array.from({ length: 12 }, (_, at) => at / 11);
        const face = steps.flatMap(x => steps.map((y): [number, number] => [x, y]));
        const surface = [0, 1].flatMap(side => face.flatMap(([u, v]): Vec[] => [[side, u, v], [u, side, v], [u, v, side]]));

        // Act
        const hull = convexHullOf(surface.map(turned));

        // Assert
        expect(hull.positions).toHaveLength(24);
        expect(signedVolumeOf(hull.positions, hull.indices)).toBeCloseTo(1, 12);
    });

    it("should give nothing for points that span no volume", () => {
        // Arrange
        const flat = CUBE.map(([x, y]): Vec => [x, y, 2]);
        const line = CUBE.map(([x]): Vec => [x, x, x]);
        const nearlyFlat = CUBE.map(([x, y, z]): Vec => [x, y, z * 1e-12]);
        const next = random(5);
        const scattered = Array.from({ length: 40 }, (): Vec => [next(), next(), 1e-10 * next()]);

        // Act
        const hulls = [[], [[1, 2, 3]] as Vec[], line, flat, nearlyFlat, scattered].map(points => convexHullOf(points));

        // Assert
        hulls.forEach(hull => { expect(hull).toStrictEqual({ positions: [], indices: [] }); });
    });
});
