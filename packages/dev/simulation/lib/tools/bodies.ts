import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, turnAbout, turnedBy } from "../kinematics/geometry";
import { frameAt, FRONT, LEFT, UP } from "../robots/robot-frames";
import type { Body, Look, Raising, Span, Turning, Weight } from "./tools-types";
import { KEPT_DIGITS, MOUNT, TOOL_POINT } from "./tools.constants";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";

type Point2 = Base.Point2;

export const tidyNumber = (number: number): number => (number === 0 ? 0 : base.math.roundToSignificantDigits({ number, digits: KEPT_DIGITS }));

export const tidyTriple = (triple: Base.Vector3): Base.Vector3 => triple.map(tidyNumber) as Base.Vector3;

const tidyFrame = ({ origin, normal, direction }: Base.Frame): Base.Frame => frameAt(tidyTriple(origin), tidyTriple(normal), tidyTriple(direction));

const tidyOutline = (outline: readonly Point2[]): Point2[] => outline.map(([x, y]) => [tidyNumber(x), tidyNumber(y)]);

const tidyScales = (scales: readonly Point2[]): Point2[] =>
    tidyOutline(scales).filter(([height], at, all) => at === all.length - 1 || height < all[at + 1]![0]);

export const turned = (look: Look, profile: readonly Point2[], { rounding, frames, ...more }: Turning = {}): Body => ({
    type: "revolved", profile: tidyOutline(profile), ...look,
    ...(rounding === undefined ? {} : { rounding: tidyNumber(rounding) }),
    ...(frames === undefined ? {} : { frames: frames.map(tidyFrame) }),
    ...more,
});

export const raised = (look: Look, outline: readonly Point2[], depth: number, { rounding, cornerRadius, holes, twist, scales, frames, ...more }: Raising = {}): Body => ({
    type: "extruded", outline: tidyOutline(outline), depth: tidyNumber(depth), ...look,
    ...(holes === undefined ? {} : { holes: holes.map(tidyOutline) }),
    ...(cornerRadius === undefined ? {} : { cornerRadius: tidyNumber(cornerRadius) }),
    ...(rounding === undefined ? {} : { rounding: tidyNumber(rounding) }),
    ...(twist === undefined ? {} : { twist: tidyNumber(twist) }),
    ...(scales === undefined ? {} : { scales: tidyScales(scales) }),
    ...(frames === undefined ? {} : { frames: frames.map(tidyFrame) }),
    ...more,
});

export const disc = (look: Look, radius: number, [from, to]: Span, more: Turning = {}): Body => turned(look, [[0, from], [radius, from], [radius, to], [0, to]], more);

export const ring = (look: Look, [inner, outer]: Span, [from, to]: Span, more: Turning = {}): Body => turned(look, [[inner, from], [outer, from], [outer, to], [inner, to]], more);

export const box = ([left, right]: Span, [low, high]: Span): Point2[] => [[left, low], [right, low], [right, high], [left, high]];

export const middleOf = (width: number): Span => [-width / 2, width / 2];

export const standingAt = (height: number): Base.Frame => frameAt([0, 0, height], UP, FRONT);

export const facingFront = (x: number): Base.Frame => frameAt([x, 0, 0], FRONT, LEFT);

export const facingLeft = (y: number): Base.Frame => frameAt([0, y, 0], LEFT, UP);

export const aroundUp = (radius: number, degrees: number): Point2 => {
    const [x, y] = turnedBy(turnAbout(UP, degrees), [radius, 0, 0]);
    return [x, y];
};

export const shapeOf = (bodies: Body[]): Pick<Simulation.MechanismLink, "shape"> => ({ shape: { bodies, frame: OWN_FRAME } });

export const middle = (mass: number, height: number): Weight => ({ mass, center: [0, 0, height / 2] });

export const fitting = (fits = ""): Pick<Simulation.MechanismConnector, "fits"> => (fits === "" ? {} : { fits });

export const mountOn = (link: string): Simulation.MechanismConnector => ({ name: MOUNT, link, frame: OWN_FRAME });

export const pointOn = (link: string, frame: Base.Frame): Simulation.MechanismConnector => ({ name: TOOL_POINT, link, frame });
