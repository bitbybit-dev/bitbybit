import type { Base } from "@bitbybit-dev/base";
import type { SceneCardsLayout } from "./scene-kinds-types";
import type { SceneTheme } from "./scene-style-types";
import type { SceneValueOption } from "./scene-values-types";

export interface CardTableAsk {
    readonly layout?: SceneCardsLayout | undefined;
    readonly count: number;
    readonly size: Base.Vector2;
    readonly theme: SceneTheme;
    readonly lift?: number | undefined;
}

export interface CardTable {
    readonly layout: SceneCardsLayout;
    readonly count: number;
    readonly width: number;
    readonly height: number;
    readonly small: boolean;
    readonly card: Base.Vector2;
    readonly gap: number;
    readonly first: number;
    readonly last: number;
    readonly fanning: number;
    readonly lift: number;
}

export interface CardHome {
    readonly x: number;
    readonly y: number;
    readonly turn: number;
    readonly yaw: number;
    readonly size: number;
    readonly alpha: number;
    readonly order: number;
}

export interface CardFace {
    readonly option: SceneValueOption;
    readonly picture: CanvasImageSource | undefined;
    readonly pictureSize: Base.Vector2;
    readonly chosen: boolean;
    readonly locked: boolean;
    readonly hot: boolean;
    readonly small: boolean;
    readonly size: Base.Vector2;
    readonly theme: SceneTheme;
}

export interface CardPlace {
    readonly x: number;
    readonly y: number;
    readonly size: number;
    readonly turn: number;
    readonly spin: number;
    readonly alpha: number;
    readonly order: number;
}

export interface CardHold {
    readonly index: number;
    readonly from: Base.Vector2;
    readonly aside: Base.Vector2;
    readonly scrolled: number;
    mode: "press" | "throw" | "scroll";
    flick: number;
    lastX: number;
}

export interface CardFlight {
    readonly index: number;
    readonly value: SceneValueOption["value"];
    readonly from: Base.Vector2;
    share: number;
}

export type TiePath = readonly [start: Base.Point3, knee: Base.Point3, end: Base.Point3];
