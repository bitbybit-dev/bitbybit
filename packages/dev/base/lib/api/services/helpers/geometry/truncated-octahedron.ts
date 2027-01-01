import type { PolyhedronLines } from "../helper-types";
import { cross3, dot3, scale3 } from "./vectors";

type Vec3 = [number, number, number];

const SIGNS = [-1, 1];
const EDGE_SQUARED = 2;
const DIMENSIONS = 3;
const [ROOT_2, ROOT_3] = [Math.SQRT2, Math.sqrt(DIMENSIONS)];
const BETWEEN_HEXAGONS = 2 * ROOT_3;
const TOWARDS_HEXAGON: Vec3 = [1 / ROOT_3, 1 / ROOT_3, 1 / ROOT_3];
const ALONG_EDGE: Vec3 = [0, 1 / ROOT_2, -1 / ROOT_2];
const SQUARE_TO_BOTH = cross3(TOWARDS_HEXAGON, ALONG_EDGE);

const squaredBetween = (one: Vec3, other: Vec3): number =>
    (one[0] - other[0]) ** 2 + (one[1] - other[1]) ** 2 + (one[2] - other[2]) ** 2;

const wholeCorners = (): Vec3[] => SIGNS.flatMap(one => SIGNS.flatMap((half): Vec3[] => {
    const two = 2 * half;
    return [[0, one, two], [two, 0, one], [one, two, 0], [0, two, one], [one, 0, two], [two, one, 0]];
}));

export const truncatedOctahedron = (): PolyhedronLines => {
    const whole = wholeCorners();
    const edges = whole.flatMap((corner, at) => whole.flatMap((other, to): [number, number][] =>
        to > at && squaredBetween(corner, other) === EDGE_SQUARED ? [[at, to]] : []));
    const corners = whole.map((corner): Vec3 => scale3([dot3(corner, TOWARDS_HEXAGON), dot3(corner, ALONG_EDGE), dot3(corner, SQUARE_TO_BOTH)], 1 / BETWEEN_HEXAGONS));
    return { corners, edges };
};
