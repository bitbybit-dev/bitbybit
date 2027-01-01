import type * as Inputs from "../../../inputs";
import type { LongWay, SideGroup, StraightSide } from "../helper-types";
import { perimeter2 } from "./polygons";
import { add2, cross2, dot2, leftOf2, length2, subtract2, unit2Of } from "./vectors";

type Point2 = Inputs.Base.Point2;

const QUARTER = Math.PI / 2;
const TIE = 1e-9;
const SMALLER_SHARE = 1 - TIE;
const SAME_TURN = 1e-4;
const SAME_PLACE_SHARE = 1e-6;
const MIRRORED_SHARE = 0.9999;
const LEAST_GROUP_SHARE = 0.1;
const LEAST_SIDE_SHARE = 0.05;

const lowerHalf = (sorted: readonly Point2[]): Point2[] => {
    const kept: Point2[] = [];
    for (const point of sorted) {
        while (kept.length > 1 && cross2(subtract2(kept[kept.length - 1]!, kept[kept.length - 2]!), subtract2(point, kept[kept.length - 2]!)) <= 0) {
            kept.pop();
        }
        kept.push(point);
    }
    return kept.slice(0, -1);
};

export const convexHull2 = (points: readonly Point2[]): Point2[] => {
    const sorted = [...points].sort(([x1, y1], [x2, y2]) => x1 - x2 || y1 - y2).filter(([x, y], at, all) => at === 0 || x !== all[at - 1]![0] || y !== all[at - 1]![1]);
    const hull = [...lowerHalf(sorted), ...lowerHalf([...sorted].reverse())];
    return hull.length === 0 ? sorted.slice(0, 1) : hull;
};

const rangeAlong = (points: readonly Point2[], direction: Inputs.Base.Vector2): Inputs.Base.Vector2 => {
    let least = Infinity;
    let most = -Infinity;
    for (const point of points) {
        const at = dot2(point, direction);
        least = Math.min(least, at);
        most = Math.max(most, at);
    }
    return [least, most];
};

const spanAlong = (points: readonly Point2[], direction: Inputs.Base.Vector2): number => {
    const [least, most] = rangeAlong(points, direction);
    return most - least;
};

const longWayOf = (points: readonly Point2[], along: Inputs.Base.Vector2): LongWay => {
    const across = leftOf2(along);
    const [length, width] = [spanAlong(points, along), spanAlong(points, across)];
    return { direction: length >= width * SMALLER_SHARE ? along : across, area: length * width };
};

const straightSides2 = (outline: readonly Point2[], hull: readonly Point2[], within: number): StraightSide[] => outline.flatMap((corner, at): StraightSide[] => {
    const step = subtract2(outline[(at + 1) % outline.length]!, corner);
    const direction = unit2Of(step);
    if (direction === undefined) {
        return [];
    }
    const angle = Math.atan2(step[1], step[0]);
    const outward = leftOf2(direction);
    const [least, most] = rangeAlong(hull, outward);
    const offset = dot2(corner, outward);
    return [{ direction, length: length2(step), turn: angle - Math.round(angle / QUARTER) * QUARTER, outer: most - offset <= within || offset - least <= within }];
});

const longestGroup = (sides: readonly StraightSide[]): SideGroup | undefined => {
    const sorted = [...sides].sort((first, second) => first.turn - second.turn);
    const around = [...sorted, ...sorted.map((side) => ({ ...side, turn: side.turn + QUARTER }))];
    let longest: SideGroup | undefined;
    let first = 0;
    let held = 0;
    around.forEach(({ length, turn }, at) => {
        held += length;
        while (turn - around[first]!.turn > SAME_TURN) {
            held -= around[first]!.length;
            first++;
        }
        if (held * SMALLER_SHARE > (longest?.length ?? 0)) {
            longest = { length: held, direction: around[first]!.direction, isOneWay: around.slice(first, at + 1).every(({ direction }) => Math.abs(cross2(direction, around[first]!.direction)) < Math.SQRT1_2) };
        }
    });
    return longest;
};

const isSquareTo = (one: Inputs.Base.Vector2, other: Inputs.Base.Vector2): boolean => Math.min(Math.abs(cross2(one, other)), Math.abs(dot2(one, other))) <= SAME_TURN;

const straightWay2 = (sides: readonly StraightSide[], least: number): Inputs.Base.Vector2 | undefined => {
    const longest = longestGroup(sides);
    if (longest === undefined || longest.length < least) {
        return undefined;
    }
    const twin = longestGroup(sides.filter(({ direction }) => !isSquareTo(direction, longest.direction)));
    const isMirrored = twin !== undefined && longest.isOneWay && twin.isOneWay && twin.length >= longest.length * MIRRORED_SHARE;
    return isMirrored ? unit2Of(add2(longest.direction, twin.direction)) : longest.direction;
};

const smallestWay2 = (hull: readonly Point2[]): Inputs.Base.Vector2 | undefined => {
    let smallest: LongWay | undefined;
    hull.forEach((corner, at) => {
        const along = unit2Of(subtract2(hull[(at + 1) % hull.length]!, corner));
        const way = along === undefined ? undefined : longWayOf(hull, along);
        if (way !== undefined && way.area < (smallest?.area ?? Infinity) * SMALLER_SHARE) {
            smallest = way;
        }
    });
    return smallest?.direction;
};

export const longSide2 = (outline: readonly Point2[]): Inputs.Base.Vector2 | undefined => {
    const hull = convexHull2(outline);
    const around = perimeter2(hull);
    const sides = straightSides2(outline, hull, SAME_PLACE_SHARE * around);
    const least = LEAST_GROUP_SHARE * around;
    const straight = straightWay2(sides.filter(({ outer }) => outer), least) ?? straightWay2(sides.filter(({ length }) => length > LEAST_SIDE_SHARE * around), least);
    return straight === undefined ? smallestWay2(hull) : longWayOf(hull, straight).direction;
};
