import type { Vec2 } from "./outline-types";

/** The directions a rim counts in: counterclockwise from `from`, `span` radians wide. */
export interface HullRange { from: number; span: number }

/**
 * Something the hull wraps: a point, or a disc of `radius` about `center` whose rim counts only
 * where its outward direction lies in `range`, which is how a circular arc takes part; a full circle
 * has no range.
 */
export type HullPart =
    | { kind: "point"; at: Vec2 }
    | { kind: "disc"; center: Vec2; radius: number; range?: HullRange };

export interface HullRun { part: HullPart; from: number; to: number }

export interface HullEvent { turn: number; part: HullPart }
