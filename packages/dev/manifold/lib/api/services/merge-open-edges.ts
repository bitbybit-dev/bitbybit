import type * as Manifold3D from "manifold-3d";

export function mergeOpenEdges(mesh: Manifold3D.Mesh): boolean {
    const merged = mesh.merge();
    const joinedMore = merged.mergeFromVert.length > mesh.mergeFromVert.length;
    mesh.mergeFromVert = merged.mergeFromVert;
    mesh.mergeToVert = merged.mergeToVert;
    return joinedMore;
}
