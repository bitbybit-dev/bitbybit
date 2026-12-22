import { cross3, dot3, length3 } from "../geometry/vectors";
import { uvDirections } from "./mesh-tangents";

const CORNERS = 3;

/**
 * How much of a mesh its texture coordinates cover, triangle by triangle: the shortest and the
 * longest length on the triangle that one unit of texture covers, over every direction. Both are 1
 * where the coordinates lay the triangle at its own size; a triangle whose corners lie on one line
 * in the texture gives 0 and 0.
 * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
 * @param uvs - Flat array of texture coordinates, two per point
 * @param indices - Triangle indices
 * @returns Two numbers per triangle, the shortest length and then the longest
 */
export function triangleUvStretch(positions: ArrayLike<number>, uvs: ArrayLike<number>, indices: ArrayLike<number>): number[] {
    const stretch: number[] = [];
    for (let at = 0; at + CORNERS - 1 < indices.length; at += CORNERS) {
        const directions = uvDirections(positions, uvs, [indices[at]!, indices[at + 1]!, indices[at + 2]!]);
        if (directions === undefined) {
            stretch.push(0, 0);
            continue;
        }
        const [alongU, alongV] = directions;
        const [uu, uv, vv] = [dot3(alongU, alongU), dot3(alongU, alongV), dot3(alongV, alongV)];
        const longest = Math.sqrt((uu + vv) / 2 + Math.hypot((uu - vv) / 2, uv));
        stretch.push(longest > 0 ? length3(cross3(alongU, alongV)) / longest : 0, longest);
    }
    return stretch;
}
