import type * as Models from "../../../api/models";

type Value = Models.OCCT.DesignNumber;
type Cage = Models.OCCT.DesignSubdCage;
type Triple = [number, number, number];

const CUBE_SIGNS: Triple[] = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];

const CUBE_QUADS = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];

export const CUBE_FACES = { bottom: "f0", top: "f1", front: "f2", right: "f3", back: "f4", left: "f5" } as const;

export const CUBE_DIRECTIONS: Record<keyof typeof CUBE_FACES, Triple> = { bottom: [0, 0, -1], top: [0, 0, 1], front: [0, -1, 0], right: [1, 0, 0], back: [0, 1, 0], left: [-1, 0, 0] };

export const CUBE_TOP_EDGES: [string, string][] = [["p4", "p5"], ["p5", "p6"], ["p6", "p7"], ["p7", "p4"]];

const along = (centre: number, half: Value, sign: number): Value => {
    if (typeof half === "number") {
        return centre + sign * half;
    }
    const signed = sign < 0 ? `-(${half})` : half;
    return centre === 0 ? signed : `${centre} + ${signed}`;
};

export const cubeCage = (half: Value, centre: Triple = [0, 0, 0], fields: Partial<Cage> = {}): Cage => ({
    points: CUBE_SIGNS.map(signs => signs.map((sign, axis) => along(centre[axis]!, half, sign)) as Models.OCCT.DesignPoint),
    faces: CUBE_QUADS.map(face => [...face]),
    ...fields,
});

export const prismCage = (side: number, height: number): Cage => ({
    points: [[0, 0, 0], [side, 0, 0], [0, side, 0], [0, 0, height], [side, 0, height], [0, side, height]],
    faces: [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]],
});

export const flatCage = (side: number): Cage => ({
    points: [0, 1, 2].flatMap(row => [0, 1, 2].map((column): Models.OCCT.DesignPoint => [column * side, row * side, 0])),
    faces: [0, 1, 3, 4].map(corner => [corner, corner + 1, corner + 4, corner + 3]),
});

export const openBoxCage = (half: Value, fields: Partial<Cage> = {}): Cage => {
    const cube = cubeCage(half);
    return { ...cube, faces: cube.faces.filter((_, index) => index !== 1), faceIds: Object.values(CUBE_FACES).filter(id => id !== CUBE_FACES.top), ...fields };
};
