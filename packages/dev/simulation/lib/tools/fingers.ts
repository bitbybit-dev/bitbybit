import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, lengthOf, turnAbout, turnedBy, turnOver } from "../kinematics/geometry";
import { frameAt, FRONT, LEFT, RIGHT, SIDES, UP } from "../robots/robot-frames";
import { tidyNumber } from "./bodies";
import type { Fingers, FingerSlide, Place, SwingingGripper, TipsApart } from "./gripper-types";
import { TABLE_STEPS } from "./grippers.constants";
import { PALM } from "./tools.constants";

type Joint = Simulation.MechanismJoint;

const BACK: Base.Vector3 = [-1, 0, 0];
const DRIVEN_FINGER = "left finger";
const DRIVEN_KNUCKLE = "left knuckle";

const standingOut = ([out, up]: Place): Base.Vector3 => [0, out, up];

export const slidingFingers = ({ half, height }: FingerSlide): Fingers => {
    const slides = { type: "slider", parent: PALM, offset: half, limits: { offset: [0, half] } } satisfies Partial<Joint>;
    return {
        joints: [
            { name: DRIVEN_FINGER, child: DRIVEN_FINGER, frame: frameAt([0, half, height], LEFT, UP), ...slides },
            { name: "right finger", child: "right finger", frame: frameAt([0, -half, height], RIGHT, UP), follows: { joint: DRIVEN_FINGER }, ...slides },
        ],
        fingers: { joint: DRIVEN_FINGER, ratio: 1 / 2 },
    };
};

const closedFinger = ({ knuckle: [root], finger, face }: SwingingGripper): Place => {
    const across = face - root;
    return [across, base.math.sqrt({ number: lengthOf(standingOut(finger)) ** 2 - across ** 2 })];
};

const closedAngle = (gripper: SwingingGripper): number => tidyNumber(turnOver(FRONT, standingOut(gripper.finger), standingOut(closedFinger(gripper)))!);

const tipsAt = (gripper: SwingingGripper, angle: number): TipsApart => {
    const { knuckle: [root], finger, face } = gripper;
    const [, out, up] = turnedBy(turnAbout(FRONT, angle), standingOut(finger));
    const [, closed] = closedFinger(gripper);
    return { width: 2 * (root + out - face), behind: closed - up };
};

export const swingingTip = (gripper: SwingingGripper): Place => {
    const { width, behind } = tipsAt(gripper, 0);
    return [width / 2, gripper.toolPoint - behind];
};

export const swingingFingers = (gripper: SwingingGripper): Fingers => {
    const { knuckle, finger, bar } = gripper;
    const closed = closedAngle(gripper);
    const swung = base.vector.spanLinearItems({ min: closed, max: 0, nrItems: TABLE_STEPS + 1 }).slice(1, -1);
    const apart = [...swung, 0].map(angle => ({ angle, ...tipsAt(gripper, angle) })).map(({ angle, width, behind }) => ({ angle, width: tidyNumber(width), behind: tidyNumber(behind) }));
    const rows = [{ angle: closed, width: 0, behind: 0 }, ...apart];
    const joints = SIDES.flatMap(([side, sign]) => {
        const swinging = (name: string, parent: string, [out, up]: Place, ratio = 1): Joint => {
            const own = `${side} ${name}`;
            const moves = own === DRIVEN_KNUCKLE ? { limits: { angle: [0, closed] as [number, number] } } : { follows: { joint: DRIVEN_KNUCKLE, ...(ratio === 1 ? {} : { ratio }) } };
            return { name: own, type: "revolute", parent, child: own, frame: frameAt([0, sign * out, up], sign > 0 ? FRONT : BACK, UP), ...moves };
        };
        return [
            swinging("knuckle", PALM, knuckle),
            swinging("finger", `${side} knuckle`, base.vector.add({ first: [...knuckle], second: [...finger] }) as Base.Point2, -1),
            swinging("bar", PALM, bar),
        ];
    });
    return { joints, fingers: { joint: DRIVEN_KNUCKLE, table: rows.map(({ width, angle }) => [width, angle]), behind: rows.map(({ width, behind }) => [width, behind]) } };
};
