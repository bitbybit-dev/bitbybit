import type * as Inputs from "../../../inputs";
import { isFiniteNumber } from "../../../kernel-calls/unknown-values";
import type { FrameAxes } from "./frame-axes";
import { axesAlong } from "./frame-axes";
import { degreesOf, radiansOf } from "./scalars";
import { GIMBAL_SINE, LEAST_SQUARE, QUARTER_TURN_DEGREES, QUATERNION_LENGTH, SMALL_TURN } from "./quaternions.constants";
import { cross3, dot3, length3, scale3, subtract3 } from "./vectors";

type Quaternion = Inputs.Base.Quaternion;
type Vec3 = Inputs.Base.Vector3;

const HALF = 0.5;

export const isQuaternion = (value: unknown): value is Quaternion =>
    Array.isArray(value) && value.length === QUATERNION_LENGTH && value.every(isFiniteNumber);

export const unitQuaternion = (quaternion: Quaternion): Quaternion | undefined => {
    const [x, y, z, w] = quaternion;
    const square = x * x + y * y + z * z + w * w;
    const length = square > LEAST_SQUARE && square < 1 / LEAST_SQUARE ? Math.sqrt(square) : Math.hypot(x, y, z, w);
    if (!(length > 0 && length < Infinity)) {
        return undefined;
    }
    return [x / length, y / length, z / length, w / length];
};

export const quaternionAbout = (unitAxis: Vec3, degrees: number): Quaternion => {
    const half = radiansOf(degrees) * HALF;
    const sine = Math.sin(half);
    return [unitAxis[0] * sine, unitAxis[1] * sine, unitAxis[2] * sine, Math.cos(half)];
};

export const quaternionProduct = (a: Quaternion, b: Quaternion): Quaternion => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

export const oppositeQuaternion = (unit: Quaternion): Quaternion => [-unit[0], -unit[1], -unit[2], unit[3]];

export const quaternionOfTurn = (turn: Vec3): Quaternion => {
    const angle = length3(turn);
    const share = angle < SMALL_TURN ? HALF : Math.sin(angle * HALF) / angle;
    return [turn[0] * share, turn[1] * share, turn[2] * share, Math.cos(angle * HALF)];
};

export const turnOfQuaternion = (unit: Quaternion): Vec3 => {
    const sine = Math.hypot(unit[0], unit[1], unit[2]);
    const share = sine < SMALL_TURN ? 2 / unit[3] : 2 * Math.atan2(unit[3] < 0 ? -sine : sine, Math.abs(unit[3])) / sine;
    return [unit[0] * share, unit[1] * share, unit[2] * share];
};

export const quaternionBetween = (from: Quaternion, to: Quaternion): Quaternion => quaternionProduct(to, oppositeQuaternion(from));

export const blendedQuaternion = (from: Quaternion, to: Quaternion, share: number): Quaternion =>
    quaternionProduct(quaternionOfTurn(scale3(turnOfQuaternion(quaternionBetween(from, to)), share)), from);

const turnWithinQuarter = (from: Vec3, to: Vec3): Quaternion => {
    const about = cross3(from, to);
    const sine = length3(about);
    return quaternionOfTurn(sine === 0 ? about : scale3(about, Math.atan2(sine, dot3(from, to)) / sine));
};

const axisSquareTo = (direction: Vec3, wished: Vec3): Vec3 => {
    const square = subtract3(wished, scale3(direction, dot3(wished, direction)));
    const length = length3(square);
    return length > HALF * length3(wished) ? scale3(square, 1 / length) : axesAlong([0, 0, 0], direction)!.x;
};

export const quaternionOnto = (from: Vec3, to: Vec3): Quaternion => {
    if (dot3(from, to) >= 0) {
        return turnWithinQuarter(from, to);
    }
    const halfTurn: Quaternion = [...axisSquareTo(from, cross3(from, to)), 0];
    return quaternionProduct(turnWithinQuarter(scale3(from, -1), to), halfTurn);
};

export const quaternionOfDegrees = (angles: Vec3): Quaternion =>
    quaternionProduct(quaternionAbout([0, 0, 1], angles[2]), quaternionProduct(quaternionAbout([0, 1, 0], angles[1]), quaternionAbout([1, 0, 0], angles[0])));

export const quaternionTurned = (unit: Quaternion, vector: Vec3): Vec3 => {
    const [x, y, z, w] = unit;
    const tx = 2 * (y * vector[2] - z * vector[1]);
    const ty = 2 * (z * vector[0] - x * vector[2]);
    const tz = 2 * (x * vector[1] - y * vector[0]);
    return [vector[0] + w * tx + (y * tz - z * ty), vector[1] + w * ty + (z * tx - x * tz), vector[2] + w * tz + (x * ty - y * tx)];
};

export const degreesOfQuaternion = (unit: Quaternion): Vec3 => {
    const [x, y, z, w] = unit;
    const r00 = 1 - 2 * (y * y + z * z);
    const r01 = 2 * (x * y - z * w);
    const r10 = 2 * (x * y + z * w);
    const r11 = 1 - 2 * (x * x + z * z);
    const r20 = 2 * (x * z - y * w);
    const r21 = 2 * (y * z + x * w);
    const r22 = 1 - 2 * (x * x + y * y);
    if (Math.abs(r20) > GIMBAL_SINE) {
        return [0, r20 > 0 ? -QUARTER_TURN_DEGREES : QUARTER_TURN_DEGREES, degreesOf(Math.atan2(-r01, r11))];
    }
    return [degreesOf(Math.atan2(r21, r22)), degreesOf(Math.asin(-r20)), degreesOf(Math.atan2(r10, r00))];
};

export const quaternionOfAxes = ({ x, y, z }: Pick<FrameAxes, "x" | "y" | "z">): Quaternion => {
    const trace = x[0] + y[1] + z[2];
    if (trace > 0) {
        const root = Math.sqrt(trace + 1);
        const share = HALF / root;
        return [(y[2] - z[1]) * share, (z[0] - x[2]) * share, (x[1] - y[0]) * share, root * HALF];
    }
    if (x[0] > y[1] && x[0] > z[2]) {
        const root = Math.sqrt(1 + x[0] - y[1] - z[2]);
        const share = HALF / root;
        return [root * HALF, (y[0] + x[1]) * share, (z[0] + x[2]) * share, (y[2] - z[1]) * share];
    }
    if (y[1] > z[2]) {
        const root = Math.sqrt(1 + y[1] - x[0] - z[2]);
        const share = HALF / root;
        return [(y[0] + x[1]) * share, root * HALF, (z[1] + y[2]) * share, (z[0] - x[2]) * share];
    }
    const root = Math.sqrt(1 + z[2] - x[0] - y[1]);
    const share = HALF / root;
    return [(z[0] + x[2]) * share, (z[1] + y[2]) * share, root * HALF, (x[1] - y[0]) * share];
};

export const quaternionMatrix = ([x, y, z, w]: Quaternion): Inputs.Base.TransformMatrix => [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (z * x - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (z * z + x * x), 2 * (y * z + x * w), 0,
    2 * (z * x + y * w), 2 * (y * z - x * w), 1 - 2 * (y * y + x * x), 0,
    0, 0, 0, 1,
];
