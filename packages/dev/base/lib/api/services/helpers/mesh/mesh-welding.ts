import type { WeldedCorners } from "../helper-types";
import {
    COORDINATES_OF_A_POINT, FREE_SLOT, HIGH_BITS_SHIFT, MIDDLE_BITS_SHIFT, MIXED_SPREAD, SLOTS_PER_CORNER, X_SPREAD, Y_SPREAD, Z_SPREAD,
} from "./mesh-welding.constants";

const slotOf = (bits: Uint32Array, at: number, mask: number): number => {
    const mixed = Math.imul(bits[at]!, X_SPREAD) ^ Math.imul(bits[at + 1]!, Y_SPREAD) ^ Math.imul(bits[at + 2]!, Z_SPREAD);
    const spread = Math.imul(mixed ^ (mixed >>> HIGH_BITS_SHIFT), MIXED_SPREAD);
    return (spread ^ (spread >>> MIDDLE_BITS_SHIFT)) & mask;
};

const isSamePoint = (bits: Uint32Array, at: number, kept: Uint32Array, keptAt: number): boolean =>
    bits[at] === kept[keptAt] && bits[at + 1] === kept[keptAt + 1] && bits[at + 2] === kept[keptAt + 2];

export function weldedCorners(corners: Float32Array): WeldedCorners {
    const count = Math.floor(corners.length / COORDINATES_OF_A_POINT);
    const values = corners.map(value => value + 0);
    const bits = new Uint32Array(values.buffer);
    const kept = new Float32Array(count * COORDINATES_OF_A_POINT);
    const keptBits = new Uint32Array(kept.buffer);
    const mask = 2 ** Math.ceil(Math.log2(Math.max(1, count * SLOTS_PER_CORNER))) - 1;
    const slots = new Uint32Array(mask + 1).fill(FREE_SLOT);
    const indices = new Uint32Array(count);
    let points = 0;
    for (let corner = 0; corner < count; corner++) {
        const at = corner * COORDINATES_OF_A_POINT;
        let slot = slotOf(bits, at, mask);
        while (slots[slot] !== FREE_SLOT && !isSamePoint(bits, at, keptBits, slots[slot]! * COORDINATES_OF_A_POINT)) {
            slot = (slot + 1) & mask;
        }
        if (slots[slot] === FREE_SLOT) {
            slots[slot] = points;
            kept.set(values.subarray(at, at + COORDINATES_OF_A_POINT), points * COORDINATES_OF_A_POINT);
            points++;
        }
        indices[corner] = slots[slot]!;
    }
    return { positions: kept.slice(0, points * COORDINATES_OF_A_POINT), indices };
}
