import type { Base } from "@bitbybit-dev/base";

export interface ScenePointer {
    readonly x: number;
    readonly y: number;
    readonly inside: boolean;
    readonly coarse: boolean;
}

export interface SceneInputTarget {
    readonly takesEscape: boolean;
    readonly takesNumbers: boolean;
    arrived(): void;
    pressed(x: number, y: number): boolean;
    dragged(x: number, y: number): void;
    released(): void;
    cancelled(): void;
    tapped(x: number, y: number): void;
    strayed(): void;
    turning(): void;
    typed(key: string): boolean;
    escaped(): boolean;
    stirred(): void;
}

export interface PressedPointer {
    readonly id: number;
    readonly at: Base.Vector2;
    readonly time: number;
    moved: boolean;
}
