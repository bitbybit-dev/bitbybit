import { Base } from "@bitbybit-dev/base";
import type { Mechanism } from "./mechanism-parts";
import type { MechanismTarget } from "./poses-and-targets";

/**
 * How a humanoid stands: what `motion.live` and `mechanisms.reach` take to keep it on its feet.
 * @beta
 */
export interface HumanoidStance {
    /**
     * The joint values it stands at.
     */
    values: number[];
    /**
     * Targets that keep its feet where they are and its back upright.
     */
    targets: MechanismTarget[];
    /**
     * The heel and the toe of each foot, on its middle line. Its center of mass stays above the area
     * between them.
     */
    support: Base.Point3[];
    /**
     * Which way is up.
     */
    up: Base.Vector3;
}

/**
 * What everything made from sizes takes: the unit they are in.
 * @beta
 */
export abstract class SizedSharedDto {
    /**
     * The unit its sizes are given in, and every length of the mechanism that comes back. Take the scene's.
     * The defaults are in meters; a size left out is converted.
     * @default metre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.metre;
}

/**
 * What almost every ready-made robot and tool takes: the unit it is made in, where it stands and which way
 * it faces.
 * @beta
 */
export abstract class RobotSharedDto extends SizedSharedDto {
    /**
     * Where it stands: the frame's normal is its up and its direction is its front. Left out, it
     * stands at the origin with Y up and faces X.
     * @default undefined
     * @optional true
     * @lengthIn
     */
    frame?: Base.Frame | undefined;
}

/**
 * The sizes and the strength of a six-axis robot arm, for `robots.sixAxisArm`.
 * @beta
 */
export class SixAxisArmDto extends RobotSharedDto {
    constructor(baseHeight?: number, shoulderOffset?: number, upperArm?: number, forearm?: number, flange?: number, mass?: number, payload?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (baseHeight !== undefined) { this.baseHeight = baseHeight; }
        if (shoulderOffset !== undefined) { this.shoulderOffset = shoulderOffset; }
        if (upperArm !== undefined) { this.upperArm = upperArm; }
        if (forearm !== undefined) { this.forearm = forearm; }
        if (flange !== undefined) { this.flange = flange; }
        if (mass !== undefined) { this.mass = mass; }
        if (payload !== undefined) { this.payload = payload; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How high its shoulder is above where it stands, in `unit`.
     * @default 0.4
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    baseHeight?: number | undefined = 0.4;
    /**
     * How far its shoulder is in front of the axis it turns about, in `unit`.
     * @default 0.15
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    shoulderOffset?: number | undefined = 0.15;
    /**
     * How long its upper arm is, from shoulder to elbow, in `unit`.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    upperArm?: number | undefined = 0.5;
    /**
     * How long its forearm is, from elbow to the middle of its wrist, in `unit`. With the upper arm it is how
     * far the arm reaches from its shoulder.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    forearm?: number | undefined = 0.5;
    /**
     * How far its tool is from the middle of its wrist, in `unit`.
     * @default 0.15
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    flange?: number | undefined = 0.15;
    /**
     * What it weighs in all, in kilograms; its parts share it as those of similar robots do.
     * @default 120
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    mass?: number | undefined = 120;
    /**
     * What it can carry, in kilograms. Its motors are made strong enough to hold it with the arm stretched out.
     * @default 10
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    payload?: number | undefined = 10;
}

/**
 * The sizes and the strength of a collaborative robot arm, for `robots.cobot`.
 * @beta
 */
export class CobotDto extends RobotSharedDto {
    constructor(baseHeight?: number, upperArm?: number, forearm?: number, wrist?: number, mass?: number, payload?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (baseHeight !== undefined) { this.baseHeight = baseHeight; }
        if (upperArm !== undefined) { this.upperArm = upperArm; }
        if (forearm !== undefined) { this.forearm = forearm; }
        if (wrist !== undefined) { this.wrist = wrist; }
        if (mass !== undefined) { this.mass = mass; }
        if (payload !== undefined) { this.payload = payload; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How high its shoulder is above where it stands, in `unit`.
     * @default 0.18
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    baseHeight?: number | undefined = 0.18;
    /**
     * How long its upper arm is, from shoulder to elbow, in `unit`.
     * @default 0.52
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    upperArm?: number | undefined = 0.52;
    /**
     * How long its forearm is, from elbow to wrist, in `unit`. With the upper arm it is how far the arm reaches
     * from its shoulder.
     * @default 0.48
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    forearm?: number | undefined = 0.48;
    /**
     * How far the axes of its wrist are apart, and the last one from the tool, in `unit`.
     * @default 0.12
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    wrist?: number | undefined = 0.12;
    /**
     * What it weighs in all, in kilograms; its parts share it as those of similar robots do.
     * @default 25
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    mass?: number | undefined = 25;
    /**
     * What it can carry, in kilograms. Its motors are made strong enough to hold it with the arm stretched out.
     * @default 8
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    payload?: number | undefined = 8;
}

/**
 * The sizes and the strength of a SCARA robot, for `robots.scara`.
 * @beta
 */
export class ScaraDto extends RobotSharedDto {
    constructor(height?: number, upperArm?: number, forearm?: number, stroke?: number, mass?: number, payload?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (height !== undefined) { this.height = height; }
        if (upperArm !== undefined) { this.upperArm = upperArm; }
        if (forearm !== undefined) { this.forearm = forearm; }
        if (stroke !== undefined) { this.stroke = stroke; }
        if (mass !== undefined) { this.mass = mass; }
        if (payload !== undefined) { this.payload = payload; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How high its arm is above where it stands, in `unit`.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    height?: number | undefined = 0.5;
    /**
     * How long its upper arm is, from shoulder to elbow, in `unit`.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    upperArm?: number | undefined = 0.5;
    /**
     * How long its forearm is, from elbow to quill, in `unit`. With the upper arm it is how far the robot
     * reaches.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    forearm?: number | undefined = 0.5;
    /**
     * How far its quill moves down, in `unit`.
     * @default 0.25
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    stroke?: number | undefined = 0.25;
    /**
     * What it weighs in all, in kilograms; its parts share it as those of similar robots do.
     * @default 50
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    mass?: number | undefined = 50;
    /**
     * What it can carry, in kilograms. Its motors are made strong enough to hold it with the arm stretched out.
     * @default 6
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    payload?: number | undefined = 6;
}

/**
 * The sizes and the strength of a delta robot, for `robots.delta`.
 * @beta
 */
export class DeltaDto extends SizedSharedDto {
    constructor(baseRadius?: number, upperArm?: number, rods?: number, platformRadius?: number, rodSpacing?: number, mass?: number, payload?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (baseRadius !== undefined) { this.baseRadius = baseRadius; }
        if (upperArm !== undefined) { this.upperArm = upperArm; }
        if (rods !== undefined) { this.rods = rods; }
        if (platformRadius !== undefined) { this.platformRadius = platformRadius; }
        if (rodSpacing !== undefined) { this.rodSpacing = rodSpacing; }
        if (mass !== undefined) { this.mass = mass; }
        if (payload !== undefined) { this.payload = payload; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How far its motors are from the middle of its base plate, in `unit`.
     * @default 0.35
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    baseRadius?: number | undefined = 0.35;
    /**
     * How long the arms on its motors are, in `unit`.
     * @default 0.62
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    upperArm?: number | undefined = 0.62;
    /**
     * How long the rods below the arms are, in `unit`; longer than the arms and the base plate need to reach
     * its middle.
     * @default 1.4
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    rods?: number | undefined = 1.4;
    /**
     * How far from its middle the rods meet the plate that carries the tool, in `unit`.
     * @default 0.08
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    platformRadius?: number | undefined = 0.08;
    /**
     * How far the two rods of a pair are apart, in `unit`.
     * @default 0.15
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    rodSpacing?: number | undefined = 0.15;
    /**
     * What it weighs in all, in kilograms; its parts share it as those of similar robots do.
     * @default 120
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    mass?: number | undefined = 120;
    /**
     * What it can carry, in kilograms. Its motors are made strong enough to hold it with the arm stretched out.
     * @default 3
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    payload?: number | undefined = 3;
    /**
     * Where the middle of its base plate is: the frame's normal is up, and it hangs below. Left
     * out, over the origin, as high as its `rods` are long.
     * @default undefined
     * @optional true
     * @lengthIn
     */
    frame?: Base.Frame | undefined;
}

/**
 * The length of a rail, for `robots.rail`.
 * @beta
 */
export class RailDto extends RobotSharedDto {
    constructor(length?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (length !== undefined) { this.length = length; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How far its carriage travels, in `unit`.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    length?: number | undefined = 2;
}

/**
 * The height of a turntable, for `robots.turntable`.
 * @beta
 */
export class TurntableDto extends RobotSharedDto {
    constructor(height?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (height !== undefined) { this.height = height; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How high its table is above where it stands, in `unit`.
     * @default 0.2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    height?: number | undefined = 0.2;
}

/**
 * The size, the mass and the body of a humanoid, for `robots.humanoid`.
 * @beta
 */
export class HumanoidDto extends RobotSharedDto {
    constructor(height?: number, mass?: number, shapes?: boolean, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (height !== undefined) { this.height = height; }
        if (mass !== undefined) { this.mass = mass; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How tall it is, in `unit`.
     * @default 1.75
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    height?: number | undefined = 1.75;
    /**
     * What it weighs in all; its parts share it as a person's do.
     * @default 70
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    mass?: number | undefined = 70;
    /**
     * Whether it has a body to see and to touch the floor with. Without one it is drawn as lines.
     * @default true
     */
    shapes?: boolean | undefined = true;
}

/**
 * A humanoid to stand on its feet, for `robots.humanoidStance`.
 * @beta
 */
export class HumanoidStanceDto {
    constructor(mechanism?: Mechanism, knees?: number, elbows?: number) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (knees !== undefined) { this.knees = knees; }
        if (elbows !== undefined) { this.elbows = elbows; }
    }
    /**
     * The humanoid, as `robots.humanoid` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * How far its knees are bent, in degrees.
     * @default 15
     * @minimum 0
     * @maximum 150
     * @step 1
     */
    knees?: number | undefined = 15;
    /**
     * How far its elbows are bent, in degrees.
     * @default 30
     * @minimum 0
     * @maximum 145
     * @step 1
     */
    elbows?: number | undefined = 30;
}
