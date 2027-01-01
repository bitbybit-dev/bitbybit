import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { frameAt, LEFT, UP } from "../robots/robot-frames";
import { disc, middle, middleOf, mountOn, pointOn, shapeOf } from "./bodies";
import type { Body, BowSizes, Span } from "./tools-types";
import { BOW } from "./tools.constants";

export const alongWire = (height: number, side = 0): Base.Frame => frameAt([0, side, height], LEFT, UP);

export const bowOutline = ([inner, outer]: Span, [low, high]: Span, tip: number): Base.Point2[] =>
    [[-outer, low], [outer, low], [outer, tip], [inner, tip], [inner, high], [-inner, high], [-inner, tip], [-outer, tip]];

export const wireTool = (bow: Body[], { depth, mass, reach, spot }: BowSizes): Simulation.Mechanism => {
    const spotted = disc(spot.look, spot.radius, middleOf(spot.length), { segments: 16, frames: [alongWire(depth)] });
    const weightless = { mass: 0, center: [0, 0, depth] } satisfies Partial<Simulation.MechanismLink>;
    const onWire = { frame: alongWire(depth), passive: true };
    return {
        joints: [
            { name: "wire slide", type: "slider", parent: "bow", child: "wire slide", limits: { offset: [-reach, reach] }, ...onWire },
            { name: "wire turn", type: "revolute", parent: "wire slide", child: "wire", limits: { angle: [-BOW.turn, BOW.turn] }, ...onWire },
        ],
        links: [{ name: "bow", ...middle(mass, depth), ...shapeOf(bow) }, { name: "wire slide", ...weightless, ...shapeOf([spotted]) }, { name: "wire", ...weightless, hidden: true }],
        connectors: [mountOn("bow"), pointOn("wire", frameAt([0, 0, depth], UP, LEFT))],
    };
};
