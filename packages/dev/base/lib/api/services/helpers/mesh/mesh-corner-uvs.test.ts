import { describe, expect, it } from "vitest";
import type { UvFace } from "../helper-types";
import { WORLD_AXES } from "../geometry/frame-axes";
import { cornerUvs, planarUvs, rightHandedTwin, twinCornersBack } from "./mesh-uvs";

const RING = 8;
const STEP = Math.PI / 4;

const tidy = (values: ArrayLike<number>): number[] => Array.from(values, value => Math.round(value * 1e9) / 1e9 + 0);

const weldedCube = (): UvFace => ({
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1],
    indices: [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5],
});

const closedBand = (): UvFace => {
    const positions: number[] = [];
    for (const z of [0, 1]) {
        for (let step = 0; step < RING; step++) {
            const angle = (step + 0.5) * STEP;
            positions.push(Math.cos(angle), Math.sin(angle), z);
        }
    }
    const indices: number[] = [];
    for (let step = 0; step < RING; step++) {
        const next = (step + 1) % RING;
        indices.push(step, next, RING + next, step, RING + next, RING + step);
    }
    return { positions, indices };
};

const octahedron = (indices: number[]): UvFace => ({ positions: [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1], indices });

const cornerPair = (corners: ArrayLike<number>, corner: number): number[] => tidy([corners[corner * 2]!, corners[corner * 2 + 1]!]);

describe("mesh: cornerUvs", () => {
    it("should give each corner of a welded cube the box coordinates of its own face, so a shared point takes one pair per face", () => {
        // Arrange
        const cube = weldedCube();

        // Act
        const corners = cornerUvs(cube, "box", WORLD_AXES);

        // Assert
        const cornersOfPoint5 = Array.from(cube.indices).flatMap((point, corner) => point === 5 ? [cornerPair(corners, corner)] : []);
        expect(cornersOfPoint5).toStrictEqual([[1, 0], [1, -1], [1, -1], [0, -1]]);
    });

    it("should lay auto, triplanar and unwrap as box", () => {
        // Arrange
        const cube = weldedCube();

        // Act
        const [box, auto, triplanar, unwrap] = (["box", "auto", "triplanar", "unwrap"] as const).map(mapping => cornerUvs(cube, mapping, WORLD_AXES));

        // Assert
        expect(auto).toStrictEqual(box);
        expect(triplanar).toStrictEqual(box);
        expect(unwrap).toStrictEqual(box);
    });

    it("should cut a closed band behind the X axis, taking the corners below it a turn on, so no triangle spans more than its own arc", () => {
        // Arrange
        const band = closedBand();

        // Act
        const corners = cornerUvs(band, "cylindrical", WORLD_AXES);

        // Assert
        const spans = Array.from({ length: band.indices.length / 3 }, (_, triangle) => {
            const us = [0, 1, 2].map(corner => corners[(triangle * 3 + corner) * 2]!);
            return Math.max(...us) - Math.min(...us);
        });
        expect(spans.every(span => Math.abs(span - STEP) < 1e-12)).toBe(true);
        expect(tidy([0, 1, 2].map(corner => corners[(3 * 6 + corner) * 2]!))).toStrictEqual(tidy([3.5 * STEP, 4.5 * STEP, 4.5 * STEP]));
        expect(tidy([0, 1, 2].map(corner => corners[(3 * 6 + corner) * 2 + 1]!))).toStrictEqual([0, 0, -1]);
    });

    it("should give a pole corner the mean turn of its triangle's other corners, a crossing triangle's taken after the cut", () => {
        // Arrange
        const front = octahedron([4, 0, 2]);
        const back = octahedron([4, 1, 3]);

        // Act
        const [frontCorners, backCorners] = [front, back].map(face => cornerUvs(face, "spherical", WORLD_AXES));

        // Assert
        expect(tidy(frontCorners!)).toStrictEqual(tidy([Math.PI / 4, -Math.PI / 2, 0, 0, Math.PI / 2, 0]));
        expect(tidy(backCorners!)).toStrictEqual(tidy([5 * Math.PI / 4, -Math.PI / 2, Math.PI, 0, 3 * Math.PI / 2, 0]));
    });

    it("should give each corner its point's planar coordinates, and its point's own coordinates for uv", () => {
        // Arrange
        const face: UvFace = { positions: [0, 0, 0, 2, 0, 0, 2, 3, 0, 0, 3, 0], indices: [0, 1, 2, 0, 2, 3], uvs: [5, 6, 7, 8, 9, 10, 11, 12] };

        // Act
        const [planar, own] = (["planar", "uv"] as const).map(mapping => cornerUvs(face, mapping, WORLD_AXES));

        // Assert
        const points = planarUvs(face, WORLD_AXES);
        expect(Array.from(planar!)).toStrictEqual([0, 1, 2, 0, 2, 3].flatMap(point => [points[point * 2]!, points[point * 2 + 1]!]));
        expect(Array.from(own!)).toStrictEqual([5, 6, 7, 8, 9, 10, 5, 6, 9, 10, 11, 12]);
    });

    it("should put corners laid on a twin back in the model's order, swapping each triangle's second and third", () => {
        // Act
        const back = twinCornersBack([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

        // Assert
        expect(Array.from(back)).toStrictEqual([0, 1, 4, 5, 2, 3, 6, 7, 10, 11, 8, 9]);
    });

    it("should lay a left-handed mesh's corners on its twin and give them in the mesh's own order", () => {
        // Arrange
        const cube = weldedCube();

        // Act
        const laid = cornerUvs(cube, "box", WORLD_AXES, true);

        // Assert
        expect(laid).toStrictEqual(twinCornersBack(cornerUvs(rightHandedTwin(cube), "box", WORLD_AXES)));
        expect(laid).not.toStrictEqual(cornerUvs(cube, "box", WORLD_AXES));
    });

    it("should leave the face it reads as it was", () => {
        // Arrange
        const band = closedBand();
        const before = structuredClone(band);

        // Act
        cornerUvs(band, "cylindrical", WORLD_AXES);

        // Assert
        expect(band).toStrictEqual(before);
    });
});
