import type * as Inputs from "../../../inputs";
import type { MeasuredPath, PathPlace } from "../helper-types";
import { arcThroughThreePoints, pointsOnArc } from "./arcs";
import { add3, between3, cross3, distance3, dot3, length3, scale3, subtract3 } from "./vectors";
import { axesAlong, unitOf } from "./frame-axes";
import { clamped, wrapped } from "./scalars";

type Vec3 = Inputs.Base.Vector3;
type Point3 = Inputs.Base.Point3;

const STRAIGHT_SLACK = 1e-12;
const STRAIGHT_COSINE = 1 - STRAIGHT_SLACK;
const CORNERED_POINTS = 3;
const MAX_MITRE = 8;
const LEAST_OFFSET_COSINE = 0.25;
const TINY_LENGTH = 1e-9;
const TINY_SQUARED = 1e-18;
const MEETING_SLACK = 1e-9;
const ARC_ULPS = 16;

const reflected = (vector: Vec3, across: Vec3, squared: number): Vec3 => subtract3(vector, scale3(across, (2 / squared) * dot3(across, vector)));

const square = (vector: Vec3, to: Vec3): Vec3 | undefined => {
    const once = subtract3(vector, scale3(to, dot3(vector, to)));
    if (!(length3(once) > TINY_LENGTH)) {
        return undefined;
    }
    const twice = subtract3(once, scale3(to, dot3(once, to)));
    return scale3(twice, 1 / length3(twice));
};

const anyAcross = (tangent: Vec3): Vec3 => axesAlong([0, 0, 0], tangent)!.x;

export const pathLength3 = (points: readonly Point3[]): number =>
    points.reduce((length, point, at) => (at === 0 ? length : length + length3(subtract3(point, points[at - 1]!))), 0);

export const measuredPath = (points: readonly Point3[], closed: boolean): MeasuredPath | undefined => {
    const all = closed ? [...points, ...points.slice(0, 1)] : points;
    const kept = all.slice(0, 1);
    const lengths = kept.map(() => 0);
    let total = 0;
    for (const point of all) {
        const length = total + distance3(point, kept[kept.length - 1]!);
        if (length !== total) {
            kept.push(point);
            lengths.push(length);
            total = length;
        }
    }
    return total > 0 && total < Infinity ? { points: kept, lengths, total, closed } : undefined;
};

export const placeAlongPath = ({ points, lengths, total, closed }: MeasuredPath, length: number): PathPlace => {
    const at = closed ? wrapped(length, 0, total) : clamped(length, 0, total);
    let first = 0;
    let last = points.length - 1;
    while (last - first > 1) {
        const middle = (first + last) >> 1;
        if (lengths[middle]! <= at) {
            first = middle;
        } else {
            last = middle;
        }
    }
    const [start, end] = [points[first]!, points[last]!];
    return { point: between3(start, end, (at - lengths[first]!) / (lengths[last]! - lengths[first]!)), direction: unitOf(subtract3(end, start))! };
};

export const pathTangents = (points: readonly Point3[], start?: Vec3, end?: Vec3): Vec3[] => {
    const directions = points.slice(1).map((point, at) => unitOf(subtract3(point, points[at]!))!);
    return points.map((_, at) => {
        if (at === 0) {
            return start === undefined ? directions[0]! : unitOf(start)!;
        }
        if (at === points.length - 1) {
            return end === undefined ? directions[at - 1]! : unitOf(end)!;
        }
        const sum = add3(directions[at - 1]!, directions[at]!);
        return length3(sum) > TINY_LENGTH ? unitOf(sum)! : directions[at]!;
    });
};

export const transportedAxes = (points: readonly Point3[], tangents: readonly Vec3[], first: Vec3): Vec3[] => {
    const axes: Vec3[] = [square(first, tangents[0]!) ?? anyAcross(tangents[0]!)];
    for (let at = 1; at < points.length; at++) {
        const step = subtract3(points[at]!, points[at - 1]!);
        const stepSquared = dot3(step, step);
        const previous = axes[at - 1]!;
        const turnedAxis = reflected(previous, step, stepSquared);
        const turnedTangent = reflected(tangents[at - 1]!, step, stepSquared);
        const remaining = subtract3(tangents[at]!, turnedTangent);
        const remainingSquared = dot3(remaining, remaining);
        const axis = remainingSquared > TINY_SQUARED ? reflected(turnedAxis, remaining, remainingSquared) : turnedAxis;
        axes.push(square(axis, tangents[at]!) ?? anyAcross(tangents[at]!));
    }
    return axes;
};

const mitred = (vector: Vec3, bend: Vec3, stretch: number): Vec3 => add3(vector, scale3(bend, (stretch - 1) * dot3(vector, bend)));

export const miterOffset = (sides: readonly Vec3[], distance: number): Vec3 | undefined => {
    if (sides.length === 0) {
        return undefined;
    }
    const miter = unitOf(sides.reduce<Vec3>((sum, side) => add3(sum, side), [0, 0, 0]));
    if (miter === undefined) {
        return scale3(sides[0]!, distance);
    }
    return scale3(miter, distance / Math.max(dot3(miter, sides[0]!), LEAST_OFFSET_COSINE));
};

export const sweepMatrices = (points: readonly Point3[], tangents: readonly Vec3[], xAxes: readonly Vec3[]): Inputs.Base.TransformMatrix[] =>
    points.map((origin, at) => {
        const z = tangents[at]!;
        let x = xAxes[at]!;
        let y = cross3(z, x);
        if (at > 0 && at < points.length - 1) {
            const incoming = unitOf(subtract3(origin, points[at - 1]!))!;
            const outgoing = unitOf(subtract3(points[at + 1]!, origin))!;
            const cosine = dot3(incoming, outgoing);
            const bend = square(subtract3(outgoing, incoming), z);
            if (cosine < STRAIGHT_COSINE && bend !== undefined) {
                const stretch = Math.min(MAX_MITRE, 1 / Math.max(dot3(z, incoming), 1 / MAX_MITRE));
                x = mitred(x, bend, stretch);
                y = mitred(y, bend, stretch);
            }
        }
        return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, origin[0], origin[1], origin[2], 1];
    });

export const roundedPath3 = (points: readonly Point3[], radius: number, segmentsFor: (sweep: number) => number): Point3[] => {
    if (!(radius > 0) || points.length < CORNERED_POINTS) {
        return [...points];
    }
    const rounded: Point3[] = [points[0]!];
    const append = (point: Point3): void => {
        if (distance3(point, rounded[rounded.length - 1]!) > 0) {
            rounded.push(point);
        }
    };
    let previousReach = 0;
    for (let at = 1; at < points.length - 1; at++) {
        const corner = points[at]!;
        const toPrevious = subtract3(points[at - 1]!, corner);
        const toNext = subtract3(points[at + 1]!, corner);
        const previousLength = length3(toPrevious);
        const incoming = scale3(toPrevious, -1 / previousLength);
        const outgoing = unitOf(toNext)!;
        const cosine = dot3(incoming, outgoing);
        const turn = Math.atan2(length3(cross3(incoming, outgoing)), cosine);
        const reach = Math.min(radius * Math.tan(turn / 2), previousLength / 2, length3(toNext) / 2);
        const start = previousReach + reach >= previousLength * (1 - MEETING_SLACK) ? rounded[rounded.length - 1]! : add3(corner, scale3(incoming, -reach));
        const end = add3(corner, scale3(outgoing, reach));
        const inward = unitOf(subtract3(outgoing, incoming));
        const fitted = reach / Math.tan(turn / 2);
        const precision = ARC_ULPS * Number.EPSILON * Math.max(Math.abs(corner[0]), Math.abs(corner[1]), Math.abs(corner[2]), reach);
        const arc = cosine < STRAIGHT_COSINE && inward !== undefined && fitted > precision ? arcThroughThreePoints(start, add3(corner, scale3(inward, fitted / Math.cos(turn / 2) - fitted)), end) : undefined;
        (arc ? pointsOnArc(arc, start, end, segmentsFor(turn)) : [corner]).forEach(append);
        previousReach = arc ? reach : 0;
    }
    append(points[points.length - 1]!);
    return rounded;
};
