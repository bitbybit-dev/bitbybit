import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";
import { distance3, length3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { pointBoxSquared } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-proximity";
import { massesAndCentres } from "../base/kernel-arrays";
import type { MeasuredElement, NearestCandidates } from "./nearest-types";
import { CONFUSION, levelsOf } from "./tie-order";

const TIE_SHARE = 1e-9;
const TIE_LOOKAHEAD = 8;
const BOX_VALUES = 6;

function leastDistance(occ: BitbybitOcctModule, element: TopoDS_Shape, point: Base.Point3): number {
    const box = occ.BoundingBoxOf(element);
    return box.length < BOX_VALUES ? 0 : Math.sqrt(pointBoxSquared(point, box, 0));
}

/**
 * The `count` candidates whose centres of mass lie nearest `point`, nearest first: elements as near
 * as each other, to OCCT's confusion tolerance or a billionth of the size of the coordinates
 * measured, keep the order they were chosen among. An element's centre lies inside its box, so only
 * the elements whose boxes come as near as the last of the nearest have their centres measured,
 * which on a face of many spline pieces takes far longer than its box. One whose centre is not a
 * number is left out.
 */
export function nearestOf({ occ, elements, candidates, measure }: NearestCandidates, point: Base.Point3, count: number): number[] {
    const near = candidates.map((index, position) => ({ index, position, least: leastDistance(occ, elements[index]!, point) })).sort((a, b) => a.least - b.least);
    const measured: MeasuredElement[] = [];
    let furthest = 0;
    let read = 0;
    let next = Math.min(near.length, count + TIE_LOOKAHEAD);
    for (;;) {
        const batch = near.slice(read, next);
        massesAndCentres(measure(batch.map(({ index }) => elements[index]!))).forEach(({ centre }, at) => {
            const distance = distance3(centre, point);
            if (Number.isFinite(distance)) {
                measured.push({ index: batch[at]!.index, position: batch[at]!.position, distance });
                furthest = Math.max(furthest, length3(centre));
            }
        });
        read = next;
        measured.sort((a, b) => a.distance - b.distance);
        const tolerance = Math.max(CONFUSION, TIE_SHARE * (furthest + (measured.at(-1)?.distance ?? 0)));
        const reach = (measured[count - 1]?.distance ?? Infinity) + 2 * tolerance;
        while (next < near.length && near[next]!.least <= reach) {
            next++;
        }
        if (next === read) {
            return levelsOf(measured, ({ distance }) => distance, tolerance).flatMap(level => level.sort((a, b) => a.position - b.position)).slice(0, count).map(({ index }) => index);
        }
    }
}
