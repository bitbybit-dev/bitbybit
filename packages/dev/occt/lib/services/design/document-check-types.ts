import type { DtoRegistry } from "@bitbybit-dev/base";

/** What the check of an expression knows: the names it may read and the functions it may call. A sketch still being drawn may hold outlines with nothing in them yet. */
export interface KnownNames {
    parameters: ReadonlySet<string>;
    functions: ReadonlyMap<string, number | undefined>;
    isBeingDrawn?: boolean;
}

/** What a sketch command holds beside its type and id: what it needs and what it may also take. One that is alone is a loop by itself. */
export interface PenCommandKeys {
    needs: readonly string[];
    takes?: readonly string[];
    isAlone?: boolean;
}

export interface Known extends KnownNames {
    features: Map<string, string>;
    changes: Map<string, KnownChange>;
    sketches: Map<string, Set<string>>;
    sketchPoints: Map<string, Set<string>>;
    bodies: Set<string>;
    sheetBodies: Set<string>;
    parameters: Set<string>;
    functions: Map<string, number | undefined>;
    materials: Set<string>;
    gauges: Set<string>;
    assets: Set<string>;
    pinnedAssets: Set<string>;
    mediaTypes: Map<string, string>;
    holePositions: Map<string, Set<string>>;
    flangeOutlines: Map<string, string>;
    faceSketches: Set<string>;
    subdCages: Map<string, KnownCage>;
    thickenedFaces: number;
    registry: DtoRegistry;
    operations: ReadonlySet<string>;
    lengthUnit: string;
}

export interface KnownChange {
    body: string;
    originals: number;
    refusal?: string;
    movedBy?: string;
}

/** By role, the face and corner quad ids a reference to a subd feature's faces may take as `from`, and whether its faces split into corner quads. */
export interface SubdCageNames {
    froms: ReadonlyMap<string, ReadonlySet<string>>;
    quads: boolean;
}

/** What the check knows of the cage a feature makes: the names of its faces, whether it is closed, whether the feature is a construction, the feature whose own cage it derives from, and its ids, faces, creases, corners and tags with every point at one place, for the features that take it as their source. */
export interface KnownCage extends SubdCageNames {
    closed: boolean;
    construction: boolean;
    edited: string;
    structure: Readonly<Record<string, unknown>>;
    faceIds: readonly string[];
}

export type Check = (value: unknown, path: string, known: Known) => void;
