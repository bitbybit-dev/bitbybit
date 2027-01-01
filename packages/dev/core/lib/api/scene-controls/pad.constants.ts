import type { Base } from "@bitbybit-dev/base";
import type { PadAxis, PadGrasp } from "./pad-types";

export const AXES: readonly PadAxis[] = [0, 1];

export const NO_GRASP: PadGrasp = { slide: undefined, side: 0 };

export const PAD = {
    leastPixels: 1e-6,
    reach: 20, reachCoarse: 32, gripRoom: 18, insideDistance: 24, awake: 0.4,
    edgeOn: 0.12, pull: 10, stick: 0.82, shownTolerance: 0.005,
    cross: 7, crossLine: 1.2, crossAlpha: 0.75, halo: 3.2, haloAlpha: 0.3, frame: 1, frameAlpha: 0.35, frameCorner: 0.12, line: 1.2, farAlpha: 0.22,
    gridReach: 3, gridRoom: 14, gridDot: 1.1, gridAlpha: 0.5, mark: 3.5, markLine: 1, markAlpha: 0.7, ghost: 5, ghostAlpha: 0.5, labelOut: 14, outline: 1.3,
} as const;

export const SURFACE = { grid: 9, nudge: 1e-3, damping: 1e-3, trust: 4, rounds: 10, enough: 0.05, same: 2, neighbours: 2.5, inside: 3, grazing: 0.05, pieces: 16, cornerPieces: 3 } as const;

export const NO_WAY: Base.Vector3 = [1, 0, 0];

export const GRID: readonly Base.Vector2[] = Array.from({ length: SURFACE.grid ** 2 }, (_, index) => [(index % SURFACE.grid + 1 / 2) / SURFACE.grid, (Math.floor(index / SURFACE.grid) + 1 / 2) / SURFACE.grid]);
