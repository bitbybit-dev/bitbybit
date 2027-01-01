import type { BitByBitBase, Inputs } from "@bitbybit-dev/babylonjs";

export type Occt = BitByBitBase["occt"];

export type ShelfShape = Awaited<ReturnType<Occt["shapes"]["compound"]["makeCompound"]>>;

export type KernelMesh = Inputs.OCCT.DecomposedMeshDto;

export type ShelfValues = ReturnType<BitByBitBase["sceneControls"]["createValues"]>;

export type ShelfValueInfos = Inputs.BabylonSceneValuesOptions["values"];

export type WoodId = "oak" | "walnut" | "smoked" | "black";

export type FrontId = "fluted" | "plain" | "open";

export type HourId = "day" | "evening";

export type FillingId = "styled" | "empty";

export type SizeKey = "columnWidth" | "height" | "depth" | "columns";

export type Point = [x: number, y: number, z: number];

export interface ShelfParams extends Record<SizeKey, number> {
    shelves: number[][];
    wood: WoodId;
    front: FrontId;
    hour: HourId;
    filling: FillingId;
}

export type BoardKind = "upright" | "slab" | "shelf" | "back" | "plinth" | "door";

export interface Board {
    name: string;
    kind: BoardKind;
    slot: string;
    size: Point;
    center: Point;
}

export interface Bay {
    column: number;
    index: number;
    size: Point;
    center: Point;
}

export interface CutListRow {
    name: string;
    size: Point;
    count: number;
}

export interface Wood {
    label: string;
    texture: string;
    tint: Point;
    colour: string;
    roughness: number;
    pricePerSquareMetre: number;
}

export interface Front {
    label: string;
    note: string;
    pricePerDoor: number;
}

export interface SizeLimit {
    label: string;
    min: number;
    max: number;
    step: number;
    unit?: string;
}

export interface BuiltBoard extends Board {
    mesh: KernelMesh;
}
