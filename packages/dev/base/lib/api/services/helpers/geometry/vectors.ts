import type * as Inputs from "../../../inputs";

type Vec2 = Inputs.Base.Vector2;
type Vec3 = Inputs.Base.Vector3;
type Fixed2 = Readonly<Vec2>;
type Fixed3 = Readonly<Vec3>;

const PLANE_Z = 0;
const COORDINATES = 3;

export const add2 = (a: Fixed2, b: Fixed2): Vec2 => [a[0] + b[0], a[1] + b[1]];

export const subtract2 = (a: Fixed2, b: Fixed2): Vec2 => [a[0] - b[0], a[1] - b[1]];

export const scale2 = (a: Fixed2, factor: number): Vec2 => [a[0] * factor, a[1] * factor];

export const dot2 = (a: Fixed2, b: Fixed2): number => a[0] * b[0] + a[1] * b[1];

export const cross2 = (a: Fixed2, b: Fixed2): number => a[0] * b[1] - a[1] * b[0];

export const turnBetween2 = (a: Fixed2, b: Fixed2): number => Math.atan2(cross2(a, b), dot2(a, b));

export const length2 = (a: Fixed2): number => Math.sqrt(a[0] * a[0] + a[1] * a[1]);

export const distance2 = (a: Fixed2, b: Fixed2): number => length2(subtract2(a, b));

export const leftOf2 = (a: Fixed2): Vec2 => [-a[1], a[0]];

export const between2 = (a: Fixed2, b: Fixed2, share: number): Vec2 => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];

export const polar2 = (radius: number, angle: number): Vec2 => [radius * Math.cos(angle), radius * Math.sin(angle)];

export const rotated2 = (a: Fixed2, angle: number): Vec2 => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return [a[0] * cos - a[1] * sin, a[0] * sin + a[1] * cos];
};

export const unit2Of = (a: Fixed2): Vec2 | undefined => {
    const largest = Math.max(Math.abs(a[0]), Math.abs(a[1]));
    if (!(largest > 0 && largest < Infinity)) {
        return undefined;
    }
    const x = a[0] / largest;
    const y = a[1] / largest;
    const length = Math.hypot(x, y, PLANE_Z);
    return [x / length, y / length];
};

export const unitVectorOf = (vector: readonly number[]): number[] | undefined => {
    const largest = Math.max(...vector.map(Math.abs));
    if (!(largest > 0 && largest < Infinity)) {
        return undefined;
    }
    const scaled = vector.map(value => value / largest);
    const length = Math.hypot(...scaled);
    return scaled.map(value => value / length);
};

export const add3 = (a: Fixed3, b: Fixed3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const vectorAt = (values: ArrayLike<number>, index: number): Vec3 => [values[index * COORDINATES]!, values[index * COORDINATES + 1]!, values[index * COORDINATES + 2]!];

export const subtract3 = (a: Fixed3, b: Fixed3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export const scale3 = (a: Fixed3, factor: number): Vec3 => [a[0] * factor, a[1] * factor, a[2] * factor];

export const dot3 = (a: Fixed3, b: Fixed3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross3 = (a: Fixed3, b: Fixed3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const length3 = (a: Fixed3): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);

export const between3 = (a: Fixed3, b: Fixed3, share: number): Vec3 => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];

export const distance3 = (a: Fixed3, b: Fixed3): number => length3(subtract3(a, b));

export const average3 = (points: readonly Fixed3[]): Vec3 => {
    const sum = points.reduce<Vec3>((total, point) => add3(total, point), [0, 0, 0]);
    return [sum[0] / points.length, sum[1] / points.length, sum[2] / points.length];
};

export const weightedAverage3 = (points: readonly Fixed3[], weights: readonly number[]): Vec3 => {
    const heaviest = weights.reduce((most, weight) => Math.max(most, weight), 0);
    const total = weights.reduce((sum, weight) => sum + weight / heaviest, 0);
    return points.reduce<Vec3>((sum, point, at) => add3(sum, scale3(point, weights[at]! / heaviest / total)), [0, 0, 0]);
};

export const closestOnSegment3 = (point: Fixed3, start: Fixed3, end: Fixed3): Vec3 => {
    const along = subtract3(end, start);
    const reach = dot3(along, along);
    const share = reach > 0 ? Math.min(Math.max(dot3(subtract3(point, start), along) / reach, 0), 1) : 0;
    return between3(start, end, share);
};

export const distanceToSegment3 = (point: Fixed3, start: Fixed3, end: Fixed3): number => distance3(point, closestOnSegment3(point, start, end));
