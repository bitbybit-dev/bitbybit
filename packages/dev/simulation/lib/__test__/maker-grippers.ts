import * as Inputs from "../api/inputs";
import { SimulationService } from "../api/simulation-service";
import type { GripperSheet } from "./gripper-sheet-types";
import { madeBy } from "./maker-robots";
import type { MakerOptions } from "./maker-robots";

const { tools } = new SimulationService();
const { robotiqGripperEnum, frankaGripperEnum, ufactoryGripperEnum } = Inputs.Simulation;
const { twoFinger85, twoFinger140, handE } = robotiqGripperEnum;
const HALF_SQUARE = Math.SQRT1_2;

export const GRIPPER_SHEETS: readonly GripperSheet[] = [
    { model: twoFinger85, info: { maker: "Robotiq", opening: 0.085, mass: 0.925, payload: 5, force: 235, leastForce: 20 }, tcp: 0.174, center: [0, 0, 0.06], flange: [0, 1, 0], joint: "left knuckle", closedAt: 45.8, pins: { knuckle: [0.0306, 0.0661], finger: [0.06776, 0.10953], bar: [0.0127, 0.07262] } },
    { model: twoFinger140, info: { maker: "Robotiq", opening: 0.14, mass: 1.025, payload: 2.5, force: 125, leastForce: 10 }, tcp: 0.244, center: [0, 0, 0.0755], flange: [0, 1, 0], joint: "left knuckle", closedAt: 44.1, pins: { knuckle: [0.0306, 0.06586], finger: [0.09746, 0.14023], bar: [0.0127, 0.07238] } },
    { model: handE, info: { maker: "Robotiq", opening: 0.05, mass: 1.07, payload: 7, force: 185, leastForce: 20 }, tcp: 0.157, center: [0, 0, 0.059], flange: [0, -1, 0], joint: "left finger", closedAt: 0, pins: { finger: [0.025, 0.11] } },
    { model: frankaGripperEnum.frankaHand, info: { maker: "Franka Robotics", opening: 0.08, mass: 0.73, force: 70, leastForce: 30 }, tcp: 0.1034, center: [0, 0.0093, 0.0302], flange: [HALF_SQUARE, HALF_SQUARE, 0], joint: "left finger", closedAt: 0, pins: { finger: [0.04, 0.0584] } },
    { model: ufactoryGripperEnum.xArmGripper, info: { maker: "UFACTORY", opening: 0.086, mass: 0.802, payload: 3, force: 30 }, tcp: 0.172, center: [0, 0, 0.064], flange: [1, 0, 0], joint: "left knuckle", closedAt: 48.7, pins: { knuckle: [0.035, 0.0591], finger: [0.07047, 0.10114], bar: [0.02, 0.0741] } },
];

export const GRIPPERS = GRIPPER_SHEETS.map(({ model }) => model);

const makersIn = (own: typeof tools): Map<string, (options: MakerOptions) => Inputs.Simulation.Mechanism> => new Map([
    ...madeBy(robotiqGripperEnum, inputs => own.robotiq(inputs)), ...madeBy(frankaGripperEnum, inputs => own.franka(inputs)), ...madeBy(ufactoryGripperEnum, inputs => own.ufactory(inputs)),
]);

export const makerGripper = (model: string, options: MakerOptions = {}, own = tools): Inputs.Simulation.Mechanism => makersIn(own).get(model)!(options);
