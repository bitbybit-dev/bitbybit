import type { Base } from "@bitbybit-dev/base";
import type { LinkAddOn, LinkShape, jointTypeEnum, jointValueEnum, targetTypeEnum } from "./mechanism-parts";

/**
 * Where a link stands: the matrix that takes it there from where it is modelled.
 * @beta
 */
export interface LinkPose {
    /**
     * The name of the link.
     */
    link: string;
    /**
     * The matrix that moves the modelled link there, sixteen numbers in column-major order.
     */
    matrix: Base.TransformMatrix;
    /**
     * What it is drawn as, where it stands: a line from the joint that carries it to the farthest
     * joint or connector on it, with a branch to each of the others.
     */
    lines: Base.Line3[];
    /**
     * True for a link that is hidden: nothing of it is drawn, and it is not told as missing a shape.
     */
    hidden?: true | undefined;
    /**
     * The shape a drawing shows in place of the lines, placed as the link is modelled.
     */
    shape?: LinkShape | undefined;
    /**
     * What is fastened to the link and drawn beside it, placed as the link is modelled.
     */
    addOns?: LinkAddOn[] | undefined;
}

/**
 * Where a connector stands: its frame, moved along with its link.
 * @beta
 */
export interface ConnectorPose {
    /**
     * The name of the connector.
     */
    name: string;
    /**
     * The link it is on.
     */
    link: string;
    /**
     * Where it stands.
     */
    frame: Base.Frame;
    /**
     * The joint that closes fingers here, for the tool point of a gripper.
     */
    fingers?: string | undefined;
    /**
     * Whether what stands here comes and leaves sideways, as from the fork of a rack.
     */
    sideways?: boolean | undefined;
}

/**
 * Where a joint stands, seen from both links it holds together.
 * @beta
 */
export interface JointPose {
    /**
     * The name of the joint.
     */
    name: string;
    /**
     * How it lets its link move.
     */
    type: `${jointTypeEnum}`;
    /**
     * The link that carries it. Left out, it stands on the ground.
     */
    parent?: string | undefined;
    /**
     * The link it moves, or holds to `parent` where it closes a loop.
     */
    child: string;
    /**
     * Whether nothing drives it, like the turn of a cutter in its spindle.
     */
    passive?: boolean | undefined;
    /**
     * Its frame on the link that carries it.
     */
    frame: Base.Frame;
    /**
     * Its frame on the link it moves: the same one where the mechanism is modelled, turned and slid
     * from there as the joint is.
     */
    moved: Base.Frame;
    /**
     * Whether one of its limits holds it back: it was asked to go further, or past its limit it would
     * bring a missed target nearer or close a loop.
     */
    stopped: boolean;
    /**
     * Whether it moves faster than its speed limit just now. Only what plays a motion tells it.
     */
    tooFast?: boolean | undefined;
}

/**
 * A mechanism at one set of values: where its links, connectors and joints stand. A draw call shows
 * it as lines and axes.
 * @beta
 */
export interface MechanismPose {
    /**
     * The values it stands at, one for each joint value: those asked for, moved as little as its
     * limits and loops need. The turn of a ball or free joint comes back as half a turn at most.
     */
    values: number[];
    /**
     * Whether every loop is closed.
     */
    closed: boolean;
    /**
     * How long the lines of a link are on average, in model units: what a drawing sizes its marks
     * by. The same at every pose.
     */
    linkLength: number;
    /**
     * The unit of its lengths, when the mechanism tells one.
     */
    unit?: `${Base.unitOfLengthEnum}` | undefined;
    /**
     * Where each link stands.
     */
    links: LinkPose[];
    /**
     * Where each connector stands.
     */
    connectors: ConnectorPose[];
    /**
     * Where each joint stands.
     */
    joints: JointPose[];
}

/**
 * How much a target counts among others.
 * @beta
 */
export interface TargetWeight {
    /**
     * How much it counts against the other targets when not all can be met; 1 when left out. Keep
     * weights within a factor of 10000; to put one target first, use `must`.
     */
    weight?: number | undefined;
    /**
     * Whether it holds before the others are tried, such as a foot that stays on the ground.
     */
    must?: boolean | undefined;
}

/**
 * Asks for a connector's origin at a point.
 * @beta
 */
export interface PointTarget extends TargetWeight {
    /**
     * What the target fixes.
     */
    type: `${targetTypeEnum.point}`;
    /**
     * The name of the connector.
     */
    connector: string;
    /**
     * Where its origin goes.
     */
    point: Base.Point3;
}

/**
 * Asks for a connector's normal along a direction, wherever it stands.
 * @beta
 */
export interface DirectionTarget extends TargetWeight {
    /**
     * What the target fixes.
     */
    type: `${targetTypeEnum.direction}`;
    /**
     * The name of the connector.
     */
    connector: string;
    /**
     * Where its normal points.
     */
    direction: Base.Vector3;
}

/**
 * Asks for a connector's origin at a point and its normal along a direction.
 * @beta
 */
export interface AxisTarget extends TargetWeight {
    /**
     * What the target fixes.
     */
    type: `${targetTypeEnum.axis}`;
    /**
     * The name of the connector.
     */
    connector: string;
    /**
     * Where its origin goes.
     */
    point: Base.Point3;
    /**
     * Where its normal points.
     */
    direction: Base.Vector3;
}

/**
 * Asks for a connector on a whole frame.
 * @beta
 */
export interface FrameTarget extends TargetWeight {
    /**
     * What the target fixes.
     */
    type: `${targetTypeEnum.frame}`;
    /**
     * The name of the connector.
     */
    connector: string;
    /**
     * The frame it goes onto.
     */
    frame: Base.Frame;
}

/**
 * Asks for a joint at a value.
 * @beta
 */
export interface ValueTarget extends TargetWeight {
    /**
     * What the target fixes.
     */
    type: `${targetTypeEnum.value}`;
    /**
     * The name of the joint.
     */
    joint: string;
    /**
     * What it goes to, in degrees or model units.
     */
    value: number;
    /**
     * Which of the joint's values, for a joint with several; its first when left out.
     */
    kind?: `${jointValueEnum}` | undefined;
}

/**
 * What a mechanism is brought to: a point, a direction, an axis or a frame for one of its
 * connectors, or a value for one of its joints.
 * @beta
 */
export type MechanismTarget = PointTarget | DirectionTarget | AxisTarget | FrameTarget | ValueTarget;

/**
 * How near a mechanism came to one target.
 * @beta
 */
export interface TargetMiss {
    /**
     * How far away the connector stayed, in model units, or how far off the joint's value is; 0 for
     * a target that fixes only a direction.
     */
    distance: number;
    /**
     * The turn still missing, in degrees; 0 for a target that fixes no direction.
     */
    angle: number;
    /**
     * Whether the target was met.
     */
    reached: boolean;
}

/**
 * The values that bring a mechanism to its targets, or as near to them as it goes.
 * @beta
 */
export interface MechanismReach {
    /**
     * The values found, one for each joint value.
     */
    values: number[];
    /**
     * Whether every target was met with every loop closed, every limit kept and the balance held.
     */
    reached: boolean;
    /**
     * How near each target came, in the order they were given.
     */
    targets: TargetMiss[];
    /**
     * The names of the joints that ended at a limit.
     */
    atLimits: string[];
    /**
     * Those of them that keep it from coming nearer: past its limit, such a joint would bring a missed
     * target nearer or close a loop.
     */
    stopped: string[];
    /**
     * Whether every loop closed.
     */
    closed: boolean;
    /**
     * Whether the middle of the mass stays above `support`; true when none was given.
     */
    balanced: boolean;
    /**
     * Whether the search came to an end. When not, its passes ran out, and reaching again from
     * these values goes on.
     */
    settled: boolean;
    /**
     * What happened, in a sentence.
     */
    message: string;
}

/**
 * Every way to stand a connector on a frame.
 * @beta
 */
export interface MechanismPoses {
    /**
     * The poses, each as its joint values, the nearest to the values given first.
     */
    poses: number[][];
    /**
     * Whether these are all there are. An arm of an unusual build is searched, and its list may miss some.
     */
    complete: boolean;
    /**
     * How many more there would be without the joint limits, when that is known.
     */
    beyondLimits: number;
    /**
     * What was found, in a sentence.
     */
    message: string;
}

/**
 * How freely a connector moves from where a mechanism stands.
 * @beta
 */
export interface ConnectorFreedom {
    /**
     * In how many independent ways it can move, turning included: six for a full robot arm.
     */
    ways: number;
    /**
     * In how many independent directions its origin can move: three for a full robot arm, none for one
     * that only turns on the spot.
     */
    directions: number;
    /**
     * How far from losing one of them it is, from 1 down to 0. At 0 the joints would have to run
     * without end to go that way, which is called a singularity.
     */
    margin: number;
    /**
     * The direction it moves in with the most effort, part of it that is moving; the length says how much.
     */
    move: Base.Vector3;
    /**
     * The axis it turns about with the most effort, the part of it that is turning; the length says how much.
     */
    turn: Base.Vector3;
    /**
     * What that means, in a sentence.
     */
    message: string;
}
