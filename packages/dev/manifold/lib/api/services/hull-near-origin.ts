import type * as Manifold3D from "manifold-3d";
import type { Base } from "@bitbybit-dev/base";
import { scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { keepingTolerance } from "./solid-tolerance";

type HullSource = Base.Point3 | Manifold3D.Manifold;

function exactOffset(least: number, most: number): number {
    if (least > 0 && most <= 2 * least) {
        return least;
    }
    return most < 0 && least >= 2 * most ? most : 0;
}

function offsetOf(corners: readonly Base.Point3[]): Base.Vector3 {
    const alongAxis = (axis: 0 | 1 | 2): number => {
        let least = Infinity;
        let most = -Infinity;
        for (const corner of corners) {
            least = Math.min(least, corner[axis]);
            most = Math.max(most, corner[axis]);
        }
        return exactOffset(least, most);
    };
    return [alongAxis(0), alongAxis(1), alongAxis(2)];
}

export function hullNearOrigin(wasm: Manifold3D.ManifoldToplevel, sources: readonly HullSource[]): Manifold3D.Manifold {
    const isSolid = (source: HullSource): source is Manifold3D.Manifold => source instanceof wasm.Manifold;
    const offset = offsetOf(sources.flatMap((source): Base.Point3[] => {
        if (!isSolid(source)) {
            return [source];
        }
        const { min, max } = source.boundingBox();
        return source.isEmpty() ? [] : [min, max];
    }));
    if (offset.every((along) => along === 0)) {
        return wasm.Manifold.hull(sources);
    }
    const copies: Manifold3D.Manifold[] = [];
    let hull: Manifold3D.Manifold | undefined;
    try {
        hull = wasm.Manifold.hull(sources.map((source): HullSource => {
            if (!isSolid(source)) {
                return subtract3(source, offset);
            }
            const copy = source.translate(scale3(offset, -1));
            copies.push(copy);
            return copy;
        }));
        return keepingTolerance(hull, hull.translate(offset));
    } finally {
        copies.forEach((copy) => copy.delete());
        hull?.delete();
    }
}
