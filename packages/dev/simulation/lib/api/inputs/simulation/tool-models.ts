import type { Base } from "@bitbybit-dev/base";
import type { Mechanism } from "./mechanism-parts";
import { MakerRobotSharedDto } from "./robot-models";

/**
 * The grippers of Robotiq that `tools.robotiq` makes, each by the name its maker gives it, with the sizes
 * it publishes. The names belong to Robotiq, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum robotiqGripperEnum {
    /**
     * 2F-85: two fingers on a linkage, 85 mm.
     */
    twoFinger85 = "2F-85",
    /**
     * 2F-140: two fingers on a linkage, 140 mm.
     */
    twoFinger140 = "2F-140",
    /**
     * Hand-E: two fingers that slide, 50 mm.
     */
    handE = "Hand-E",
}

/**
 * The grippers of Franka Robotics that `tools.franka` makes, each by the name its maker gives it, with the
 * sizes it publishes. The names belong to Franka Robotics, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum frankaGripperEnum {
    /**
     * Franka Hand: two fingers that slide, 80 mm.
     */
    frankaHand = "Franka Hand",
}

/**
 * The grippers of UFACTORY that `tools.ufactory` makes, each by the name its maker gives it, with the sizes
 * it publishes. The names belong to UFACTORY, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum ufactoryGripperEnum {
    /**
     * xArm Gripper, the first of its kind: two fingers on a linkage, 86 mm.
     */
    xArmGripper = "xArm Gripper",
}

/**
 * What a maker publishes about a gripper, in its own units and not scaled.
 * @beta
 */
export interface GripperModelInfo {
    /**
     * Which gripper it is, by its maker's name for it.
     */
    model: string;
    /**
     * Who makes it.
     */
    maker: string;
    /**
     * How far apart its fingers open, in meters.
     */
    opening: number;
    /**
     * How heavy it is, in kilograms.
     */
    mass: number;
    /**
     * What it may carry, in kilograms, where its maker says so. How hard it has to grip for that depends on
     * the part.
     */
    payload?: number | undefined;
    /**
     * How hard it grips at most, in newtons, where its maker says so: for Robotiq's, the force of each finger.
     */
    force?: number | undefined;
    /**
     * The least force it can be set to, in newtons, where its maker says so.
     */
    leastForce?: number | undefined;
    /**
     * The pages of the maker the numbers come from.
     */
    sources: string[];
}

/**
 * Which gripper of Robotiq, in which unit and where, for `tools.robotiq`.
 * @beta
 */
export class RobotiqGripperDto extends MakerRobotSharedDto {
    constructor(model?: robotiqGripperEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which gripper it is.
     * @default twoFinger85
     */
    model?: robotiqGripperEnum | undefined = robotiqGripperEnum.twoFinger85;
}

/**
 * Which gripper of Franka Robotics, in which unit and where, for `tools.franka`.
 * @beta
 */
export class FrankaGripperDto extends MakerRobotSharedDto {
    constructor(model?: frankaGripperEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which gripper it is.
     * @default frankaHand
     */
    model?: frankaGripperEnum | undefined = frankaGripperEnum.frankaHand;
}

/**
 * Which gripper of UFACTORY, in which unit and where, for `tools.ufactory`.
 * @beta
 */
export class UfactoryGripperDto extends MakerRobotSharedDto {
    constructor(model?: ufactoryGripperEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which gripper it is.
     * @default xArmGripper
     */
    model?: ufactoryGripperEnum | undefined = ufactoryGripperEnum.xArmGripper;
}

/**
 * A gripper and how far apart its fingers are to stand, for `tools.fingerValue`.
 * @beta
 */
export class FingerValueDto {
    constructor(tool?: Mechanism, width?: number, connector?: string) {
        if (tool !== undefined) { this.tool = tool; }
        if (width !== undefined) { this.width = width; }
        if (connector !== undefined) { this.connector = connector; }
    }
    /**
     * The gripper, by itself or on a robot.
     * @default undefined
     */
    tool!: Mechanism;
    /**
     * How far apart its fingers are to stand, in the unit of `tool`; 0 is closed.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    width?: number | undefined = 0;
    /**
     * The name of the tool point between the fingers.
     * @default tcp
     */
    connector?: string | undefined = "tcp";
}
