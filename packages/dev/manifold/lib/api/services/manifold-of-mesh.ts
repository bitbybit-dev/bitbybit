import type * as Manifold3D from "manifold-3d";

export function manifoldOfMesh(wasm: Manifold3D.ManifoldToplevel, mesh: Manifold3D.Mesh): Manifold3D.Manifold {
    const solid = new wasm.Manifold(mesh);
    try {
        return solid.removeDegenerates();
    } finally {
        solid.delete();
    }
}
