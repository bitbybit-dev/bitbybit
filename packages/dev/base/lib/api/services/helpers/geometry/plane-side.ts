import type { Base } from "../../../inputs/base-inputs";
import { subtract3 } from "./vectors";

type Point3 = Base.Point3;

const STEPS_ROUNDED = 8;
const MOST_ROUNDED_OFF = STEPS_ROUNDED * Number.EPSILON / 2;
const BITS = 54;
const LEAST_EXPONENT = -1074;

const wholeNumbers = (values: readonly number[]): bigint[] => {
    const exponents = values.map(value => (value === 0 ? 0 : Math.max(Math.floor(Math.log2(Math.abs(value))) - BITS, LEAST_EXPONENT)));
    const least = Math.min(...exponents);
    return values.map((value, at) => BigInt(value / 2 ** exponents[at]!) << BigInt(exponents[at]! - least));
};

const exactSide = (corners: readonly [Point3, Point3, Point3], point: Point3): number => {
    const all = wholeNumbers([...corners[0], ...corners[1], ...corners[2], ...point]) as [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint];
    const [ax, ay, az, bx, by, bz, cx, cy, cz, x, y, z] = all;
    const [ux, uy, uz, vx, vy, vz, wx, wy, wz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az, x - ax, y - ay, z - az];
    const height = (uy * vz - uz * vy) * wx + (uz * vx - ux * vz) * wy + (ux * vy - uy * vx) * wz;
    return height === BigInt(0) ? 0 : height > BigInt(0) ? 1 : -1;
};

export const sideOfPlane = (corners: readonly [Point3, Point3, Point3], point: Point3): number => {
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = corners.map(corner => subtract3(corner, point)) as [Point3, Point3, Point3];
    const height = -(az * (bx * cy - cx * by) + bz * (cx * ay - ax * cy) + cz * (ax * by - bx * ay));
    const most = Math.abs(az) * (Math.abs(bx * cy) + Math.abs(cx * by)) + Math.abs(bz) * (Math.abs(cx * ay) + Math.abs(ax * cy)) + Math.abs(cz) * (Math.abs(ax * by) + Math.abs(bx * ay));
    return Math.abs(height) > MOST_ROUNDED_OFF * most ? Math.sign(height) : exactSide(corners, point);
};
