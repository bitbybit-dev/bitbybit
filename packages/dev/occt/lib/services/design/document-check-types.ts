import type { DtoRegistry } from "@bitbybit-dev/base";

export interface Known {
    features: Map<string, string>;
    sketches: Map<string, Set<string>>;
    bodies: Set<string>;
    sheetBodies: Set<string>;
    parameters: Set<string>;
    functions: Map<string, number | undefined>;
    materials: Set<string>;
    gauges: Set<string>;
    assets: Set<string>;
    pinnedAssets: Set<string>;
    holePositions: Map<string, Set<string>>;
    flangeOutlines: Map<string, string>;
    faceSketches: Set<string>;
    registry: DtoRegistry;
    operations: ReadonlySet<string>;
    lengthUnit: string;
}

export type Check = (value: unknown, path: string, known: Known) => void;
