import { expect } from "vitest";
import type * as Inputs from "../../../../inputs";
import { subdBox, subdFromRings, subdTorus } from "../create";
import type { SubdCage, SubdCrease } from "../subd-types";

type Point3 = Inputs.Base.Point3;

export const SEED = 20261216;
export const RUNS = 60;

export const heightAt = (i: number, j: number): number => Math.sin(0.7 * i) * Math.cos(0.45 * j) + 0.05 * i * j;

export const gridCage = (spans: number): SubdCage => {
    const points: Point3[] = [];
    for (let i = 0; i <= spans; i++) {
        for (let j = 0; j <= spans; j++) {
            points.push([i, j, heightAt(i, j)]);
        }
    }
    const faces: number[][] = [];
    for (let i = 0; i < spans; i++) {
        for (let j = 0; j < spans; j++) {
            const corner = i * (spans + 1) + j;
            faces.push([corner, corner + spans + 1, corner + spans + 2, corner + 1]);
        }
    }
    return { points, faces };
};

export const unitCube = (): SubdCage => subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 });

export const edgesOf = (cage: SubdCage): [number, number][] => {
    const seen = new Set<string>();
    return cage.faces.flatMap((face) => face.map((a, at): [number, number] => [a, face[(at + 1) % face.length]!])).filter(([a, b]) => {
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        const fresh = !seen.has(key);
        seen.add(key);
        return fresh;
    });
};

export const creasedEverywhere = (cage: SubdCage, sharpness: number): SubdCrease[] => {
    const ids = cage.pointIds!;
    return edgesOf(cage).map(([a, b]) => ({ a: ids[a]!, b: ids[b]!, sharpness }));
};

const ringAt = (radius: number, height: number, around: number): Point3[] => Array.from({ length: around }, (_, k) => [radius * Math.cos((2 * Math.PI * k) / around), height, radius * Math.sin((2 * Math.PI * k) / around)]);

const BOTTLE_RINGS: readonly (readonly [number, number])[] = [[30, 0], [34, 25], [34, 85], [28, 115], [13, 135], [11, 160], [12, 170]];
const BOTTLE_AROUND = 8;

const ringCreases = (cage: SubdCage, ring: number, sharpness: number): SubdCrease[] => Array.from({ length: BOTTLE_AROUND }, (_, k) => ({
    a: cage.pointIds![ring * BOTTLE_AROUND + k]!,
    b: cage.pointIds![ring * BOTTLE_AROUND + ((k + 1) % BOTTLE_AROUND)]!,
    sharpness,
}));

export const bottleCage = (): SubdCage => {
    const cage = subdFromRings(BOTTLE_RINGS.map(([radius, height]) => ringAt(radius, height, BOTTLE_AROUND)), true, false);
    return { ...cage, creases: [...ringCreases(cage, 0, 2), ...ringCreases(cage, BOTTLE_RINGS.length - 1, 1)] };
};

export const boxOf486 = (): SubdCage => subdBox([0, 0, 0], { width: 60, height: 60, length: 60 }, { widthSpans: 9, heightSpans: 9, lengthSpans: 9 });

export const sampleTorus = (): SubdCage => subdTorus([0, 0, 0], 40, 9, 12, 6);

export const pointOf = (values: ArrayLike<number>, at: number): number[] => [values[at * 3]!, values[at * 3 + 1]!, values[at * 3 + 2]!];

export const expectNear = (actual: readonly number[], expected: readonly number[], tolerance: number): void => {
    expect(actual.length).toBe(expected.length);
    const worst = Math.max(0, ...actual.map((value, at) => Math.abs(value - expected[at]!)));
    expect(worst).toBeLessThanOrEqual(tolerance);
};

export const directedEdgesRepeat = (faces: readonly (readonly number[])[]): boolean => {
    const seen = new Set<string>();
    return faces.some((face) => face.some((a, at) => {
        const key = `${a},${face[(at + 1) % face.length]!}`;
        const repeated = seen.has(key);
        seen.add(key);
        return repeated;
    }));
};

export const trianglesOf = (indices: readonly number[]): number[][] => Array.from({ length: indices.length / 3 }, (_, at) => indices.slice(at * 3, at * 3 + 3));

export const seamedTube = (around: number, rows: number): SubdCage => {
    const points: Point3[] = [];
    const coordinates: [number, number][] = [];
    for (let row = 0; row <= rows; row++) {
        for (let at = 0; at < around; at++) {
            const angle = (2 * Math.PI * at) / around;
            points.push([Math.cos(angle), Math.sin(angle), row]);
        }
        for (let column = 0; column <= around; column++) {
            coordinates.push([column / around, row / rows]);
        }
    }
    const faces: number[][] = [];
    const uvFaces: number[][] = [];
    for (let row = 0; row < rows; row++) {
        for (let at = 0; at < around; at++) {
            const next = (at + 1) % around;
            faces.push([row * around + at, row * around + next, (row + 1) * around + next, (row + 1) * around + at]);
            const column = row * (around + 1) + at;
            uvFaces.push([column, column + 1, column + around + 2, column + around + 1]);
        }
    }
    return { points, faces, uvs: { coordinates, faces: uvFaces } };
};

export const withHeightUvs = (cage: SubdCage): SubdCage => ({ ...cage, uvs: { coordinates: cage.points.map(([x, , z]) => [x, z]) } });
