import type { Base } from "@bitbybit-dev/base";
import { clamped, niceStep, roundedToStep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, cross2, cross3, dot2, dot3, length2, length3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { isSameWay } from "./arrow-stand";
import type { ArrowHand, ArrowPull, ArrowReach, ArrowScales, ArrowSeeming, ArrowStand } from "./arrow-types";
import { ARROW } from "./arrow.constants";
import { onGrid } from "./scene-numbers";
import type { NumberScale } from "./scene-numbers-types";
import type { SceneView } from "./scene-view";
import type { ScreenPoint } from "./scene-view-types";

const NOTHING: Base.Vector3 = [0, 0, 0];

const eachNumber = (numbers: Base.Vector3, scales: ArrowScales, change: (number: number, scale: NumberScale) => number): Base.Vector3 =>
    numbers.map((number, axis) => change(number, scales[axis]!)) as Base.Vector3;

const isWhole = (numbers: Base.Vector3): boolean => numbers.filter((number) => Math.abs(number) > ARROW.flat).length <= 1;

export const onArrowGrids = (numbers: Base.Vector3, scales: ArrowScales): Base.Vector3 => eachNumber(numbers, scales, onGrid);

export function reachAlong(direction: Base.Vector3, scales: readonly Pick<NumberScale, "min" | "max">[]): ArrowReach {
    const reaches = direction.flatMap((share, axis) => {
        const { min, max } = scales[axis]!;
        return Math.abs(share) < ARROW.flat ? [] : [[min / share, max / share]];
    });
    return { back: Math.max(...reaches.map((ends) => Math.min(...ends))), most: Math.min(...reaches.map((ends) => Math.max(...ends))) };
}

export function ofLength(direction: Base.Vector3, length: number, scales: ArrowScales): Base.Vector3 {
    const { back, most } = reachAlong(direction, scales);
    const numbers = scale3(direction, clamped(length, back, most));
    return isWhole(direction) ? onArrowGrids(numbers, scales) : eachNumber(numbers, scales, (number, { min, max, step }) => clamped(roundedToStep(number, step / ARROW.fineParts, 0), min, max));
}

function strideAt(view: SceneView, stand: ArrowStand, { unitsPerNumber, scales: [{ step }] }: ArrowHand): number {
    const pixel = view.unitsPerPixel(stand.from) / unitsPerNumber;
    return Math.max(step, niceStep(pixel, "nearest"));
}

const awayFrom = (start: ScreenPoint, { x, y }: Pick<ScreenPoint, "x" | "y">): Base.Vector2 => [x - start.x, start.y - y];

function seenWay(view: SceneView, stand: ArrowStand, way: Base.Vector3): Base.Vector2 | undefined {
    return Math.abs(dot3(way, view.towardsEye(stand.from))) < ARROW.pointingAtEye ? view.wayOf(stand.from, way) : undefined;
}

function isBeside(view: SceneView, stand: ArrowStand, way: Base.Vector3, away: Base.Vector2): boolean {
    const seen = seenWay(view, stand, way);
    return seen !== undefined && Math.abs(cross2(away, seen)) < ARROW.pull;
}

function wayNear(view: SceneView, stand: ArrowStand, away: Base.Vector2, seeming: ArrowSeeming): Base.Vector3 | undefined {
    let nearest: number = ARROW.pull;
    let found: Base.Vector3 | undefined;
    for (const way of stand.ways) {
        const seen = seenWay(view, stand, way);
        const aside = seen && dot2(away, seen) > 0 ? Math.abs(cross2(away, seen)) : Infinity;
        if (aside < nearest && !seeming.ways.some((each) => isSameWay(each, way))) {
            nearest = aside;
            found = way;
        }
    }
    return found;
}

export function seemingOf(view: SceneView, stand: ArrowStand, numbers: Base.Vector3, unitsPerNumber: number): ArrowSeeming {
    const vector = scale3(stand.vectorOf(numbers), unitsPerNumber);
    const away = awayFrom(view.project(stand.from), view.project(add3(stand.from, vector)));
    const pixels = scale3(vector, 1 / view.unitsPerPixel(stand.from));
    return {
        nothing: length2(away) < ARROW.nothing && length3(pixels) >= ARROW.nothing,
        ways: stand.ways.filter((way) => isBeside(view, stand, way, away) && length3(cross3(pixels, way)) >= ARROW.pull),
    };
}

export function pulledArrow(view: SceneView, stand: ArrowStand, hand: ArrowHand): ArrowPull {
    const { x, y, free, unitsPerNumber, scales } = hand;
    const away = awayFrom(view.project(stand.from), { x, y });
    const isAtStart = length2(away) < ARROW.nothing;
    const seeming = { nothing: hand.seeming.nothing && isAtStart, ways: hand.seeming.ways.filter((way) => isBeside(view, stand, way, away)) };
    if (isAtStart && !seeming.nothing) {
        return { numbers: onArrowGrids(NOTHING, scales), way: undefined, seeming };
    }
    const stride = strideAt(view, stand, hand);
    const way = wayNear(view, stand, away, seeming);
    const units = way && view.alongLine(x, y, stand.from, way);
    if (!way || units === undefined || units <= 0) {
        return { numbers: onArrowGrids(eachNumber(free, scales, (number) => roundedToStep(number, stride, 0)), scales), way: undefined, seeming };
    }
    return { numbers: ofLength(stand.numbersOf(way), Math.max(stride, roundedToStep(units / unitsPerNumber, stride, 0)), scales), way, seeming };
}

export const lengthOf = (stand: ArrowStand, numbers: Base.Vector3): number => length3(stand.vectorOf(numbers));
