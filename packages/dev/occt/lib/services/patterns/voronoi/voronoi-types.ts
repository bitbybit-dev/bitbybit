import type * as Resolved from "../../../api/resolved-inputs";

export type BeamsDto = Resolved.OCCT.VoronoiBeams2dDto<unknown> | Resolved.OCCT.VoronoiBeams3dDto<unknown>;

export interface SeedsGiven {
    readonly seeds: unknown;
    readonly weights: unknown;
}

export interface SeedNumbers {
    readonly seeds: number[];
    readonly weights: number[];
}

export interface SeedsRecord {
    readonly seeds: number[];
}
