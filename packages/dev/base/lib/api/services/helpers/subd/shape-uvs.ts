import type * as Inputs from "../../../inputs";
import { subtract3 } from "../geometry/vectors";
import { writtenUvs } from "./carried-uvs";
import { HALF } from "./subd.constants";
import type { CornerUv, SubdUvs } from "./subd-types";

type Point2 = Inputs.Base.Point2;
type Point3 = Inputs.Base.Point3;

const FULL_TURN = 2 * Math.PI;
const NET_CELL = 0.25;
const STRIP_V = 0.375;
const TOP_V = 0.625;
const BOTTOM_V = 0.125;
const FRONT_U = 0.25;
const RIGHT_U = 0.5;
const BACK_U = 0.75;
const DISC_RADIUS = 0.25;
const DISC_V = 0.25;
const BOTTOM_DISC_U = 0.25;
const TOP_DISC_U = 0.75;
const POLE_TOLERANCE = 1e-12;

const BOX_NET: readonly ((fractions: Point3) => Point2)[] = [
    ([, b, c]) => [c * NET_CELL, STRIP_V + b * NET_CELL],
    ([, b, c]) => [RIGHT_U + (1 - c) * NET_CELL, STRIP_V + b * NET_CELL],
    ([a, , c]) => [FRONT_U + a * NET_CELL, BOTTOM_V + c * NET_CELL],
    ([a, , c]) => [FRONT_U + a * NET_CELL, TOP_V + (1 - c) * NET_CELL],
    ([a, b]) => [BACK_U + (1 - a) * NET_CELL, STRIP_V + b * NET_CELL],
    ([a, b]) => [FRONT_U + a * NET_CELL, STRIP_V + b * NET_CELL],
];

const downTheImage = ([u, v]: Point2): Point2 => [u, 1 - v];

const keyed = (uv: Point2): CornerUv => ({ key: `${uv[0]} ${uv[1]}`, uv });

const faceVaryingUvs = (faces: readonly (readonly number[])[], pointCount: number, uvsOf: (face: number, points: readonly number[]) => Point2[]): SubdUvs =>
    writtenUvs(faces, pointCount, faces.map((points, face) => uvsOf(face, points).map(downTheImage).map(keyed)));

const unwrapped = (steps: readonly number[], count: number): number[] =>
    steps.includes(0) && steps.includes(count - 1) ? steps.map((step) => (step === 0 ? count : step)) : [...steps];

export const boxNetUvs = (cells: readonly Point3[], faces: readonly (readonly number[])[], sides: readonly number[], counts: readonly number[]): SubdUvs =>
    faceVaryingUvs(faces, cells.length, (face, points) => points.map((point) => BOX_NET[sides[face]!]!(cells[point]!.map((cell, axis) => cell / counts[axis]!) as Point3)));

export const planeGridUvs = (widthSpans: number, lengthSpans: number): SubdUvs => ({
    coordinates: Array.from({ length: (widthSpans + 1) * (lengthSpans + 1) }, (_, point): Point2 => [Math.floor(point / (lengthSpans + 1)) / widthSpans, (point % (lengthSpans + 1)) / lengthSpans]),
});

const capUvs = (slots: readonly number[], around: number, top: boolean): Point2[] => slots.map((slot) => {
    const angle = (FULL_TURN * slot) / around;
    return top
        ? [TOP_DISC_U + DISC_RADIUS * Math.cos(angle), DISC_V - DISC_RADIUS * Math.sin(angle)]
        : [BOTTOM_DISC_U + DISC_RADIUS * Math.cos(angle), DISC_V + DISC_RADIUS * Math.sin(angle)];
});

export const cylinderUvs = (faces: readonly (readonly number[])[], around: number, levels: number, capped: boolean): SubdUvs => {
    const sideFaces = around * levels;
    const sideV = (level: number): number => (capped ? HALF + (HALF * level) / levels : level / levels);
    return faceVaryingUvs(faces, around * (levels + 1), (face, points) => {
        const slots = points.map((point) => point % around);
        const rings = points.map((point) => Math.floor(point / around));
        if (face >= sideFaces) {
            return capUvs(slots, around, rings[0] === levels);
        }
        return unwrapped(slots, around).map((slot, corner): Point2 => [1 - slot / around, sideV(rings[corner]!)]);
    });
};

export const torusUvs = (faces: readonly (readonly number[])[], around: number, across: number): SubdUvs =>
    faceVaryingUvs(faces, around * across, (_, points) => {
        const majors = unwrapped(points.map((point) => Math.floor(point / across)), around);
        const minors = unwrapped(points.map((point) => point % across), across);
        return majors.map((major, corner): Point2 => [1 - major / around, minors[corner]! / across]);
    });

const longitudeOf = (x: number, z: number): number => {
    const turn = Math.atan2(z, -x) / FULL_TURN;
    return turn < 0 ? turn + 1 : turn;
};

const sphereFaceUvs = (directions: readonly Point3[]): Point2[] => {
    const poles = directions.map(([x, y, z]) => Math.hypot(x, z) <= POLE_TOLERANCE * Math.hypot(x, y, z));
    const raw = directions.map(([x, , z]) => longitudeOf(x, z));
    const around = raw.filter((_, corner) => !poles[corner]);
    const wraps = Math.max(...around) - Math.min(...around) > HALF;
    const longitudes = raw.map((u) => (wraps && u < HALF ? u + 1 : u));
    const kept = longitudes.filter((_, corner) => !poles[corner]);
    const poleU = kept.reduce((sum, u) => sum + u, 0) / kept.length;
    return directions.map(([x, y, z], corner): Point2 => [poles[corner] ? poleU : longitudes[corner]!, HALF + Math.atan2(y, Math.hypot(x, z)) / Math.PI]);
};

export const sphereUvs = (points: readonly Point3[], faces: readonly (readonly number[])[], center: Point3): SubdUvs =>
    faceVaryingUvs(faces, points.length, (_, corners) => sphereFaceUvs(corners.map((point) => subtract3(points[point]!, center))));
