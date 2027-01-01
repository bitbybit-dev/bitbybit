import type { KernelMesh, Point } from "../shelf/shelf-types";

export type PotId = "floor" | "bottle" | "moon" | "bowl" | "gourd" | "cup" | "ring";

export type GlazeId = "chalk" | "sand" | "terracotta" | "charcoal" | "sage" | "brass";

export interface Book {
    kind: "book";
    corner: Point;
    size: Point;
    lean: number;
    lying: boolean;
    turn: number;
    cover: number;
}

export interface Pot {
    kind: "pot";
    foot: Point;
    size: number;
    shape: PotId;
    glaze: GlazeId;
}

export interface Print {
    kind: "print";
    foot: Point;
    width: number;
    height: number;
    art: number;
}

export type Thing = Book | Pot | Print;

export interface ThingGroup {
    slot: string;
    low: Point;
    high: Point;
    colour: Point;
    things: Thing[];
}

export interface ThingShapes {
    cover: KernelMesh;
    pages: KernelMesh;
    pots: Record<PotId, KernelMesh>;
    stems: KernelMesh;
    leaf: KernelMesh;
}

export type Chance = (low?: number, high?: number) => number;

export interface Leaf {
    root: Point;
    way: Point;
    aside: Point;
    length: number;
}

export interface Space {
    left: number;
    right: number;
    floor: number;
    room: number;
    front: number;
    back: number;
    chance: Chance;
}

export type Group = Omit<ThingGroup, "slot">;

export type Recipe = (space: Space) => (Group | undefined)[];
