import type * as Manifold3D from "manifold-3d";

export function asNewOriginal(solid: Manifold3D.Manifold): Manifold3D.Manifold {
    try {
        return solid.asOriginal();
    } finally {
        solid.delete();
    }
}
