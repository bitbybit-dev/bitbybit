import type { Base } from "@bitbybit-dev/base";
import type { NumberScale } from "./scene-numbers-types";

export interface DividerScale extends NumberScale {
    readonly gap: number;
    readonly least: number;
    readonly most: number;
    readonly stride: number;
}

export interface DividerFront {
    readonly normal: Base.Vector3;
    readonly facing: Base.Vector3 | undefined;
    pointAt(across: number, along: number): Base.Point3;
    sharesAt(point: Base.Point3): Base.Vector2;
}

export interface DividerAim {
    readonly cut: number | undefined;
    readonly bay: number | undefined;
    readonly across: number;
    readonly along: number;
}

export interface DividerFrame {
    readonly front: DividerFront;
    readonly shares: readonly number[];
    readonly open: number;
    readonly grab: number;
    readonly visible: number;
    readonly hot: number | undefined;
    readonly leaving: number | undefined;
    readonly openBays: readonly number[];
    readonly aim: Base.Vector2 | undefined;
    readonly flash: Base.Vector2;
}
