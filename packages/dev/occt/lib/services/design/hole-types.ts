import type * as Models from "../../api/models";

export type HoleHead = Models.OCCT.DesignHoleFastener["head"];

export interface HoleCounterbore {
    readonly diameter: number;
    readonly depth: number;
}

export interface HoleCountersink {
    readonly diameter: number;
    readonly angle: number;
}

export interface HoleSize {
    readonly diameter: number;
    readonly counterbore: HoleCounterbore | undefined;
    readonly countersink: HoleCountersink | undefined;
    readonly tapped: boolean;
}
