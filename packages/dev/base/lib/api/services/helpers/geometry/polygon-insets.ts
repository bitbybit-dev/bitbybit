import type * as Inputs from "../../../inputs";
import { add2, dot2, leftOf2, scale2, subtract2, unit2Of } from "./vectors";
import type { InsetSide } from "../helper-types";

type Point2 = Inputs.Base.Point2;
type Loop = readonly Point2[];

const TOUCH_SLACK = 1e-9;
const FOLDED_BACK = 1e-12;

const tangentsOf = (loop: Loop): Point2[] => loop.map((point, at) => unit2Of(subtract2(loop[(at + 1) % loop.length]!, point)) ?? [0, 0]);

export const miters2 = (loop: Loop): Point2[] => {
    const tangents = tangentsOf(loop);
    return tangents.map((after, at) => {
        const before = tangents[(at + loop.length - 1) % loop.length]!;
        const opening = 1 + dot2(before, after);
        return scale2(add2(leftOf2(before), leftOf2(after)), 1 / (opening > FOLDED_BACK ? opening : 2));
    });
};

const sidesOf = (loop: Loop): InsetSide[] => {
    const tangents = tangentsOf(loop);
    const miters = miters2(loop);
    return loop.map((start, at) => {
        const next = (at + 1) % loop.length;
        return { start, end: loop[next]!, tangent: tangents[at]!, startMiter: miters[at]!, endMiter: miters[next]! };
    });
};

const meetingOf = (point: Point2, miter: Point2, side: InsetSide): number => {
    const inward = leftOf2(side.tangent);
    const height = dot2(inward, subtract2(point, side.start));
    const closing = 1 - dot2(inward, miter);
    if (!(height > 0 && closing > 0)) {
        return Infinity;
    }
    const inset = height / closing;
    const start = add2(side.start, scale2(side.startMiter, inset));
    const along = dot2(side.tangent, subtract2(add2(point, scale2(miter, inset)), start));
    const length = dot2(side.tangent, subtract2(add2(side.end, scale2(side.endMiter, inset)), start));
    const slack = TOUCH_SLACK * (inset + Math.abs(length));
    return along >= -slack && along <= length + slack ? inset : Infinity;
};

export const insetReach2 = (loops: readonly Loop[]): number => {
    const sides = loops.map(sidesOf);
    let reach = Infinity;
    sides.forEach((corners, loop) => corners.forEach(({ start, startMiter }, corner) => {
        sides.forEach((others, other) => others.forEach((side, at) => {
            const isBeside = other === loop && (at === corner || (at + 1) % others.length === corner);
            if (!isBeside) {
                reach = Math.min(reach, meetingOf(start, startMiter, side));
            }
        }));
    }));
    return reach;
};
