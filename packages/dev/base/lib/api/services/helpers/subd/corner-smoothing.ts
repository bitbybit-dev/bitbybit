import type * as Inputs from "../../../inputs";
import { add3, scale3, subtract3, vectorAt } from "../geometry/vectors";
import { COORDINATES_3D, EDGE_TANGENT_WEIGHT, EDGE_WEIGHT_SUM, OUTER_LABEL, TWIST_BEND_DIVISOR } from "./subd.constants";
import type { EdgePoles, FanPoles, PatchNet, SideSlot } from "./subd-types";

type Vec3 = Inputs.Base.Vector3;

const ZERO: Vec3 = [0, 0, 0];
const FIRST_LABEL = 1;
const SECOND_LABEL = 2;

const sumOf = (vectors: readonly Vec3[]): Vec3 => vectors.reduce(add3, ZERO);

const turnedLabels = (slot: number, a: number, b: number, last: number): [number, number] => {
    const turned: readonly [number, number][] = [[a, b], [last - b, a], [last - a, last - b], [b, last - a]];
    return turned[slot]!;
};

const poleIndexOf = (net: PatchNet, slot: number, a: number, b: number, last: number): number => {
    const [u, v] = turnedLabels(slot, a, b, last);
    return net.labelsU.get(u)! * net.form.countV + net.labelsV.get(v)!;
};

const alternating = (at: number): number => (at % 2 === 0 ? 1 : -1);

const twistWeight = (count: number, step: number): number => (count % 2 === 0 ? alternating(step) * (1 - (2 * step) / count) : alternating(step));

const fanPolesOf = (nets: PatchNet[], sectors: readonly SideSlot[], last: number): FanPoles => {
    const count = sectors.length;
    const indexOf = (sector: number, a: number, b: number): [Float64Array, number] => {
        const { face, slot } = sectors[((sector % count) + count) % count]!;
        return [nets[face]!.form.points, poleIndexOf(nets[face]!, slot, a, b, last)];
    };
    const read = (sector: number, a: number, b: number): Vec3 => {
        const [points, index] = indexOf(sector, a, b);
        return vectorAt(points, index);
    };
    const write = (sector: number, a: number, b: number, value: Vec3): void => {
        const [points, index] = indexOf(sector, a, b);
        points.set(value, index * COORDINATES_3D);
    };
    const shift = (sector: number, a: number, b: number, by: Vec3): void => write(sector, a, b, add3(read(sector, a, b), by));
    return { read, write, shift };
};

const edgePolesOf = (poles: FanPoles, edge: number, count: number): EdgePoles => {
    const at = (label: number): Vec3 => (edge < count ? poles.read(edge, label, 0) : poles.read(count - 1, 0, label));
    return { first: at(FIRST_LABEL), second: at(SECOND_LABEL), outer: at(OUTER_LABEL) };
};

const placeOnEdge = (poles: FanPoles, edge: number, label: number, value: Vec3): void => {
    poles.write(edge, label, 0, value);
    poles.write(edge - 1, 0, label, value);
};

const reshapeEdgeInto = (poles: FanPoles, edge: number, before: EdgePoles, after: EdgePoles): void => {
    const secondShift = subtract3(after.second, before.second);
    const outerShift = subtract3(after.outer, before.outer);
    placeOnEdge(poles, edge, FIRST_LABEL, after.first);
    placeOnEdge(poles, edge, SECOND_LABEL, after.second);
    placeOnEdge(poles, edge, OUTER_LABEL, after.outer);
    poles.shift(edge, SECOND_LABEL, 1, secondShift);
    poles.shift(edge - 1, 1, SECOND_LABEL, secondShift);
    poles.shift(edge, OUTER_LABEL, 1, outerShift);
    poles.shift(edge - 1, 1, OUTER_LABEL, outerShift);
};

const cosineFan = (corner: Vec3, firsts: readonly Vec3[], turn: number): Vec3[] => {
    const count = firsts.length;
    return firsts.map((_, edge) => add3(corner, sumOf(firsts.map((first, other) => scale3(subtract3(first, corner), (2 / count) * Math.cos(turn * (edge - other)))))));
};

const heldEndsFan = (corner: Vec3, firsts: readonly Vec3[], turn: number): Vec3[] => {
    const last = firsts.length - 1;
    const along = subtract3(firsts[0]!, corner);
    const inner = firsts.slice(1, last).map((first, at) => ({ first, cosine: Math.cos(turn * (at + 1)), sine: Math.sin(turn * (at + 1)) }));
    const across = scale3(sumOf(inner.map(({ first, cosine, sine }) => scale3(subtract3(subtract3(first, corner), scale3(along, cosine)), sine))), 1 / inner.reduce((sum, { sine }) => sum + sine * sine, 0));
    return [firsts[0]!, ...inner.map(({ cosine, sine }) => add3(corner, add3(scale3(along, cosine), scale3(across, sine)))), firsts[last]!];
};

const quadraticEdgeOf = (corner: Vec3, first: Vec3, outer: Vec3): EdgePoles => ({ first, second: scale3(subtract3(add3(outer, scale3(first, EDGE_TANGENT_WEIGHT)), scale3(corner, 2)), 1 / EDGE_WEIGHT_SUM), outer });

const pullOf = (edge: EdgePoles, turn: number): Vec3 => add3(edge.first, scale3(subtract3(edge.outer, edge.second), Math.cos(turn) / TWIST_BEND_DIVISOR));

const chainedTwists = (pulls: readonly Vec3[], raw: readonly Vec3[]): Vec3[] => {
    const particular: Vec3[] = [ZERO];
    pulls.forEach((pull, at) => particular.push(subtract3(scale3(pull, 2), particular[at]!)));
    const offset = scale3(sumOf(raw.map((twist, face) => scale3(subtract3(twist, particular[face]!), alternating(face)))), 1 / raw.length);
    return particular.map((twist, face) => add3(twist, scale3(offset, alternating(face))));
};

export const smoothCornerInto = (nets: PatchNet[], sectors: readonly SideSlot[], last: number): void => {
    const poles = fanPolesOf(nets, sectors, last);
    const count = sectors.length;
    const sectorsList = Array.from({ length: count }, (_, at) => at);
    const turn = (2 * Math.PI) / count;
    const corner = poles.read(0, 0, 0);
    const edges = sectorsList.map((edge) => edgePolesOf(poles, edge, count));
    const edgeFirsts = cosineFan(corner, edges.map(({ first }) => first), turn);
    const lift = count % 2 === 0 ? scale3(sumOf(edges.map(({ outer }, at) => scale3(outer, alternating(at)))), 1 / count) : ZERO;
    const reshaped = edges.map(({ outer }, at) => quadraticEdgeOf(corner, edgeFirsts[at]!, subtract3(outer, scale3(lift, alternating(at)))));
    const pulls = reshaped.map((edge) => pullOf(edge, turn));
    const twists = sectorsList.map((sector) => sumOf(sectorsList.map((step) => scale3(pulls[(((sector - step) % count) + count) % count]!, twistWeight(count, step)))));
    sectorsList.forEach((edge) => {
        reshapeEdgeInto(poles, edge, edges[edge]!, reshaped[edge]!);
        poles.write(edge, 1, 1, twists[edge]!);
    });
};

export const smoothSectorInto = (nets: PatchNet[], sectors: readonly SideSlot[], last: number, angle: number, endsHeld: boolean): void => {
    const poles = fanPolesOf(nets, sectors, last);
    const count = sectors.length;
    const turn = angle / count;
    const corner = poles.read(0, 0, 0);
    const edges = Array.from({ length: count + 1 }, (_, edge) => edgePolesOf(poles, edge, count));
    const firsts = edges.map(({ first }) => first);
    const fanned = endsHeld ? heldEndsFan(corner, firsts, turn) : cosineFan(corner, firsts.slice(0, count), turn);
    const inner = Array.from({ length: count - 1 }, (_, at) => at + 1);
    const reshaped = inner.map((edge) => quadraticEdgeOf(corner, fanned[edge]!, edges[edge]!.outer));
    inner.forEach((edge, at) => reshapeEdgeInto(poles, edge, edges[edge]!, reshaped[at]!));
    if (!endsHeld) {
        placeOnEdge(poles, 0, FIRST_LABEL, fanned[0]!);
    }
    const raw = sectors.map((_, face) => poles.read(face, 1, 1));
    chainedTwists(reshaped.map((edge) => pullOf(edge, turn)), raw).forEach((twist, face) => poles.write(face, 1, 1, twist));
};
