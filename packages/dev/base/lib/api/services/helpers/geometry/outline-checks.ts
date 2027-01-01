import type * as Inputs from "../../../inputs";
import { isFiniteNumber } from "../../../kernel-calls";
import type { OutlineSide, OutlinesToCheck } from "../helper-types";
import { boxesOverlap2, boxOf2, overlappingBoxPairs2 } from "./polygon-nesting";
import { isInsidePolygon2, perimeter2, roundedOutline2, signedArea2, withoutRepeats2 } from "./polygons";
import { cross2, subtract2, unit2Of } from "./vectors";

type Point2 = Inputs.Base.Point2;
type Issue = Inputs.Polyline.OutlineIssue;

const FEWEST_CORNERS = 3;
const TOUCHING = 1e-9;
const FLAT = 1e-12;
const OUTLINE = "outline";
const SCALES = "scales";

const isOutline = (value: unknown): value is Point2[] =>
    Array.isArray(value) && value.length >= FEWEST_CORNERS && value.every(point => Array.isArray(point) && point.length === 2 && point.every(isFiniteNumber));

const nameOf = (at: number): string => (at === 0 ? OUTLINE : `holes[${at - 1}]`);

const shownName = (at: number): string => (at === 0 ? "the outline" : `\`${nameOf(at)}\``);

const sidesOf = (points: readonly Point2[], outline: number): OutlineSide[] => points.flatMap((from, at) => {
    const to = points[(at + 1) % points.length]!;
    const along = unit2Of(subtract2(to, from));
    return along === undefined ? [] : [{ outline, from, to, along }];
});

const meetingsOf = (outlines: readonly (readonly Point2[])[]): ReadonlySet<number>[] => {
    const { min, max } = boxOf2(outlines[0]!);
    const reach = TOUCHING * Math.max(max[0] - min[0], max[1] - min[1]);
    const sides = outlines.flatMap(sidesOf);
    const boxes = sides.map(({ from, to }) => {
        const box = boxOf2([from, to]);
        return { min: box.min, max: [box.max[0] + reach, box.max[1] + reach] as Point2 };
    });
    const sideOf = ({ from, along }: OutlineSide, point: Point2): number => {
        const off = cross2(along, subtract2(point, from));
        return Math.abs(off) <= reach ? 0 : Math.sign(off);
    };
    const across = (side: OutlineSide, other: OutlineSide): number => sideOf(side, other.from) * sideOf(side, other.to);
    const meetings = outlines.map(() => new Set<number>());
    overlappingBoxPairs2(boxes).forEach(([first, second]) => {
        const [side, other] = [sides[first]!, sides[second]!];
        const most = side.outline === other.outline ? -1 : 0;
        if (across(side, other) <= most && across(other, side) <= most) {
            meetings[Math.max(side.outline, other.outline)]!.add(Math.min(side.outline, other.outline));
        }
    });
    return meetings;
};

const faultOf = (outlines: readonly (readonly Point2[])[], at: number, meetings: readonly ReadonlySet<number>[]): string | undefined => {
    const outline = outlines[at]!;
    if (meetings[at]!.has(at)) {
        return "crosses itself";
    }
    if (outline.length < FEWEST_CORNERS || Math.abs(signedArea2(outline)) <= FLAT * perimeter2(outline) ** 2) {
        return "does not enclose an area: its points lie on one line";
    }
    const [met] = meetings[at]!;
    if (met !== undefined) {
        return `crosses or touches ${shownName(met)}`;
    }
    if (at > 0 && !isInsidePolygon2(outline[0]!, outlines[0]!)) {
        return "does not lie inside the outline";
    }
    const box = boxOf2(outline);
    const around = at === 0 ? -1 : outlines.findIndex((other, position) => position > 0 && position !== at && boxesOverlap2(boxOf2(other), box) && isInsidePolygon2(outline[0]!, other));
    return around === -1 ? undefined : `lies inside ${shownName(around)}`;
};

const faultsOf = (outlines: readonly (readonly Point2[])[]): Issue[] => {
    const meetings = meetingsOf(outlines);
    return outlines.flatMap((_, at) => {
        const message = faultOf(outlines, at, meetings);
        return message === undefined ? [] : [{ path: nameOf(at), message }];
    });
};

const flatIssues = ({ outline, holes = [], cornerRadius, segments }: OutlinesToCheck): Issue[] => {
    if (!Array.isArray(holes)) {
        return [{ path: "holes", message: "must be a list of outlines" }];
    }
    const given = [outline, ...holes as unknown[]];
    if (!given.every(isOutline)) {
        return given.flatMap((value, at) => (isOutline(value) ? [] : [{ path: nameOf(at), message: "must be a list of three points or more, of two finite numbers each" }]));
    }
    const outlines = given.map(withoutRepeats2);
    const faults = faultsOf(outlines);
    if (faults.length > 0 || cornerRadius === 0) {
        return faults;
    }
    return faultsOf(outlines.map(points => roundedOutline2(points, segments, () => cornerRadius)))
        .map(({ path, message }) => ({ path, message: `${message}, once the corners are rounded` }));
};

const isScale = (pair: unknown): pair is Point2 =>
    Array.isArray(pair) && pair.length === 2 && pair.every(isFiniteNumber) && pair[0]! >= 0 && pair[0]! <= 1 && pair[1]! > 0;

const scaleIssues = (scales: unknown): Issue[] => {
    if (!Array.isArray(scales) || scales.length === 0) {
        return [{ path: SCALES, message: "must be a list of one pair or more, each a height from 0 to 1 and a scale above 0" }];
    }
    return scales.flatMap((pair: unknown, at): Issue[] => {
        const before: unknown = scales[at - 1];
        if (!isScale(pair)) {
            return [{ path: `${SCALES}[${at}]`, message: "must be a height from 0 to 1 and a scale above 0" }];
        }
        return isScale(before) && pair[0] <= before[0] ? [{ path: `${SCALES}[${at}]`, message: "must be higher than the pair before it" }] : [];
    });
};

export const outlineIssues2 = (outlines: OutlinesToCheck): Issue[] =>
    [...flatIssues(outlines), ...(outlines.scales === undefined ? [] : scaleIssues(outlines.scales))];
