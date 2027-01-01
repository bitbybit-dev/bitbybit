/** One edge of a mesh: its index in the shape and the points that trace it. */
export interface LookMeshEdge {
    edgeIndex: number;
    vertexCoord: readonly (readonly number[] | undefined)[];
}

/** A part of a build, told apart by its id. */
export interface IdentifiedPart {
    id: string;
}

/** A component of a build: its path, the part it places, if any, and the column-major matrix that places it. */
export interface PlacingComponent {
    path: string;
    part?: string | undefined;
    world: readonly number[];
}

/** The handle of a part's shape, as much of it as a drawer reads. */
export interface DesignShapeHandle {
    hash?: unknown;
}
