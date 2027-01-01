import type { Clock, LiveValue } from "@bitbybit-dev/base";
import { Base } from "@bitbybit-dev/base";
import type { Mechanism, ShapeBody } from "./mechanism-parts";
import type { MechanismMotion } from "./motion";
import type { MechanismPose } from "./poses-and-targets";
import { RobotSharedDto } from "./robots";

/**
 * How a robot goes to a place.
 * @beta
 */
export enum cellTravelEnum {
    /**
     * Every joint turns evenly and all arrive together, the quickest way; the tool swings along a curve.
     */
    joints = "joints",
    /**
     * The tool point goes along a straight line.
     */
    straight = "straight",
}

/**
 * One thing in a cell: a robot, a tool, a rack or a part, and what it stands on at the start.
 * @beta
 */
export interface CellObject {
    /**
     * What it is called; each name is used once in a cell, and none holds `: `.
     */
    name: string;
    /**
     * The mechanism it is. Something that only stands there is a mechanism without joints.
     */
    mechanism: Mechanism;
    /**
     * The name of the object it stands on or is held by at the start. Left out, it stands where it is
     * modelled.
     */
    on?: string | undefined;
    /**
     * The connector of that object it stands at. Left out, its `place 1`, or the only one it has for others.
     */
    place?: string | undefined;
    /**
     * Its own connector that comes to that place. Left out, its `seat` in a rack, its `grip` in a hand, or else
     * its `base`.
     */
    by?: string | undefined;
}

/**
 * Robots, tools, racks and parts, and what each stands on, as plain JSON. Experimental: the format may
 * still change.
 * @beta
 */
export interface Cell {
    /**
     * The version of this format, which `cells.create` writes; 1 when left out.
     */
    schemaVersion?: 1 | undefined;
    /**
     * Everything in it.
     */
    objects: CellObject[];
}

/**
 * A step in which the robot takes an object from where it stands.
 * @beta
 */
export interface TakeStep {
    /**
     * What kind of step it is.
     */
    type: "take";
    /**
     * The name of the object it takes, with all that stands on it.
     */
    object: string;
    /**
     * The connector of the object it is held by. Left out, its `grip`, or else its `base`.
     */
    by?: string | undefined;
    /**
     * What takes it: a connector of the robot or of what it holds, or an object it holds. Left out, the outermost
     * tool's `tcp`, `holder` or `tool`.
     */
    hand?: string | undefined;
    /**
     * How far before the object the straight way in begins, and how long the way out is, in `unit`. Left out,
     * 0.15 meters.
     */
    distance?: number | undefined;
    /**
     * The unit `distance` is given in. Left out, the cell's.
     */
    unit?: `${Base.unitOfLengthEnum}` | undefined;
}

/**
 * A step in which the robot puts an object it holds on a place.
 * @beta
 */
export interface PutStep {
    /**
     * What kind of step it is.
     */
    type: "put";
    /**
     * The name of the object it puts down, with all that stands on it.
     */
    object: string;
    /**
     * The name of the object it is put on.
     */
    on: string;
    /**
     * The connector it is put at. Left out, its `place 1`, or the only one it has for others.
     */
    place?: string | undefined;
    /**
     * The connector of the object that comes there. Left out, its `seat` in a rack, its `grip` in a hand, or else
     * its `base`.
     */
    by?: string | undefined;
    /**
     * How long the straight ways in and out are, in `unit`. Left out, 0.15 meters.
     */
    distance?: number | undefined;
    /**
     * The unit `distance` is given in. Left out, the cell's.
     */
    unit?: `${Base.unitOfLengthEnum}` | undefined;
}

/**
 * What the steps that bring a point of the robot somewhere have in common: the point, and what the frames
 * are seen from.
 * @beta
 */
export interface PointedStep {
    /**
     * The name of the object the frames are seen from, so that they go along with it. Left out, they are
     * places in the scene. In a left-handed scene they are turned over with the object.
     */
    on?: string | undefined;
    /**
     * The connector of that object they are seen from. Left out, its `place 1`, or the only one it has.
     */
    place?: string | undefined;
    /**
     * The name of the object whose connector is brought there: the robot or something it holds. Left out, the
     * tool it holds last, or itself.
     */
    object?: string | undefined;
    /**
     * That connector. Left out, its `tcp`, or else its `tool`.
     */
    connector?: string | undefined;
}

/**
 * A step in which the robot goes somewhere: to a frame, or to joint values.
 * @beta
 */
export interface MoveStep extends PointedStep {
    /**
     * What kind of step it is.
     */
    type: "move";
    /**
     * Where the tool point goes, its normal pointing out of the tool.
     */
    frame?: Base.Frame | undefined;
    /**
     * The joint values the robot goes to, instead of a frame.
     */
    values?: number[] | undefined;
    /**
     * The way it goes there; `joints` when left out.
     */
    travel?: `${cellTravelEnum}` | undefined;
}

/**
 * A step in which the tool works along a path.
 * @beta
 */
export interface FollowStep extends PointedStep {
    /**
     * What kind of step it is.
     */
    type: "follow";
    /**
     * The frames the tool point goes through, its normal pointing out of the tool.
     */
    frames: Base.Frame[];
    /**
     * How fast it goes along the path, in `unit` a second. Left out, 0.1 meters a second.
     */
    speed?: number | undefined;
    /**
     * How far before the path the straight way in begins, and how long the way out is, in `unit`. Left out,
     * 0.15 meters.
     */
    distance?: number | undefined;
    /**
     * The unit `speed` and `distance` are given in. Left out, the cell's, which the frames are always in.
     */
    unit?: `${Base.unitOfLengthEnum}` | undefined;
}

/**
 * A step in which one joint in the cell goes to a value, such as a turntable, a rail or a gripper's finger.
 * @beta
 */
export interface SetStep {
    /**
     * What kind of step it is.
     */
    type: "set";
    /**
     * The name of the object the joint is in.
     */
    object: string;
    /**
     * The name of the joint, one that turns about one axis or slides along one.
     */
    joint: string;
    /**
     * The angle in degrees or the offset in the cell's unit it goes to.
     */
    value: number;
    /**
     * How long it takes, in seconds, even where a joint has to go faster than its own limit. Left out, as
     * long as the program's speeds make it.
     */
    seconds?: number | undefined;
}

/**
 * A step in which nothing moves.
 * @beta
 */
export interface WaitStep {
    /**
     * What kind of step it is.
     */
    type: "wait";
    /**
     * How long, in seconds.
     */
    seconds: number;
}

/**
 * One step of a robot's program in a cell.
 * @beta
 */
export type CellStep = TakeStep | PutStep | MoveStep | FollowStep | SetStep | WaitStep;

/**
 * How one object in a cell moves over time.
 * @beta
 */
export interface CellMove {
    /**
     * The name of the object.
     */
    object: string;
    /**
     * Its joint values over time.
     */
    motion: MechanismMotion;
}

/**
 * The moment an object passes to another place, such as from a rack to the hand of a robot. From then on it
 * stands there and goes along.
 * @beta
 */
export interface CellHandover {
    /**
     * When, in seconds.
     */
    time: number;
    /**
     * The name of the object that changes hands.
     */
    object: string;
    /**
     * The name of the object it passes to.
     */
    on: string;
    /**
     * The connector of that object it stands at from then on.
     */
    place: string;
    /**
     * Its own connector that is there.
     */
    by: string;
    /**
     * When the straight way to the place it leaves or reaches begins, in seconds. From then until `ends` it
     * may touch both places, which a collision check goes by. Left out, only at `time`.
     */
    begins?: number | undefined;
    /**
     * When the straight way out ends, in seconds.
     */
    ends?: number | undefined;
}

/**
 * How everything in a cell moves and what changes hands when, as plain JSON. Where things stand follows from
 * it and the time alone, so any moment can be looked at, in any order.
 * @beta
 */
export interface CellMotion {
    /**
     * The version of this format, which `cells.program` writes; 1 when left out.
     */
    schemaVersion?: 1 | undefined;
    /**
     * How long it takes, in seconds.
     */
    seconds: number;
    /**
     * The objects that move by themselves, and how.
     */
    moves: CellMove[];
    /**
     * What changes hands, in the order it happens.
     */
    handovers: CellHandover[];
}

/**
 * A place in a program that the robot does not reach.
 * @beta
 */
export interface CellMiss {
    /**
     * The step it belongs to, the first being 0.
     */
    step: number;
    /**
     * When the robot is there, in seconds.
     */
    time: number;
    /**
     * How far from it the tool stays, and why, in a sentence.
     */
    message: string;
}

/**
 * A worked out program: the motion, when each step begins, and how well the robot follows.
 * @beta
 */
export interface CellProgram extends CellMotion {
    /**
     * When each step begins, in seconds.
     */
    starts: number[];
    /**
     * Whether every place is reached.
     */
    reached: boolean;
    /**
     * What came of it, in a sentence.
     */
    message: string;
    /**
     * The places that are not reached.
     */
    misses: CellMiss[];
}

/**
 * A place an object in a cell stands at.
 * @beta
 */
export interface CellStand {
    /**
     * The name of the object that has the place.
     */
    on: string;
    /**
     * The connector of that object.
     */
    place: string;
    /**
     * The connector of the object that stands there.
     */
    by: string;
}

/**
 * What an object in a cell stands on at one moment.
 * @beta
 */
export interface CellObjectPose {
    /**
     * The name of the object.
     */
    name: string;
    /**
     * The name of the object it stands on or is held by. Left out, it stands by itself.
     */
    on?: string | undefined;
    /**
     * The connector of that object it stands at.
     */
    place?: string | undefined;
    /**
     * Its own connector that stands there.
     */
    by?: string | undefined;
    /**
     * The place it is just coming from or going to, on the straight way there, so it may touch that too.
     */
    passing?: CellStand | undefined;
}

/**
 * Where everything in a cell stands at one moment, in the form a mechanism's pose has, so it is drawn like
 * one. Links, joints and connectors are named after their object, as in `robot: tool`.
 * @beta
 */
export interface CellPose extends MechanismPose {
    /**
     * What each object stands on.
     */
    objects: CellObjectPose[];
}

/**
 * A cell that a clock plays, from `cells.live`: a live value whose value is the cell's pose.
 * @beta
 */
export interface LiveCell extends LiveValue<CellPose> {
    /**
     * Where everything stands now.
     */
    readonly pose: CellPose;
    /**
     * The joints that move faster than they can just now, in words. Empty when there are none.
     */
    readonly message: string;
    /**
     * The clock that plays it.
     */
    readonly clock: Clock;
}

/**
 * An object for `cells.object`: what it is, and what it stands on at the start.
 * @beta
 */
export class CellObjectDto {
    constructor(name?: string, mechanism?: Mechanism, on?: string, place?: string, by?: string, loose?: boolean) {
        if (name !== undefined) { this.name = name; }
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (on !== undefined) { this.on = on; }
        if (place !== undefined) { this.place = place; }
        if (by !== undefined) { this.by = by; }
        if (loose !== undefined) { this.loose = loose; }
    }
    /**
     * What it is called; each name is used once in a cell, and none holds `: `.
     * @default robot
     */
    name?: string | undefined = "robot";
    /**
     * The mechanism it is, such as a robot, a tool, a rack or a part.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The name of the object it stands on or is held by at the start. Left out, it stands where it is
     * modelled.
     * @default undefined
     * @optional true
     */
    on?: string | undefined;
    /**
     * The connector of that object it stands at. Left out, its `place 1`, or the only one it has for others.
     * @default undefined
     * @optional true
     */
    place?: string | undefined;
    /**
     * Its own connector that comes to that place. Left out, its `seat` in a rack, its `grip` in a hand, or else
     * its `base`.
     * @default undefined
     * @optional true
     */
    by?: string | undefined;
    /**
     * True lets it fall, slide and be pushed in `simulation.physics`: its mechanism gets a free joint called
     * `loose`. Without physics it stays where it is.
     * @default false
     */
    loose?: boolean | undefined = false;
}

/**
 * The objects of a cell, for `cells.create`.
 * @beta
 */
export class CreateCellDto {
    constructor(objects?: CellObject[]) {
        if (objects !== undefined) { this.objects = objects; }
    }
    /**
     * The robots, tools, racks and parts in it, from `cells.object` or written by hand. Lengths take the unit
     * of the first.
     * @default undefined
     */
    objects!: CellObject[];
}

/**
 * What every step with lengths takes: the unit they are in.
 * @beta
 */
export abstract class StepSharedDto {
    /**
     * The unit its lengths are given in; a cell in another one converts them. Take the scene's.
     * @default metre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.metre;
}

/**
 * What a robot takes and how, for `cells.takeStep`.
 * @beta
 */
export class TakeStepDto extends StepSharedDto {
    constructor(object?: string, by?: string, hand?: string, distance?: number, unit?: Base.unitOfLengthEnum) {
        super();
        if (object !== undefined) { this.object = object; }
        if (by !== undefined) { this.by = by; }
        if (hand !== undefined) { this.hand = hand; }
        if (distance !== undefined) { this.distance = distance; }
        if (unit !== undefined) { this.unit = unit; }
    }
    /**
     * The name of the object it takes, with all that stands on it.
     * @default part
     */
    object?: string | undefined = "part";
    /**
     * The connector of the object it is held by. Left out, its `grip`, or else its `base`.
     * @default undefined
     * @optional true
     */
    by?: string | undefined;
    /**
     * What takes it: a connector of the robot or of what it holds, or an object it holds. Left out, the outermost
     * tool's `tcp`, `holder` or `tool`.
     * @default undefined
     * @optional true
     */
    hand?: string | undefined;
    /**
     * How far before the object the straight way in begins, and how long the way out is, in `unit`.
     * @default 0.15
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    distance?: number | undefined = 0.15;
}

/**
 * What a robot puts down and where, for `cells.putStep`.
 * @beta
 */
export class PutStepDto extends StepSharedDto {
    constructor(object?: string, on?: string, place?: string, by?: string, distance?: number, unit?: Base.unitOfLengthEnum) {
        super();
        if (object !== undefined) { this.object = object; }
        if (on !== undefined) { this.on = on; }
        if (place !== undefined) { this.place = place; }
        if (by !== undefined) { this.by = by; }
        if (distance !== undefined) { this.distance = distance; }
        if (unit !== undefined) { this.unit = unit; }
    }
    /**
     * The name of the object it puts down, with all that stands on it.
     * @default part
     */
    object?: string | undefined = "part";
    /**
     * The name of the object it is put on, such as a table or a rack.
     * @default table
     */
    on?: string | undefined = "table";
    /**
     * The connector it is put at. Left out, its `place 1`, or the only one it has for others.
     * @default undefined
     * @optional true
     */
    place?: string | undefined;
    /**
     * The connector of the object that comes there. Left out, its `seat` in a rack, its `grip` in a hand, or else
     * its `base`.
     * @default undefined
     * @optional true
     */
    by?: string | undefined;
    /**
     * How long the straight ways in and out are, in `unit`.
     * @default 0.15
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    distance?: number | undefined = 0.15;
}

/**
 * Where a robot goes and which way, for `cells.moveStep`.
 * @beta
 */
export class MoveStepDto {
    constructor(frame?: Base.Frame, values?: number[], travel?: cellTravelEnum, on?: string, place?: string, object?: string, connector?: string) {
        if (frame !== undefined) { this.frame = frame; }
        if (values !== undefined) { this.values = values; }
        if (travel !== undefined) { this.travel = travel; }
        if (on !== undefined) { this.on = on; }
        if (place !== undefined) { this.place = place; }
        if (object !== undefined) { this.object = object; }
        if (connector !== undefined) { this.connector = connector; }
    }
    /**
     * Where the tool point goes, its normal pointing out of the tool. Give this or `values`.
     * @default undefined
     * @optional true
     */
    frame?: Base.Frame | undefined;
    /**
     * The joint values the robot goes to, such as those it rests at.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
    /**
     * The way it goes there. Joint values are always reached joint by joint.
     * @default joints
     */
    travel?: cellTravelEnum | undefined = cellTravelEnum.joints;
    /**
     * The object the frame is seen from, so that it goes along with it, turned over in a left-handed scene. Left
     * out, it is a place in the scene.
     * @default undefined
     * @optional true
     */
    on?: string | undefined;
    /**
     * The connector of that object it is seen from. Left out, its `place 1`, or the only one it has.
     * @default undefined
     * @optional true
     */
    place?: string | undefined;
    /**
     * The name of the object whose connector is brought there. Left out, the tool the robot holds last, or the
     * robot itself.
     * @default undefined
     * @optional true
     */
    object?: string | undefined;
    /**
     * That connector. Left out, its `tcp`, or else its `tool`.
     * @default undefined
     * @optional true
     */
    connector?: string | undefined;
}

/**
 * The path a tool works along and how fast, for `cells.followStep`.
 * @beta
 */
export class FollowStepDto extends StepSharedDto {
    constructor(frames?: Base.Frame[], speed?: number, distance?: number, unit?: Base.unitOfLengthEnum, on?: string, place?: string, object?: string, connector?: string) {
        super();
        if (frames !== undefined) { this.frames = frames; }
        if (speed !== undefined) { this.speed = speed; }
        if (distance !== undefined) { this.distance = distance; }
        if (unit !== undefined) { this.unit = unit; }
        if (on !== undefined) { this.on = on; }
        if (place !== undefined) { this.place = place; }
        if (object !== undefined) { this.object = object; }
        if (connector !== undefined) { this.connector = connector; }
    }
    /**
     * The frames the tool point goes through, at least two, its normal pointing out of the tool.
     * @default undefined
     */
    frames!: Base.Frame[];
    /**
     * How fast it goes along the path, in `unit` a second.
     * @default 0.1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    speed?: number | undefined = 0.1;
    /**
     * How far before the path the straight way in begins, and how long the way out is, in `unit`.
     * @default 0.15
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    distance?: number | undefined = 0.15;
    /**
     * The object the frames are seen from, so that they go along with it, turned over in a left-handed scene.
     * Left out, they are places in the scene.
     * @default undefined
     * @optional true
     */
    on?: string | undefined;
    /**
     * The connector of that object they are seen from. Left out, its `place 1`, or the only one it has.
     * @default undefined
     * @optional true
     */
    place?: string | undefined;
    /**
     * The name of the object whose connector follows the path. Left out, the tool the robot holds last, or the
     * robot itself.
     * @default undefined
     * @optional true
     */
    object?: string | undefined;
    /**
     * That connector. Left out, its `tcp`, or else its `tool`.
     * @default undefined
     * @optional true
     */
    connector?: string | undefined;
}

/**
 * Which joint goes to which value, for `cells.setStep`.
 * @beta
 */
export class SetStepDto {
    constructor(object?: string, joint?: string, value?: number, seconds?: number) {
        if (object !== undefined) { this.object = object; }
        if (joint !== undefined) { this.joint = joint; }
        if (value !== undefined) { this.value = value; }
        if (seconds !== undefined) { this.seconds = seconds; }
    }
    /**
     * The name of the object the joint is in, such as a turntable.
     * @default turntable
     */
    object?: string | undefined = "turntable";
    /**
     * The name of the joint, one that turns about one axis or slides along one.
     * @default turntable
     */
    joint?: string | undefined = "turntable";
    /**
     * The angle in degrees or the offset in the cell's unit it goes to.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    value?: number | undefined = 0;
    /**
     * How long it takes, in seconds, even where a joint has to go faster than its own limit. Left out, as
     * long as the program's speeds make it.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    seconds?: number | undefined;
}

/**
 * How long everything in a cell stands still, for `cells.waitStep`.
 * @beta
 */
export class WaitStepDto {
    constructor(seconds?: number) {
        if (seconds !== undefined) { this.seconds = seconds; }
    }
    /**
     * How long, in seconds.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    seconds?: number | undefined = 1;
}

/**
 * A robot's steps in a cell and how fast it goes, for `cells.program`.
 * @beta
 */
export class CellProgramDto {
    constructor(cell?: Cell, robot?: string, steps?: CellStep[], values?: number[], speed?: number, turnSpeed?: number, changeSeconds?: number, unit?: Base.unitOfLengthEnum) {
        if (cell !== undefined) { this.cell = cell; }
        if (robot !== undefined) { this.robot = robot; }
        if (steps !== undefined) { this.steps = steps; }
        if (values !== undefined) { this.values = values; }
        if (speed !== undefined) { this.speed = speed; }
        if (turnSpeed !== undefined) { this.turnSpeed = turnSpeed; }
        if (changeSeconds !== undefined) { this.changeSeconds = changeSeconds; }
        if (unit !== undefined) { this.unit = unit; }
    }
    /**
     * The cell, as `cells.create` returns it.
     * @default undefined
     */
    cell!: Cell;
    /**
     * The name of the robot that does the steps.
     * @default robot
     */
    robot?: string | undefined = "robot";
    /**
     * What it does, in this order, from `cells.takeStep`, `cells.followStep` and the others.
     * @default undefined
     */
    steps!: CellStep[];
    /**
     * The joint values the robot starts at. Left out, where it is modelled.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
    /**
     * How fast the tool goes on straight ways at most, and joints that slide, in `unit` a second.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    speed?: number | undefined = 0.5;
    /**
     * How fast joints turn at most, in degrees a second.
     * @default 90
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 10
     */
    turnSpeed?: number | undefined = 90;
    /**
     * How long it stands still to take something or let it go, in seconds; longer where the fingers cannot
     * close that fast.
     * @default 0.6
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    changeSeconds?: number | undefined = 0.6;
    /**
     * The unit `speed` is given in; a cell in another one converts it. Take the scene's.
     * @default metre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.metre;
}

/**
 * A cell and the motion that plays in it, for `cells.pose` and `cells.live`.
 * @beta
 */
export abstract class CellSharedDto {
    /**
     * The cell, as `cells.create` returns it.
     * @default undefined
     */
    cell!: Cell;
    /**
     * How it moves, as `cells.program` returns it. Left out, everything stands where it starts.
     * @default undefined
     * @optional true
     */
    motion?: CellMotion | undefined;
    /**
     * Whether the motion starts over at its end instead of standing still there.
     * @default false
     */
    loops?: boolean | undefined = false;
}

/**
 * A cell at one moment of its motion, for `cells.pose`.
 * @beta
 */
export class CellPoseDto extends CellSharedDto {
    constructor(cell?: Cell, motion?: CellMotion, time?: number, loops?: boolean) {
        super();
        if (cell !== undefined) { this.cell = cell; }
        if (motion !== undefined) { this.motion = motion; }
        if (time !== undefined) { this.time = time; }
        if (loops !== undefined) { this.loops = loops; }
    }
    /**
     * The moment, in seconds from the start.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    time?: number | undefined = 0;
}

/**
 * A cell that a clock plays, for `cells.live`.
 * @beta
 */
export class LiveCellDto extends CellSharedDto {
    constructor(cell?: Cell, motion?: CellMotion, clock?: Clock, loops?: boolean) {
        super();
        if (cell !== undefined) { this.cell = cell; }
        if (motion !== undefined) { this.motion = motion; }
        if (clock !== undefined) { this.clock = clock; }
        if (loops !== undefined) { this.loops = loops; }
    }
    /**
     * The clock it runs by, as `time.clock` makes it.
     * @default undefined
     */
    clock!: Clock;
}

/**
 * What a rack for tools and one for cutters both take: how many places it has, how high they are and what
 * goes there.
 * @beta
 */
export abstract class RackSharedDto extends RobotSharedDto {
    /**
     * How many places it has, side by side.
     * @default 3
     * @minimum 1
     * @maximum 100
     * @step 1
     */
    places?: number | undefined = 3;
    /**
     * How high its forks are above where it stands, in `unit`.
     * @default 0.9
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    height?: number | undefined = 0.9;
    /**
     * What its places fit, such as `HSK-F63`. Left out, anything can be put there.
     * @default undefined
     * @optional true
     */
    fits?: string | undefined;
}

/**
 * The sizes of a rack for whole tools with their changer plates, such as grippers and spindles, for
 * `cells.toolRack`.
 * @beta
 */
export class ToolRackDto extends RackSharedDto {
    constructor(places?: number, spacing?: number, height?: number, opening?: number, reach?: number, fits?: string, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (places !== undefined) { this.places = places; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (height !== undefined) { this.height = height; }
        if (opening !== undefined) { this.opening = opening; }
        if (reach !== undefined) { this.reach = reach; }
        if (fits !== undefined) { this.fits = fits; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How far its places are apart, in `unit`.
     * @default 0.4
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    spacing?: number | undefined = 0.4;
    /**
     * How wide its forks are open, in `unit`. A changer plate has a neck of 0.8 times its diameter.
     * @default 0.104
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    opening?: number | undefined = 0.104;
    /**
     * How far the places are in front of its beam, in `unit`.
     * @default 0.25
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    reach?: number | undefined = 0.25;
}

/**
 * The sizes of a rack for cutters in their holders, which a spindle takes, for `cells.cutterRack`.
 * @beta
 */
export class CutterRackDto extends RackSharedDto {
    constructor(places?: number, spacing?: number, height?: number, opening?: number, reach?: number, fits?: string, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (places !== undefined) { this.places = places; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (height !== undefined) { this.height = height; }
        if (opening !== undefined) { this.opening = opening; }
        if (reach !== undefined) { this.reach = reach; }
        if (fits !== undefined) { this.fits = fits; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How far its places are apart, in `unit`.
     * @default 0.1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    spacing?: number | undefined = 0.1;
    /**
     * How wide its forks are open, in `unit`. A holder's collar has a groove of 0.84 times its width.
     * @default 0.0545
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    opening?: number | undefined = 0.0545;
    /**
     * How far the places are in front of its beam, in `unit`.
     * @default 0.06
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    reach?: number | undefined = 0.06;
}

/**
 * The sizes of a table with places in rows and columns, for `cells.table`.
 * @beta
 */
export class CellTableDto extends RobotSharedDto {
    constructor(length?: number, width?: number, height?: number, rows?: number, columns?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (length !== undefined) { this.length = length; }
        if (width !== undefined) { this.width = width; }
        if (height !== undefined) { this.height = height; }
        if (rows !== undefined) { this.rows = rows; }
        if (columns !== undefined) { this.columns = columns; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How long it is along its front, in `unit`.
     * @default 0.8
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    length?: number | undefined = 0.8;
    /**
     * How deep it is, in `unit`.
     * @default 0.6
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    width?: number | undefined = 0.6;
    /**
     * How high its top is, in `unit`.
     * @default 0.7
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    height?: number | undefined = 0.7;
    /**
     * How many rows its places stand in, one behind the other. It has 100 places at most.
     * @default 1
     * @minimum 1
     * @maximum 100
     * @step 1
     */
    rows?: number | undefined = 1;
    /**
     * How many places stand side by side in a row.
     * @default 1
     * @minimum 1
     * @maximum 100
     * @step 1
     */
    columns?: number | undefined = 1;
}

/**
 * The sizes of a pedestal that a robot stands on, for `cells.pedestal`.
 * @beta
 */
export class PedestalDto extends RobotSharedDto {
    constructor(width?: number, height?: number, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (width !== undefined) { this.width = width; }
        if (height !== undefined) { this.height = height; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How wide its top plate is, in `unit`.
     * @default 0.4
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    width?: number | undefined = 0.4;
    /**
     * How high its top is, in `unit`.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     * @lengthIn unit
     */
    height?: number | undefined = 0.5;
}

/**
 * The sizes, the weight and the look of a part that is worked on or carried, for `cells.part`.
 * @beta
 */
export class CellPartDto extends RobotSharedDto {
    constructor(length?: number, width?: number, height?: number, gripDepth?: number, mass?: number, color?: string, file?: string, part?: string, scale?: number, bodies?: ShapeBody[], unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (length !== undefined) { this.length = length; }
        if (width !== undefined) { this.width = width; }
        if (height !== undefined) { this.height = height; }
        if (gripDepth !== undefined) { this.gripDepth = gripDepth; }
        if (mass !== undefined) { this.mass = mass; }
        if (color !== undefined) { this.color = color; }
        if (file !== undefined) { this.file = file; }
        if (part !== undefined) { this.part = part; }
        if (scale !== undefined) { this.scale = scale; }
        if (bodies !== undefined) { this.bodies = bodies; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * How long it is along its front, in `unit`.
     * @default 0.12
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    length?: number | undefined = 0.12;
    /**
     * How wide it is where fingers hold it, in `unit`.
     * @default 0.06
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    width?: number | undefined = 0.06;
    /**
     * How high it is, in `unit`.
     * @default 0.06
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    height?: number | undefined = 0.06;
    /**
     * How far below its top a gripper's fingertips come, in `unit`: no more than its height, and 0 for a
     * suction cup.
     * @default 0.03
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     * @lengthIn unit
     */
    gripDepth?: number | undefined = 0.03;
    /**
     * How heavy it is. Take kilograms, as the robots and tools do.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined = 1;
    /**
     * Its color when it is drawn as a plain block.
     * @default #c69c6d
     */
    color?: string | undefined = "#c69c6d";
    /**
     * The address of a glb, STL, Collada or OBJ file it is drawn as, its origin in the middle of its bottom. Left out, it is a
     * plain block.
     * @default undefined
     * @optional true
     */
    file?: string | undefined;
    /**
     * The name of the part of that glb file. Left out, the whole file.
     * @default undefined
     * @optional true
     */
    part?: string | undefined;
    /**
     * How many of its units one unit of the file or the bodies is. Left out, a file counts as made in meters and
     * bodies as in `unit`.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     * @lengthIn unit
     */
    scale?: number | undefined;
    /**
     * The bodies it is modelled from, instead of a file, with the middle of its bottom at the origin and Z up.
     * @default undefined
     * @optional true
     */
    bodies?: ShapeBody[] | undefined;
}
