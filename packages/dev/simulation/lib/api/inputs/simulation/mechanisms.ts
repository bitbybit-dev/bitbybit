import type { LiveValue } from "@bitbybit-dev/base";
import { Base } from "@bitbybit-dev/base";
import type { jointValueEnum } from "./mechanism-parts";
import { type FingerJoint, type Mechanism, type MechanismConnector, type LinkShape, type MechanismJoint, type MechanismLink, jointTypeEnum } from "./mechanism-parts";
import type { MechanismPose, MechanismTarget } from "./poses-and-targets";

/**
 * A joint for `mechanisms.joint`. The limits are given one by one here; the joint it makes holds
 * them together.
 * @beta
 */
export class JointDto {
    constructor(name?: string, type?: jointTypeEnum, child?: string, parent?: string, frame?: Base.Frame, angle?: number, offset?: number, angleLimits?: Base.Vector2, offsetLimits?: Base.Vector2, xLimits?: Base.Vector2, yLimits?: Base.Vector2, zLimits?: Base.Vector2, swingLimit?: number, follows?: string, ratio?: number, shift?: number, closesLoop?: boolean, passive?: boolean, childFrame?: Base.Frame, speedLimit?: number, motorForce?: number, motorGive?: number, damping?: number, friction?: number) {
        if (name !== undefined) { this.name = name; }
        if (type !== undefined) { this.type = type; }
        if (child !== undefined) { this.child = child; }
        if (parent !== undefined) { this.parent = parent; }
        if (frame !== undefined) { this.frame = frame; }
        if (angle !== undefined) { this.angle = angle; }
        if (offset !== undefined) { this.offset = offset; }
        if (angleLimits !== undefined) { this.angleLimits = angleLimits; }
        if (offsetLimits !== undefined) { this.offsetLimits = offsetLimits; }
        if (xLimits !== undefined) { this.xLimits = xLimits; }
        if (yLimits !== undefined) { this.yLimits = yLimits; }
        if (zLimits !== undefined) { this.zLimits = zLimits; }
        if (swingLimit !== undefined) { this.swingLimit = swingLimit; }
        if (follows !== undefined) { this.follows = follows; }
        if (ratio !== undefined) { this.ratio = ratio; }
        if (shift !== undefined) { this.shift = shift; }
        if (closesLoop !== undefined) { this.closesLoop = closesLoop; }
        if (passive !== undefined) { this.passive = passive; }
        if (childFrame !== undefined) { this.childFrame = childFrame; }
        if (speedLimit !== undefined) { this.speedLimit = speedLimit; }
        if (motorForce !== undefined) { this.motorForce = motorForce; }
        if (motorGive !== undefined) { this.motorGive = motorGive; }
        if (damping !== undefined) { this.damping = damping; }
        if (friction !== undefined) { this.friction = friction; }
    }
    /**
     * What the joint is called; each name is used once in a mechanism.
     * @default undefined
     */
    name!: string;
    /**
     * How it lets the link move.
     * @default revolute
     */
    type?: jointTypeEnum | undefined = jointTypeEnum.revolute;
    /**
     * The name of the link it moves.
     * @default undefined
     */
    child!: string;
    /**
     * The name of the link that carries it. Left out, the joint stands on the ground.
     * @default undefined
     * @optional true
     */
    parent?: string | undefined;
    /**
     * Where the joint is as modelled: it turns about the frame's `normal` and slides along it.
     * @default undefined
     */
    frame!: Base.Frame;
    /**
     * The angle it has where it is modelled, in degrees, for a revolute, cylindrical or planar joint.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 5
     */
    angle?: number | undefined = 0;
    /**
     * The offset it has where it is modelled, in model units, for a slider or cylindrical joint.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    offset?: number | undefined = 0;
    /**
     * The least and the most of its angle, in degrees. Left out, it turns without end.
     * @default undefined
     * @optional true
     */
    angleLimits?: Base.Vector2 | undefined;
    /**
     * The least and the most of its offset, in model units. Left out, it slides without end.
     * @default undefined
     * @optional true
     */
    offsetLimits?: Base.Vector2 | undefined;
    /**
     * The least and the most a planar or free joint slides along its X axis, in model units.
     * @default undefined
     * @optional true
     */
    xLimits?: Base.Vector2 | undefined;
    /**
     * The least and the most a planar or free joint slides along its Y axis, in model units.
     * @default undefined
     * @optional true
     */
    yLimits?: Base.Vector2 | undefined;
    /**
     * The least and the most a free joint slides along its normal, in model units.
     * @default undefined
     * @optional true
     */
    zLimits?: Base.Vector2 | undefined;
    /**
     * The most a ball or free joint may turn altogether from where its turns are 0, in degrees; 180
     * is no limit.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 180
     * @step 5
     */
    swingLimit?: number | undefined;
    /**
     * The name of a revolute or slider joint it follows. It then has no value of its own.
     * @default undefined
     * @optional true
     */
    follows?: string | undefined;
    /**
     * What the followed joint's value is multiplied by: -1 turns the other way.
     * @default 1
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    ratio?: number | undefined = 1;
    /**
     * What is added to the followed value after `ratio`, in degrees or model units.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    shift?: number | undefined = 0;
    /**
     * Whether it closes a loop between two links that hang on other joints already.
     * @default false
     */
    closesLoop?: boolean | undefined = false;
    /**
     * Whether nothing drives it, so that it follows from the joints that are driven when a loop is
     * closed, like the rods of a delta robot.
     * @default false
     */
    passive?: boolean | undefined = false;
    /**
     * Where the link it moves has the frame that comes to `frame` once the loop is closed. For a joint that
     * closes a loop which is still open as modelled.
     * @default undefined
     * @optional true
     */
    childFrame?: Base.Frame | undefined;
    /**
     * The fastest a revolute joint turns, in degrees a second, or a slider moves, in model units a second.
     * A faster motion says so. Left out, there is none.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 10
     */
    speedLimit?: number | undefined;
    /**
     * The most its motor can push with: newton meters for a turning joint, newtons for a slide. Left out,
     * it is as strong as it has to be.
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
    /**
     * How much it brakes the faster it moves: newton meters at one radian a second, or newtons at one
     * meter a second.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    damping?: number | undefined = 0;
    /**
     * How much it holds back at any speed: newton meters for a turn, newtons for a slide.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    friction?: number | undefined = 0;
}

/**
 * A named frame on a link for `mechanisms.connector`, such as a gripper, a foot or a handle.
 * @beta
 */
export class ConnectorDto {
    constructor(name?: string, link?: string, frame?: Base.Frame, fits?: string, width?: number, fingers?: FingerJoint, holds?: boolean, sideways?: boolean) {
        if (name !== undefined) { this.name = name; }
        if (link !== undefined) { this.link = link; }
        if (frame !== undefined) { this.frame = frame; }
        if (fits !== undefined) { this.fits = fits; }
        if (width !== undefined) { this.width = width; }
        if (fingers !== undefined) { this.fingers = fingers; }
        if (holds !== undefined) { this.holds = holds; }
        if (sideways !== undefined) { this.sideways = sideways; }
    }
    /**
     * What the connector is called; each name is used once in a mechanism.
     * @default undefined
     */
    name!: string;
    /**
     * The name of the link it is on.
     * @default undefined
     */
    link!: string;
    /**
     * Where it is, with the mechanism as modelled.
     * @default undefined
     */
    frame!: Base.Frame;
    /**
     * What it fits, such as `HSK-F63`. Two connectors that both name something go together only when it
     * is the same.
     * @default undefined
     * @optional true
     */
    fits?: string | undefined;
    /**
     * How far apart two fingers stand that hold it here, such as the width of a part, in model units.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    width?: number | undefined;
    /**
     * The joint that closes the fingers here, for the tool point of a gripper.
     * @default undefined
     * @optional true
     */
    fingers?: FingerJoint | undefined;
    /**
     * Whether a tool point named `tcp` takes and holds things without fingers, as suction or a magnet does.
     * Other connectors always can.
     * @default false
     */
    holds?: boolean | undefined = false;
    /**
     * Whether what stands here in a cell leaves to the side, along the frame's direction, as out of a
     * fork. Off, it leaves straight back.
     * @default false
     */
    sideways?: boolean | undefined = false;
}

/**
 * A link for `mechanisms.link`: its weight, which `mechanisms.reach` balances, `mechanisms.centerOfMass`
 * reads and physics pulls down, or only its name, for one that stands still and carries joints.
 * @beta
 */
export class LinkDto {
    constructor(name?: string, mass?: number, center?: Base.Point3, hidden?: boolean, inertia?: Base.InertiaTensor, friction?: number, contact?: LinkShape[]) {
        if (name !== undefined) { this.name = name; }
        if (mass !== undefined) { this.mass = mass; }
        if (center !== undefined) { this.center = center; }
        if (hidden !== undefined) { this.hidden = hidden; }
        if (inertia !== undefined) { this.inertia = inertia; }
        if (friction !== undefined) { this.friction = friction; }
        if (contact !== undefined) { this.contact = contact; }
    }
    /**
     * The name the joints use for it.
     * @default undefined
     */
    name!: string;
    /**
     * How heavy it is, in kilograms for physics, in any one unit for balance. Left out, balance skips it
     * and physics estimates it from the shape.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    mass?: number | undefined;
    /**
     * The middle of its mass, with the mechanism as modelled; needed with `mass`.
     * @default undefined
     * @optional true
     */
    center?: Base.Point3 | undefined;
    /**
     * Whether it and its lines stay out of a drawing: for a link that only holds others. It has no shape and
     * no add-on; giving it one shows it.
     * @default false
     */
    hidden?: boolean | undefined = false;
    /**
     * How hard it is to turn about the middle of its mass, as `mesh.massProperties` gives it; needs `mass`.
     * Left out, physics works it out from the shape.
     * @default undefined
     * @optional true
     */
    inertia?: Base.InertiaTensor | undefined;
    /**
     * How well it grips what it touches: 0 is ice, 0.6 metal on metal, 1 rubber. Left out, what it touches
     * decides.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    friction?: number | undefined;
    /**
     * What it touches others with in physics, in place of the shape it is drawn as. An empty list
     * touches nothing.
     * @default undefined
     * @optional true
     */
    contact?: LinkShape[] | undefined;
}

/**
 * The parts `mechanisms.create` puts together: joints first, then the named frames on the links
 * and the weights of the links.
 * @beta
 */
export class CreateMechanismDto {
    constructor(joints?: MechanismJoint[], connectors?: MechanismConnector[], links?: MechanismLink[], unit?: `${Base.unitOfLengthEnum}`) {
        if (joints !== undefined) { this.joints = joints; }
        if (connectors !== undefined) { this.connectors = connectors; }
        if (links !== undefined) { this.links = links; }
        if (unit !== undefined) { this.unit = unit; }
    }
    /**
     * The joints, from `mechanisms.joint` or written by hand. At most 5,000 of them can move; any number
     * can be fastened.
     * @default undefined
     */
    joints!: MechanismJoint[];
    /**
     * The named frames on the links, from `mechanisms.connector`.
     * @default []
     */
    connectors?: MechanismConnector[] | undefined = [];
    /**
     * The links that have a weight, and those that stand still and carry joints, from
     * `mechanisms.link`.
     * @default []
     */
    links?: MechanismLink[] | undefined = [];
    /**
     * The unit its lengths are in, for `mechanisms.mount` and `mechanisms.toUnit`. Left out, `physics` takes
     * them for meters, so a model in millimeters weighs far too much.
     * @default undefined
     * @optional true
     */
    unit?: `${Base.unitOfLengthEnum}` | undefined;
}

/**
 * A mechanism made from a design, the file with its shapes and where it stands, for `mechanisms.fromDesign`.
 * @beta
 */
export class FromDesignDto {
    constructor(mechanism?: Mechanism, file?: string, frame?: Base.Frame) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (file !== undefined) { this.file = file; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * The mechanism as it was exported: right-handed, with Y up and X to the front.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The address of the glb exported with it, as the page can load it, which has a part for each link.
     * Left out, it is drawn as lines.
     * @default undefined
     * @optional true
     */
    file?: string | undefined;
    /**
     * Where the origin of the design goes: the frame's normal is its up, its direction its front.
     * Left out, the origin, with Y up and X to the front.
     * @default undefined
     * @optional true
     */
    frame?: Base.Frame | undefined;
}

/**
 * A mechanism and the unit its lengths are wanted in, for `mechanisms.toUnit`.
 * @beta
 */
export class MechanismUnitDto {
    constructor(mechanism?: Mechanism, unit?: Base.unitOfLengthEnum) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (unit !== undefined) { this.unit = unit; }
    }
    /**
     * The mechanism, which says what unit it is in now, as every robot and tool does.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The unit its lengths are wanted in.
     * @default millimetre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
}

/**
 * A mechanism and how many times larger it is to be, for `mechanisms.scale`.
 * @beta
 */
export class ScaleMechanismDto {
    constructor(mechanism?: Mechanism, factor?: number, center?: Base.Point3) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (factor !== undefined) { this.factor = factor; }
        if (center !== undefined) { this.center = center; }
    }
    /**
     * The mechanism, as `mechanisms.create` or one of `robots` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * How many times larger: 2 doubles every length, 0.5 halves it.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    factor?: number | undefined = 2;
    /**
     * The point that stays where it is, such as the foot of a robot that does not stand at the origin.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
}

/**
 * A mechanism on its own, for the methods that check it or say what is known about it:
 * `mechanisms.check`, `mechanisms.inspect` and `robots.modelInfo`.
 * @beta
 */
export class MechanismDto {
    constructor(mechanism?: Mechanism) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
    }
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
}

/**
 * A mechanism and the values it stands at, for `mechanisms.pose` and `mechanisms.centerOfMass`.
 * @beta
 */
export class MechanismValuesDto {
    constructor(mechanism?: Mechanism, values?: number[]) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (values !== undefined) { this.values = values; }
    }
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * One number for each joint value, in the order `mechanisms.inspect` lists them: degrees and
     * model units. Left out, it stands where it is modelled.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
}

/**
 * What every target says beside its goal: how much it counts and whether it holds before the
 * others are tried.
 * @beta
 */
export abstract class TargetSharedDto {
    /**
     * How much it counts against the other targets when not all can be met. Keep weights within a
     * factor of 10000; to put one target first, use `must`.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @exclusiveMinimum true
     * @step 0.1
     */
    weight?: number | undefined = 1;
    /**
     * Whether it holds before the others are tried, such as a foot that stays on the ground.
     * @default false
     */
    must?: boolean | undefined = false;
}

/**
 * A connector and the point `mechanisms.pointTarget` brings its origin to. The connector may
 * turn any way.
 * @beta
 */
export class PointTargetDto extends TargetSharedDto {
    constructor(connector?: string, point?: Base.Point3, weight?: number, must?: boolean) {
        super();
        if (connector !== undefined) { this.connector = connector; }
        if (point !== undefined) { this.point = point; }
        if (weight !== undefined) { this.weight = weight; }
        if (must !== undefined) { this.must = must; }
    }
    /**
     * The name of the connector.
     * @default undefined
     */
    connector!: string;
    /**
     * Where its origin goes.
     * @default undefined
     */
    point!: Base.Point3;
}

/**
 * A connector and the direction `mechanisms.directionTarget` turns its normal to. The connector
 * may stand anywhere.
 * @beta
 */
export class DirectionTargetDto extends TargetSharedDto {
    constructor(connector?: string, direction?: Base.Vector3, weight?: number, must?: boolean) {
        super();
        if (connector !== undefined) { this.connector = connector; }
        if (direction !== undefined) { this.direction = direction; }
        if (weight !== undefined) { this.weight = weight; }
        if (must !== undefined) { this.must = must; }
    }
    /**
     * The name of the connector.
     * @default undefined
     */
    connector!: string;
    /**
     * Where its normal points; any length but zero.
     * @default undefined
     */
    direction!: Base.Vector3;
}

/**
 * A connector, a point and a direction for `mechanisms.axisTarget`: enough for a drill, a torch or
 * a vacuum cup, which may turn about their own axis.
 * @beta
 */
export class AxisTargetDto extends TargetSharedDto {
    constructor(connector?: string, point?: Base.Point3, direction?: Base.Vector3, weight?: number, must?: boolean) {
        super();
        if (connector !== undefined) { this.connector = connector; }
        if (point !== undefined) { this.point = point; }
        if (direction !== undefined) { this.direction = direction; }
        if (weight !== undefined) { this.weight = weight; }
        if (must !== undefined) { this.must = must; }
    }
    /**
     * The name of the connector.
     * @default undefined
     */
    connector!: string;
    /**
     * Where its origin goes.
     * @default undefined
     */
    point!: Base.Point3;
    /**
     * Where its normal points; any length but zero.
     * @default undefined
     */
    direction!: Base.Vector3;
}

/**
 * A connector and the frame `mechanisms.frameTarget` brings it onto: origin, normal and
 * direction.
 * @beta
 */
export class FrameTargetDto extends TargetSharedDto {
    constructor(connector?: string, frame?: Base.Frame, weight?: number, must?: boolean) {
        super();
        if (connector !== undefined) { this.connector = connector; }
        if (frame !== undefined) { this.frame = frame; }
        if (weight !== undefined) { this.weight = weight; }
        if (must !== undefined) { this.must = must; }
    }
    /**
     * The name of the connector.
     * @default undefined
     */
    connector!: string;
    /**
     * The frame it goes onto.
     * @default undefined
     */
    frame!: Base.Frame;
}

/**
 * A joint and the value `mechanisms.valueTarget` brings it to, such as a pose to stay near or a
 * crank to turn.
 * @beta
 */
export class ValueTargetDto extends TargetSharedDto {
    constructor(joint?: string, value?: number, kind?: jointValueEnum, weight?: number, must?: boolean) {
        super();
        if (joint !== undefined) { this.joint = joint; }
        if (value !== undefined) { this.value = value; }
        if (kind !== undefined) { this.kind = kind; }
        if (weight !== undefined) { this.weight = weight; }
        if (must !== undefined) { this.must = must; }
    }
    /**
     * The name of the joint.
     * @default undefined
     */
    joint!: string;
    /**
     * What it goes to, in degrees or model units.
     * @default undefined
     */
    value!: number;
    /**
     * Which of the joint's values, for a joint with several. Left out, its first.
     * @default undefined
     * @optional true
     */
    kind?: jointValueEnum | undefined;
}

/**
 * A mechanism, what `mechanisms.reach` brings it to and where it starts from. The values found stay
 * close to the start, so passing the last ones back follows a moving target smoothly.
 * @beta
 */
export class ReachDto {
    constructor(mechanism?: Mechanism, targets?: MechanismTarget[], values?: number[], support?: Base.Point3[], up?: Base.Vector3, attempts?: number, passes?: number, before?: number[]) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (targets !== undefined) { this.targets = targets; }
        if (values !== undefined) { this.values = values; }
        if (support !== undefined) { this.support = support; }
        if (up !== undefined) { this.up = up; }
        if (attempts !== undefined) { this.attempts = attempts; }
        if (passes !== undefined) { this.passes = passes; }
        if (before !== undefined) { this.before = before; }
    }
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * What it is brought to. Targets marked `must` hold first; an empty list only closes the loops
     * and restores the limits.
     * @default undefined
     */
    targets!: MechanismTarget[];
    /**
     * The values it starts from, one for each joint value. Left out, it starts as modelled.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
    /**
     * Points it stands on, at least three, such as the corners of its feet. Its center of mass then
     * stays above the area they span; `links` must carry masses.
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
     * How many places to start from until one reaches. More find a pose far from the start; 1 stays
     * near it, which is what following a pointer needs.
     * @default 1
     * @minimum 1
     * @maximum 1000
     * @step 1
     */
    attempts?: number | undefined = 1;
    /**
     * The most passes each attempt may take for each group of targets. To follow a pointer give a
     * few, such as 4, and pass the values found back in.
     * @default 120
     * @minimum 1
     * @maximum 1000
     * @step 1
     */
    passes?: number | undefined = 120;
    /**
     * Where it stood before `values`, when a target is followed. It goes on the way it was going, so a
     * linkage lying flat does not fold over.
     * @default undefined
     * @optional true
     */
    before?: number[] | undefined;
}

/**
 * A mechanism, one of its connectors and the frame `mechanisms.posesFor` stands it on in every way
 * it can.
 * @beta
 */
export class PosesForDto {
    constructor(mechanism?: Mechanism, connector?: string, frame?: Base.Frame, values?: number[]) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (connector !== undefined) { this.connector = connector; }
        if (frame !== undefined) { this.frame = frame; }
        if (values !== undefined) { this.values = values; }
    }
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The name of the connector.
     * @default undefined
     */
    connector!: string;
    /**
     * The frame it stands on.
     * @default undefined
     */
    frame!: Base.Frame;
    /**
     * The values the poses are sorted by nearness to. Left out, those it is modelled at.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
}

/**
 * A mechanism, one of its connectors and the values it stands at, for `mechanisms.freedom`.
 * @beta
 */
export class FreedomDto {
    constructor(mechanism?: Mechanism, connector?: string, values?: number[]) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (connector !== undefined) { this.connector = connector; }
        if (values !== undefined) { this.values = values; }
    }
    /**
     * The mechanism, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The name of the connector.
     * @default undefined
     */
    connector!: string;
    /**
     * The values it stands at. Left out, those it is modelled at.
     * @default undefined
     * @optional true
     */
    values?: number[] | undefined;
}

/**
 * A mechanism, one of its connectors and another mechanism to put on it, for `mechanisms.mount`.
 * @beta
 */
export class MountDto {
    constructor(mechanism?: Mechanism, connector?: string, mounted?: Mechanism, by?: string, prefix?: string) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (connector !== undefined) { this.connector = connector; }
        if (mounted !== undefined) { this.mounted = mounted; }
        if (by !== undefined) { this.by = by; }
        if (prefix !== undefined) { this.prefix = prefix; }
    }
    /**
     * The mechanism that carries, as `mechanisms.create` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The name of the connector of `mechanism` that the other one is put on, such as `tool` on a robot
     * arm.
     * @default tool
     */
    connector?: string | undefined = "tool";
    /**
     * The mechanism that is put on it.
     * @default undefined
     */
    mounted!: Mechanism;
    /**
     * The name of the connector of `mounted` that goes onto it, on a link that stands still.
     * @default base
     */
    by?: string | undefined = "base";
    /**
     * What the names of `mounted` get in front, such as `left `, when both use the same names. Left out,
     * they stay as they are.
     * @default undefined
     * @optional true
     */
    prefix?: string | undefined;
}

/**
 * A mechanism and the file its shapes are in, for `mechanisms.withShapes`.
 * @beta
 */
export class WithShapesDto {
    constructor(mechanism?: Mechanism, file?: string, link?: string, part?: string, frame?: Base.Frame, scale?: number) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (file !== undefined) { this.file = file; }
        if (link !== undefined) { this.link = link; }
        if (part !== undefined) { this.part = part; }
        if (frame !== undefined) { this.frame = frame; }
        if (scale !== undefined) { this.scale = scale; }
    }
    /**
     * The mechanism, as `mechanisms.create` or one of `robots` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The address of a glb, STL, Collada or OBJ file, as the page can load it.
     * @default undefined
     */
    file!: string;
    /**
     * The link that gets the shape, hidden or not. Left out, every link that is not hidden gets the part of a
     * glb that has its name.
     * @default undefined
     * @optional true
     */
    link?: string | undefined;
    /**
     * The name of the part of a glb that `link` gets, with all it holds. Left out, the whole file.
     * @default undefined
     * @optional true
     */
    part?: string | undefined;
    /**
     * Where the file's origin goes with the mechanism as modelled: its X along the direction and its up
     * along the normal. Left out, the origin, with Y up.
     * @default undefined
     * @optional true
     */
    frame?: Base.Frame | undefined;
    /**
     * How many model units one unit of the file is. Left out, it is in meters, or model units for a
     * mechanism without a unit. STLs are often in millimeters.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    scale?: number | undefined;
}

/**
 * A mechanism, one of its links and what is fastened to it, for `mechanisms.withAddOn`.
 * @beta
 */
export class WithAddOnDto {
    constructor(mechanism?: Mechanism, link?: string, file?: string, name?: string, part?: string, frame?: Base.Frame, scale?: number) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (link !== undefined) { this.link = link; }
        if (file !== undefined) { this.file = file; }
        if (name !== undefined) { this.name = name; }
        if (part !== undefined) { this.part = part; }
        if (frame !== undefined) { this.frame = frame; }
        if (scale !== undefined) { this.scale = scale; }
    }
    /**
     * The mechanism, as `mechanisms.create` or one of `robots` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The link it is fastened to, such as `link 3` of a robot arm. A hidden one is shown from then on.
     * @default undefined
     */
    link!: string;
    /**
     * The address of a glb, STL, Collada or OBJ file, as the page can load it.
     * @default undefined
     */
    file!: string;
    /**
     * What it is called, to take it off again by; each name is used once in a mechanism.
     * @default add-on
     */
    name?: string | undefined = "add-on";
    /**
     * The name of the part of a glb that it is, with all it holds. Left out, the whole file.
     * @default undefined
     * @optional true
     */
    part?: string | undefined;
    /**
     * Where the file's origin goes with the mechanism as modelled: its X along the direction and its up
     * along the normal. Left out, the origin, with Y up.
     * @default undefined
     * @optional true
     */
    frame?: Base.Frame | undefined;
    /**
     * How many model units one unit of the file is. Left out, it is in meters, or model units for a
     * mechanism without a unit. STLs are often in millimeters.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    scale?: number | undefined;
}

/**
 * A mechanism and the add-ons to take off it, for `mechanisms.withoutAddOns`.
 * @beta
 */
export class WithoutAddOnsDto {
    constructor(mechanism?: Mechanism, names?: string[]) {
        if (mechanism !== undefined) { this.mechanism = mechanism; }
        if (names !== undefined) { this.names = names; }
    }
    /**
     * The mechanism, as `mechanisms.withAddOn` returns it.
     * @default undefined
     */
    mechanism!: Mechanism;
    /**
     * The names of the add-ons to take off. Left out, all of them.
     * @default undefined
     * @optional true
     */
    names?: string[] | undefined;
}

/**
 * A drawn object, the link it is fastened to and the pose that link stands in, for
 * `draw.moveWithLink`.
 * @beta
 */
export class MoveWithLinkDto<T> {
    constructor(body?: T, link?: string, pose?: MechanismPose | LiveValue<MechanismPose>) {
        if (body !== undefined) { this.body = body; }
        if (link !== undefined) { this.link = link; }
        if (pose !== undefined) { this.pose = pose; }
    }
    /**
     * The drawn object, as a draw call returned it, drawn where the link is modelled. Where it stands at
     * the first call counts as that place.
     * @default undefined
     */
    body!: T;
    /**
     * The name of the link.
     * @default undefined
     */
    link!: string;
    /**
     * The pose, as `mechanisms.pose` returns it, or a live one, such as `motion.live` returns: the
     * object then moves by itself whenever the pose changes.
     * @default undefined
     */
    pose!: MechanismPose | LiveValue<MechanismPose>;
}
