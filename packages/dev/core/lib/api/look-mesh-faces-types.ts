/** One face of a mesh: its index in the shape, its vertices, normals and triangles, and the texture coordinates and surface analysis values it may carry. */
export interface LookMeshFace {
    faceIndex: number;
    vertexCoord: ArrayLike<number>;
    normalCoord: ArrayLike<number>;
    triIndexes: ArrayLike<number>;
    uvs?: ArrayLike<number> | undefined;
    analysisValues?: ArrayLike<number> | undefined;
}
