import { DynamicTexture, Texture } from "@babylonjs/core";
import type { Scene } from "@babylonjs/core";
import { chanceOf } from "../things/chance";
import type { Chance } from "../things/things-types";
import type { WindowOpening } from "./light-types";

const PIXELS = 1024;
const MARGIN = 60;
const BAR = 5;
const POSTS = 3;
const MIDDLE_RAIL = 190;
const TWIGS = 13;
const LEAVES = 15;

export function barsOf({ low, high, near, far }: WindowOpening): WindowOpening[] {
    const posts = Array.from({ length: POSTS + 1 }, (_, index) => near + index * (far - near) / POSTS);
    const rails = [low + BAR / 2, MIDDLE_RAIL, high - BAR / 2];
    return [
        ...posts.map((at) => ({ low, high, near: at - BAR / 2, far: at + BAR / 2 })),
        ...rails.map((at) => ({ low: at - BAR / 2, high: at + BAR / 2, near, far })),
    ];
}

export function sunWindowFrame({ low, high, near, far }: WindowOpening): [near: number, low: number, across: number, up: number] {
    return [near - MARGIN, low - MARGIN, far - near + 2 * MARGIN, high - low + 2 * MARGIN];
}

export function sunWindow(scene: Scene, opening: WindowOpening): Texture {
    const texture = new DynamicTexture("sun through the window", PIXELS, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    const pen = texture.getContext() as CanvasRenderingContext2D;
    const [left, bottom, across, up] = sunWindowFrame(opening);
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, PIXELS, PIXELS);
    pen.setTransform(PIXELS / across, 0, 0, -PIXELS / up, -left * PIXELS / across, (bottom + up) * PIXELS / up);
    pen.fillStyle = "#fff";
    pen.fillRect(opening.near, opening.low, opening.far - opening.near, opening.high - opening.low);
    pen.fillStyle = "#000";
    for (const { low, high, near, far } of barsOf(opening)) {
        pen.fillRect(near, low, far - near, high - low);
    }
    const chance = chanceOf("tree outside");
    for (let twig = 0; twig < TWIGS; twig++) {
        drawTwig(pen, opening, chance);
    }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    texture.update();
    return texture;
}

function drawTwig(pen: CanvasRenderingContext2D, { low, high, near, far }: WindowOpening, chance: Chance): void {
    const start = [chance(near - 20, far + 20), chance(low + (high - low) * 0.35, high + 30)] as const;
    const heading = chance(-0.9, 0.5) * Math.PI;
    for (let leaf = 0; leaf < LEAVES; leaf++) {
        const way = heading + (leaf % 2 ? 0.8 : -0.8) + chance(-0.3, 0.3);
        const length = chance(9, 16);
        pen.fillStyle = `rgba(0,0,0,${chance(0.6, 0.95)})`;
        pen.beginPath();
        pen.ellipse(start[0] + Math.cos(heading) * leaf * 5 + Math.cos(way) * length / 2, start[1] + Math.sin(heading) * leaf * 5 + Math.sin(way) * length / 2, length / 2, length * chance(0.16, 0.26), way, 0, 2 * Math.PI);
        pen.fill();
    }
}

export const SUN_WINDOW = `
float sunThroughWindow(vec3 at, sampler2D sunWindow, vec3 toSun, float wall, vec4 frame) {
    float reach = (wall - at.x) / toSun.x;
    vec3 there = at + toSun * reach;
    vec2 place = (there.zy - frame.xy) / frame.zw;
    vec2 blur = (reach + 90.0) * 0.022 / frame.zw;
    float level = log2(max(blur.y * ${PIXELS.toFixed(1)} * 0.7, 1.0));
    float open = 0.0;
    for (int index = 0; index < 8; index++) {
        float angle = (float(index) + 0.5) * 0.78539816;
        open += textureLod(sunWindow, place + blur * (index % 2 == 0 ? 0.9 : 0.45) * vec2(cos(angle), sin(angle)), level).r;
    }
    return open / 8.0;
}
`;
