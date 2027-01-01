import type { Mesh, PBRMaterial, Scene } from "@babylonjs/core";
import type { LightAtlas } from "../light/light-atlas";
import type { LightBox } from "../light/light-types";
import type { Materials } from "../scene/materials";
import type { Lay, Move } from "../scene/scene-types";
import { Surface, addBlock } from "../scene/surface";
import type { Point } from "../shelf/shelf-types";
import { BOOK } from "./build-things";
import { SPINE_COLUMNS, SPINE_ROWS, prints, spines } from "./drawings";
import { ARTWORKS, COVERS, GLAZES } from "./things-plan";
import type { Book, Pot, Print, ThingGroup, ThingShapes } from "./things-types";

const RADIANS = Math.PI / 180;
const SPINE_END = 1;
const PLAIN_PLACE = 0.2;
const LEAN_OF_PRINT = 0.09;
const MOULDING = 1.1;
const PAPER: Point = [0.78, 0.71, 0.58];

function bookMove({ corner, size, lean, lying, turn }: Book): Move {
    const scale: Point = [size[0] / BOOK[0], size[1] / BOOK[1], size[2] / BOOK[2]];
    const [sin, cos] = [Math.sin(lean * RADIANS), Math.cos(lean * RADIANS)];
    const [sinTurn, cosTurn] = [Math.sin(turn * RADIANS), Math.cos(turn * RADIANS)];
    const lay: Move = ([x, y, z]) => [y * cosTurn + z * sinTurn, -x, z * cosTurn - y * sinTurn];
    const tilt: Move = ([x, y, z]) => [x * cos - y * sin, x * sin + y * cos, z];
    return ([x, y, z]) => {
        const [across, up, deep] = [x * scale[0], y * scale[1], z * scale[2]];
        const [dx, dy, dz] = lying ? lay([across - size[0] / 2, up - size[1] / 2, deep - size[2] / 2]) : tilt([across + size[0] / 2, up, deep]);
        return [corner[0] + dx, corner[1] + dy, corner[2] + dz + (lying ? size[2] / 2 : 0)];
    };
}

function spineOf(cover: number): Lay {
    const [column, row] = [cover % COVERS % SPINE_COLUMNS, Math.floor((cover % COVERS) / SPINE_COLUMNS)];
    return ([x, y, z]) => {
        const [across, up] = z < SPINE_END ? [x / BOOK[0] + 0.5, y / BOOK[1]] : [PLAIN_PLACE, PLAIN_PLACE];
        return [(column + Math.min(Math.max(across, 0.02), 0.98)) / SPINE_COLUMNS, 1 - (row + 1 - Math.min(Math.max(up, 0.005), 0.995)) / SPINE_ROWS];
    };
}

export class ThingMeshes {
    private readonly cloth: PBRMaterial;
    private readonly paper: PBRMaterial;
    private readonly glaze: PBRMaterial;
    private readonly brass: PBRMaterial;
    private readonly art: PBRMaterial;
    private readonly frame: PBRMaterial;
    private readonly scene: Scene;
    private readonly atlas: LightAtlas;
    private readonly shapes: ThingShapes;

    constructor(scene: Scene, atlas: LightAtlas, materials: Materials, shapes: ThingShapes) {
        this.scene = scene;
        this.atlas = atlas;
        this.shapes = shapes;
        this.cloth = materials.make("cloth", { roughness: 0.78, shine: 0.6 });
        this.cloth.albedoTexture = spines(scene);
        this.paper = materials.make("paper", { roughness: 1, shine: 0 });
        this.glaze = materials.make("glaze", { roughness: 0.48 });
        this.brass = materials.make("brass", { roughness: 0.34, metallic: 0.72 });
        this.art = materials.make("art", { roughness: 0.9, shine: 0.3 });
        this.art.albedoTexture = prints(scene);
        this.frame = materials.make("frame", { tint: [0.025, 0.023, 0.021], roughness: 0.4 });
    }

    stand(vase: Pot, box: LightBox): Mesh {
        const surface = new Surface(this.atlas);
        this.addPot(surface, vase, box);
        return surface.meshed("floor vase", this.scene, this.glaze);
    }

    draw(groups: readonly ThingGroup[]): Mesh[] {
        const surface = (): Surface => new Surface(this.atlas);
        const [covers, pages, pots, brass, art, frames] = [surface(), surface(), surface(), surface(), surface(), surface()];
        for (const { slot, low, high, colour, things } of groups) {
            const box: LightBox = {
                slot, colour, size: [high[0] - low[0], high[1] - low[1], high[2] - low[2]],
                center: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2],
            };
            for (const thing of things) {
                if (thing.kind === "book") {
                    this.addBook(covers, pages, thing, box);
                } else if (thing.kind === "pot") {
                    this.addPot(thing.glaze === "brass" ? brass : pots, thing, box);
                } else {
                    addPrint(frames, art, thing, box);
                }
            }
        }
        return ([["covers", covers, this.cloth], ["pages", pages, this.paper], ["pots", pots, this.glaze], ["brass", brass, this.brass], ["art", art, this.art], ["frames", frames, this.frame]] as const)
            .filter(([, each]) => !each.empty)
            .map(([name, each, material]) => each.meshed(name, this.scene, material));
    }

    private addBook(covers: Surface, pages: Surface, book: Book, box: LightBox): void {
        const move = bookMove(book);
        covers.addMesh(this.shapes.cover, { box, lay: spineOf(book.cover), move });
        pages.addMesh(this.shapes.pages, { box, colour: PAPER, move });
    }

    private addPot(pots: Surface, { foot, size, shape, glaze }: Pot, box: LightBox): void {
        pots.addMesh(this.shapes.pots[shape], { box, colour: GLAZES[glaze], move: ([x, y, z]) => [foot[0] + x * size, foot[1] + y * size, foot[2] + z * size] });
    }
}

function addPrint(frames: Surface, art: Surface, { foot, width, height, art: work }: Print, box: LightBox): void {
    const move: Move = ([x, y, z]) => [foot[0] + x, foot[1] + y, foot[2] + z + y * LEAN_OF_PRINT];
    const half = width / 2;
    const bar = (low: Point, high: Point): void => { addBlock(frames, low, high, { box, move }); };
    bar([-half, 0, 0], [half, MOULDING, 2]);
    bar([-half, height - MOULDING, 0], [half, height, 2]);
    bar([-half, MOULDING, 0], [MOULDING - half, height - MOULDING, 2]);
    bar([half - MOULDING, MOULDING, 0], [half, height - MOULDING, 2]);
    const lay: Lay = ([x, y]) => [(work % ARTWORKS + x / (width - 2 * MOULDING) + 0.5) / ARTWORKS, (y - MOULDING) / (height - 2 * MOULDING)];
    art.addQuad([[MOULDING - half, MOULDING, 0.9], [half - MOULDING, MOULDING, 0.9], [half - MOULDING, height - MOULDING, 0.9], [MOULDING - half, height - MOULDING, 0.9]], [0, 0, -1], { box, lay, move });
}
