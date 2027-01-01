import type { Base } from "@bitbybit-dev/base";
import { base, inRadians } from "../kinematics/geometry";
import { QUARTER_TURN } from "../kinematics/kinematics.constants";
import type { EndMillSizes, MillTip } from "./tools-types";
import { MILL_TIP } from "./tools.constants";

type Point2 = Base.Point2;

export const TIPS: Readonly<Record<EndMillSizes["tip"], (sizes: EndMillSizes) => MillTip>> = {
    flat: ({ diameter }) => ({ end: diameter / 2, corner: 0, slope: 0 }),
    ball: ({ diameter }) => ({ end: diameter / 2, corner: diameter / 2, slope: 0 }),
    bullNose: ({ diameter, cornerRadius }) => ({ end: diameter / 2, corner: cornerRadius, slope: 0 }),
    taper: ({ tipDiameter, cornerRadius, angle }) => ({ end: tipDiameter / 2, corner: cornerRadius, slope: angle / 2 }),
    vBit: ({ angle }) => ({ end: 0, corner: 0, slope: angle / 2 }),
};

export const tipOf = (sizes: EndMillSizes): MillTip => TIPS[sizes.tip](sizes);

const upTheCorner = ({ end, corner }: MillTip, turn: number): Point2 => {
    const number = inRadians(turn);
    return [end - corner + corner * base.math.sin({ number }), corner * (1 - base.math.cos({ number }))];
};

const partWay = ([out, up]: Point2, [farther, higher]: Point2, t: number): Point2 => [base.math.lerp({ start: out, end: farther, t }), base.math.lerp({ start: up, end: higher, t })];

const upTheSide = (from: Point2, slope: number, radius: number): Point2[] => {
    const number = inRadians(slope);
    const [out, up] = from;
    const edge: Point2 = [radius, up + (radius - out) / base.math.tan({ number })];
    const length = (radius - out) / base.math.sin({ number });
    const near = Math.min(MILL_TIP.edge * radius, length / 2);
    return [partWay(edge, from, near / length), edge, [radius, edge[1] + near]];
};

export const tipProfile = (tip: MillTip, radius: number): Point2[] => {
    const { corner, slope } = tip;
    const steps = corner === 0 ? 0 : MILL_TIP.steps;
    const rounded = Array.from({ length: steps + 1 }, (_, at) => upTheCorner(tip, steps === 0 ? 0 : (QUARTER_TURN - slope) * at / steps));
    return slope === 0 ? rounded : [...rounded, ...upTheSide(rounded.at(-1)!, slope, radius)];
};

const cutOff = (profile: readonly Point2[], length: number): Point2[] => {
    const next = profile.findIndex(([, up]) => up >= length);
    if (next < 1) {
        return [...profile];
    }
    const [below, above] = [profile[next - 1]!, profile[next]!];
    const [out] = partWay(below, above, (length - below[1]) / (above[1] - below[1]));
    return [...profile.slice(0, next), [out, length]];
};

export const tipScales = (profile: readonly Point2[], radius: number, length: number): Point2[] =>
    cutOff(profile, length).map(([out, up]): Point2 => [1 - up / length, Math.max(out / radius, MILL_TIP.least)]).reverse();
