/** How many vertices and how many indices one piece of a mesh holds. */
export interface MeshCounts {
    vertexCount: number;
    indexCount: number;
}

/** Where one piece sits in a mesh that holds several: a start and a count of its vertices and of its indices. */
export interface MeshSpan extends MeshCounts {
    vertexStart: number;
    indexStart: number;
}
