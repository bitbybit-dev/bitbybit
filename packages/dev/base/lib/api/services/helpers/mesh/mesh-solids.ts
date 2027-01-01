import type * as Inputs from "../../../inputs";
import type { MeshArrays } from "../helper-types";
import { insetReach2, miters2 } from "../geometry/polygon-insets";
import { arcPieces, roundedOutline2, wound2 } from "../geometry/polygons";
import { interpolated, radiansOf } from "../geometry/scalars";
import { triangulateFace } from "../geometry/triangulation";
import { add2, distance3, polar2, rotated2, scale2 } from "../geometry/vectors";
import type { ExtrusionLevel, ExtrusionShape, Quad } from "./mesh-solids-types";

type Point2 = Inputs.Base.Point2;

const QUARTER_TURN = Math.PI / 2;
const QUARTERS = 4;
const FEWEST_ROUNDING_PIECES = 3;
const PIECE_SLACK = 1e-9;
const ON_AXIS = 1e-9;
const SHARE_OF_REACH = 0.99;
const COORDINATES = 3;
const CORNERS = 3;
const EVEN_DIAGONALS = 1e-9;

const pointOf = (positions: readonly number[], corner: number): Inputs.Base.Point3 =>
    [positions[corner * COORDINATES]!, positions[corner * COORDINATES + 1]!, positions[corner * COORDINATES + 2]!];

const pushTriangle = (indices: number[], first: number, second: number, third: number): void => {
    if (first !== second && second !== third && third !== first) {
        indices.push(first, second, third);
    }
};

const pushQuad = (indices: number[], positions: readonly number[], [first, second, third, fourth]: Quad): void => {
    const [across, over] = [[first, third], [second, fourth]].map(([one, other]) => distance3(pointOf(positions, one!), pointOf(positions, other!)));
    if (over! < across! * (1 - EVEN_DIAGONALS)) {
        indices.push(first, second, fourth, second, third, fourth);
    } else {
        indices.push(first, second, third, first, third, fourth);
    }
};

export const revolvedSolid = (profile: readonly Point2[], rounding: number, segments: number): MeshArrays => {
    const widest = profile.reduce((most, [distance]) => Math.max(most, distance), 0);
    const isOnAxis = ([distance]: Readonly<Point2>): boolean => distance <= ON_AXIS * widest;
    const quarter = Math.max(FEWEST_ROUNDING_PIECES, Math.ceil(Math.min(rounding / widest, 1) * segments / QUARTERS));
    const section = roundedOutline2(wound2(profile, true), quarter, point => (isOnAxis(point) ? 0 : rounding));
    const positions: number[] = [];
    const rings = section.map((point): number[] => {
        const first = positions.length / COORDINATES;
        const count = isOnAxis(point) ? 1 : segments;
        for (let side = 0; side < count; side++) {
            positions.push(...(count === 1 ? [0, 0] : polar2(point[0], side / segments * 2 * Math.PI)), point[1]);
        }
        return Array.from({ length: segments }, (_, side) => first + side % count);
    });
    const indices: number[] = [];
    rings.forEach((lower, at) => {
        const upper = rings[(at + 1) % rings.length]!;
        for (let side = 0; side < segments; side++) {
            const next = (side + 1) % segments;
            pushTriangle(indices, lower[side]!, lower[next]!, upper[next]!);
            pushTriangle(indices, lower[side]!, upper[next]!, upper[side]!);
        }
    });
    return { positions, indices };
};

const EVEN: readonly Point2[] = [[0, 1]];

const scaleAt = (scales: readonly Point2[], share: number): number => {
    const after = scales.findIndex(([height]) => height > share);
    if (after <= 0) {
        return scales.at(after)![1];
    }
    const [[from, start], [to, end]] = [scales[after - 1]!, scales[after]!];
    return interpolated(start, end, (share - from) / (to - from));
};

const levelsOf = ({ loops, depth, rounding, twist, segments, scales = EVEN }: ExtrusionShape): ExtrusionLevel[] => {
    const rim = rounding > 0 ? Math.min(rounding, depth / 2, SHARE_OF_REACH * insetReach2(loops)) : 0;
    const straight = depth - 2 * rim;
    const turn = radiansOf(twist);
    const stepsOver = (height: number): number => arcPieces(segments)(Math.abs(turn) * height / depth);
    const pieces = Math.max(FEWEST_ROUNDING_PIECES, Math.ceil(segments / 2), stepsOver(rim * QUARTER_TURN));
    const arc = rim > 0 ? Array.from({ length: pieces }, (_, at) => rim * (1 - Math.cos(at / pieces * QUARTER_TURN))) : [];
    const steps = stepsOver(straight);
    const sides = Array.from({ length: steps + 1 }, (_, at) => rim + at / steps * straight);
    const slack = PIECE_SLACK * depth;
    const asked = scales.map(([height]) => height * depth);
    const between = [...arc, ...sides, ...arc.map(height => depth - height)].filter(height => asked.every(own => Math.abs(own - height) > slack)).sort((one, other) => one - other);
    const heights = [...asked, ...between.filter((height, at) => at === 0 || height - between[at - 1]! > slack)].sort((one, other) => one - other);
    return heights.map(height => {
        const inRim = Math.max(0, rim - Math.min(height, depth - height));
        return { height, inset: rim - Math.sqrt(rim * rim - inRim * inRim), scale: scaleAt(scales, height / depth), turn: turn * height / depth };
    });
};

export const extrudedSolid = (shape: ExtrusionShape): MeshArrays => {
    const { loops } = shape;
    const miters = loops.map(miters2);
    const levels = levelsOf(shape);
    const count = loops.reduce((sum, loop) => sum + loop.length, 0);
    const drawnIn = (inset: number): Point2[][] => loops.map((loop, at) => loop.map((point, corner) => add2(point, scale2(miters[at]![corner]!, inset))));
    const positions = levels.flatMap(({ height, inset, scale, turn }) => drawnIn(inset).flat().flatMap(point => [...rotated2(scale2(point, scale), turn), height]));
    let next = 0;
    const base = loops.map(loop => loop.map(() => next++));
    const indices: number[] = [];
    for (let level = 0; level + 1 < levels.length; level++) {
        base.forEach(loop => loop.forEach((corner, at) => {
            const [low, high] = [level * count, (level + 1) * count];
            const after = loop[(at + 1) % loop.length]!;
            pushQuad(indices, positions, [low + corner, low + after, high + after, high + corner]);
        }));
    }
    const lid = triangulateFace(drawnIn(levels[0]!.inset).flat().flatMap(point => [...point, 0]), base);
    const top = (levels.length - 1) * count;
    for (let at = 0; at < lid.length; at += CORNERS) {
        indices.push(lid[at]!, lid[at + 2]!, lid[at + 1]!, top + lid[at]!, top + lid[at + 1]!, top + lid[at + 2]!);
    }
    return { positions, indices };
};
