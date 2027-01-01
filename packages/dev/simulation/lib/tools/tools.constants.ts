import type { Look } from "./tools-types";

export const TOOL_POINT = "tcp";
export const MOUNT = "base";
export const HOLDER = "holder";
export const CUTTER = "cutter";
export const SEAT = "seat";
export const FLANGE = "tool";
export const PALM = "palm";

export const ANODISED: Look = { color: "#2c2f34", metallic: 0.55, roughness: 0.5 };
export const ALUMINIUM: Look = { color: "#c9cdd1", metallic: 0.85, roughness: 0.38 };
export const STEEL: Look = { color: "#a9adb2", metallic: 0.95, roughness: 0.28 };
export const DARK_STEEL: Look = { color: "#4b4f55", metallic: 0.9, roughness: 0.36 };
export const CARBIDE: Look = { color: "#6f6a78", metallic: 0.95, roughness: 0.24 };
export const RUBBER: Look = { color: "#1b1c1e", metallic: 0, roughness: 0.85 };
export const SILICONE: Look = { color: "#3f5f7d", metallic: 0, roughness: 0.55 };
export const CERAMIC: Look = { color: "#ece7dc", metallic: 0, roughness: 0.45 };
export const DIAMOND: Look = { color: "#8a7a55", metallic: 0.6, roughness: 0.6 };
export const GLOWING: Look = { color: "#ff5a1f", metallic: 0, roughness: 0.4 };
export const ACCENT: Look = { color: "#d9a441", metallic: 0.2, roughness: 0.45 };

export const KEPT_DIGITS = 6;

export const GRIPPER = {
    fingersFrom: 0.6, flange: { radius: 0.21, to: 0.07 }, housing: { depth: 0.36, more: 0.3, from: 0.07, to: 0.5, corner: 0.06, rounding: 0.018 },
    stripe: { from: 0.12, to: 0.135, out: 0.004 }, rail: { depth: 0.15, to: 0.535, share: 0.94 }, carriage: { depth: 0.27, thickness: 0.2, from: 0.52, to: 0.64 },
    finger: { depth: 0.15, thickness: 0.075, root: 0.13, slopeTo: 0.78 }, pad: { depth: 0.14, thickness: 0.018, from: 0.8 }, rounding: 0.01, bolt: { radius: 0.017, height: 0.012, across: 0.09 },
} as const;

export const SUCTION = {
    longest: 3, plate: { radius: 0.24, to: 0.06 }, neck: { radius: 0.12, to: 0.13 }, stem: 0.075, fitting: { radius: 0.05, length: 0.24, at: 0.24, collar: 0.065, rounding: 0.0075 },
    cup: { height: 0.8, most: 0.55, nut: 0.34, nutHeight: 0.24 }, rounding: 0.03,
    bellows: [[0.2, 0], [0.34, 0], [0.34, 0.12], [0.48, 0.24], [0.36, 0.38], [0.5, 0.54], [0.36, 0.7], [0.4, 0.78], [0.5, 1], [0.46, 1], [0.34, 0.86], [0, 0.8]],
} as const;

export const SPINDLE = {
    plate: { side: 1.36, thickness: 0.1, corner: 0.16 }, gap: 0.16, collar: { side: 1.18, share: 0.34, at: -0.06, corner: 0.14 },
    cheek: { out: 0.04, in: 0.05, foot: 0.32, over: 0.4, corner: 0.05 }, body: { from: -0.45, to: 0.3, grooves: [-0.41, -0.375, -0.34, -0.305], groove: 0.009, deep: 0.03 },
    cap: 0.47, plug: { radius: 0.11, length: 0.14, across: 0.22 }, nose: { radius: 0.31, to: 0.43 }, ring: { radius: 0.34, from: 0.4, to: 0.44 }, shaft: 0.27, socket: { radius: 0.16, tip: 0.15, depth: 0.065 },
    bolt: { radius: 0.045, height: 0.035, across: 0.44, along: 0.11 }, rounding: 0.02,
} as const;

export const COLLAR = {
    height: 0.6, groove: [0.3, 0.43, 0.77, 0.9], deep: 0.16, cone: { radius: 0.6, tip: 0.56, length: 0.6 }, rounding: 0.03, longest: 0.75, least: 1.3,
} as const;

export const CHANGER = {
    rim: 0.5, waist: 0.44, lip: 0.22, nose: { radius: 0.2, length: 0.25 }, pin: { radius: 0.035, length: 0.3, across: 0.35 }, neck: { radius: 0.4, from: 0.35, to: 0.75 }, hole: 0.21,
    rounding: 0.012, block: { from: 0.4, to: 0.72, width: 0.42, corner: 0.03 }, plug: { radius: 0.035, length: 0.06, across: [-0.13, 0, 0.13] }, onRobot: [0.12, 0.96], onTool: [0.06, 0.96],
} as const;

export const END_MILL = {
    cutting: 4.5, least: 0.35, most: 0.5, widest: 1.5, holder: 0.2, stoutest: 2, nut: { from: 0.58, radius: 1.08, slots: 12, slot: 0.09 }, nose: 0.86,
    fluted: 0.7, rounding: 0.05,
} as const;

export const FLUTES = {
    segments: 12,
    sections: {
        two: [[0, 1], [0.03, 0.84], [0.08, 0.66], [0.18, 0.54], [0.3, 0.55], [0.42, 0.66], [0.54, 0.82], [0.66, 0.92], [0.78, 0.97], [0.88, 0.99], [0.94, 1]],
        three: [[0, 1], [0.05, 0.86], [0.15, 0.66], [0.3, 0.55], [0.5, 0.57], [0.67, 0.76], [0.77, 0.97], [0.88, 1], [0.94, 1]],
    },
    flat: { count: 3, section: "three", helix: 30 }, bullNose: { count: 3, section: "three", helix: 30 },
    ball: { count: 2, section: "two", helix: 30 }, taper: { count: 2, section: "two", helix: 20 }, vBit: { count: 2, section: "two", helix: 5 },
} as const;

export const MILL_TIP = { widestAngle: 179, steps: 10, least: 0.001, edge: 0.02 } as const;

export const SAW = {
    arbor: 0.16, leastArbor: 10, hub: { top: 0.09, neck: 0.8, widest: 0.65 }, clamp: { radius: 0.17, thickness: 0.018 }, nut: { radius: 0.06, height: 0.035 },
    segments: 20, slot: { half: 1.1, deep: 0.055, share: 0.35 }, diamond: { height: 0.022, wider: 1.4 }, rounding: 0.006, arc: 3,
} as const;

export const BOW = { turn: 80, deepest: 1.6 } as const;

export const HOT_WIRE = {
    beam: 0.036, tip: 0.7, corner: 0.35, rounding: 0.12, flange: { radius: 0.075, thickness: 0.016 }, gusset: 0.13, gussetThickness: 0.35,
    collar: { radius: 0.5, height: 0.25 }, post: { radius: 0.32, height: 1 }, clamp: { radius: 0.16, from: 0.85, to: 1.35 }, terminal: { radius: 0.2, length: 0.7 },
    coil: { radius: 0.24, rings: 7, pitch: 0.13, thickness: 0.07, from: 1.3 }, spot: { length: 6, thicker: 1.3 },
} as const;

export const DIAMOND_WIRE = {
    wheel: {
        radius: 0.11, width: 0.032, seat: 0.88, lining: 0.05, groove: 0.5, rim: 0.76, hole: 0.13, holes: 5, around: 0.52, segments: 64,
        web: 0.4, hub: { radius: 0.27, half: 0.62, rounding: 0.03 }, axle: { radius: 0.13, half: 1 },
    },
    flange: { radius: 0.11, thickness: 0.025 }, block: { half: 0.12, front: 0.09, height: 0.075 }, beam: 0.08, arm: 0.066, plate: 0.045, gap: 0.012, corner: 0.02, rounding: 0.005, near: 0.235, clear: 0.045,
    motor: { radius: 0.075, length: 0.19, cap: 0.022, lid: 0.94, ribs: 7, rib: 0.008, out: 0.007, box: { length: 0.08, width: 0.06, height: 0.03, at: 0.09 } },
    cable: { share: 0.5, around: 8 }, bead: { length: 1.1, every: 3.2, most: 120, segments: 12 }, spot: { length: 1.6, thicker: 1.1 },
} as const;
