import { Simulation } from "../api/inputs/simulation-inputs";
import type { Base } from "@bitbybit-dev/base";
import { SimulationService } from "../api/simulation-service";

const { jointTypeEnum } = Simulation;
const { mechanisms } = new SimulationService();

export const Z: Base.Vector3 = [0, 0, 1];
export const Y: Base.Vector3 = [0, 1, 0];

export const frameAt = (origin: Base.Point3, normal: Base.Vector3 = Z): Base.Frame => ({ origin, normal, direction: normal[0] === 1 ? [0, 1, 0] : [1, 0, 0] });

export const TWO_LINKS = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "shoulder", child: "upper arm", frame: frameAt([0, 0, 0]) }),
        mechanisms.joint({ name: "elbow", parent: "upper arm", child: "forearm", frame: frameAt([60, 0, 0]), angleLimits: [-150, 150] }),
    ],
    connectors: [mechanisms.connector({ name: "hand", link: "forearm", frame: frameAt([110, 0, 0]) })],
    links: [mechanisms.link({ name: "upper arm", mass: 3, center: [30, 0, 0] }), mechanisms.link({ name: "forearm", mass: 1, center: [90, 0, 0] })],
});

const WRIST: Base.Point3 = [560, 0, 850];
const arm = (name: string, parent: string | undefined, child: string, origin: Base.Point3, normal: Base.Vector3, most: number): Simulation.MechanismJoint =>
    mechanisms.joint({ name, child, frame: frameAt(origin, normal), angleLimits: [-most, most], ...(parent === undefined ? {} : { parent }) });

export const SIX_AXIS_ARM = mechanisms.create({
    joints: [
        arm("base", undefined, "column", [0, 0, 0], Z, 170), arm("shoulder", "column", "upper arm", [100, 0, 400], Y, 130), arm("elbow", "upper arm", "forearm", [100, 0, 850], Y, 150),
        arm("roll", "forearm", "wrist", WRIST, [1, 0, 0], 190), arm("bend", "wrist", "hand", WRIST, Y, 120), arm("spin", "hand", "flange", WRIST, [1, 0, 0], 360),
    ],
    connectors: [mechanisms.connector({ name: "tool", link: "flange", frame: { origin: [660, 0, 850], normal: [1, 0, 0], direction: [0, 0, 1] } })],
});

export const FOUR_BAR = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "crank", child: "short bar", frame: frameAt([0, 0, 0]) }),
        mechanisms.joint({ name: "coupling", parent: "short bar", child: "long bar", frame: frameAt([0, 10, 0]) }),
        mechanisms.joint({ name: "rocker", child: "swinging bar", frame: frameAt([40, 0, 0]) }),
        mechanisms.joint({ name: "closing", parent: "long bar", child: "swinging bar", frame: frameAt([40, 30, 0]), closesLoop: true }),
    ],
    connectors: [mechanisms.connector({ name: "pen", link: "long bar", frame: frameAt([20, 20, 0]) })],
});

export const GRIPPER = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "left", type: jointTypeEnum.slider, parent: "palm", child: "left finger", frame: frameAt([-5, 0, 0], [1, 0, 0]), offset: 2, offsetLimits: [0, 8] }),
        mechanisms.joint({ name: "right", type: jointTypeEnum.slider, parent: "palm", child: "right finger", frame: frameAt([5, 0, 0], [1, 0, 0]), offset: -2, follows: "left", ratio: -1, offsetLimits: [-6, 0] }),
    ],
    connectors: [mechanisms.connector({ name: "left pad", link: "left finger", frame: frameAt([-5, 0, 0]) }), mechanisms.connector({ name: "right pad", link: "right finger", frame: frameAt([5, 0, 0]) })],
    links: [mechanisms.link({ name: "palm" })],
});

export const LINKED_GRIPPER = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "crank", parent: "palm", child: "short bar", frame: frameAt([0, 0, 0]), angleLimits: [-30, 60] }),
        mechanisms.joint({ name: "coupling", parent: "short bar", child: "long bar", frame: frameAt([0, 0.01, 0]), passive: true }),
        mechanisms.joint({ name: "rocker", parent: "palm", child: "finger", frame: frameAt([0.04, 0, 0]), passive: true }),
        mechanisms.joint({ name: "closing", parent: "long bar", child: "finger", frame: frameAt([0.04, 0.03, 0]), closesLoop: true }),
    ],
    connectors: [
        mechanisms.connector({ name: "base", link: "palm", frame: frameAt([0, 0, 0]) }),
        mechanisms.connector({ name: "tcp", link: "palm", frame: frameAt([0, 0, 0.1]), fingers: { joint: "crank", ratio: 500 } }),
        mechanisms.connector({ name: "bar end", link: "long bar", frame: frameAt([0.04, 0.03, 0]) }), mechanisms.connector({ name: "finger pin", link: "finger", frame: frameAt([0.04, 0.03, 0]) }),
    ],
    links: [mechanisms.link({ name: "palm" })],
});

export const LAMP = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "neck", type: jointTypeEnum.ball, child: "head", frame: frameAt([0, 0, 50]), swingLimit: 40 }),
        mechanisms.joint({ name: "tray", type: jointTypeEnum.planar, child: "cup", frame: frameAt([100, 0, 0]) }),
        mechanisms.joint({ name: "fly", type: jointTypeEnum.free, child: "moth", frame: frameAt([0, 0, 90]) }),
        mechanisms.joint({ name: "wing hinge", type: jointTypeEnum.fastened, parent: "moth", child: "wing", frame: frameAt([0, 1, 90]) }),
        mechanisms.joint({ name: "plunger", type: jointTypeEnum.cylindrical, child: "rod", frame: frameAt([0, 100, 0]), angleLimits: [-90, 90], offsetLimits: [0, 10] }),
    ],
    connectors: [mechanisms.connector({ name: "bulb", link: "head", frame: frameAt([0, 0, 70]) }), mechanisms.connector({ name: "tip", link: "wing", frame: frameAt([0, 5, 90]) })],
});
