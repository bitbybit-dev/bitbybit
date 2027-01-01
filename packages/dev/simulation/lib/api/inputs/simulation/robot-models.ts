import type { Base } from "@bitbybit-dev/base";
import { RobotSharedDto } from "./robots";

/**
 * How the rows of a robot's axis table are to be read. Both ways describe an axis by the same four
 * numbers and differ in their order, so a table read the wrong way gives another robot.
 * @beta
 */
export enum axisConventionEnum {
    /**
     * The standard way of Denavit and Hartenberg: `theta` and `d` about an axis, then `a` and `alpha`
     * on to the next one. Universal Robots gives its tables this way.
     */
    standard = "standard",
    /**
     * The modified way of Craig: `alpha` and `a` from the axis before, then `theta` and `d`. Franka
     * Robotics gives its tables this way.
     */
    modified = "modified",
}

/**
 * The arms of Universal Robots that `robots.universalRobots` makes, each by the name its maker gives it, with the sizes
 * and joint limits it publishes. The names belong to Universal Robots, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum universalRobotsModelEnum {
    /**
     * UR3e: six axes, 3 kg.
     */
    ur3e = "UR3e",
    /**
     * UR5e: six axes, 5 kg. The same arm is now named UR7e.
     */
    ur5e = "UR5e",
    /**
     * UR7e: six axes, 7.5 kg.
     */
    ur7e = "UR7e",
    /**
     * UR8 Long: six axes, 8 kg.
     */
    ur8Long = "UR8 Long",
    /**
     * UR10e: six axes, 12.5 kg. The same arm is now named UR12e.
     */
    ur10e = "UR10e",
    /**
     * UR12e: six axes, 12.5 kg.
     */
    ur12e = "UR12e",
    /**
     * UR15: six axes, 15 kg.
     */
    ur15 = "UR15",
    /**
     * UR16e: six axes, 16 kg.
     */
    ur16e = "UR16e",
    /**
     * UR18: six axes, 18 kg.
     */
    ur18 = "UR18",
    /**
     * UR20: six axes, 20 kg.
     */
    ur20 = "UR20",
    /**
     * UR30: six axes, 30 kg.
     */
    ur30 = "UR30",
}

/**
 * The arms of Franka Robotics that `robots.franka` makes, each by the name its maker gives it, with the sizes
 * and joint limits it publishes. The names belong to Franka Robotics, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum frankaModelEnum {
    /**
     * Franka Research 3: seven axes, 3 kg.
     */
    frankaResearch3 = "Franka Research 3",
}

/**
 * The arms of KUKA that `robots.kuka` makes, each by the name its maker gives it, with the sizes
 * and joint limits it publishes. The names belong to KUKA, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum kukaModelEnum {
    /**
     * LBR iiwa 7 R800: seven axes, 7 kg.
     */
    lbrIiwa7 = "LBR iiwa 7 R800",
    /**
     * LBR iiwa 14 R820: seven axes, 14 kg.
     */
    lbrIiwa14 = "LBR iiwa 14 R820",
    /**
     * KR 20 R1810-2: six axes, 20 kg.
     */
    kr20_r1810_2 = "KR 20 R1810-2",
    /**
     * KR 50 R2500: six axes, 50 kg.
     */
    kr50_r2500 = "KR 50 R2500",
    /**
     * KR 70 R2100: six axes, 70 kg.
     */
    kr70_r2100 = "KR 70 R2100",
    /**
     * KR 120 R2700-2: six axes, 120 kg.
     */
    kr120_r2700_2 = "KR 120 R2700-2",
    /**
     * KR 210 R3100-2: six axes, 210 kg.
     */
    kr210_r3100_2 = "KR 210 R3100-2",
    /**
     * KR 300 R2700-2: six axes, 300 kg.
     */
    kr300_r2700_2 = "KR 300 R2700-2",
    /**
     * KR 560 R3100-2: six axes, 560 kg.
     */
    kr560_r3100_2 = "KR 560 R3100-2",
    /**
     * KR 800 R2800-2: six axes, 800 kg.
     */
    kr800_r2800_2 = "KR 800 R2800-2",
}

/**
 * The arms of ABB that `robots.abb` makes, each by the name its maker gives it, with the sizes
 * and joint limits it publishes. The names belong to ABB, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum abbModelEnum {
    /**
     * IRB 120-3/0.6: six axes, 3 kg.
     */
    irb120 = "IRB 120-3/0.6",
    /**
     * IRB 1200-5/0.9: six axes, 5 kg.
     */
    irb1200_5_90 = "IRB 1200-5/0.9",
    /**
     * IRB 1200-7/0.7: six axes, 7 kg.
     */
    irb1200_7_70 = "IRB 1200-7/0.7",
    /**
     * IRB 6700-150/3.20: six axes, 150 kg.
     */
    irb6700_150_320 = "IRB 6700-150/3.20",
    /**
     * IRB 6700-200/2.60: six axes, 200 kg.
     */
    irb6700_200_260 = "IRB 6700-200/2.60",
    /**
     * IRB 6700-235/2.65: six axes, 235 kg.
     */
    irb6700_235_265 = "IRB 6700-235/2.65",
    /**
     * IRB 910SC-3/0.45: a SCARA of four axes, 3 kg, 450 mm.
     */
    irb910sc_3_45 = "IRB 910SC-3/0.45",
    /**
     * IRB 910SC-3/0.55: a SCARA of four axes, 3 kg, 550 mm.
     */
    irb910sc_3_55 = "IRB 910SC-3/0.55",
    /**
     * IRB 910SC-3/0.65: a SCARA of four axes, 3 kg, 650 mm.
     */
    irb910sc_3_65 = "IRB 910SC-3/0.65",
}

/**
 * The arms of UFACTORY that `robots.ufactory` makes, each by the name its maker gives it, with the sizes
 * and joint limits it publishes. The names belong to UFACTORY, who has no part in this library.
 * @optionLabels value
 * @beta
 */
export enum ufactoryModelEnum {
    /**
     * xArm 6: six axes, 5 kg.
     */
    xArm6 = "xArm 6",
    /**
     * xArm 7: seven axes, 3.5 kg.
     */
    xArm7 = "xArm 7",
}

/**
 * One row of a robot's axis table: a joint, and the step from its axis to the next one, or in the
 * modified way to its axis from the one before. The four numbers are those of Denavit and Hartenberg,
 * as makers print them.
 * @beta
 */
export interface RobotAxis {
    /**
     * What the joint is called; each name is used once.
     */
    name: string;
    /**
     * The distance between the two axes, along X, in model units; 0 when left out.
     */
    a?: number | undefined;
    /**
     * The angle between the two axes, about X, in degrees; 0 when left out.
     */
    alpha?: number | undefined;
    /**
     * The distance along the joint's own axis, in model units; 0 when left out.
     */
    d?: number | undefined;
    /**
     * The angle about the joint's own axis at which its value is 0, in degrees; 0 when left out.
     */
    theta?: number | undefined;
    /**
     * The least and the most of its value: degrees, or model units for one that slides. Left out, it
     * has no limits.
     */
    limits?: [number, number] | undefined;
    /**
     * The value the robot is modelled at and starts from, or from the nearest limit when it lies outside
     * them; 0 when left out.
     */
    value?: number | undefined;
    /**
     * Whether it slides along its axis instead of turning about it.
     */
    slides?: boolean | undefined;
    /**
     * The fastest it moves: degrees a second, or model units a second for one that slides. Left out, it
     * has no speed limit.
     */
    speed?: number | undefined;
    /**
     * What the link behind the joint weighs, in kilograms. Left out, it is weighed by its shape.
     */
    mass?: number | undefined;
    /**
     * The middle of that link's mass, in the frame its row ends in, as makers print it for dynamics; needs
     * `mass`. Left out, halfway to the next joint.
     */
    center?: Base.Point3 | undefined;
    /**
     * The most its motor can give, in newton meters, or in newtons for one that slides. Left out, it is as
     * strong as it has to be.
     */
    motorForce?: number | undefined;
    /**
     * How far its motor gives way at its full force, in degrees or model units; needs `motorForce`.
     */
    motorGive?: number | undefined;
}

/**
 * What a maker publishes about a robot, in its own units and not scaled.
 * @beta
 */
export interface RobotModelInfo {
    /**
     * Which robot it is, by its maker's name for it.
     */
    model: string;
    /**
     * Who makes it.
     */
    maker: string;
    /**
     * What it can carry, in kilograms.
     */
    payload: number;
    /**
     * How far it reaches, in meters, as its maker measures it. Ways of measuring differ, even between the
     * sheets of one maker, so it does not tell which of two robots reaches farther.
     */
    reach: number;
    /**
     * How fast each joint can go, in the order of its joints: degrees a second, or meters a second for
     * one that slides.
     */
    speeds: number[];
    /**
     * The most each joint's motor can give, in the order of its joints, in newton meters. Left out when no
     * figures are known. A joint that could not hold the rated load with it, as one helped by a balancing
     * unit, has no limit in the mechanism.
     */
    torques?: number[] | undefined;
    /**
     * What it weighs without its foot, in kilograms. Where only the weight of the whole arm is known, its links
     * share it out as those of similar arms do.
     */
    movingMass: number;
    /**
     * The pages and files the numbers come from.
     */
    sources: string[];
}

/**
 * A row of an axis table, for `robots.axis`.
 * @beta
 */
export class RobotAxisDto {
    constructor(name?: string, a?: number, alpha?: number, d?: number, theta?: number, limits?: Base.Vector2, value?: number, slides?: boolean, speed?: number, mass?: number, center?: Base.Point3, motorForce?: number, motorGive?: number) {
        if (name !== undefined) { this.name = name; }
        if (a !== undefined) { this.a = a; }
        if (alpha !== undefined) { this.alpha = alpha; }
        if (d !== undefined) { this.d = d; }
        if (theta !== undefined) { this.theta = theta; }
        if (limits !== undefined) { this.limits = limits; }
        if (value !== undefined) { this.value = value; }
        if (slides !== undefined) { this.slides = slides; }
        if (speed !== undefined) { this.speed = speed; }
        if (mass !== undefined) { this.mass = mass; }
        if (center !== undefined) { this.center = center; }
        if (motorForce !== undefined) { this.motorForce = motorForce; }
        if (motorGive !== undefined) { this.motorGive = motorGive; }
    }
    /**
     * What the joint is called; each name is used once in a table.
     * @default undefined
     */
    name!: string;
    /**
     * The distance between this axis and the one beside it, along X, in model units.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     * @lengthIn
     */
    a?: number | undefined = 0;
    /**
     * The angle between this axis and the one beside it, about X, in degrees.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 90
     */
    alpha?: number | undefined = 0;
    /**
     * The distance along the axis itself, in model units.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     * @lengthIn
     */
    d?: number | undefined = 0;
    /**
     * The angle about the axis itself at which the joint's value is 0, in degrees. Tables print it as an
     * offset added to the joint's angle.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 90
     */
    theta?: number | undefined = 0;
    /**
     * The least and the most of its value: degrees, or model units when it slides. Left out, it has no
     * limits.
     * @default undefined
     * @optional true
     */
    limits?: Base.Vector2 | undefined;
    /**
     * The value the robot is modelled at and starts from. Where the limits leave it out, the robot starts
     * at the nearest of them.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 5
     */
    value?: number | undefined = 0;
    /**
     * Whether the joint slides along its axis instead of turning about it.
     * @default false
     */
    slides?: boolean | undefined = false;
    /**
     * The fastest it moves, as its data sheet prints it: degrees a second, or model units a second when it
     * slides. Left out, it has no speed limit.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 10
     */
    speed?: number | undefined;
    /**
     * What the link behind the joint weighs, in kilograms. Left out, it is weighed by its shape.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    mass?: number | undefined;
    /**
     * The middle of that link's mass, in the frame its row ends in, as makers print it for dynamics; needs
     * `mass`. Left out, halfway to the next joint.
     * @default undefined
     * @optional true
     * @lengthIn
     */
    center?: Base.Point3 | undefined;
    /**
     * The most its motor can give, in newton meters, or in newtons for one that slides. Left out, it is as strong
     * as it has to be.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 10
     */
    motorForce?: number | undefined;
    /**
     * How far its motor gives way at its full force, in degrees or model units; needs `motorForce`. Left
     * out, half a degree or a millimeter.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    motorGive?: number | undefined;
}

/**
 * A robot's axis table and how it is to be read, for `robots.fromAxisTable`.
 * @beta
 */
export class RobotAxisTableDto extends RobotSharedDto {
    constructor(axes?: RobotAxis[], convention?: axisConventionEnum, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (axes !== undefined) { this.axes = axes; }
        if (convention !== undefined) { this.convention = convention; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Its axes, from the one that stands on the ground to the one that carries the tool.
     * @default undefined
     * @lengthIn
     */
    axes!: RobotAxis[];
    /**
     * How the rows are to be read; the maker's page says so or shows it in a drawing.
     * @default standard
     */
    convention?: axisConventionEnum | undefined = axisConventionEnum.standard;
}

/**
 * What every maker's command takes besides the model: whether it has shapes, its unit and where it stands.
 * @beta
 */
export abstract class MakerRobotSharedDto extends RobotSharedDto {
    /**
     * Whether it is drawn with its maker's shapes, loaded from Bitbybit when it is drawn. Not every model
     * has them and they can go away: lines are drawn then.
     * @default false
     */
    shapes?: boolean | undefined = false;
}

/**
 * Which arm of Universal Robots, in which unit and where, for `robots.universalRobots`.
 * @beta
 */
export class UniversalRobotsDto extends MakerRobotSharedDto {
    constructor(model?: universalRobotsModelEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which arm it is.
     * @default ur5e
     */
    model?: universalRobotsModelEnum | undefined = universalRobotsModelEnum.ur5e;
}

/**
 * Which arm of Franka Robotics, in which unit and where, for `robots.franka`.
 * @beta
 */
export class FrankaDto extends MakerRobotSharedDto {
    constructor(model?: frankaModelEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which arm it is.
     * @default frankaResearch3
     */
    model?: frankaModelEnum | undefined = frankaModelEnum.frankaResearch3;
}

/**
 * Which arm of KUKA, in which unit and where, for `robots.kuka`.
 * @beta
 */
export class KukaDto extends MakerRobotSharedDto {
    constructor(model?: kukaModelEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which arm it is.
     * @default kr210_r3100_2
     */
    model?: kukaModelEnum | undefined = kukaModelEnum.kr210_r3100_2;
}

/**
 * Which arm of ABB, in which unit and where, for `robots.abb`.
 * @beta
 */
export class AbbDto extends MakerRobotSharedDto {
    constructor(model?: abbModelEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which arm it is.
     * @default irb6700_200_260
     */
    model?: abbModelEnum | undefined = abbModelEnum.irb6700_200_260;
}

/**
 * Which arm of UFACTORY, in which unit and where, for `robots.ufactory`.
 * @beta
 */
export class UfactoryDto extends MakerRobotSharedDto {
    constructor(model?: ufactoryModelEnum, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (model !== undefined) { this.model = model; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Which arm it is.
     * @default xArm6
     */
    model?: ufactoryModelEnum | undefined = ufactoryModelEnum.xArm6;
}
