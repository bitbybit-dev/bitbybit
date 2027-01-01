import type * as Inputs from "../../../inputs";
import type { RoundEdge } from "./sketch-types";
import { wrapped } from "../geometry/scalars";
import { EXACT, FULL, TOUCHING } from "./sketch.constants";

type Place = Inputs.Base.Point2;

const outsideGap = (between: number, first: RoundEdge, second: RoundEdge): number => between - first.size - second.size;

const insideGap = (between: number, first: RoundEdge, second: RoundEdge): number => Math.abs(first.size - second.size) - between;

export const isToFarSide = (first: RoundEdge, second: RoundEdge): boolean => first.share < 0 || second.share < 0;

export const isInside = (between: number, first: RoundEdge, second: RoundEdge): boolean => (isToFarSide(first, second)
    ? insideGap(between, first, second) >= -TOUCHING * Math.max(first.size, second.size)
    : insideGap(between, first, second) > outsideGap(between, first, second));

export const innerFirst = <Edge extends RoundEdge>(first: Edge, second: Edge): readonly [Edge, Edge] => (first.size <= second.size * (1 + TOUCHING) ? [first, second] : [second, first]);

export const edgeGap = (between: number, first: RoundEdge, second: RoundEdge): number => {
    if (!isToFarSide(first, second)) {
        return Math.max(outsideGap(between, first, second), insideGap(between, first, second));
    }
    if (!isInside(between, first, second)) {
        return between - first.share * first.size - second.share * second.size;
    }
    const [inner, outer] = innerFirst(first, second);
    return outer.size - outer.share * (between + inner.share * inner.size);
};

export const angleFrom = (center: Place, at: Place): number => Math.atan2(at[1] - center[1], at[0] - center[0]);

export const sweepBetween = (center: Place, start: Place, end: Place, clockwise: boolean): number => {
    const turn = wrapped((angleFrom(center, end) - angleFrom(center, start)) * (clockwise ? -1 : 1), 0, FULL);
    return turn < EXACT ? FULL : turn;
};
