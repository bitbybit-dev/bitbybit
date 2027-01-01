import { Simulation } from "../api/inputs/simulation-inputs";
import { FRONT, LEFT, RIGHT } from "../robots/robot-frames";
import type { MakerGripper } from "./gripper-types";

const { robotiqGripperEnum, frankaGripperEnum, ufactoryGripperEnum } = Simulation;

const ROBOTIQ = "Robotiq";
const ROBOTIQ_FILES = "robotiq_description, github.com/robotiq/robotiq-ros";
const TWO_FINGERS = "2F-85 & 2F-140 Instruction Manual, 2026-03-17";
const HALF_SQUARE = Math.SQRT1_2;

export const FINGERS_SHARE = 0.2;
export const TABLE_STEPS = 24;

export const MAKER_GRIPPERS: readonly MakerGripper[] = [
    {
        maker: ROBOTIQ, model: robotiqGripperEnum.twoFinger85, opening: 0.085, mass: 0.925, payload: 5, force: 235, leastForce: 20, center: [0, 0, 0.06], toolPoint: 0.174, flangeFront: LEFT,
        knuckle: [0.03060114, 0.06610452], finger: [0.0371575, 0.04342168], bar: [0.0127, 0.07262], face: 0.025258, sources: [TWO_FINGERS, ROBOTIQ_FILES],
    },
    {
        maker: ROBOTIQ, model: robotiqGripperEnum.twoFinger140, opening: 0.14, mass: 1.025, payload: 2.5, force: 125, leastForce: 10, center: [0, 0, 0.0755], toolPoint: 0.244, flangeFront: LEFT,
        knuckle: [0.030601, 0.065863], finger: [0.066855, 0.074366], bar: [0.0127, 0.072378], face: 0.0271685, sources: [TWO_FINGERS, ROBOTIQ_FILES],
    },
    {
        maker: ROBOTIQ, model: robotiqGripperEnum.handE, opening: 0.05, mass: 1.07, payload: 7, force: 185, leastForce: 20, center: [0, 0, 0.059], toolPoint: 0.157, flangeFront: RIGHT,
        fingersAt: 0.11, sources: ["Hand-E Instruction Manual, 2024-03-23", ROBOTIQ_FILES],
    },
    {
        maker: "Franka Robotics", model: frankaGripperEnum.frankaHand, opening: 0.08, mass: 0.73, force: 70, leastForce: 30, center: [0, 0.0093, 0.0302], toolPoint: 0.1034,
        flangeFront: [HALF_SQUARE, HALF_SQUARE, 0], fingersAt: 0.0584, sources: ["Product Manual Franka Hand, R50010, release 1.2", "franka_description, github.com/frankarobotics/franka_description"],
    },
    {
        maker: "UFACTORY", model: ufactoryGripperEnum.xArmGripper, opening: 0.086, mass: 0.802, payload: 3, force: 30, center: [0, 0, 0.064], toolPoint: 0.172, flangeFront: FRONT,
        knuckle: [0.035, 0.059098], finger: [0.035465, 0.042039], bar: [0.02, 0.074098], face: 0.026, sources: ["xArm User Manual, version 2.3.0", "xArm technical data sheet", "xarm_description, github.com/xArm-Developer/xarm_ros2"],
    },
];
