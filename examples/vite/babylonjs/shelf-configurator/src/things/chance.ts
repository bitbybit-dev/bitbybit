import type { Chance } from "./things-types";

export function chanceOf(text: string): Chance {
    let seed = 2166136261;
    for (const letter of text) {
        seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
    }
    return (low = 0, high = 1) => {
        seed = (seed + 0x6d2b79f5) | 0;
        let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
        return low + (high - low) * (((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296);
    };
}
