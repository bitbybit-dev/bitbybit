import type { StrokeRow } from "./scene-strokes-types";

export const STARTING_VERTICES = 4096;
export const STARTING_INDICES = 16384;
export const POSITION_SIZE = 3;
export const COLOR_SIZE = 4;

export const EDGE_SOFTNESS = 0.9;
export const EDGE_INSET = 0.3;
export const DISC_SOFTNESS = 0.7;
export const DISC_INSET = 0.5;
export const RING_SOFTNESS = 0.8;

export const GLOW_ROWS: readonly StrokeRow[] = [[-1, 0], [-0.5, 0.18], [-0.2, 0.55], [0, 1], [0.2, 0.55], [0.5, 0.18], [1, 0]];
export const HALO_ROWS: readonly StrokeRow[] = [[0, 1], [0.25, 0.6], [0.55, 0.2], [1, 0]];
export const LEAST_GLOW = 0.02;

export const LEAST_DISC_SIDES = 20;
export const MOST_DISC_SIDES = 56;
export const DISC_SIDES_PER_PIXEL = 1.6;
export const ARC_STEP = 0.06;

export const HEAD_CORNERS = 3;
export const HEAD_SIDES: readonly (readonly [corner: number, next: number])[] = [[1, 3], [3, 5], [5, 1]];
