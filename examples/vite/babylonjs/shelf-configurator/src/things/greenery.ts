import type { Mesh, Scene } from "@babylonjs/core";
import type { LightAtlas } from "../light/light-atlas";
import type { LightBox } from "../light/light-types";
import type { Materials } from "../scene/materials";
import { Surface } from "../scene/surface";
import type { Point } from "../shelf/shelf-types";
import { chanceOf } from "./chance";
import type { Chance, Leaf, ThingShapes } from "./things-types";

export const BRANCHES: readonly (readonly Point[])[] = [
    [[1, 12, 0], [0, 50, 0], [-5, 88, -4], [3, 128, -9]],
    [[-2, 12, 1], [-3, 50, 0], [-17, 80, 3], [-38, 106, -4]],
    [[2, 12, -1], [3, 50, 1], [14, 78, -4], [27, 112, -12]],
    [[0, 12, 2], [1, 50, 2], [-2, 74, -12], [-14, 102, -26]],
];

const TWIG_LEAVES = 27;
const GREENS: readonly Point[] = [[0.075, 0.1, 0.045], [0.105, 0.13, 0.065], [0.055, 0.078, 0.04], [0.13, 0.15, 0.085]];
const BARK: Point = [0.11, 0.07, 0.04];

const unit = ([x, y, z]: Point): Point => {
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
};

const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const along = (points: readonly Point[], share: number): Point => {
    const place = share * (points.length - 1);
    const index = Math.min(Math.floor(place), points.length - 2);
    const [from, to] = [points[index] ?? [0, 0, 0], points[index + 1] ?? [0, 0, 0]];
    return [0, 1, 2].map((axis) => (from[axis] ?? 0) + ((to[axis] ?? 0) - (from[axis] ?? 0)) * (place - index)) as Point;
};

function addLeaf(surface: Surface, mesh: ThingShapes["leaf"], { root, way, aside, length }: Leaf, box: LightBox, colour: Point): void {
    const face = cross(way, aside);
    const move = ([x, y, z]: Point): Point => [0, 1, 2].map((axis) => (
        (root[axis] ?? 0) + length * (x * (aside[axis] ?? 0) + y * (way[axis] ?? 0)) + z * (face[axis] ?? 0)
    )) as Point;
    surface.addMesh(mesh, { box, colour, move });
}

function leafAt(root: Point, outwards: Point, length: number, chance: Chance): Leaf {
    const way = unit([outwards[0] + chance(-0.5, 0.5), outwards[1] + chance(-0.2, 0.7), outwards[2] + chance(-0.5, 0.5)]);
    return { root, way, aside: unit(cross(way, unit([chance(-0.5, 0.5), chance(-0.4, 0.4), -1]))), length };
}

export function plantBranches(scene: Scene, atlas: LightAtlas, materials: Materials, { stems, leaf }: ThingShapes, foot: Point, room: LightBox): Mesh[] {
    const wood = new Surface(atlas);
    wood.addMesh(stems, { box: room, colour: BARK, move: (point) => [point[0] + foot[0], point[1] + foot[1], point[2] + foot[2]] });
    const leaves = new Surface(atlas);
    const chance = chanceOf("branches");
    for (const branch of BRANCHES) {
        for (let index = 0; index < TWIG_LEAVES; index++) {
            const share = 0.42 + 0.58 * (index / (TWIG_LEAVES - 1));
            const at = along(branch, share);
            const turn = index * 2.4;
            const root: Point = [at[0] + foot[0], at[1] + foot[1], at[2] + foot[2]];
            addLeaf(leaves, leaf, leafAt(root, [Math.cos(turn), 0.55, Math.sin(turn)], chance(7, 11) * (1.15 - 0.4 * share), chance), room, GREENS[Math.floor(chance(0, GREENS.length))] ?? BARK);
        }
    }
    const green = materials.make("leaves", { roughness: 0.75, shine: 0.25 });
    green.backFaceCulling = false;
    green.twoSidedLighting = true;
    return [wood.meshed("stems", scene, materials.make("bark", { roughness: 0.9, shine: 0.3 })), leaves.meshed("leaves", scene, green)];
}
