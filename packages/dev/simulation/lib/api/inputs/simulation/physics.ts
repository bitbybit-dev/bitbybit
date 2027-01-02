import type { Clock, LiveValue } from "@bitbybit-dev/base";
import type { Base } from "@bitbybit-dev/base";
import { EARTH_PULL, USUAL_SHOVE } from "../../../physics/physics.constants";
import type { Cell, CellMotion, CellPose } from "./cells";
import type { Mechanism } from "./mechanism-parts";
import type { MechanismMotion } from "./motion";
import type { MechanismPose } from "./poses-and-targets";

/**
 * Loads the MuJoCo physics engine: what the npm package `@mujoco/mujoco` gives when it is called.
 * @beta
 */
export type PhysicsEngineLoader = () => Promise<unknown>;

/**
 * What one motor has to give.
 * @beta
 */
export interface MotorLoad {
    /**
     * The name of the joint; in a cell `robot: shoulder`, the object first.
     */
    joint: string;
    /**
     * Which of its values the motor moves, such as `angle` or `offset`, for a joint with several.
     */
    value?: string | undefined;
    /**
     * Whether it turns: then the numbers are newton meters, and otherwise newtons.
     */
    turns: boolean;
    /**
     * The most it has to give, in newton meters or newtons.
     */
    most: number;
    /**
     * When that is, in seconds from the start.
     */
    time: number;
    /**
     * The most it can give, when the joint says so.
     */
    limit?: number | undefined;
    /**
     * How much of its limit it needs: 1 is all of it.
     */
    share?: number | undefined;
}

/**
 * What the motors have to give, from `physics.checkLoads`.
 * @beta
 */
export interface MotorLoads {
    /**
     * Whether no motor is asked for more than it can give. A motor without a limit does not count.
     */
    ok: boolean;
    /**
     * What came of it, in words.
     */
    message: string;
    /**
     * What each motor has to give, in the order of the joints.
     */
    loads: MotorLoad[];
    /**
     * The links that have no weight of their own and are weighed by their shape.
     */
    estimated: string[];
}

/**
 * A short push against one link, in newtons.
 * @beta
 */
export interface PhysicsPush {
    /**
     * The name of the link it pushes; in a cell `box: part`, the object first.
     */
    link: string;
    /**
     * How hard and which way it pushes, in newtons along the axes of the scene. It acts at the link's
     * center of mass.
     */
    force: Base.Vector3;
    /**
     * When it begins, in seconds from the start. Left out, it begins at the start, or at once in a live scene that
     * runs already.
     */
    time?: number | undefined;
    /**
     * How long it lasts, in seconds; 0.1 when left out.
     */
    seconds?: number | undefined;
}

/**
 * What happened in `physics.run`.
 * @beta
 */
export interface PhysicsRun {
    /**
     * Whether it ran to the end. An unstable one ends earlier.
     */
    ok: boolean;
    /**
     * What came of it, in words.
     */
    message: string;
    /**
     * How everything moved: a motion for `motion.live` when the scene is a mechanism.
     */
    motion?: MechanismMotion | undefined;
    /**
     * How everything moved: a motion for `cells.live` when the scene is a cell.
     */
    cellMotion?: CellMotion | undefined;
    /**
     * What each motor gave at most once the scene had settled, in the order of the joints.
     */
    loads: MotorLoad[];
    /**
     * The links that have no weight of their own and are weighed by their shape.
     */
    estimated: string[];
}

/**
 * A scene under gravity that runs by a clock, from `physics.live`: a live value whose value is its
 * pose. What was worked out is remembered, so the clock can be set back and played again; from its latest moment
 * it goes on working out.
 * @beta
 */
export interface LivePhysics extends LiveValue<MechanismPose | CellPose> {
    /**
     * Where everything is now, as `value` gives it.
     */
    readonly pose: MechanismPose | CellPose;
    /**
     * The joint values now, in the order poses are given in.
     */
    readonly values: number[];
    /**
     * Whether the physics engine and all shapes have arrived. Until then everything stands at its start.
     */
    readonly started: boolean;
    /**
     * What is worth knowing now, in words: a motor at its limit, things that start inside each other, a shape that
     * did not load, a scene too heavy for real time, or one that became unstable. Empty when all is well.
     */
    readonly message: string;
    /**
     * What each motor gives at this moment, in the order of the joints.
     */
    readonly loads: MotorLoad[];
    /**
     * The links that have no weight of their own and are weighed by their shape.
     */
    readonly estimated: string[];
    /**
     * The clock it runs by.
     */
    readonly clock: Clock;
    /**
     * Pushes a link. In the past it forgets what came after and works that out again.
     * @param push - The link, the force and how long it lasts
     */
    push(push: PhysicsPush): void;
    /**
     * Starts over from the beginning, without the pushes given since. If the engine did not load, it is asked for
     * again.
     */
    restart(): void;
    /**
     * Lets go of the clock and of the engine's memory. Its drawing, `loads` and `message` stay as they are, and
     * pushes and restarts do nothing more.
     */
    dispose(): void;
}

/**
 * What everything in `physics` takes: the scene, how it starts, and the gravity in it.
 * @beta
 */
export abstract class PhysicsSharedDto {
    /**
     * A mechanism, such as a robot, or a cell with robots, tools and parts. In a cell, objects made with `loose`
     * may fall, slide and be pushed.
     * @default undefined
     */
    scene!: Mechanism | Cell;
    /**
     * The motion its motors follow, from `motion` or `cells.program`. Left out, they hold it where it starts.
     * Objects cannot change hands in it yet.
     * @default undefined
     * @optional true
     */
    motion?: MechanismMotion | CellMotion | undefined;
    /**
     * The joint values it starts at, in the order a pose gives them. Left out, it starts as modelled. What
     * its `motion` moves starts where that begins.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
    /**
     * The pull of gravity along the axes of the scene, in meters per second squared, whatever unit the scene
     * is in.
     * @default [0, -9.81, 0]
     */
    gravity?: Base.Vector3 | undefined = [0, EARTH_PULL, 0];
    /**
     * What a cubic meter of a link without a weight weighs, in kilograms: 1000 for water, 7850 for steel.
     * `mesh.massProperties` takes it for a cubic model unit instead.
     * @default 1000
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 100
     */
    density?: number | undefined = 1000;
}

/**
 * A scene and its motion, for `physics.checkLoads`.
 * @beta
 */
export class CheckLoadsDto extends PhysicsSharedDto {
    constructor(scene?: Mechanism | Cell, motion?: MechanismMotion | CellMotion, values?: number[], gravity?: Base.Vector3, density?: number, cornerSeconds?: number) {
        super();
        if (scene !== undefined) { this.scene = scene; }
        if (motion !== undefined) { this.motion = motion; }
        if (values !== undefined) { this.values = values; }
        if (gravity !== undefined) { this.gravity = gravity; }
        if (density !== undefined) { this.density = density; }
        if (cornerSeconds !== undefined) { this.cornerSeconds = cornerSeconds; }
    }
    /**
     * How long a robot takes to change its speed at a corner, in seconds, since a motion turns there at once.
     * The motion may last at most 100000 times that.
     * @default 0.1
     * @minimum 0.001
     * @maximum 10
     * @step 0.01
     */
    cornerSeconds?: number | undefined = 0.1;
}

/**
 * What a scene that physics moves takes as well: the floor and the pushes it gets.
 * @beta
 */
export abstract class PhysicsFloorDto extends PhysicsSharedDto {
    /**
     * Whether there is an endless floor below, square to gravity.
     * @default true
     */
    floor?: boolean | undefined = true;
    /**
     * How high the floor lies above the origin, against gravity, in the unit of the scene.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    floorHeight?: number | undefined = 0;
}

/**
 * A scene to write in the format of MuJoCo, for `physics.toMjcf`.
 * @beta
 */
export class PhysicsTextDto extends PhysicsFloorDto {
    constructor(scene?: Mechanism | Cell, motion?: MechanismMotion | CellMotion, values?: number[], gravity?: Base.Vector3, density?: number, floor?: boolean, floorHeight?: number) {
        super();
        if (scene !== undefined) { this.scene = scene; }
        if (motion !== undefined) { this.motion = motion; }
        if (values !== undefined) { this.values = values; }
        if (gravity !== undefined) { this.gravity = gravity; }
        if (density !== undefined) { this.density = density; }
        if (floor !== undefined) { this.floor = floor; }
        if (floorHeight !== undefined) { this.floorHeight = floorHeight; }
    }
}

/**
 * A scene to work out for a number of seconds, for `physics.run`.
 * @beta
 */
export class RunPhysicsDto extends PhysicsFloorDto {
    constructor(scene?: Mechanism | Cell, motion?: MechanismMotion | CellMotion, seconds?: number, values?: number[], pushes?: PhysicsPush[], gravity?: Base.Vector3, density?: number, floor?: boolean, floorHeight?: number) {
        super();
        if (scene !== undefined) { this.scene = scene; }
        if (motion !== undefined) { this.motion = motion; }
        if (seconds !== undefined) { this.seconds = seconds; }
        if (values !== undefined) { this.values = values; }
        if (pushes !== undefined) { this.pushes = pushes; }
        if (gravity !== undefined) { this.gravity = gravity; }
        if (density !== undefined) { this.density = density; }
        if (floor !== undefined) { this.floor = floor; }
        if (floorHeight !== undefined) { this.floorHeight = floorHeight; }
    }
    /**
     * How many seconds it runs.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum 600
     * @step 1
     */
    seconds?: number | undefined = 5;
    /**
     * Pushes against links, from `physics.push`.
     * @default undefined
     * @optional true
     */
    pushes?: PhysicsPush[] | undefined;
}

/**
 * A scene that runs by a clock, for `physics.live`.
 * @beta
 */
export class LivePhysicsDto extends PhysicsFloorDto {
    constructor(scene?: Mechanism | Cell, clock?: Clock, motion?: MechanismMotion | CellMotion, values?: number[], pushes?: PhysicsPush[], gravity?: Base.Vector3, density?: number, floor?: boolean, floorHeight?: number, showContact?: boolean) {
        super();
        if (scene !== undefined) { this.scene = scene; }
        if (clock !== undefined) { this.clock = clock; }
        if (motion !== undefined) { this.motion = motion; }
        if (values !== undefined) { this.values = values; }
        if (pushes !== undefined) { this.pushes = pushes; }
        if (gravity !== undefined) { this.gravity = gravity; }
        if (density !== undefined) { this.density = density; }
        if (floor !== undefined) { this.floor = floor; }
        if (floorHeight !== undefined) { this.floorHeight = floorHeight; }
        if (showContact !== undefined) { this.showContact = showContact; }
    }
    /**
     * The clock it runs by, from `time.clock`. It waits for a scene that is too heavy for real time, and is set
     * back to 0 while the engine loads.
     * @default undefined
     */
    clock!: Clock;
    /**
     * Pushes against links, from `physics.push`. More can be given later in code.
     * @default undefined
     * @optional true
     */
    pushes?: PhysicsPush[] | undefined;
    /**
     * True draws what physics lets touch instead of the shapes themselves: every piece of a link as if it
     * were wrapped tightly. A shape from a file is one piece.
     * @default false
     */
    showContact?: boolean | undefined = false;
}

/**
 * A mechanism whose links are to be weighed, for `physics.weigh`.
 * @beta
 */
export class WeighDto {
    constructor(mechanism?: Mechanism, density?: number) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (density !== undefined) { this.density = density; }
    }
    /**
     * The mechanism whose links get a weight.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * What a cubic meter of it weighs, in kilograms: 1000 for water, 2700 for aluminum, 7850 for steel.
     * `mesh.massProperties` and `analysis.measure.massProperties` take it for a cubic model unit instead.
     * @default 1000
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 100
     */
    density?: number | undefined = 1000;
}

/**
 * A push against a link, for `physics.push`.
 * @beta
 */
export class PhysicsPushDto {
    constructor(link?: string, force?: Base.Vector3, time?: number, seconds?: number) {
        if (link !== undefined) { this.link = link; }
        if (force !== undefined) { this.force = force; }
        if (time !== undefined) { this.time = time; }
        if (seconds !== undefined) { this.seconds = seconds; }
    }
    /**
     * The name of the link it pushes; in a cell `box: part`, the object first.
     * @default undefined
     */
    link!: string;
    /**
     * How hard and which way it pushes, in newtons along the axes of the scene.
     * @default [100, 0, 0]
     */
    force?: Base.Vector3 | undefined = [USUAL_SHOVE, 0, 0];
    /**
     * When it begins, in seconds from the start. Left out, it begins at the start, or at once in a live scene that
     * runs already.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    time?: number | undefined;
    /**
     * How long it lasts, in seconds.
     * @default 0.1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.05
     */
    seconds?: number | undefined = 0.1;
}
