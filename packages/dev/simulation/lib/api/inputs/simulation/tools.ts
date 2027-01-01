import type { Base } from "@bitbybit-dev/base";
import type { Mechanism, ShapeBody } from "./mechanism-parts";
import { RobotSharedDto } from "./robots";

/**
 * What the end of an end mill looks like, which is what it leaves behind: a flat floor, a round groove or
 * a sloping side.
 * @beta
 */
export enum endMillTipEnum {
    /**
     * Cut off straight, with a sharp corner.
     */
    flat = "flat",
    /**
     * A half ball, as wide as the cutter.
     */
    ball = "ball",
    /**
     * Flat in the middle, its corner rounded by `cornerRadius`.
     */
    bullNose = "bullNose",
    /**
     * Narrow at the end, `tipDiameter` wide, and wider upwards by `angle`: for deep and fine reliefs.
     */
    taper = "taper",
    /**
     * A point whose sides are `angle` apart, for engraving and for breaking edges.
     */
    vBit = "vBit",
}

/**
 * What a robot carries with a tool on it, and what its maker allows.
 * @beta
 */
export interface ToolLoad {
    /**
     * How heavy the tool is with everything on it, in kilograms.
     */
    mass: number;
    /**
     * What the maker says the robot carries, in kilograms; left out for a robot of no known maker.
     */
    payload?: number | undefined;
    /**
     * What is left for a part to carry, in kilograms; below 0 when the tool alone is too heavy. Left out
     * without a `payload`.
     */
    left?: number | undefined;
    /**
     * The same in a sentence, with what it does not tell.
     */
    message: string;
}

/**
 * The sizes of a gripper with two fingers, for `tools.gripper`.
 * @beta
 */
export class GripperDto extends RobotSharedDto {
    constructor(length?: number, opening?: number, mass?: number, force?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (length !== undefined) { this.length = length; }
        if (opening !== undefined) { this.opening = opening; }
        if (mass !== undefined) { this.mass = mass; }
        if (force !== undefined) { this.force = force; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How far its fingertips are from where it is mounted, in `unit`.
     * @default 0.15
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    length?: number | undefined = 0.15;
    /**
     * How far apart its fingers open, in `unit`.
     * @default 0.1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    opening?: number | undefined = 0.1;
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 1.2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 1.2;
    /**
     * How hard each finger presses at most, in newtons.
     * @default 100
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 10
     */
    force?: number | undefined = 100;
}

/**
 * The sizes of a suction cup, for `tools.suctionCup`.
 * @beta
 */
export class SuctionCupDto extends RobotSharedDto {
    constructor(diameter?: number, length?: number, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (diameter !== undefined) { this.diameter = diameter; }
        if (length !== undefined) { this.length = length; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How wide the cup is at its lip, in `unit`.
     * @default 0.05
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    diameter?: number | undefined = 0.05;
    /**
     * How far its lip is from where it is mounted, in `unit`.
     * @default 0.12
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    length?: number | undefined = 0.12;
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 0.3
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 0.3;
}

/**
 * The sizes of a spindle and the cutter in it, for `tools.spindle`.
 * @beta
 */
export class SpindleDto extends RobotSharedDto {
    constructor(length?: number, diameter?: number, angle?: number, cutter?: Mechanism, fits?: string, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (length !== undefined) { this.length = length; }
        if (diameter !== undefined) { this.diameter = diameter; }
        if (angle !== undefined) { this.angle = angle; }
        if (cutter !== undefined) { this.cutter = cutter; }
        if (fits !== undefined) { this.fits = fits; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How long its body is, in `unit`.
     * @default 0.3
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    length?: number | undefined = 0.3;
    /**
     * How thick its body is, in `unit`.
     * @default 0.12
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    diameter?: number | undefined = 0.12;
    /**
     * How far the cutter leans, in degrees: 0 points away from the arm, 90 along the X axis of its
     * flange, where a wide blade can touch the arm.
     * @default 90
     * @minimum 0
     * @maximum 90
     * @step 15
     */
    angle?: number | undefined = 90;
    /**
     * The cutter it holds, such as `tools.endMill` or `tools.sawBlade`. Left out, its connector `holder`
     * is free for one.
     * @default undefined
     * @optional true
     */
    cutter?: Mechanism | undefined;
    /**
     * The kind of holder it takes, such as `HSK-F63` or `ISO30`. A cutter whose holder is named otherwise does not
     * fit. Left empty, it names none.
     * @default HSK-F63
     */
    fits?: string | undefined = "HSK-F63";
    /**
     * How heavy it is without its cutter. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 9
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 9;
}

/**
 * The sizes of an end mill in its holder, for `tools.endMill`.
 * @beta
 */
export class EndMillDto extends RobotSharedDto {
    constructor(diameter?: number, length?: number, tip?: endMillTipEnum, cornerRadius?: number, tipDiameter?: number, angle?: number, collar?: number, fits?: string, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (diameter !== undefined) { this.diameter = diameter; }
        if (length !== undefined) { this.length = length; }
        if (tip !== undefined) { this.tip = tip; }
        if (cornerRadius !== undefined) { this.cornerRadius = cornerRadius; }
        if (tipDiameter !== undefined) { this.tipDiameter = tipDiameter; }
        if (angle !== undefined) { this.angle = angle; }
        if (collar !== undefined) { this.collar = collar; }
        if (fits !== undefined) { this.fits = fits; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How wide it cuts, in `unit`.
     * @default 0.012
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    diameter?: number | undefined = 0.012;
    /**
     * How far its tip is from the spindle, holder included, in `unit`.
     * @default 0.1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    length?: number | undefined = 0.1;
    /**
     * The shape of its end.
     * @default flat
     */
    tip?: endMillTipEnum | undefined = endMillTipEnum.flat;
    /**
     * The radius of its corner, for `bullNose` and `taper`, in `unit`. Half of `tipDiameter` ends a taper in a
     * ball.
     * @default 0.0015
     * @minimum 0
     * @maximum Infinity
     * @step 0.0005
     * @lengthIn unit
     */
    cornerRadius?: number | undefined = 0.0015;
    /**
     * How wide its very end is, for `taper`, in `unit`.
     * @default 0.003
     * @minimum 0
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    tipDiameter?: number | undefined = 0.003;
    /**
     * The angle between its two sides, for `taper` and `vBit`, in degrees.
     * @default 30
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 179
     * @step 5
     */
    angle?: number | undefined = 30;
    /**
     * How wide the collar of its holder is, which a rack holds it by, in `unit`. A very wide cutter gets a
     * wider one.
     * @default 0.063
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    collar?: number | undefined = 0.063;
    /**
     * The kind of holder it is in, such as `HSK-F63` or `ISO30`. It goes only into a spindle that names the same.
     * Left empty, it names none.
     * @default HSK-F63
     */
    fits?: string | undefined = "HSK-F63";
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 0.8
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 0.8;
}

/**
 * The sizes of a round saw blade on its arbor, for `tools.sawBlade`.
 * @beta
 */
export class SawBladeDto extends RobotSharedDto {
    constructor(diameter?: number, thickness?: number, collar?: number, fits?: string, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (diameter !== undefined) { this.diameter = diameter; }
        if (thickness !== undefined) { this.thickness = thickness; }
        if (collar !== undefined) { this.collar = collar; }
        if (fits !== undefined) { this.fits = fits; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How wide the blade is, in `unit`.
     * @default 0.25
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    diameter?: number | undefined = 0.25;
    /**
     * How thick the blade is, in `unit`.
     * @default 0.003
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    thickness?: number | undefined = 0.003;
    /**
     * How wide the collar of its holder is, which a rack holds it by, in `unit`. A small blade gets a narrower
     * one.
     * @default 0.063
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    collar?: number | undefined = 0.063;
    /**
     * The kind of holder it is on, such as `HSK-F63` or `ISO30`. It goes only into a spindle that names the same.
     * Left empty, it names none.
     * @default HSK-F63
     */
    fits?: string | undefined = "HSK-F63";
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 2;
}

/**
 * The sizes of a hot wire held in a bow, for `tools.hotWire`.
 * @beta
 */
export class HotWireDto extends RobotSharedDto {
    constructor(width?: number, depth?: number, wireDiameter?: number, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (width !== undefined) { this.width = width; }
        if (depth !== undefined) { this.depth = depth; }
        if (wireDiameter !== undefined) { this.wireDiameter = wireDiameter; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How long the straight wire is, from one end of the bow to the other, in `unit`.
     * @default 0.6
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    width?: number | undefined = 0.6;
    /**
     * How far the wire is from where the bow is mounted, in `unit`.
     * @default 0.3
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    depth?: number | undefined = 0.3;
    /**
     * How thick the wire is, in `unit`.
     * @default 0.001
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    wireDiameter?: number | undefined = 0.001;
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 1.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 1.5;
}

/**
 * The sizes of a saw whose wire carries diamond beads, for `tools.diamondWire`.
 * @beta
 */
export class DiamondWireDto extends RobotSharedDto {
    constructor(width?: number, depth?: number, wireDiameter?: number, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (width !== undefined) { this.width = width; }
        if (depth !== undefined) { this.depth = depth; }
        if (wireDiameter !== undefined) { this.wireDiameter = wireDiameter; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How long the straight wire is, from one end of the bow to the other, in `unit`.
     * @default 0.7
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    width?: number | undefined = 0.7;
    /**
     * How far the wire is from where the bow is mounted, in `unit`.
     * @default 0.45
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.05
     * @lengthIn unit
     */
    depth?: number | undefined = 0.45;
    /**
     * How thick the beads on the wire are, in `unit`.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    wireDiameter?: number | undefined = 0.01;
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 35
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 35;
}

/**
 * A tool of your own: its tool point, its weight and its shape, for `tools.create`.
 * @beta
 */
export class CreateToolDto extends RobotSharedDto {
    constructor(toolPoint?: Base.Frame, mass?: number, center?: Base.Point3, holds?: boolean, file?: string, part?: string, scale?: number, bodies?: ShapeBody[], unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (toolPoint !== undefined) { this.toolPoint = toolPoint; }
        if (mass !== undefined) { this.mass = mass; }
        if (center !== undefined) { this.center = center; }
        if (holds !== undefined) { this.holds = holds; }
        if (file !== undefined) { this.file = file; }
        if (part !== undefined) { this.part = part; }
        if (scale !== undefined) { this.scale = scale; }
        if (bodies !== undefined) { this.bodies = bodies; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * Where its tool point is, seen from its mounting face, whose Z points away from the robot;
     * `tools.toolPoint` makes it from the position and angles on a robot's screen.
     * @default undefined
     * @lengthIn
     */
    toolPoint!: Base.Frame;
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 1;
    /**
     * The middle of its mass, seen from its mounting face. Left out, halfway to the tool point.
     * @default undefined
     * @optional true
     * @lengthIn
     */
    center?: Base.Point3 | undefined;
    /**
     * Whether its tool point takes and holds things in a cell, as a vacuum or a magnetic gripper does. A tool that
     * works on things does not.
     * @default false
     */
    holds?: boolean | undefined = false;
    /**
     * The address of a glb, STL, Collada or OBJ file with its shape, modelled on its mounting face, which looks up.
     * @default undefined
     * @optional true
     */
    file?: string | undefined;
    /**
     * The name of the part of a glb that is the tool. Left out, the whole file.
     * @default undefined
     * @optional true
     */
    part?: string | undefined;
    /**
     * How many of `unit` one unit of the file or the bodies is. Left out, a file is in meters and bodies in
     * `unit`. STLs are often in millimeters.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    scale?: number | undefined;
    /**
     * Its shape as a few turned and raised bodies instead of a file, Z pointing away from the robot.
     * @default undefined
     * @optional true
     */
    bodies?: ShapeBody[] | undefined;
}

/**
 * The numbers a robot's screen shows for a tool, for `tools.toolPoint`.
 * @beta
 */
export class ToolPointDto {
    constructor(position?: Base.Point3, angles?: Base.Vector3) {
        if (position !== undefined) { this.position = position; }
        if (angles !== undefined) { this.angles = angles; }
    }
    /**
     * Where the tool point is from the middle of the mounting face, Z pointing away from it, in the units
     * of the robot: 350 mm is 0.35 in meters.
     * @default undefined
     * @lengthIn
     */
    position!: Base.Point3;
    /**
     * How far it is turned about the X, then the Y, then the Z axis of the mounting face, in degrees.
     * @default [0, 0, 0]
     */
    angles?: Base.Vector3 | undefined = [0, 0, 0];
}

/**
 * What both halves of a tool changer take: how wide they are and what they fit.
 * @beta
 */
export abstract class ChangerSharedDto extends RobotSharedDto {
    /**
     * How wide it is, in `unit`.
     * @default 0.125
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.005
     * @lengthIn unit
     */
    diameter?: number | undefined = 0.125;
    /**
     * The kind of changer it is. A robot takes only a tool whose half names the same. Left empty, it names
     * none.
     * @default tool changer
     */
    fits?: string | undefined = "tool changer";
}

/**
 * The sizes of the half of a tool changer that stays on the robot, for `tools.changer`.
 * @beta
 */
export class ChangerDto extends ChangerSharedDto {
    constructor(diameter?: number, height?: number, fits?: string, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (diameter !== undefined) { this.diameter = diameter; }
        if (height !== undefined) { this.height = height; }
        if (fits !== undefined) { this.fits = fits; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How high it is, in `unit`.
     * @default 0.05
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.005
     * @lengthIn unit
     */
    height?: number | undefined = 0.05;
    /**
     * How heavy it is. `tools.checkLoad` compares it with what a robot carries, in kilograms.
     * @default 1.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 1.5;
}

/**
 * A tool and the sizes of the changer plate it gets, for `tools.onChanger`.
 * @beta
 */
export class ToolOnChangerDto extends ChangerSharedDto {
    constructor(tool?: Mechanism, diameter?: number, height?: number, fits?: string, mass?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (tool !== undefined) { this.tool = tool; }
        if (diameter !== undefined) { this.diameter = diameter; }
        if (height !== undefined) { this.height = height; }
        if (fits !== undefined) { this.fits = fits; }
        if (mass !== undefined) { this.mass = mass; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * The tool, as the other methods of `tools` return it.
     * @default undefined
     */
    tool!: Mechanism;
    /**
     * How high the plate is, in `unit`.
     * @default 0.045
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.005
     * @lengthIn unit
     */
    height?: number | undefined = 0.045;
    /**
     * How heavy the plate is, without the tool. `tools.checkLoad` compares both with what a robot carries, in
     * kilograms.
     * @default 0.8
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 0.8;
}

/**
 * A robot and the tool it is to carry, for `tools.checkLoad`.
 * @beta
 */
export class ToolLoadDto {
    constructor(robot?: Mechanism, tool?: Mechanism) {
        if (robot !== undefined) { this.robot = robot; }
        if (tool !== undefined) { this.tool = tool; }
    }
    /**
     * The robot as its maker's command returns it, before anything is mounted on it.
     * @default undefined
     */
    robot!: Mechanism;
    /**
     * The tool, its weight in kilograms.
     * @default undefined
     */
    tool!: Mechanism;
}
