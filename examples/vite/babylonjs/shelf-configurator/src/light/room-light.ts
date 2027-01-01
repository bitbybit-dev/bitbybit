import { Constants, EffectRenderer, EffectWrapper, RawTexture, RenderTargetTexture, Texture } from "@babylonjs/core";
import type { AbstractEngine, Scene } from "@babylonjs/core";
import { FACES, LightAtlas } from "./light-atlas";
import { LIGHT_SHADER, MOST_LAMPS } from "./light-shader";
import type { Point } from "../shelf/shelf-types";
import { sunWindow, sunWindowFrame } from "./sun-window";
import type { Lamp, LightBox, Mood, ShelfGrid, WindowOpening } from "./light-types";

const ROWS = 10;
const PASSES_PER_FRAME = 4;
const PASSES_PER_SLOW_FRAME = 2;
const SLOW_FRAME = 24;
const MOST_PASSES = 240;
const KEPT_AFTER_A_CHANGE = 10;
const NOTHING_FORGOTTEN = 1e4;

const UNIFORMS = ["boxCount", "frame", "keep", "opening", "sky", "garden", "sun", "toSun", "lampColour", "lampCount", "lamps", "sunFrame"];

export class RoomLight {
    sunShadowScale: Point = [1, 1, 1];
    shelf: ShelfGrid = { left: 0, pitch: 1, depth: 1, columns: 0, height: 0 };
    readonly sunWindow: Texture;
    readonly sunWindowFrame: ReturnType<typeof sunWindowFrame>;
    readonly wall: number;
    private readonly engine: AbstractEngine;
    private readonly renderer: EffectRenderer;
    private readonly pass: EffectWrapper;
    private readonly targets: readonly [RenderTargetTexture, RenderTargetTexture];
    private readonly texels: RawTexture;
    private readonly boxes: RawTexture;
    private readonly boxData: Float32Array;
    private readonly lampData = new Float32Array(MOST_LAMPS * 4);
    private boxCount = 0;
    private lampCount = 0;
    private mood: Mood | undefined;
    private frame = 0;
    private passes = 0;
    private keep = 0;

    private readonly atlas: LightAtlas;
    private readonly opening: WindowOpening;

    constructor(scene: Scene, atlas: LightAtlas, opening: WindowOpening, wall: number) {
        this.wall = wall;
        this.sunWindow = sunWindow(scene, opening);
        this.sunWindowFrame = sunWindowFrame(opening);
        this.atlas = atlas;
        this.opening = opening;
        const engine = scene.getEngine();
        this.engine = engine;
        const { width, height, slots } = atlas;
        const target = (name: string): RenderTargetTexture => {
            const made = new RenderTargetTexture(name, { width, height }, scene, false, true, Constants.TEXTURETYPE_HALF_FLOAT, false, Texture.BILINEAR_SAMPLINGMODE, false, false);
            made.wrapU = made.wrapV = Texture.CLAMP_ADDRESSMODE;
            return made;
        };
        this.targets = [target("room light"), target("room light before")];
        const data = (values: Float32Array, across: number, down: number): RawTexture => (
            RawTexture.CreateRGBATexture(values, across, down, scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT)
        );
        this.texels = data(atlas.texels(), width, height);
        this.boxData = new Float32Array(slots.length * ROWS * 4);
        this.boxes = data(this.boxData, slots.length, ROWS);
        this.renderer = new EffectRenderer(engine);
        this.pass = new EffectWrapper({ engine, name: "roomLight", fragmentShader: LIGHT_SHADER, uniformNames: UNIFORMS, samplerNames: ["texels", "boxes", "before", "sunWindow"], useShaderStore: false });
        scene.onBeforeRenderObservable.add(() => { this.follow(); });
    }

    get texture(): RenderTargetTexture {
        return this.targets[0];
    }

    get toSun(): Point {
        const [x, y, z] = this.mood?.sunDirection ?? [1, 0, 0];
        return [-x, -y, -z];
    }

    get progress(): number {
        return this.passes / MOST_PASSES;
    }

    setObjects(boxes: readonly LightBox[], lamps: readonly Lamp[]): void {
        const { slots } = this.atlas;
        const put = (row: number, column: number, values: readonly number[]): void => { this.boxData.set(values, (row * slots.length + column) * 4); };
        const places = new Map(slots.map(({ name }, index) => [name, index]));
        slots.forEach((_, index) => { put(9, index, [-1, 0, 0, 0]); });
        boxes.forEach(({ slot, center, size, colour, ribbed = false }, index) => {
            put(0, index, center);
            put(1, index, size.map((length) => length / 2));
            put(2, index, [...colour, ribbed ? 1 : 0]);
            for (const face of FACES) {
                put(3 + face, index, this.atlas.rectOf(slot, face) ?? [0, 0, 0, 0]);
            }
            put(9, places.get(slot) ?? 0, [index, 0, 0, 0]);
        });
        this.boxes.update(this.boxData);
        this.boxCount = boxes.length;
        this.lampCount = Math.min(lamps.length, MOST_LAMPS);
        lamps.slice(0, MOST_LAMPS).forEach(({ center, length }, index) => { this.lampData.set([...center, length / 2], index * 4); });
        this.restart();
    }

    setMood(mood: Mood): void {
        this.mood = mood;
        this.restart();
    }

    private restart(): void {
        this.passes = 0;
        this.keep = KEPT_AFTER_A_CHANGE;
    }

    private follow(): void {
        if (!this.mood || this.boxCount === 0 || this.passes >= MOST_PASSES || !this.pass.effect.isReady()) {
            return;
        }
        const [front, back] = this.targets;
        const passes = this.engine.getDeltaTime() > SLOW_FRAME ? PASSES_PER_SLOW_FRAME : PASSES_PER_FRAME;
        for (let index = 0; index < passes; index += 2) {
            this.draw(front, back, this.mood);
            this.draw(back, front, this.mood);
        }
    }

    private draw(from: RenderTargetTexture, to: RenderTargetTexture, { sky, garden, sun, lamp }: Mood): void {
        const target = to.renderTarget;
        if (!target) {
            return;
        }
        const { near, far, low, high } = this.opening;
        const apply = this.pass.onApplyObservable.add(() => {
            const { effect } = this.pass;
            effect.setTexture("texels", this.texels);
            effect.setTexture("boxes", this.boxes);
            effect.setTexture("before", from);
            effect.setTexture("sunWindow", this.sunWindow);
            effect.setFloat4("sunFrame", ...this.sunWindowFrame);
            effect.setFloat("boxCount", this.boxCount);
            effect.setFloat("frame", this.frame);
            effect.setFloat("keep", this.keep);
            effect.setFloat4("opening", low, high, near, far);
            effect.setFloat3("sky", ...sky);
            effect.setFloat3("garden", ...garden);
            effect.setFloat3("sun", ...sun);
            effect.setFloat3("toSun", ...this.toSun);
            effect.setFloat3("lampColour", ...lamp);
            effect.setFloat("lampCount", this.lampCount);
            effect.setFloatArray4("lamps", this.lampData);
        });
        this.renderer.render(this.pass, target);
        this.pass.onApplyObservable.remove(apply);
        this.keep = NOTHING_FORGOTTEN;
        this.frame += 1;
        this.passes += 1;
    }
}
