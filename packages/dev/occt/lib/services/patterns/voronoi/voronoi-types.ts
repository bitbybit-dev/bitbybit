import type { BitbybitOcctModule } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";

export type VoronoiMade = ReturnType<BitbybitOcctModule["VoronoiCells2d"]>;

export interface SeedsGiven {
    readonly seeds: unknown;
    readonly weights: unknown;
}

export interface SeedNumbers {
    readonly seeds: number[];
    readonly weights: number[];
}

export interface ShapeAndReport<S, R> {
    shape: S;
    report: R;
}

export interface AffectorEntry {
    readonly falloff: string;
    readonly radius: number;
    readonly strength: number;
    readonly mode?: string;
}

export interface SeedsRecord {
    readonly seeds: number[];
}
