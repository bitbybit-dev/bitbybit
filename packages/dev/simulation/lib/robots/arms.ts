import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { summed, times, turnAbout, turnedBy } from "../kinematics/geometry";
import { QUARTER_TURN } from "../kinematics/kinematics.constants";
import type { RobotSizes } from "./model-types";
import { DOWN, frameAt, FRONT, LEFT, UP } from "./robot-frames";
import { COBOT_LIMITS, SCARA, SCARA_LIMITS, SIX_AXIS, SIX_AXIS_LIMITS } from "./robots.constants";

type Joint = Simulation.MechanismJoint;

const GROUND_ORIGIN: Base.Point3 = [0, 0, 0];

const either = (most: number): Pick<Joint, "limits"> => ({ limits: { angle: [-most, most] } });

export const sixAxisArm = ({ baseHeight, shoulderOffset, upperArm, forearm, flange }: RobotSizes<Resolved.Simulation.SixAxisArmDto>): Simulation.Mechanism => {
    const top = baseHeight + upperArm;
    const wrist = shoulderOffset + forearm;
    const { base, shoulder, elbow, roll, bend, spin } = SIX_AXIS_LIMITS;
    return {
        joints: [
            { name: "base", type: "revolute", parent: "arm foot", child: "column", frame: frameAt([0, 0, baseHeight * SIX_AXIS.turning], UP, FRONT), ...either(base) },
            { name: "shoulder", type: "revolute", parent: "column", child: "upper arm", frame: frameAt([shoulderOffset, 0, baseHeight], LEFT, UP), limits: { angle: [...shoulder] } },
            { name: "elbow", type: "revolute", parent: "upper arm", child: "forearm", frame: frameAt([shoulderOffset, 0, top], LEFT, FRONT), limits: { angle: [...elbow] } },
            { name: "roll", type: "revolute", parent: "forearm", child: "wrist", frame: frameAt([shoulderOffset + forearm * SIX_AXIS.roll, 0, top], FRONT, UP), ...either(roll) },
            { name: "bend", type: "revolute", parent: "wrist", child: "hand", frame: frameAt([wrist, 0, top], LEFT, DOWN), angle: QUARTER_TURN, ...either(bend) },
            { name: "spin", type: "revolute", parent: "hand", child: "flange", frame: frameAt([wrist, 0, top - flange * SIX_AXIS.spin], DOWN, FRONT), ...either(spin) },
        ],
        links: [{ name: "arm foot" }],
        connectors: [
            { name: "base", link: "arm foot", frame: frameAt(GROUND_ORIGIN, UP, FRONT) },
            { name: "tool", link: "flange", frame: frameAt([wrist, 0, top - flange], DOWN, FRONT) },
        ],
    };
};

export const cobot = ({ baseHeight, upperArm, forearm, wrist }: RobotSizes<Resolved.Simulation.CobotDto>): Simulation.Mechanism => {
    const top = baseHeight + upperArm;
    const { turn, elbow } = COBOT_LIMITS;
    return {
        joints: [
            { name: "base", type: "revolute", parent: "arm foot", child: "column", frame: frameAt([0, 0, baseHeight / 2], UP, FRONT), ...either(turn) },
            { name: "shoulder", type: "revolute", parent: "column", child: "upper arm", frame: frameAt([0, 0, baseHeight], LEFT, UP), ...either(turn) },
            { name: "elbow", type: "revolute", parent: "upper arm", child: "forearm", frame: frameAt([0, 0, top], LEFT, FRONT), ...either(elbow) },
            { name: "wrist 1", type: "revolute", parent: "forearm", child: "wrist", frame: frameAt([forearm, 0, top], LEFT, FRONT), ...either(turn) },
            { name: "wrist 2", type: "revolute", parent: "wrist", child: "hand", frame: frameAt([forearm, wrist, top], FRONT, DOWN), ...either(turn) },
            { name: "wrist 3", type: "revolute", parent: "hand", child: "flange", frame: frameAt([forearm + wrist, wrist, top], DOWN, FRONT), ...either(turn) },
        ],
        links: [{ name: "arm foot" }],
        connectors: [
            { name: "base", link: "arm foot", frame: frameAt(GROUND_ORIGIN, UP, FRONT) },
            { name: "tool", link: "flange", frame: frameAt([forearm + wrist, wrist, top - wrist], DOWN, FRONT) },
        ],
    };
};

export const scara = ({ height, upperArm, forearm, stroke }: RobotSizes<Resolved.Simulation.ScaraDto>): Simulation.Mechanism => {
    const [upper, fore] = [-SCARA.elbow / 2, SCARA.elbow / 2].map(angle => turnedBy(turnAbout(UP, angle), FRONT)) as [Base.Vector3, Base.Vector3];
    const shoulder: Base.Point3 = [0, 0, height];
    const elbow = summed(shoulder, times(upper, upperArm));
    const quill = summed(elbow, times(fore, forearm));
    const { shoulder: around, elbow: folded, quill: spin } = SCARA_LIMITS;
    return {
        joints: [
            { name: "shoulder", type: "revolute", parent: "column", child: "upper arm", frame: frameAt(shoulder, UP, upper), angle: -SCARA.elbow / 2, ...either(around) },
            { name: "elbow", type: "revolute", parent: "upper arm", child: "forearm", frame: frameAt(elbow, UP, fore), angle: SCARA.elbow, ...either(folded) },
            { name: "quill", type: "cylindrical", parent: "forearm", child: "quill", frame: frameAt(quill, DOWN, FRONT), limits: { angle: [-spin, spin], offset: [0, stroke] } },
        ],
        links: [{ name: "column" }],
        connectors: [
            { name: "base", link: "column", frame: frameAt(GROUND_ORIGIN, UP, FRONT) },
            { name: "tool", link: "quill", frame: frameAt(summed(quill, times(DOWN, (upperArm + forearm) * SCARA.quill)), DOWN, FRONT) },
        ],
    };
};
