import type { Look } from "../tools/tools-types";

export const SHELL: Look = { color: "#e9ebed", metallic: 0.05, roughness: 0.32 };
export const JOINTED: Look = { color: "#33373d", metallic: 0.5, roughness: 0.42 };
export const SOFT: Look = { color: "#1f2226", metallic: 0, roughness: 0.8 };
export const VISOR: Look = { color: "#0c0e12", metallic: 0.3, roughness: 0.08 };
export const ACCENTED: Look = { color: "#2f8fd8", metallic: 0.2, roughness: 0.35 };

export const ROUND = { segments: 48, corner: 10 } as const;

export const PELVIS = {
    outline: [0.19, 0.27], corner: 0.085, from: 0.845, to: 1.0, rounding: 0.05, scales: [[0, 0.8], [0.45, 1], [1, 0.86]],
    belly: { outline: [0.15, 0.2], corner: 0.07, from: 0.98, to: 1.12, rounding: 0.03 },
} as const;

export const CHEST = {
    outline: [0.2, 0.29], corner: 0.09, from: 1.095, to: 1.475, rounding: 0.055, scales: [[0, 0.78], [0.3, 0.86], [0.72, 1], [1, 0.84]],
    band: { from: 1.15, to: 1.162, out: 1.02, share: 0.82 }, badge: { radii: [0.019, 0.026], at: 1.35, from: 0.088, to: 0.1025 }, core: 0.019,
    shoulder: { radius: 0.045, from: 0.115, to: 0.165 },
} as const;

export const NECK = { radius: 0.04, from: 1.455, to: 1.56, rounding: 0.008 } as const;

export const HEAD = {
    outline: [0.19, 0.148], corner: 0.072, from: 1.535, to: 1.75, rounding: 0.06, scales: [[0, 0.72], [0.4, 0.96], [0.65, 1], [1, 0.86]],
    visor: { outline: [0.19, 0.128], corner: 0.06, from: 1.625, to: 1.682, rounding: 0.022, ahead: 0.008 },
} as const;

export const UPPER_ARM = { profile: [[0.036, 1.145], [0.045, 1.3], [0.049, 1.4], [0.04, 1.452]], rounding: 0.02 } as const;
export const FOREARM = { profile: [[0.036, 1.002], [0.042, 1.06], [0.036, 1.105]], rounding: 0.012 } as const;
export const CUFF = { profile: [[0.026, 0.872], [0.035, 0.994]], rounding: 0.01 } as const;
export const THIGH = { profile: [[0.048, 0.54], [0.063, 0.7], [0.071, 0.83], [0.055, 0.905]], rounding: 0.03 } as const;
export const SHIN = { profile: [[0.034, 0.115], [0.044, 0.28], [0.05, 0.385], [0.042, 0.465]], rounding: 0.018 } as const;

export const HUBS = {
    "upper arm": [], forearm: [[1.12, 0.036, 0.074]], cuff: [], hand: [[0.86, 0.022, 0.05]], thigh: [], shin: [[0.5, 0.05, 0.1]], heel: [[0.08, 0.033, 0.07]],
} as const;
export const HUB = { rounding: 0.006, ring: 0.66, out: 0.003 } as const;

export const HAND = {
    palm: { outline: [0.072, 0.03], corner: 0.012, from: 0.775, to: 0.848, rounding: 0.01 }, fingers: { across: [-0.027, -0.009, 0.009, 0.027], radius: 0.0082, lengths: [0.062, 0.074, 0.078, 0.07] },
    thumb: { radius: 0.0095, length: 0.06, at: [0.034, 0.83], lean: [0.55, -0.83] }, touching: { outline: [0.08, 0.032], from: 0.7, to: 0.848 },
} as const;

export const SHOE = {
    sole: { outline: [[-0.058, -0.03], [0.05, -0.042], [0.13, -0.046], [0.183, -0.03], [0.183, 0.03], [0.13, 0.046], [0.05, 0.042], [-0.058, 0.03]], corner: 0.028, to: 0.022, rounding: 0.006 },
    upper: { outline: [[-0.054, -0.034], [0.12, -0.041], [0.176, -0.028], [0.176, 0.028], [0.12, 0.041], [-0.054, 0.034]], corner: 0.03, from: 0.016, to: 0.078, rounding: 0.02, scales: [[0, 1], [0.35, 0.96], [1, 0.58]] },
    touching: { length: [-0.055, 0.18], width: 0.084, to: 0.03 },
} as const;
