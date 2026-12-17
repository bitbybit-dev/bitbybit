import type * as Inputs from "../../../inputs";
import { add3, scale3, subtract3, vectorAt } from "../geometry/vectors";
import { COORDINATES_3D, EDGE_TANGENT_WEIGHT, EDGE_WEIGHT_SUM, OUTER_LABEL, TWIST_BEND_DIVISOR } from "./subd.constants";
import type { PatchNet, SideSlot } from "./subd-types";

type Vec3 = Inputs.Base.Vector3;

const ZERO: Vec3 = [0, 0, 0];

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

export const smoothCornerInto = (nets: PatchNet[], sectors: readonly SideSlot[], last: number): void => {
    const count = sectors.length;
    const sectorAt = (at: number): SideSlot => sectors[((at % count) + count) % count]!;
    const indexOf = (sector: number, a: number, b: number): [Float64Array, number] => {
        const { face, slot } = sectorAt(sector);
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
    const sectorsList = Array.from({ length: count }, (_, at) => at);
    const turn = (2 * Math.PI) / count;
    const corner = read(0, 0, 0);
    const firsts = sectorsList.map((at) => read(at, 1, 0));
    const seconds = sectorsList.map((at) => read(at, 2, 0));
    const outers = sectorsList.map((at) => read(at, OUTER_LABEL, 0));
    const edgeFirsts = sectorsList.map((edge) => add3(corner, sumOf(sectorsList.map((other) => scale3(subtract3(firsts[other]!, corner), (2 / count) * Math.cos(turn * (edge - other)))))));
    const lift = count % 2 === 0 ? scale3(sumOf(outers.map((outer, at) => scale3(outer, alternating(at)))), 1 / count) : ZERO;
    const edgeOuters = outers.map((outer, at) => subtract3(outer, scale3(lift, alternating(at))));
    const edgeSeconds = sectorsList.map((at) => scale3(subtract3(add3(edgeOuters[at]!, scale3(edgeFirsts[at]!, EDGE_TANGENT_WEIGHT)), scale3(corner, 2)), 1 / EDGE_WEIGHT_SUM));
    const bend = Math.cos(turn) / TWIST_BEND_DIVISOR;
    const pulls = sectorsList.map((at) => add3(edgeFirsts[at]!, scale3(subtract3(edgeOuters[at]!, edgeSeconds[at]!), bend)));
    const twists = sectorsList.map((sector) => sumOf(sectorsList.map((step) => scale3(pulls[(((sector - step) % count) + count) % count]!, twistWeight(count, step)))));
    sectorsList.forEach((edge) => {
        const outerShift = subtract3(edgeOuters[edge]!, outers[edge]!);
        const secondShift = subtract3(edgeSeconds[edge]!, seconds[edge]!);
        const placed: readonly [number, Vec3][] = [[1, edgeFirsts[edge]!], [2, edgeSeconds[edge]!], [OUTER_LABEL, edgeOuters[edge]!]];
        placed.forEach(([label, value]) => {
            write(edge, label, 0, value);
            write(edge - 1, 0, label, value);
        });
        shift(edge, 2, 1, secondShift);
        shift(edge - 1, 1, 2, secondShift);
        shift(edge, OUTER_LABEL, 1, outerShift);
        shift(edge - 1, 1, OUTER_LABEL, outerShift);
        write(edge, 1, 1, twists[edge]!);
    });
};
