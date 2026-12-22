import type * as Manifold3D from "manifold-3d";
import { length3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { BUILT_PRECISION, FINEST_PRECISION } from "./solid-tolerance.constants";

function farthestCoordinate(solid: Manifold3D.Manifold): number {
    const { min, max } = solid.boundingBox();
    return Math.max(...[...min, ...max].map(Math.abs));
}

function longestSide(solid: Manifold3D.Manifold): number {
    const { min, max } = solid.boundingBox();
    return Math.max(...subtract3(max, min));
}

function atTolerance(solid: Manifold3D.Manifold, tolerance: number): Manifold3D.Manifold {
    if (solid.isEmpty()) {
        return solid;
    }
    try {
        return solid.withPrecision(Math.max(FINEST_PRECISION, tolerance / farthestCoordinate(solid)));
    } finally {
        solid.delete();
    }
}

export function toleranceOf(solid: Manifold3D.Manifold): number {
    return solid.isEmpty() ? 0 : solid.getPrecision() * farthestCoordinate(solid);
}

export function withTolerance(solid: Manifold3D.Manifold, tolerance: number): Manifold3D.Manifold {
    return atTolerance(tolerance > toleranceOf(solid) ? solid.simplify(tolerance) : solid.translate([0, 0, 0]), tolerance);
}

export function keepingTolerance(source: Manifold3D.Manifold, moved: Manifold3D.Manifold, stretch = 1): Manifold3D.Manifold {
    return atTolerance(moved, toleranceOf(source) * stretch);
}

export function stretchOf(matrix: ArrayLike<number>): number {
    return Math.max(
        length3([matrix[0]!, matrix[1]!, matrix[2]!]),
        length3([matrix[4]!, matrix[5]!, matrix[6]!]),
        length3([matrix[8]!, matrix[9]!, matrix[10]!]),
    );
}

export function noCoarserThan(solid: Manifold3D.Manifold, tolerance: number): Manifold3D.Manifold {
    return toleranceOf(solid) <= tolerance ? solid : atTolerance(solid, tolerance);
}

export function withToleranceForItsSize(solid: Manifold3D.Manifold): Manifold3D.Manifold {
    return noCoarserThan(solid, BUILT_PRECISION * longestSide(solid));
}

export function copiesNoCoarserThan(solids: readonly Manifold3D.Manifold[], tolerance: number): Manifold3D.Manifold[] {
    return solids.map((solid) => noCoarserThan(solid.translate([0, 0, 0]), tolerance));
}
