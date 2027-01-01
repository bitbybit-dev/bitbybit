import type { Look } from "../tools/tools-types";

export const FIRST_PLACE = "place 1";
export const GRIP = "grip";
export const TOP = "top";
export const HANDS = ["tcp", "holder", "tool"] as const;
export const NAME_END = ": ";
export const LOOSE = "loose";

export const OWN_PACES = { speed: Infinity, turnSpeed: Infinity } as const;
export const EASED_STATIONS = 16;
export const LEAST_SECONDS = 0.001;
export const MOST_STRAIGHT_STATIONS = 500;
export const PEAK_OF_EASED = Math.PI / 2;
export const MOST_PLACES = 100;
export const FEWEST_FORK = 0.6;

export const PAINT: Look = { color: "#3b4148", metallic: 0.25, roughness: 0.55 };
export const PLATE: Look = { color: "#b4b9be", metallic: 0.8, roughness: 0.42 };
export const FEET: Look = { color: "#1d1f22", metallic: 0, roughness: 0.8 };

export const RACK_BODIES = {
    tools: { arm: 0.032, thickness: 0.012, beam: 0.08, post: 0.08, foot: 0.26 },
    cutters: { arm: 0.012, thickness: 0.004, beam: 0.04, post: 0.06, foot: 0.22 },
} as const;

export const RACK = {
    arc: 24, tip: 0.55, chamfer: 0.4, above: 0.5, postsApart: 20, footHeight: 0.06, bolt: { radius: 0.045, height: 0.035, across: 0.38 }, corner: 0.12, rounding: 0.03,
    cap: 0.12, plate: { width: 0.7, height: 0.5, thickness: 0.05 }, rib: { deep: 0.55, high: 0.38, thickness: 0.8 },
} as const;

export const TABLE = { top: 0.04, corner: 0.02, rounding: 0.004, leg: 0.06, inset: 0.03, beam: 0.05, beamGap: 0.012, most: { beam: 1 / 2, beamGap: 1 / 4, foot: 1 / 4 }, beamWidth: 2 / 3, foot: { radius: 0.028, height: 0.02 }, mark: { inner: 0.046, outer: 0.05, dot: 0.005, height: 0.0008 } } as const;

export const PEDESTAL = { plate: 0.06, most: 0.2, corner: 0.08, rounding: 0.012, column: 0.32, rib: { count: 4, out: 0.47, thickness: 0.035, up: 0.75, rounding: 1 / 8 }, bolt: { radius: 0.03, height: 0.03, across: 0.41 }, segments: 64 } as const;

export const PART = { corner: 0.03, look: { metallic: 0, roughness: 0.65 } } as const;
