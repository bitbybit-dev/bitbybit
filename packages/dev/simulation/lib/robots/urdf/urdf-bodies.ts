import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../../api/inputs/simulation-inputs";
import { FRONT, frameAt, UP } from "../robot-frames";

export const boxBody = ([length, width, height]: Base.Vector3): Simulation.ExtrudedBody => ({
    type: "extruded",
    outline: [[-length / 2, -width / 2], [length / 2, -width / 2], [length / 2, width / 2], [-length / 2, width / 2]],
    depth: height,
    frames: [frameAt([0, 0, -height / 2], UP, FRONT)],
});

export const cylinderBody = (radius: number, length: number): Simulation.RevolvedBody => ({ type: "revolved", profile: [[0, -length / 2], [radius, -length / 2], [radius, length / 2], [0, length / 2]] });

export const capsuleBody = (radius: number, length: number): Simulation.RevolvedBody => ({ ...cylinderBody(radius, length + 2 * radius), rounding: radius });
