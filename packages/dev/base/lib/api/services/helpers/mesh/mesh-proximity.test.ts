import { describe, expect, it } from "vitest";
import { closestOnTree, closestOnTriangle, pointInTree, pointOnTree, pointsOnTree, sharedBoxVolume, treeBox, treesNested, treesWithin, triangleTree } from "./mesh-proximity";
import type { TreeBox } from "../helper-types";

const cube = (x: number, y: number, z: number, size: number): { positions: number[]; indices: number[] } => {
    const corners = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
    return {
        positions: corners.flatMap(([cx, cy, cz]) => [x + cx! * size, y + cy! * size, z + cz! * size]),
        indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
    };
};

const treeOf = (mesh: { positions: number[]; indices: number[] }): ReturnType<typeof triangleTree> => triangleTree(mesh.positions, mesh.indices);

const together = (first: { positions: number[]; indices: number[] }, second: { positions: number[]; indices: number[] }): { positions: number[]; indices: number[] } =>
    ({ positions: [...first.positions, ...second.positions], indices: [...first.indices, ...second.indices.map(index => index + first.positions.length / 3)] });

describe("mesh proximity", () => {
    it("should tell two cubes half a unit apart are within 0.6 and not within 0.4", () => {
        // Arrange
        const first = treeOf(cube(0, 0, 0, 1));
        const second = treeOf(cube(1.5, 0.2, 0.3, 1));

        // Act & Assert
        expect(treesWithin(first, second, 0.6)).toBe(true);
        expect(treesWithin(first, second, 0.4)).toBe(false);
        expect(treesWithin(second, first, 0.4)).toBe(false);
    });

    it("should find cubes that pass through each other within any distance, and a cube near another's corner by its edges", () => {
        // Arrange
        const first = treeOf(cube(0, 0, 0, 1));
        const crossing = treeOf(cube(0.5, 0.5, 0.5, 1));
        const diagonal = treeOf(cube(1.3, 1.3, 1.3, 1));

        // Act & Assert
        expect(treesWithin(first, crossing, 0)).toBe(true);
        expect(treesWithin(first, diagonal, Math.sqrt(3) * 0.3 + 1e-9)).toBe(true);
        expect(treesWithin(first, diagonal, Math.sqrt(3) * 0.3 - 1e-6)).toBe(false);
    });

    it("should tell a point inside a closed mesh from one outside, and a small cube nested in a big one from a near one", () => {
        // Arrange
        const big = treeOf(cube(0, 0, 0, 10));
        const nested = treeOf(cube(4, 4, 4, 1));

        // Act & Assert
        expect(pointInTree(big, [5, 5, 5])).toBe(true);
        expect(pointInTree(big, [11, 5, 5])).toBe(false);
        expect(pointInTree(big, [5, -0.5, 5])).toBe(false);
        expect(treesWithin(big, nested, 2)).toBe(false);
        expect(pointInTree(big, pointOnTree(nested)!)).toBe(true);
        expect(pointInTree(nested, pointOnTree(big)!)).toBe(false);
        expect([treesNested(big, nested), treesNested(nested, big), treesNested(nested, treeOf(cube(20, 0, 0, 1)))]).toEqual([true, true, false]);
        expect(treesNested(triangleTree([], []), big)).toBe(false);
    });

    it("should find a cube nested in a big one though the nested mesh has a second piece far outside, whichever is given first", () => {
        // Arrange
        const big = treeOf(cube(0, 0, 0, 10));
        const innerAndOuter = treeOf(together(cube(4, 4, 4, 2), cube(-22, -22, -22, 2)));

        // Act & Assert
        expect(treesWithin(big, innerAndOuter, 0)).toBe(false);
        expect(treesNested(big, innerAndOuter)).toBe(true);
        expect(treesNested(innerAndOuter, big)).toBe(true);
    });

    it("should find a big cube around a mesh of two pieces when the piece it holds is the second", () => {
        // Arrange
        const outerFirst = treeOf(together(cube(-22, -22, -22, 2), cube(30, 30, 30, 2)));
        const aroundSecond = treeOf(cube(25, 25, 25, 10));

        // Act & Assert
        expect(treesNested(aroundSecond, outerFirst)).toBe(true);
        expect(treesNested(treeOf(cube(100, 100, 100, 1)), outerFirst)).toBe(false);
    });

    it("should give an empty mesh no box, no point and nothing near or inside it", () => {
        // Arrange
        const empty = triangleTree([], []);
        const first = treeOf(cube(0, 0, 0, 1));

        // Act & Assert
        expect(treeBox(empty)).toBeUndefined();
        expect(pointOnTree(empty)).toBeUndefined();
        expect(treesWithin(empty, first, 100)).toBe(false);
        expect(pointInTree(empty, [0, 0, 0])).toBe(false);
        expect(treeBox(first)).toEqual({ min: [0, 0, 0], max: [1, 1, 1] });
    });

    it("should give the volume two boxes share, 0 for boxes that touch or stand apart", () => {
        // Arrange
        const box: TreeBox = { min: [0, 0, 0], max: [4, 3, 2] };

        // Act
        const crossing = sharedBoxVolume(box, { min: [3, 1, -1], max: [10, 10, 1] });
        const inside = sharedBoxVolume(box, { min: [1, 1, 1], max: [2, 2, 2] });
        const touching = sharedBoxVolume(box, { min: [4, 0, 0], max: [5, 3, 2] });
        const apart = sharedBoxVolume(box, { min: [0, 0, 5], max: [4, 3, 6] });

        // Assert
        expect(crossing).toBe(1 * 2 * 1);
        expect(inside).toBe(1);
        expect(touching).toBe(0);
        expect(apart).toBe(0);
    });

    it("should take points of a mesh's corners spread through its triangles, never more than it has", () => {
        // Arrange
        const box = treeOf(cube(0, 0, 0, 2));
        const corners = new Set(cube(0, 0, 0, 2).positions.reduce<string[]>((found, _, index, all) => index % 3 === 0 ? [...found, all.slice(index, index + 3).join(",")] : found, []));

        // Act
        const four = pointsOnTree(box, 4);
        const all = pointsOnTree(box, 100);
        const none = [pointsOnTree(box, 0), pointsOnTree(treeOf({ positions: [], indices: [] }), 4)];

        // Assert
        expect(four).toHaveLength(4);
        expect(new Set(four.map(point => point.join(","))).size).toBe(4);
        expect(all).toHaveLength(12);
        all.forEach(point => expect(corners.has(point.join(","))).toBe(true));
        expect(none).toEqual([[], []]);
    });

    it("should build a tree deeper than one leaf over a finely split mesh and still find the nearest pair", () => {
        // Arrange
        const strips = Array.from({ length: 40 }, (_, index) => cube(index * 2, 0, 0, 1));
        const positions = strips.flatMap(strip => strip.positions);
        const indices = strips.flatMap((strip, index) => strip.indices.map(vertex => vertex + index * 8));
        const row = triangleTree(positions, indices);
        const probe = treeOf(cube(60.5, 2.25, 0, 1));

        // Act & Assert
        expect(row.lefts.some(left => left >= 0)).toBe(true);
        expect(treesWithin(row, probe, 1.3)).toBe(true);
        expect(treesWithin(row, probe, 1.2)).toBe(false);
    });

    describe("between single triangles", () => {
        it("should find a triangle piercing a sliver whose sharp corner is a ten-millionth wide, through the sliver's face", () => {
            // Arrange
            const sliver = triangleTree([0, 0, 0, 1, 0, 0, 0.5, 1e-7, 0], [0, 1, 2]);
            const spike = triangleTree([0.5, 0.3e-7, -1, 0.5, 0.7e-7, -1, 0.5, 0.5e-7, 1], [0, 1, 2]);

            // Act & Assert
            expect(treesWithin(sliver, spike, 0)).toBe(true);
            expect(treesWithin(spike, sliver, 0)).toBe(true);
        });

        const triangle = (...corners: [number, number, number][]): ReturnType<typeof triangleTree> => triangleTree(corners.flat(), [0, 1, 2]);
        const point = (x: number, y: number, z: number): ReturnType<typeof triangleTree> => triangle([x, y, z], [x, y, z], [x, y, z]);
        const floor = triangle([0, 0, 0], [4, 0, 0], [0, 4, 0]);
        const distances: [string, [number, number, number], number][] = [
            ["over the inside", [1, 1, 1], 1],
            ["beyond the first corner", [-1, -1, 1], Math.sqrt(3)],
            ["beyond the second corner", [5, -1, 1], Math.sqrt(3)],
            ["beyond the third corner", [-1, 5, 1], Math.sqrt(3)],
            ["beside the first edge", [2, -1, 1], Math.sqrt(2)],
            ["beside the second edge", [-1, 2, 1], Math.sqrt(2)],
            ["beside the slanted edge", [3, 3, 1], Math.sqrt(3)],
        ];

        it.each(distances)("should measure a point %s from the triangle", (_, at, distance) => {
            // Act & Assert
            expect(treesWithin(point(...at), floor, distance + 1e-6)).toBe(true);
            expect(treesWithin(point(...at), floor, distance - 1e-6)).toBe(false);
            expect(treesWithin(floor, point(...at), distance - 1e-6)).toBe(false);
        });

        it("should measure two triangles whose nearest points lie inside an edge of each", () => {
            // Arrange
            const lower = triangle([-1, 0, 0], [1, 0, 0], [0, -2, -1]);
            const upper = triangle([0, -1, 1], [0, 1, 1], [0, 0, 3]);

            // Act & Assert
            expect(treesWithin(lower, upper, 1 + 1e-6)).toBe(true);
            expect(treesWithin(lower, upper, 1 - 1e-6)).toBe(false);
        });

        it.each([1e-7, 1, 2e4])("should measure, cross and enclose the same at a scale of %s", scale => {
            // Arrange
            const scaled = (...corners: [number, number, number][]): ReturnType<typeof triangleTree> => triangle(...corners.map(([x, y, z]): [number, number, number] => [x * scale, y * scale, z * scale]));
            const lower = scaled([-1, 0, 0], [1, 0, 0], [0, -2, -1]);
            const upper = scaled([0, -1, 1], [0, 1, 1], [0, 0, 3]);
            const flat = scaled([0, 0, 0], [2, 0, 0], [0, 2, 0]);
            const through = scaled([0.5, 0.5, -1], [0.6, 0.5, 1], [0.5, 0.7, 1]);
            const box = treeOf(cube(0, 0, 0, scale));

            // Act & Assert
            expect(treesWithin(lower, upper, (1 + 1e-6) * scale)).toBe(true);
            expect(treesWithin(lower, upper, (1 - 1e-6) * scale)).toBe(false);
            expect(treesWithin(flat, through, 0)).toBe(true);
            expect(treesWithin(through, flat, 0)).toBe(true);
            expect(pointInTree(box, [scale / 2, scale / 3, scale / 4])).toBe(true);
            expect(pointInTree(box, [scale * 1.5, scale / 3, scale / 4])).toBe(false);
        });

        it("should measure triangles with parallel edges and ones that are only a line", () => {
            // Arrange
            const below = triangle([0, 0, 0], [1, 0, 0], [0.5, -1, 0]);
            const above = triangle([0.2, 0, 1], [1.2, 0, 1], [0.7, 1, 1]);
            const line = triangle([0, 0, 2], [0, 0, 2], [1, 0, 2]);
            const dot = point(0.5, 0, 2.5);

            // Act & Assert
            expect(treesWithin(below, above, 1 + 1e-6)).toBe(true);
            expect(treesWithin(below, above, 1 - 1e-6)).toBe(false);
            expect(treesWithin(line, dot, 0.5 + 1e-6)).toBe(true);
            expect(treesWithin(dot, line, 0.5 - 1e-6)).toBe(false);
            expect(treesWithin(line, above, 1 + 1e-6)).toBe(true);
        });

        it("should walk a deep tree against a single triangle on either side", () => {
            // Arrange
            const strips = Array.from({ length: 30 }, (_, index) => cube(index * 2, 0, 0, 1));
            const row = triangleTree(strips.flatMap(strip => strip.positions), strips.flatMap((strip, index) => strip.indices.map(vertex => vertex + index * 8)));
            const near = triangle([40.5, 2.5, 0], [41.5, 2.5, 0], [41, 3.5, 0]);

            // Act & Assert
            expect(treesWithin(row, near, 1.6)).toBe(true);
            expect(treesWithin(near, row, 1.6)).toBe(true);
            expect(treesWithin(row, near, 1.4)).toBe(false);
        });

        it("should walk a smaller tree against a bigger one, and find no point inside a mesh that is only a point", () => {
            // Arrange
            const rowOf = (count: number, y: number): ReturnType<typeof triangleTree> => {
                const strips = Array.from({ length: count }, (_, index) => cube(index * 2, y, 0, 1));
                return triangleTree(strips.flatMap(strip => strip.positions), strips.flatMap((strip, index) => strip.indices.map(vertex => vertex + index * 8)));
            };

            // Act & Assert
            expect(treesWithin(rowOf(4, 3), rowOf(30, 0), 2.1)).toBe(true);
            expect(treesWithin(rowOf(4, 3), rowOf(30, 0), 1.9)).toBe(false);
            expect(pointInTree(point(0, 0, 0), [0, 0, 0])).toBe(false);
        });
    });
});

describe("closestOnTree", () => {
    type Triple = [number, number, number];
    const gapOf = (from: Triple, to: readonly number[]): number => Math.hypot(from[0] - to[0]!, from[1] - to[1]!, from[2] - to[2]!);
    const unit = (vector: readonly number[]): number[] => vector.map(value => value / Math.hypot(vector[0]!, vector[1]!, vector[2]!));
    const nearestByScan = (mesh: { positions: number[]; indices: number[] }, from: Triple): number => {
        const vertex = (index: number): Triple => [mesh.positions[index * 3]!, mesh.positions[index * 3 + 1]!, mesh.positions[index * 3 + 2]!];
        let nearest = Infinity;
        for (let at = 0; at < mesh.indices.length; at += 3) {
            const found = closestOnTriangle(from, vertex(mesh.indices[at]!), vertex(mesh.indices[at + 1]!), vertex(mesh.indices[at + 2]!));
            nearest = Math.min(nearest, gapOf(from, found.point));
        }
        return nearest;
    };

    it.each([
        { place: "above the top face", from: [0.5, 0.25, 2], nearest: [0.5, 0.25, 1], facing: [0, 0, 1] },
        { place: "inside, nearest the bottom face", from: [0.5, 0.4, 0.2], nearest: [0.5, 0.4, 0], facing: [0, 0, -1] },
    ])("should give the nearest point of a cube $place, with the outward facing of its triangle", ({ from, nearest, facing }) => {
        // Arrange
        const tree = treeOf(cube(0, 0, 0, 1));

        // Act
        const found = closestOnTree(tree, from as Triple);

        // Assert
        found!.point.forEach((value, axis) => expect(value).toBeCloseTo(nearest[axis]!, 12));
        unit(found!.facing).forEach((value, axis) => expect(value).toBeCloseTo(facing[axis]!, 12));
    });

    it("should give the corner nearest a point beyond it, facing out of all three faces that meet there", () => {
        // Arrange
        const tree = treeOf(cube(0, 0, 0, 1));

        // Act
        const found = closestOnTree(tree, [2, 3, -1]);

        // Assert
        found!.point.forEach((value, axis) => expect(value).toBeCloseTo([1, 1, 0][axis]!, 12));
        expect(found!.facing.map(Math.sign)).toEqual([1, 1, -1]);
    });

    it("should face a point beyond a corner the same way however the faces meeting there are cut into triangles", () => {
        // Arrange
        const corners = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0];
        const whole = triangleTree(corners, [0, 2, 1, 0, 1, 3, 0, 3, 2]);
        const cut = triangleTree(corners, [0, 4, 1, 0, 2, 4, 0, 1, 3, 0, 3, 2]);

        // Act
        const fromWhole = closestOnTree(whole, [-1, -1, -1]);
        const fromCut = closestOnTree(cut, [-1, -1, -1]);

        // Assert
        expect(fromCut!.point).toEqual([0, 0, 0]);
        unit(fromCut!.facing).forEach((value, axis) => {
            expect(value).toBeCloseTo(unit(fromWhole!.facing)[axis]!, 12);
            expect(value).toBeCloseTo(-1 / Math.sqrt(3), 12);
        });
    });

    it.each([
        { order: "the side facing away from the point first", indices: [0, 1, 2, 1, 0, 3] },
        { order: "the side facing the point first", indices: [1, 0, 3, 0, 1, 2] },
    ])("should face a point nearest the edge of a sharp ridge whatever the order of its two triangles, with $order", ({ indices }) => {
        // Arrange
        const ridge = triangleTree([1, 0, 0, 0, 0, 0, 0.5, -0.2, -1, 0.5, 0.2, -1], indices);
        const from: Triple = [0.5, 0.3, 1];

        // Act
        const found = closestOnTree(ridge, from);

        // Assert
        found!.point.forEach((value, axis) => expect(value).toBeCloseTo([0.5, 0, 0][axis]!, 12));
        const gap = from.map((value, axis) => value - found!.point[axis]!);
        expect(gap.reduce((sum, value, axis) => sum + value * found!.facing[axis]!, 0)).toBeGreaterThan(0);
    });

    it("should find nothing on an empty mesh", () => {
        // Arrange
        const empty = triangleTree([], []);

        // Act
        const found = closestOnTree(empty, [1, 2, 3]);

        // Assert
        expect(found).toBeUndefined();
    });

    it("should find the same distance as a scan over every triangle, from points all round a mesh of many pieces", () => {
        // Arrange
        const mesh = [cube(0, 0, 0, 1), cube(3, 0.5, -1, 0.5), cube(-2, 4, 2, 2), cube(6, -3, 1, 0.25), cube(1, 1, 5, 1.5)].reduce(together);
        const tree = treeOf(mesh);
        const points: Triple[] = [];
        for (let x = -4; x <= 8; x += 1.7) {
            for (let y = -5; y <= 7; y += 2.3) {
                for (let z = -3; z <= 8; z += 1.9) {
                    points.push([x, y, z]);
                }
            }
        }

        // Act
        const gaps = points.map(from => gapOf(from, closestOnTree(tree, from)!.point));

        // Assert
        gaps.forEach((gap, at) => expect(gap).toBeCloseTo(nearestByScan(mesh, points[at]!), 12));
    });

    it("should leave the tree it searched unchanged", () => {
        // Arrange
        const tree = treeOf(cube(0, 0, 0, 1));
        const before = structuredClone(tree);

        // Act
        closestOnTree(tree, [3, 3, 3]);
        closestOnTree(tree, [1, 1, 1]);

        // Assert
        expect(tree).toEqual(before);
    });
});

describe("closestOnTriangle", () => {
    const a: [number, number, number] = [0, 0, 0];
    const b: [number, number, number] = [1, 0, 0];
    const c: [number, number, number] = [0, 1, 0];
    const close = (received: number[], expected: number[]): void => {
        expect(received).toHaveLength(expected.length);
        received.forEach((value, at) => expect(value).toBeCloseTo(expected[at]!, 12));
    };

    it.each([
        { region: "the face", point: [0.25, 0.25, 2], nearest: [0.25, 0.25, 0], weights: [0.5, 0.25, 0.25] },
        { region: "the first corner", point: [-1, -2, 1], nearest: [0, 0, 0], weights: [1, 0, 0] },
        { region: "the second corner", point: [3, -1, 0], nearest: [1, 0, 0], weights: [0, 1, 0] },
        { region: "the third corner", point: [-1, 3, -1], nearest: [0, 1, 0], weights: [0, 0, 1] },
        { region: "the first edge", point: [0.25, -3, 1], nearest: [0.25, 0, 0], weights: [0.75, 0.25, 0] },
        { region: "the edge from the first corner to the third", point: [-3, 0.75, 0], nearest: [0, 0.75, 0], weights: [0.25, 0, 0.75] },
        { region: "the edge from the second corner to the third", point: [1, 1, 5], nearest: [0.5, 0.5, 0], weights: [0, 0.5, 0.5] },
    ])("should give the nearest point of $region with its corner weights", ({ point, nearest, weights }) => {
        // Arrange
        const from = point as [number, number, number];

        // Act
        const found = closestOnTriangle(from, a, b, c);

        // Assert
        close(found.point, nearest);
        close(found.weights, weights);
    });

    it("should measure a triangle a ten-thousandth wide as it measures a large one", () => {
        // Arrange
        const scale = 1e-4;

        // Act
        const found = closestOnTriangle([0.25 * scale, 0.25 * scale, 1], [0, 0, 0], [scale, 0, 0], [0, scale, 0]);

        // Assert
        found.point.forEach((value, at) => expect(value).toBeCloseTo([0.25 * scale, 0.25 * scale, 0][at]!, 15));
        close(found.weights, [0.5, 0.25, 0.25]);
    });

    it("should treat a triangle whose corners lie on one line as the segment they span", () => {
        // Arrange
        const middle: [number, number, number] = [1, 0, 0];
        const end: [number, number, number] = [2, 0, 0];

        // Act
        const between = closestOnTriangle([0.5, 1, 0], a, end, middle);
        const beyond = closestOnTriangle([3, 1, 0], a, middle, end);

        // Assert
        close(between.point, [0.5, 0, 0]);
        close(beyond.point, [2, 0, 0]);
        close(beyond.weights, [0, 0, 1]);
    });

    it("should give weights that add up to 1 and rebuild the point from the corners", () => {
        // Arrange
        const corners: [[number, number, number], [number, number, number], [number, number, number]] = [[0.3, -1.2, 0.7], [2.1, 0.4, -0.5], [-0.8, 1.9, 1.3]];
        const probes: [number, number, number][] = [[0, 0, 0], [5, 5, 5], [-3, 1, 2], [0.5, 0.4, 0.5], [1, -4, 0]];

        // Act
        const found = probes.map(probe => closestOnTriangle(probe, ...corners));

        // Assert
        for (const { point, weights } of found) {
            expect(weights[0] + weights[1] + weights[2]).toBeCloseTo(1, 12);
            weights.forEach(weight => expect(weight).toBeGreaterThanOrEqual(0));
            close(point, [0, 1, 2].map(axis => corners[0][axis]! * weights[0] + corners[1][axis]! * weights[1] + corners[2][axis]! * weights[2]));
        }
    });

    it.each<[string, [number, number, number][], [number, number, number]]>([
        ["first two", [[0, 0, 0], [0, 0, 0], [0, 2, 0]], [0, 1, 0]],
        ["last two", [[0, 0, 0], [0, 2, 0], [0, 2, 0]], [0, 1, 0]],
        ["first and last", [[0, 2, 0], [0, 0, 0], [0, 2, 0]], [0, 1, 0]],
        ["three", [[0, 1, 0], [0, 1, 0], [0, 1, 0]], [0, 1, 0]],
    ])("should treat a triangle whose %s corners meet as what is left of it", (_name, corners, nearest) => {
        // Act
        const found = closestOnTriangle([0.5, 1, 0], corners[0]!, corners[1]!, corners[2]!);

        // Assert
        close(found.point, nearest);
        expect(found.weights.every(Number.isFinite)).toBe(true);
        expect(found.weights[0] + found.weights[1] + found.weights[2]).toBeCloseTo(1, 12);
    });

    it("should drop a point onto a sliver a hundred-millionth wide, not onto a far point of its edge", () => {
        // Act
        const found = closestOnTriangle([0.3, 2e-9, 1e-9], [0, 0, 0], [1, 0, 0], [0.5, 1e-8, 0]);

        // Assert
        found.point.forEach((value, at) => expect(value).toBeCloseTo([0.3, 2e-9, 0][at]!, 15));
    });

    it("should find no point of the triangle nearer than the one it gives, for any triangle, slivers included", () => {
        // Arrange
        let seed = 7;
        const random = (): number => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647 - 0.5;
        };
        const triple = (scale: number): [number, number, number] => [random() * scale, random() * scale, random() * scale];
        const cases = Array.from({ length: 300 }, (_unused, index) => {
            const a = triple(2);
            const b = triple(2);
            const thin = index % 3 === 0 ? 10 ** -(3 + (index % 7)) : 1;
            const c: [number, number, number] = [a[0] + (b[0] - a[0]) * 0.4 + random() * thin, a[1] + (b[1] - a[1]) * 0.4 + random() * thin, a[2] + (b[2] - a[2]) * 0.4 + random() * thin];
            return { p: triple(3), a, b, c };
        });

        // Act
        const misses = cases.filter(({ p, a, b, c }) => {
            const found = closestOnTriangle(p, a, b, c);
            const gap = Math.hypot(p[0] - found.point[0], p[1] - found.point[1], p[2] - found.point[2]);
            const steps = 60;
            let nearest = Infinity;
            for (let i = 0; i <= steps; i++) {
                for (let j = 0; i + j <= steps; j++) {
                    const [u, v] = [i / steps, j / steps];
                    const w = 1 - u - v;
                    const q = [a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v];
                    nearest = Math.min(nearest, Math.hypot(p[0] - q[0]!, p[1] - q[1]!, p[2] - q[2]!));
                }
            }
            const onTriangle = found.weights.every(weight => weight >= -1e-9) && Math.abs(found.weights[0] + found.weights[1] + found.weights[2] - 1) < 1e-9;
            return !onTriangle || gap > nearest + 1e-12;
        });

        // Assert
        expect(misses).toHaveLength(0);
    });

    it("should treat corners on one line to within rounding as the segment they span", () => {
        // Arrange
        let seed = 11;
        const random = (): number => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647 - 0.5;
        };
        const cases = Array.from({ length: 400 }, () => {
            const a: [number, number, number] = [random() * 4, random() * 4, random() * 4];
            const b: [number, number, number] = [random() * 4, random() * 4, random() * 4];
            const t = random() + 0.5;
            const c: [number, number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
            return { p: [random() * 6, random() * 6, random() * 6] as [number, number, number], a, b, c };
        });

        // Act
        const misses = cases.filter(({ p, a, b, c }) => {
            const found = closestOnTriangle(p, a, b, c);
            const ends = [a, b, c].sort((first, second) => first[0] - second[0]);
            const from = ends[0]!;
            const to = ends[2]!;
            const run = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
            const share = Math.min(1, Math.max(0, ((p[0] - from[0]) * run[0]! + (p[1] - from[1]) * run[1]! + (p[2] - from[2]) * run[2]!) / (run[0]! ** 2 + run[1]! ** 2 + run[2]! ** 2)));
            const nearest = [from[0] + run[0]! * share, from[1] + run[1]! * share, from[2] + run[2]! * share];
            return Math.hypot(found.point[0] - nearest[0]!, found.point[1] - nearest[1]!, found.point[2] - nearest[2]!) > 1e-9;
        });

        // Assert
        expect(misses).toHaveLength(0);
    });
});
