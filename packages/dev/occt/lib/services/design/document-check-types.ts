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
    subdCages: Map<string, SubdCageNames>;
    registry: DtoRegistry;
    operations: ReadonlySet<string>;
    lengthUnit: string;
}

/** By role, the face and corner quad ids a reference to a subd feature's faces may take as `from`, and whether its faces split into corner quads. */
export interface SubdCageNames {
    froms: ReadonlyMap<string, ReadonlySet<string>>;
    quads: boolean;
}

export type Check = (value: unknown, path: string, known: Known) => void;
