import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { crossed, gapOf, summed, times, turnAbout, turnedBy } from "../kinematics/geometry";
import { FULL_TURN } from "../kinematics/kinematics.constants";
import { tidyNumber } from "../tools/bodies";
import type { RobotSizes } from "./model-types";
import { DOWN, frameAt, FRONT, LEFT, SIDES, UP } from "./robot-frames";
import { DELTA, DELTA_LIMITS } from "./robots.constants";

export const delta = ({ baseRadius, upperArm, rods, platformRadius, rodSpacing }: RobotSizes<Resolved.Simulation.DeltaDto>): Simulation.Mechanism => {
    const out = baseRadius + upperArm - platformRadius;
    if (Math.abs(out) >= rods) {
        throw new InputError(`\`rods\` is ${tidyNumber(rods)}, too short to reach the platform from the arms; it must be longer than ${tidyNumber(Math.abs(out))}.`, "rods");
    }
    const drop = Math.sqrt(rods * rods - out * out);
    const joints: Simulation.MechanismJoint[] = [];
    for (let leg = 1; leg <= DELTA.legs; leg++) {
        const turn = turnAbout(UP, FULL_TURN * (leg - 1) / DELTA.legs);
        const [outward, across] = [turnedBy(turn, FRONT), turnedBy(turn, LEFT)];
        const place = (radius: number, height: number, aside: number): Base.Point3 => summed(summed(times(outward, radius), times(UP, height)), times(across, aside));
        joints.push({ name: `arm ${leg}`, type: "revolute", parent: "base plate", child: `arm ${leg}`, frame: frameAt(place(baseRadius, 0, 0), across, outward), limits: { angle: [...DELTA_LIMITS] } });
        for (const [side, sign] of SIDES) {
            const [knee, foot] = [place(baseRadius + upperArm, 0, sign * rodSpacing / 2), place(platformRadius, -drop, sign * rodSpacing / 2)];
            const down = times(gapOf(foot, knee), 1 / rods);
            const [pin, rod] = [`${side} pin ${leg}`, `${side} rod ${leg}`];
            joints.push(
                { name: pin, type: "revolute", parent: `arm ${leg}`, child: pin, frame: frameAt(knee, across, down), passive: true },
                { name: rod, type: "revolute", parent: pin, child: rod, frame: frameAt(knee, crossed(down, across), down), passive: true },
                { name: `${side} end ${leg}`, type: "ball", parent: rod, child: "platform", frame: frameAt(foot, UP, FRONT), ...(leg === 1 && sign === 1 ? { passive: true } : { closesLoop: true }) },
            );
        }
    }
    return {
        joints,
        links: [{ name: "base plate" }],
        connectors: [
            { name: "base", link: "base plate", frame: frameAt([0, 0, 0], UP, FRONT) },
            { name: "tool", link: "platform", frame: frameAt([0, 0, -drop - platformRadius * DELTA.tool], DOWN, FRONT) },
        ],
    };
};
