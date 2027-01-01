import type { Point } from "../shelf/shelf-types";

export type FaceIndex = 0 | 1 | 2 | 3 | 4 | 5;

export type ChartKind = "room" | "upright" | "slab" | "shelf" | "back" | "plinth" | "door" | "thing";

export interface Chart {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Slot {
    name: string;
    kind: ChartKind;
}

export interface LightBox {
    slot: string;
    center: Point;
    size: Point;
    colour: Point;
    ribbed?: boolean;
}

export interface Lamp {
    center: Point;
    length: number;
}

export interface ShelfGrid {
    left: number;
    pitch: number;
    depth: number;
    columns: number;
    height: number;
}

export interface WindowOpening {
    low: number;
    high: number;
    near: number;
    far: number;
}

export interface Mood {
    sky: Point;
    garden: Point;
    sun: Point;
    sunDirection: Point;
    lamp: Point;
}

export type Rect = readonly [x: number, y: number, width: number, height: number];

export type Texels = readonly [alongFirst: number, alongSecond: number];
