import { Color3, Constants, RenderTargetTexture, Vector3 } from "@babylonjs/core";
import type { Mesh, PBRMaterial, Scene } from "@babylonjs/core";
import { LightAtlas } from "../light/light-atlas";
import type { Lamp, LightBox, Mood, Slot } from "../light/light-types";
import { RoomLight } from "../light/room-light";
import { shadowScaleOf } from "../light/sun-shadow";
import { BOARD, LEFT, LIMITS, MOST_SHELVES, WOODS, baysOf } from "../shelf/shelf-plan";
import type { Board, BuiltBoard, HourId, Point, ShelfParams } from "../shelf/shelf-types";
import { chanceOf } from "../things/chance";
import { plantBranches } from "../things/greenery";
import { ThingMeshes } from "../things/thing-meshes";
import { GLAZES, GROUPS_PER_BAY, thingsOf } from "../things/things-plan";
import type { Pot, ThingShapes } from "../things/things-types";
import { Framing } from "./framing";
import { Materials } from "./materials";
import { Pace } from "./pace";
import { Reflections } from "./reflections";
import { LAMP_GLOW, MOODS, OPENING, ROOM, Room, SUN_BRIGHTNESS } from "./room";
import type { Covered, Lay, Stage } from "./scene-types";
import { openStage } from "./stage";
import { Surface, addBlock, mainAxis } from "./surface";

export const SHELF_NAME = "shelf";
export const DOORS_NAME = "doors";

const GRAIN_LENGTH = 110;
const GRAIN_WIDTH = 42;
const LAMP_SETBACK = 3.4;
const STEEL: Point = [0.02, 0.02, 0.021];
const VASE: Pot = { kind: "pot", foot: [-148, 0, -46], size: 1, shape: "floor", glaze: "chalk" };
const VASE_BOX: LightBox = { slot: "vase", center: [VASE.foot[0], 22, VASE.foot[2]], size: [22, 44, 22], colour: GLAZES.chalk };
const SECONDS_TO_CHANGE_THE_HOUR = 1.1;
const REFLECTIONS_WHILE_SETTLING = 6;

function everySlot(): Slot[] {
    const { max: columns } = LIMITS.columns;
    const each = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
    return [
        { name: "room", kind: "room" }, { name: "plinth", kind: "plinth" }, { name: "bottom", kind: "slab" }, { name: "top", kind: "slab" }, { name: "vase", kind: "thing" },
        ...each(columns + 1, (index): Slot => ({ name: `upright${index}`, kind: "upright" })),
        ...each(columns, (column): Slot[] => [
            { name: `back${column}`, kind: "back" }, { name: `cabinet${column}`, kind: "shelf" },
            { name: `door${column}.0`, kind: "door" }, { name: `door${column}.1`, kind: "door" },
            ...each(MOST_SHELVES, (index): Slot => ({ name: `shelf${column}.${index}`, kind: "shelf" })),
            ...each((MOST_SHELVES + 2) * GROUPS_PER_BAY, (index): Slot => ({ name: `thing${column}.${index}`, kind: "thing" })),
        ]).flat(),
    ];
}

const linear = (hex: string): Point => Color3.FromHexString(hex).toLinearSpace().asArray() as Point;

function grainOf({ kind, size, slot }: Board): Lay {
    const long = kind === "door" || kind === "upright" || kind === "back" ? 1 : size[0] >= size[2] ? 0 : 2;
    const chance = chanceOf(slot);
    const [along, across] = [chance(0, 7), chance(0, 5)];
    return (point, normal) => {
        const face = mainAxis(normal);
        const [first, second] = face === long ? [(face + 1) % 3, (face + 2) % 3] : [long, 3 - face - long];
        return [(point[first] ?? 0) / GRAIN_LENGTH + along, (point[second] ?? 0) / GRAIN_WIDTH + across + face * 0.37];
    };
}

const grooveShade = ([, , z]: Point): number => 0.4 + 0.6 * z * z;

const mix = (from: Point, to: Point, share: number): Point => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];

function mixed(from: Mood, to: Mood, share: number): Mood {
    return { sky: mix(from.sky, to.sky, share), garden: mix(from.garden, to.garden, share), sun: mix(from.sun, to.sun, share), lamp: mix(from.lamp, to.lamp, share), sunDirection: to.sunDirection };
}

export class Showroom {
    readonly scene: Scene;
    private readonly stage: Stage;
    private readonly atlas = new LightAtlas(everySlot());
    private readonly light: RoomLight;
    private readonly reflections: Reflections;
    private readonly materials: Materials;
    private readonly room: Room;
    private readonly framing: Framing;
    private readonly pace: Pace;
    private readonly wood: PBRMaterial;
    private readonly steel: PBRMaterial;
    private readonly lit: PBRMaterial;
    private standing: Mesh[] = [];
    private meshes: Mesh[] = [];
    private things: ThingMeshes | undefined;
    private mood: Mood = MOODS.day;
    private hourChange: { from: Mood; to: Mood; share: number } | undefined;
    private hour: HourId | undefined;
    private reflected = -1;

    constructor(canvasId: string, covered: () => Covered) {
        this.stage = openStage(canvasId);
        this.scene = this.stage.scene;
        this.light = new RoomLight(this.scene, this.atlas, OPENING, ROOM.center[0] - ROOM.size[0] / 2);
        this.reflections = new Reflections(this.scene, this.atlas, ROOM, OPENING);
        this.materials = new Materials(this.scene, this.light, this.reflections.texture);
        this.room = new Room(this.scene, this.atlas, this.materials);
        this.wood = this.materials.make("wood", { texture: "walnut" });
        this.steel = this.materials.make("plinth", { tint: STEEL, roughness: 0.5 });
        this.lit = this.materials.make("lamp", { tint: [0.8, 0.78, 0.74], roughness: 0.4 });
        this.framing = new Framing(this.stage.camera, ROOM, covered);
        this.pace = new Pace(this.scene.getEngine());
        this.scene.onBeforeRenderObservable.add(() => { this.follow(this.scene.getEngine().getDeltaTime() / 1000); });
    }

    furnish(shapes: ThingShapes): void {
        this.things = new ThingMeshes(this.scene, this.atlas, this.materials, shapes);
        this.standing = [
            this.things.stand(VASE, VASE_BOX),
            ...plantBranches(this.scene, this.atlas, this.materials, shapes, VASE.foot, ROOM),
        ];
    }

    frame(params: ShelfParams): void {
        this.framing.frame(params);
    }

    show(boards: readonly BuiltBoard[], params: ShelfParams): void {
        const { texture, tint, colour, roughness } = WOODS[params.wood];
        this.materials.dress(this.wood, { texture, tint, roughness, relief: 0.3, sunShine: 0.35, matte: true, shine: 0.55, sheenLimit: 5 });
        const timber = linear(colour);
        const boxes = boards.map(({ slot, kind, center, size }): LightBox => ({ slot, center, size, colour: kind === "plinth" ? STEEL : timber, ribbed: kind === "door" }));
        const groups = this.things && params.filling === "styled" ? thingsOf(baysOf(params)) : [];
        const lamps: Lamp[] = [];
        this.meshes.forEach((mesh) => { mesh.dispose(); });
        this.meshes = [...this.drawBoards(boards, boxes), this.drawLamps(boards, boxes, params, lamps), ...(this.things?.draw(groups) ?? [])];
        this.meshes.forEach((mesh) => { mesh.freezeWorldMatrix(); });
        const everything = [ROOM, VASE_BOX, ...boxes, ...groups.map(({ slot, low, high, colour: glaze }): LightBox => ({
            slot, colour: glaze, size: [high[0] - low[0], high[1] - low[1], high[2] - low[2]], center: mix(low, high, 0.5),
        }))];
        this.light.setObjects(everything, lamps);
        this.light.shelf = { left: LEFT + BOARD / 2, pitch: params.columnWidth + BOARD, depth: params.depth, columns: params.columns, height: params.height };
        this.reflections.setObjects(everything);
        const map = this.stage.shadows.getShadowMap();
        if (map) {
            const firstShadows = map.renderList?.length === 0;
            map.renderList = [...this.standing, ...this.meshes];
            if (firstShadows) {
                this.scene.markAllMaterialsAsDirty(Constants.MATERIAL_LightDirtyFlag);
            }
            map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        }
        this.reflected = -1;
        this.turnTo(params.hour);
    }

    private turnTo(hour: HourId): void {
        if (hour === this.hour) {
            return;
        }
        const to = MOODS[hour];
        this.hourChange = this.hour ? { from: this.mood, to, share: 0 } : undefined;
        this.hour = hour;
        if (!this.hourChange) {
            this.setMood(to);
        }
    }

    private setMood(mood: Mood): void {
        this.mood = mood;
        this.light.setMood(mood);
        const { sun } = this.stage;
        sun.direction = new Vector3(...mood.sunDirection);
        sun.diffuse = new Color3(...mood.sun).scale(1 / SUN_BRIGHTNESS);
        sun.intensity = SUN_BRIGHTNESS * Math.PI;
        sun.setEnabled(mood.sun[0] > 0);
        const glow = mood.lamp[0] / MOODS.evening.lamp[0];
        this.lit.emissiveColor = new Color3(...mix([0.3, 0.3, 0.3], LAMP_GLOW, glow));
        this.room.outside.emissiveColor = new Color3(...mood.sky).scale(0.35);
        this.stage.pipeline.imageProcessing.exposure = 1.16 + 0.19 * glow;
        this.reflected = -1;
    }

    private follow(seconds: number): void {
        this.light.sunShadowScale = shadowScaleOf(this.stage.shadows);
        if (this.hourChange) {
            const { from, to, share } = this.hourChange;
            const next = Math.min(share + seconds / SECONDS_TO_CHANGE_THE_HOUR, 1);
            this.hourChange = next < 1 ? { from, to, share: next } : undefined;
            this.setMood(mixed(from, to, next * next * (3 - 2 * next)));
        }
        const step = Math.floor(this.light.progress * REFLECTIONS_WHILE_SETTLING);
        if (step !== this.reflected) {
            this.reflected = step;
            this.reflections.follow(this.light, this.mood);
        }
        if (this.light.progress >= 1) {
            this.pace.follow();
        }
    }

    private drawBoards(boards: readonly BuiltBoard[], boxes: readonly LightBox[]): Mesh[] {
        const [shelf, doors, plinth] = [new Surface(this.atlas), new Surface(this.atlas), new Surface(this.atlas)];
        boards.forEach((board, index) => {
            const box = boxes[index];
            if (!box) {
                return;
            }
            const { kind, slot, center, mesh } = board;
            const surface = kind === "plinth" ? plinth : kind === "door" ? doors : shelf;
            const tone = chanceOf(`${slot}?`)(0.86, 1.1);
            surface.addMesh(mesh, {
                box, lay: grainOf(board), colour: [tone, tone, tone], shade: kind === "door" ? grooveShade : undefined,
                move: ([x, y, z]) => [x + center[0], y + center[1], z + center[2]],
            });
        });
        return [
            shelf.meshed(SHELF_NAME, this.scene, this.wood), plinth.meshed("plinth", this.scene, this.steel),
            ...(doors.empty ? [] : [doors.meshed(DOORS_NAME, this.scene, this.wood)]),
        ];
    }

    private drawLamps(boards: readonly Board[], boxes: readonly LightBox[], { depth, columnWidth, front }: ShelfParams, lamps: Lamp[]): Mesh {
        const strips = new Surface(this.atlas);
        const top = boards.findIndex(({ kind, slot }) => kind === "slab" && slot === "top");
        boards.forEach(({ kind, slot, center }, index) => {
            const above = kind === "back" ? top : kind === "shelf" && (front === "open" || !slot.startsWith("cabinet")) ? index : -1;
            const [board, box] = [boards[above], boxes[above]];
            if (!board || !box) {
                return;
            }
            const [bottom, deep] = [board.center[1] - board.size[1] / 2, LAMP_SETBACK - depth];
            lamps.push({ center: [center[0], bottom - 0.65, deep], length: columnWidth - 4 });
            addBlock(strips, [center[0] - columnWidth / 2 + 1, bottom - 0.45, deep - 0.6], [center[0] + columnWidth / 2 - 1, bottom, deep + 0.6], { box });
        });
        return strips.meshed("lamps", this.scene, this.lit);
    }
}
