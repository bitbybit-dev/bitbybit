import type * as pc from "playcanvas";

export interface SharedTwin {
    readonly asset: pc.Asset;
    readonly loaded: Promise<pc.Texture>;
    users: number;
}
