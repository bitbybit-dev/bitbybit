import type { Simulation } from "../api/inputs/simulation-inputs";
import { frameAt, FRONT, SIDES, UP } from "../robots/robot-frames";
import { pointOn, standingAt } from "./bodies";
import { fingersWeighed, pressing, slidingFingers, swingingFingers, swingingTip } from "./fingers";
import type { MakerGripper, OpenFingers } from "./gripper-types";
import { MAKER_GRIPPERS } from "./grippers.constants";
import { MOUNT, PALM } from "./tools.constants";

export const makerGripper = (model: unknown): MakerGripper | undefined => MAKER_GRIPPERS.find(({ model: known }) => known === model);

export const gripperInfo = ({ model, maker, opening, mass, payload, force, leastForce, sources }: MakerGripper): Simulation.GripperModelInfo => ({
    model, maker, opening, mass, ...(payload === undefined ? {} : { payload }), ...(force === undefined ? {} : { force }), ...(leastForce === undefined ? {} : { leastForce }), sources: [...sources],
});

const openFingers = (gripper: MakerGripper): OpenFingers => {
    if (!("fingersAt" in gripper)) {
        return { ...swingingFingers(gripper), tip: swingingTip(gripper) };
    }
    const half = gripper.opening / 2;
    return { ...slidingFingers({ half, height: gripper.fingersAt }), tip: [half, gripper.toolPoint] };
};

export const gripperMechanism = (gripper: MakerGripper): Simulation.Mechanism => {
    const { mass, center, toolPoint, flangeFront, force } = gripper;
    const open = openFingers(gripper);
    const { joints, fingers, tip: [out, up] } = open;
    return fingersWeighed({
        joints: force === undefined ? joints : pressing(open, force),
        connectors: [
            { name: MOUNT, link: PALM, frame: frameAt([0, 0, 0], UP, [...flangeFront]) },
            { ...pointOn(PALM, standingAt(toolPoint)), fingers },
            ...SIDES.map(([side, sign]) => ({ name: `${side} tip`, link: `${side} finger`, frame: frameAt([0, sign * out, up], UP, FRONT) })),
        ],
    }, { mass, center: [...center] });
};
