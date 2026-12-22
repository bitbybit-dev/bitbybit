import type * as Manifold3D from "manifold-3d";

function farthestCoordinate(solid: Manifold3D.Manifold): number {
    const { min, max } = solid.boundingBox();
    return Math.max(...[...min, ...max].map(Math.abs));
}

export function toleranceOf(solid: Manifold3D.Manifold): number {
    return solid.isEmpty() ? 0 : solid.getPrecision() * farthestCoordinate(solid);
}

export function withTolerance(solid: Manifold3D.Manifold, tolerance: number): Manifold3D.Manifold {
    const simplified = tolerance > toleranceOf(solid) ? solid.simplify(tolerance) : solid.translate([0, 0, 0]);
    if (simplified.isEmpty()) {
        return simplified;
    }
    try {
        return simplified.withPrecision(tolerance / farthestCoordinate(simplified));
    } finally {
        simplified.delete();
    }
}
