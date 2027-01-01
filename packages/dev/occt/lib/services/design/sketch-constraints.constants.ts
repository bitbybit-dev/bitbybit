import type { CommandParts } from "./sketch-constraints-types";

export const ORIGIN = "origin";
export const X_AXIS = "xAxis";
export const Y_AXIS = "yAxis";
export const SKETCH_AXES: readonly string[] = [X_AXIS, Y_AXIS];
export const SKETCH_GROUND: readonly string[] = [ORIGIN, ...SKETCH_AXES];
export const START_AT_ORIGIN = [0, 0] as const;
export const CLOSED = "closed";
export const OF_A_LENGTH: readonly string[] = ["length", "equal", "midpoint", "symmetric"];
export const ALONG = ["distanceX", "distanceY"] as const;
export const SWEEPS_OF_A_BULGE = 4;
export const DECIMAL = 10;
export const KEPT_DIGITS = 14;
export const NEAREST_TO_AN_END = 0.1;
export const DRAWN_APART = 1e-8;
export const MOST_REDRAWN = 4;

const LINE: CommandParts = { kind: "line", points: ["start", "end"] };
const ARC: CommandParts = { kind: "arc", points: ["start", "end", "centre"] };
const NOTHING: CommandParts = { points: [] };

export const COMMAND_PARTS: Readonly<Record<string, CommandParts>> = {
    line: LINE,
    hLine: LINE,
    vLine: LINE,
    polarLine: LINE,
    tangentLine: LINE,
    close: LINE,
    threePointArc: ARC,
    tangentArc: ARC,
    sagittaArc: ARC,
    bulgeArc: ARC,
    quadratic: { points: ["start", "end", "control"] },
    cubic: { points: ["start", "end", "control1", "control2"] },
    filletCorner: NOTHING,
    chamferCorner: NOTHING,
    circle: { kind: "circle", points: ["centre"] },
    gear: { points: ["centre"] },
    rack: { points: ["start"] },
};
