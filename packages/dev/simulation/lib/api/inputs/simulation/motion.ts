import type { Base, Clock, LiveValue } from "@bitbybit-dev/base";
import type { Mechanism } from "./mechanism-parts";
import type { MechanismPose, MechanismTarget } from "./poses-and-targets";

/**
 * Which handles a live mechanism has in the 3D view, for people to take hold of.
 * @beta
 */
export enum mechanismHandlesEnum {
    /**
     * A handle at every link with a connector that can move, and a dial or a rail at every joint that
     * can turn or slide by itself.
     */
    all = "all",
    /**
     * Only the handles that move connectors, such as the tool of an arm.
     */
    connectors = "connectors",
    /**
     * Only the dials and rails of the joints.
     */
    joints = "joints",
    /**
     * None: nothing in the 3D view can be pulled.
     */
    none = "none",
}

/**
 * How a mechanism moves over time: its joint values at a row of times, as plain JSON. Between two
 * times the values change evenly. Experimental: the format may still change.
 * @beta
 */
export interface MechanismMotion {
    /**
     * The version of this format, which every method here writes; 1 when left out.
     */
    schemaVersion?: 1 | undefined;
    /**
     * The times in seconds, each at least as late as the one before.
     */
    times: number[];
    /**
     * The joint values at each time, in the order poses are given in.
     */
    values: number[][];
}

/**
 * A place on a path that was not reached.
 * @beta
 */
export interface PathMiss {
    /**
     * When the connector is there, in seconds.
     */
    time: number;
    /**
     * How far from it the connector stays, and why, in a sentence.
     */
    message: string;
}

/**
 * The motion that takes a connector along a path, and how well it follows.
 * @beta
 */
export interface PathMotion extends MechanismMotion {
    /**
     * Whether every place on the path is reached, with every other target met.
     */
    reached: boolean;
    /**
     * What came of it, in a sentence.
     */
    message: string;
    /**
     * The places that are not reached, in the order of the path.
     */
    misses: PathMiss[];
}

/**
 * A value of a live mechanism with its limits, as the scene controls read it.
 * @beta
 */
export interface LiveMechanismValue {
    /**
     * The value now: a number, the three numbers of a place, or the four of a turn.
     */
    value: number | number[];
    /**
     * What it is called, for people.
     */
    name: string;
    /**
     * The end it is dragged to downwards: a whole `step`, at its limit or just past it, where a joint stops.
     */
    min?: number | undefined;
    /**
     * The end it is dragged to upwards: a whole `step`, at its limit or just past it, where a joint stops.
     */
    max?: number | undefined;
    /**
     * The step it is dragged by.
     */
    step?: number | undefined;
    /**
     * The step it is typed by: 0 takes any number between the limits.
     */
    typedStep?: number | undefined;
    /**
     * The unit written after it.
     */
    unit?: string | undefined;
}

/**
 * New values for a live mechanism by name: a number for a joint value, three for the place of a
 * connector, four for its turn.
 * @beta
 */
export type LiveChanges = Readonly<Record<string, number | string | boolean | readonly number[]>>;

/**
 * One place where people can take hold of a live mechanism.
 * @beta
 */
export interface MechanismHandle {
    /**
     * What it does: `move` a connector, `moveAndTurn` it, `turn` a joint, or `slide` one.
     */
    kind: "move" | "moveAndTurn" | "turn" | "slide";
    /**
     * The name of the connector or the joint.
     */
    name: string;
    /**
     * How far beside its connector it stands, in model units along the axes of the scene. The handle
     * of a joint has none, as it lies at the joint.
     */
    offset?: Base.Vector3 | undefined;
}

/**
 * Where a dial for a turning joint lies: the scene controls take it as the `place` of a dial.
 * @beta
 */
export interface JointDial {
    /**
     * The middle of the dial, on the joint.
     */
    center: Base.Point3;
    /**
     * The axis the joint turns about.
     */
    axis: Base.Vector3;
    /**
     * The way 0 degrees points.
     */
    zero: Base.Vector3;
    /**
     * The radius, in model units.
     */
    radius: number;
}

/**
 * Where a rail for a sliding joint lies: the scene controls take it as the `place` of a rail.
 * @beta
 */
export interface JointRail {
    /**
     * The place of the offset 0.
     */
    from: Base.Point3;
    /**
     * The way the offset grows.
     */
    direction: Base.Vector3;
}

/**
 * A mechanism that is moved while people watch: by a clock, by code or by hand. It is a live value
 * whose value is its pose, so drawing it once keeps the drawing up to date, and it is what the
 * scene controls take as `values`.
 *
 * Its values are named after their joint and what they measure, such as `Elbow.angle`,
 * `Rail.offset` or `Waist.turnX`. Every connector adds two, its place and its turn, such as
 * `tool.position` and `tool.turn`.
 * @beta
 */
export interface LiveMechanism extends LiveValue<MechanismPose> {
    /**
     * Where everything stands now, as `value` gives it.
     */
    readonly pose: MechanismPose;
    /**
     * The joint values now, in the order poses are given in.
     */
    readonly values: number[];
    /**
     * Whether the last change was followed all the way.
     */
    readonly reached: boolean;
    /**
     * What came of the last change by hand, in words. While it follows a motion: what it has to hold and
     * misses, and joints that move faster than they can. In both, a pose near a singularity.
     */
    readonly message: string;
    /**
     * Whether it stands where it was pulled to, or put by `standAt`: neither at its start nor where
     * its motion has it. A first pull counts once let go.
     */
    readonly pulled: boolean;
    /**
     * Whether a hand moves it at this moment, and has neither let go nor given up.
     */
    readonly held: boolean;
    /**
     * Where people can take hold of it, which its drawing shows as handles, dials and rails. None once
     * it is disposed of.
     */
    readonly handles: readonly MechanismHandle[];
    /**
     * The clock its motion runs by, when it has one.
     */
    readonly clock: Clock | undefined;
    /**
     * Stands it at joint values, with its loops closed.
     * @param values - The joint values
     */
    standAt(values: number[]): void;
    /**
     * Takes a pull back: stands it where its motion has it at the time of the clock or, when no clock
     * plays it, where it started.
     */
    goBack(): void;
    /**
     * Gives one of its values with its limits.
     * @param key - The name of the value
     * @returns The value now, or undefined when it has none of that name
     */
    describe(key: string): LiveMechanismValue | undefined;
    /**
     * Follows a change while it is still being made, in a few quick passes. A clock it follows is
     * paused.
     * @param changes - The values so far, by name
     */
    preview(changes: LiveChanges): void;
    /**
     * Follows the end of a change.
     * @param changes - The final values, by name
     */
    commit(changes: LiveChanges): void;
    /**
     * Goes back to where it stood before the change.
     */
    cancel(): void;
    /**
     * Asks to be told whenever it moves.
     * @param changed - Called after each move
     * @returns A function that ends the telling
     */
    subscribe(changed: () => void): () => void;
    /**
     * Says where a dial for a turning joint lies now.
     * @param joint - The name of the joint
     * @param radius - The radius; it follows the length of the links when left out
     * @returns The place of the dial
     */
    dialOf(joint: string, radius?: number): JointDial;
    /**
     * Says where a rail for a sliding joint lies now.
     * @param joint - The name of the joint
     * @returns The place of the rail
     */
    railOf(joint: string): JointRail;
    /**
     * Lets go of the clock and of everyone it tells. Its drawing stays, without handles.
     */
    dispose(): void;
}

/**
 * Joint values and when each is reached, for `motion.create`.
 * @beta
 */
export class CreateMotionDto {
    constructor(values?: number[][], times?: number[], seconds?: number) {
        if (values !== undefined) { this.values = values; }
        if (times !== undefined) { this.times = times; }
        if (seconds !== undefined) { this.seconds = seconds; }
    }
    /**
     * The joint values it goes through, in order, each as a pose is given.
     * @default undefined
     */
    values!: number[][];
    /**
     * When each is reached, in seconds. Left out, they are shared out evenly over `seconds`.
     * @default undefined
     * @optional true
     */
    times?: number[] | undefined;
    /**
     * How long it takes in all, when `times` are left out.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.5
     */
    seconds?: number | undefined = 5;
}

/**
 * What following a path takes, whether the path is given by points or by frames.
 * @beta
 */
export abstract class AlongPathSharedDto {
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The name of the connector that follows the path.
     * @default undefined
     */
    connector!: string;
    /**
     * How long it takes in all, at an even speed.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.5
     */
    seconds?: number | undefined = 5;
    /**
     * Targets that hold all the way, such as a tool that keeps pointing down or feet that stay where
     * they are.
     * @default []
     */
    targets?: MechanismTarget[] | undefined = [];
    /**
     * The values it starts from. Left out, it starts as modelled.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
    /**
     * The farthest apart two places worked out on the path may be, in model units. Left out, a hundredth
     * of the path, or less on a long or winding one.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    spacing?: number | undefined;
    /**
     * Points it stands on, at least three, as `mechanisms.reach` takes them.
     * @default undefined
     * @optional true
     */
    support?: Base.Point3[] | undefined;
    /**
     * Which way is up, for `support`.
     * @default [0, 1, 0]
     */
    up?: Base.Vector3 | undefined = [0, 1, 0];
}

/**
 * A mechanism and the points one of its connectors is taken through, for `motion.alongPoints`.
 * @beta
 */
export class AlongPointsDto extends AlongPathSharedDto {
    constructor(mechanism?: Mechanism, connector?: string, points?: Base.Point3[], seconds?: number, targets?: MechanismTarget[], values?: number[], spacing?: number, support?: Base.Point3[], up?: Base.Vector3) {
        super();
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (connector !== undefined) { this.connector = connector; }
        if (points !== undefined) { this.points = points; }
        if (seconds !== undefined) { this.seconds = seconds; }
        if (targets !== undefined) { this.targets = targets; }
        if (values !== undefined) { this.values = values; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (support !== undefined) { this.support = support; }
        if (up !== undefined) { this.up = up; }
    }
    /**
     * The points, in order, joined by straight lines. The connector turns as it likes on the way;
     * `targets` can hold its direction.
     * @default undefined
     */
    points!: Base.Point3[];
}

/**
 * A mechanism and the frames one of its connectors is stood on in turn, for `motion.alongFrames`.
 * @beta
 */
export class AlongFramesDto extends AlongPathSharedDto {
    constructor(mechanism?: Mechanism, connector?: string, frames?: Base.Frame[], seconds?: number, targets?: MechanismTarget[], values?: number[], spacing?: number, support?: Base.Point3[], up?: Base.Vector3) {
        super();
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (connector !== undefined) { this.connector = connector; }
        if (frames !== undefined) { this.frames = frames; }
        if (seconds !== undefined) { this.seconds = seconds; }
        if (targets !== undefined) { this.targets = targets; }
        if (values !== undefined) { this.values = values; }
        if (spacing !== undefined) { this.spacing = spacing; }
        if (support !== undefined) { this.support = support; }
        if (up !== undefined) { this.up = up; }
    }
    /**
     * The frames, in order. Between two of them the connector moves straight and turns evenly.
     * @default undefined
     */
    frames!: Base.Frame[];
}

/**
 * A mechanism, a motion of it and a time, for `motion.valuesAt`.
 * @beta
 */
export class MotionTimeDto {
    constructor(mechanism?: Mechanism, motion?: MechanismMotion, time?: number) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (motion !== undefined) { this.motion = motion; }
        if (time !== undefined) { this.time = time; }
    }
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The motion, as the methods of `motion` return it.
     * @default undefined
     */
    motion!: MechanismMotion;
    /**
     * The time in seconds. Before the start and after the end the motion stands still.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    time?: number | undefined = 0;
}

/**
 * A mechanism to move while people watch, what holds meanwhile, and the motion and clock it
 * follows, for `motion.live`.
 * @beta
 */
export class LiveMechanismDto {
    constructor(mechanism?: Mechanism, values?: number[], targets?: MechanismTarget[], support?: Base.Point3[], up?: Base.Vector3, motion?: MechanismMotion, clock?: Clock, handles?: mechanismHandlesEnum, handleNames?: string[], handleOffset?: Base.Vector3) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (values !== undefined) { this.values = values; }
        if (targets !== undefined) { this.targets = targets; }
        if (support !== undefined) { this.support = support; }
        if (up !== undefined) { this.up = up; }
        if (motion !== undefined) { this.motion = motion; }
        if (clock !== undefined) { this.clock = clock; }
        if (handles !== undefined) { this.handles = handles; }
        if (handleNames !== undefined) { this.handleNames = handleNames; }
        if (handleOffset !== undefined) { this.handleOffset = handleOffset; }
    }
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The values it starts at. Left out, it starts where its motion does, or as modelled.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
    /**
     * Targets that hold while it is pulled, such as feet that stay where they are.
     * @default []
     */
    targets?: MechanismTarget[] | undefined = [];
    /**
     * Points it stands on, at least three, as `mechanisms.reach` takes them.
     * @default undefined
     * @optional true
     */
    support?: Base.Point3[] | undefined;
    /**
     * Which way is up, for `support`.
     * @default [0, 1, 0]
     */
    up?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * The motion it follows, as the methods of `motion` return it. Played after a pull, it glides
     * back to the motion within half a second.
     * @default undefined
     * @optional true
     */
    motion?: MechanismMotion | undefined;
    /**
     * The clock the motion runs by, as `time.clock` makes it. Without one it stands at the start of
     * its motion.
     * @default undefined
     * @optional true
     */
    clock?: Clock | undefined;
    /**
     * What people can take hold of in the 3D view once it is drawn: connectors, joints, both or
     * nothing. A dial shows its joint's angle.
     * @default all
     */
    handles?: mechanismHandlesEnum | undefined = mechanismHandlesEnum.all;
    /**
     * The connectors and joints that get those handles, by name. Left out: the first connector on
     * each link that can move, and every joint that moves by itself.
     * @default undefined
     * @optional true
     */
    handleNames?: string[] | undefined;
    /**
     * How far beside their connectors the handles stand, in model units along the axes of the scene,
     * so as not to cover the tool. A connector still turns about itself.
     * @default [0, 0, 0]
     */
    handleOffset?: Base.Vector3 | undefined = [0, 0, 0];
}
