import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, Vector3 } from "@babylonjs/core";
import type { Scene } from "@babylonjs/core";
import type { LightAtlas } from "../light/light-atlas";
import type { LightBox, Mood, WindowOpening } from "../light/light-types";
import { barsOf } from "../light/sun-window";
import type { Point } from "../shelf/shelf-types";
import type { Materials } from "./materials";
import type { Lay } from "./scene-types";
import { Surface, addBlock } from "./surface";

export const ROOM: LightBox = { slot: "room", center: [30, 142, -310], size: [640, 284, 620], colour: [0.72, 0.7, 0.66] };
export const OPENING: WindowOpening = { low: 18, high: 258, near: -350, far: -95 };

const LOW: Point = [-290, 0, -620];
const HIGH: Point = [350, 284, 0];
const SKIRTING = 8;
const WALL_DEPTH = 22;
export const LAMP_GLOW: Point = [9, 6.4, 3.8];
const FLOOR_TILE = 130;
const PLASTER_TILE = 240;
export const SUN_BRIGHTNESS = 6;
const UP: Point = [0, 1, 0];

export const MOODS: Record<"day" | "evening", Mood> = {
    day: { sky: [11.6, 12.3, 13.4], garden: [3.1, 3.3, 2.8], sun: [4.5, 4.0, 3.35], sunDirection: normalised([0.8, -0.3, 0.55]), lamp: [0, 0, 0] },
    evening: { sky: [0.62, 1.0, 2.0], garden: [0.16, 0.22, 0.4], sun: [0, 0, 0], sunDirection: normalised([0.8, -0.3, 0.55]), lamp: [44, 29, 16] },
};

function normalised([x, y, z]: Point): Point {
    const length = Math.hypot(x, y, z);
    return [x / length, y / length, z / length];
}

const flat = (tile: number, first: 0 | 1 | 2, second: 0 | 1 | 2): Lay => (point) => [point[first] / tile, point[second] / tile];

export class Room {
    readonly outside: StandardMaterial;

    constructor(scene: Scene, atlas: LightAtlas, materials: Materials) {
        const plaster = materials.make("plaster", { texture: "plaster", tint: [0.95, 0.94, 0.92], roughness: 0.95, relief: 0.35, matte: true, shine: 0 });
        const oak = materials.make("floor", { texture: "parquet", tint: [1.05, 1.15, 1.25], roughness: 1.25, relief: 0.6, shine: 0.7 });
        const painted = materials.make("painted", { tint: [0.78, 0.76, 0.72], roughness: 0.55 });
        const steel = materials.make("window frame", { tint: [0.03, 0.03, 0.032], roughness: 0.45 });

        const walls = new Surface(atlas);
        const wall = (points: readonly [Point, Point, Point, Point], normal: Point, first: 0 | 1 | 2, second: 0 | 1 | 2): void => {
            walls.addQuad(points, normal, { box: ROOM, lay: flat(PLASTER_TILE, first, second) });
        };
        wall([[LOW[0], 0, 0], [HIGH[0], 0, 0], [HIGH[0], HIGH[1], 0], [LOW[0], HIGH[1], 0]], [0, 0, -1], 0, 1);
        wall([[HIGH[0], 0, 0], [HIGH[0], 0, LOW[2]], [HIGH[0], HIGH[1], LOW[2]], [HIGH[0], HIGH[1], 0]], [-1, 0, 0], 2, 1);
        addBlock(walls, [LOW[0] - WALL_DEPTH, HIGH[1], LOW[2]], [HIGH[0], HIGH[1] + WALL_DEPTH, WALL_DEPTH], { box: ROOM, lay: flat(PLASTER_TILE, 0, 2) });
        const beside = (low: number, high: number, near: number, far: number): void => {
            addBlock(walls, [LOW[0] - WALL_DEPTH, low, near], [LOW[0], high, far], { box: ROOM, lay: flat(PLASTER_TILE, 2, 1) });
        };
        beside(0, HIGH[1], OPENING.far, 0);
        beside(0, HIGH[1], LOW[2], OPENING.near);
        beside(0, OPENING.low, OPENING.near, OPENING.far);
        beside(OPENING.high, HIGH[1], OPENING.near, OPENING.far);

        const floor = new Surface(atlas);
        floor.addQuad([[LOW[0], 0, LOW[2]], [HIGH[0], 0, LOW[2]], [HIGH[0], 0, 0], [LOW[0], 0, 0]], UP, { box: ROOM, lay: flat(FLOOR_TILE, 0, 2) });
        floor.meshed("floor", scene, oak);

        const trim = new Surface(atlas);
        addBlock(trim, [LOW[0], 0, -1.6], [HIGH[0], SKIRTING, 0], { box: ROOM });
        addBlock(trim, [LOW[0], 0, OPENING.far], [LOW[0] + 1.6, SKIRTING, 0], { box: ROOM });
        addBlock(trim, [HIGH[0] - 1.6, 0, LOW[2]], [HIGH[0], SKIRTING, 0], { box: ROOM });
        addBlock(trim, [LOW[0] - WALL_DEPTH, OPENING.low - 3, OPENING.near - 2], [LOW[0] + 3, OPENING.low, OPENING.far + 2], { box: ROOM });
        addBlock(trim, [LOW[0] - WALL_DEPTH, OPENING.low, OPENING.far], [LOW[0] - 0.1, OPENING.high, OPENING.far + 1], { box: ROOM });
        addBlock(trim, [LOW[0] - WALL_DEPTH, OPENING.high, OPENING.near], [LOW[0] - 0.1, OPENING.high + 1, OPENING.far], { box: ROOM });
        trim.meshed("trim", scene, painted);

        const frame = new Surface(atlas);
        const bar = (low: number, high: number, near: number, far: number): void => {
            addBlock(frame, [LOW[0] - WALL_DEPTH * 0.7, low, near], [LOW[0] - WALL_DEPTH * 0.4, high, far], { box: ROOM });
        };
        for (const { low, high, near, far } of barsOf(OPENING)) {
            bar(low, high, near, far);
        }

        walls.meshed("walls", scene, plaster);
        frame.meshed("window", scene, steel);
        this.outside = view(scene);
    }
}

function view(scene: Scene): StandardMaterial {
    const size = 512;
    const canvas = new DynamicTexture("view", size, scene, true);
    const pen = canvas.getContext() as CanvasRenderingContext2D;
    const air = pen.createLinearGradient(0, 0, 0, size);
    air.addColorStop(0, "#c9dcf2");
    air.addColorStop(0.55, "#f3f1e6");
    air.addColorStop(0.62, "#a9b58c");
    air.addColorStop(1, "#6f7f55");
    pen.fillStyle = air;
    pen.fillRect(0, 0, size, size);
    for (let leaf = 0; leaf < 260; leaf++) {
        const [x, y] = [(leaf * 97) % size, size * (0.42 + 0.5 * ((leaf * 53) % 100) / 100)];
        const radius = 20 + (leaf % 6) * 7;
        const green = `${78 + (leaf % 7) * 6}, 32%, ${34 + (leaf % 5) * 9}%`;
        const soft = pen.createRadialGradient(x, y, 0, x, y, radius);
        soft.addColorStop(0.2, `hsla(${green}, 0.5)`);
        soft.addColorStop(1, `hsla(${green}, 0)`);
        pen.fillStyle = soft;
        pen.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    }
    canvas.update();
    const material = new StandardMaterial("outside", scene);
    material.disableLighting = true;
    material.emissiveTexture = canvas;
    material.emissiveColor = new Color3(1, 1, 1);
    const plane = MeshBuilder.CreatePlane("outside", { width: 1600, height: 900 }, scene);
    plane.position = new Vector3(LOW[0] - 420, 200, -220);
    plane.rotation.y = -Math.PI / 2;
    plane.material = material;
    return material;
}
