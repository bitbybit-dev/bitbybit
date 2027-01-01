import type { Base } from "@bitbybit-dev/base";

/**
 * How a joint lets its link move, in its own frame: it turns about the frame's `normal` and
 * slides along it, and a planar joint also slides across it.
 * @beta
 */
export enum jointTypeEnum {
    /**
     * Holds the link still.
     */
    fastened = "fastened",
    /**
     * Turns by `angle`, like a hinge.
     */
    revolute = "revolute",
    /**
     * Slides by `offset`, like a drawer.
     */
    slider = "slider",
    /**
     * Turns by `angle` and slides by `offset`, like a rod in a bushing.
     */
    cylindrical = "cylindrical",
    /**
     * Slides by `x` and `y` across the normal and turns by `angle` about it, like a mouse on a desk.
     */
    planar = "planar",
    /**
     * Turns any way about one point by `turnX`, `turnY` and `turnZ`, like a shoulder.
     */
    ball = "ball",
    /**
     * Moves by `x`, `y` and `z` and turns any way, like a body nothing holds.
     */
    free = "free",
}

/**
 * What one of a joint's values measures: an angle in degrees or a distance in model units.
 * @beta
 */
export enum jointValueEnum {
    /**
     * The turn about the joint's normal, in degrees.
     */
    angle = "angle",
    /**
     * The distance along the joint's normal, in model units.
     */
    offset = "offset",
    /**
     * The distance along the joint's X axis, in model units.
     */
    x = "x",
    /**
     * The distance along the joint's Y axis, in model units.
     */
    y = "y",
    /**
     * The distance along the joint's normal of a free joint, in model units.
     */
    z = "z",
    /**
     * The part of a ball or free joint's turn about its X axis, in degrees.
     */
    turnX = "turnX",
    /**
     * The part of a ball or free joint's turn about its Y axis, in degrees.
     */
    turnY = "turnY",
    /**
     * The part of a ball or free joint's turn about its normal, in degrees.
     */
    turnZ = "turnZ",
}

/**
 * What a target fixes: where a connector stands, where it points, both, also how it is turned
 * about that, or the value of a joint.
 * @beta
 */
export enum targetTypeEnum {
    /**
     * Brings a connector's origin to a point and leaves it free to turn.
     */
    point = "point",
    /**
     * Turns a connector's normal to a direction and leaves it free to move.
     */
    direction = "direction",
    /**
     * Brings a connector's origin to a point and its normal to a direction, free to turn about it.
     */
    axis = "axis",
    /**
     * Brings a connector onto a whole frame.
     */
    frame = "frame",
    /**
     * Brings a joint to a value.
     */
    value = "value",
}

/**
 * How far a joint may go, each as the least and the most: angles in degrees and distances in
 * model units. What is left out has no limit.
 * @beta
 */
export interface JointLimits {
    /**
     * The least and the most of the turn about the normal, in degrees.
     */
    angle?: [number, number] | undefined;
    /**
     * The least and the most of the slide along the normal, in model units.
     */
    offset?: [number, number] | undefined;
    /**
     * The least and the most of the slide along the X axis, in model units.
     */
    x?: [number, number] | undefined;
    /**
     * The least and the most of the slide along the Y axis, in model units.
     */
    y?: [number, number] | undefined;
    /**
     * The least and the most of a free joint's slide along the normal, in model units.
     */
    z?: [number, number] | undefined;
    /**
     * The most a ball or free joint may turn altogether from where its turns are 0, in degrees.
     */
    swing?: number | undefined;
    /**
     * The fastest a revolute joint turns, in degrees a second, or a slider moves, in model units a second.
     */
    speed?: number | undefined;
}

/**
 * A joint that has no value of its own: it stands at another joint's value times `ratio` plus
 * `shift`, like a geared shaft or the second finger of a gripper.
 * @beta
 */
export interface JointFollows {
    /**
     * The name of the revolute or slider joint it follows.
     */
    joint: string;
    /**
     * What the followed value is multiplied by; 1 when left out.
     */
    ratio?: number | undefined;
    /**
     * What is added after that, in degrees or model units; 0 when left out.
     */
    shift?: number | undefined;
}

/**
 * What drives a joint: how strong it is, and how stiffly it holds its value. Physics and the check of the
 * loads read it; a pose does not.
 * @beta
 */
export interface JointMotor {
    /**
     * The most it can push with: newton meters for a turn, newtons for a slide. What follows the joint is
     * moved by the same motor. Left out, it is as strong as it has to be.
     */
    force?: number | undefined;
    /**
     * How far it gives way at its full force, in degrees for a turn and in model units for a slide, as a
     * spring does; needs `force`. Left out, half a degree or a millimeter.
     */
    give?: number | undefined;
}

/**
 * A joint: it carries the link named `child` on the link named `parent`. Its `frame` stands in the
 * model's own coordinates, with the whole mechanism where it is modelled.
 * @beta
 */
export interface MechanismJoint {
    /**
     * What the joint is called; each name is used once.
     */
    name: string;
    /**
     * How it lets the link move.
     */
    type: `${jointTypeEnum}`;
    /**
     * The link that carries it: one another joint moves, or one listed in `links`, which then
     * stands still. Left out, the joint stands on the ground.
     */
    parent?: string | undefined;
    /**
     * The link it moves. One joint moves each link; joints that close a loop come on top.
     */
    child: string;
    /**
     * Where the joint is: it turns about the frame's `normal`, at its `origin`.
     */
    frame: Base.Frame;
    /**
     * The angle it has where it is modelled, in degrees; 0 when left out. Only revolute, cylindrical
     * and planar joints have one.
     */
    angle?: number | undefined;
    /**
     * The offset it has where it is modelled, in model units; 0 when left out. Only slider and
     * cylindrical joints have one.
     */
    offset?: number | undefined;
    /**
     * How far along its X axis a planar or free joint stands where it is modelled, in model units; 0 when
     * left out.
     */
    x?: number | undefined;
    /**
     * How far along its Y axis a planar or free joint stands where it is modelled, in model units; 0 when
     * left out.
     */
    y?: number | undefined;
    /**
     * How far along its normal a free joint stands where it is modelled, in model units; 0 when left out.
     */
    z?: number | undefined;
    /**
     * The part about its X axis of the turn a ball or free joint has where it is modelled, in degrees; 0 when
     * left out.
     */
    turnX?: number | undefined;
    /**
     * The part about its Y axis of the turn a ball or free joint has where it is modelled, in degrees; 0 when
     * left out.
     */
    turnY?: number | undefined;
    /**
     * The part about its normal of the turn a ball or free joint has where it is modelled, in degrees; 0 when
     * left out.
     */
    turnZ?: number | undefined;
    /**
     * How far it may go.
     */
    limits?: JointLimits | undefined;
    /**
     * The joint it follows, when it has no value of its own.
     */
    follows?: JointFollows | undefined;
    /**
     * Whether it closes a loop: both its links hang on other joints already, and it holds them
     * together. It has no value of its own.
     */
    closesLoop?: boolean | undefined;
    /**
     * Where the child has the frame that meets `frame` once the loop is closed, for a joint that closes a
     * loop which is still open where the mechanism is modelled. Left out, both links have it at `frame`.
     */
    childFrame?: Base.Frame | undefined;
    /**
     * Whether nothing drives it, like the rods of a delta robot. When loops are closed, passive joints
     * go where the others leave them, and the others keep the values they are given.
     */
    passive?: boolean | undefined;
    /**
     * What drives a revolute, slider or ball joint. Left out, it is driven as strongly as it has to be.
     */
    motor?: JointMotor | undefined;
    /**
     * How much it brakes the faster it moves, such as its grease: newton meters at one radian a second, or
     * newtons at one meter a second, as a URDF file writes it; 0 when left out.
     */
    damping?: number | undefined;
    /**
     * How much it holds back at any speed, such as its seals: newton meters or newtons; 0 when left out.
     */
    friction?: number | undefined;
}

/**
 * The joint that closes the fingers of a gripper: held `width` apart, it stands at `width` times `ratio`
 * plus `shift`, or where `table` says for fingers that swing.
 * @beta
 */
export interface FingerJoint {
    /**
     * The name of the revolute or slider joint that closes them.
     */
    joint: string;
    /**
     * What the width is multiplied by, such as 0.5 for two fingers that each go half the way; 1 when
     * left out.
     */
    ratio?: number | undefined;
    /**
     * What is added after that, in degrees or model units; 0 when left out.
     */
    shift?: number | undefined;
    /**
     * Pairs of a width and the joint's value there, the widths rising, instead of `ratio` and `shift`; in
     * between, along straight lines. For fingers that swing.
     */
    table?: Base.Point2[] | undefined;
    /**
     * Pairs of a width and how far behind the tool point the fingertips stand there, in model units. Left
     * out, they are always at the tool point.
     */
    behind?: Base.Point2[] | undefined;
}

/**
 * A named frame on a link, such as a gripper, a foot or a handle: what targets are given for, and where
 * two mechanisms meet, the one that is carried on the side its normal points to.
 * @beta
 */
export interface MechanismConnector {
    /**
     * What the connector is called; each name is used once.
     */
    name: string;
    /**
     * The link it is on.
     */
    link: string;
    /**
     * Where it is, in the model's own coordinates.
     */
    frame: Base.Frame;
    /**
     * What it fits, such as `HSK-F63`. Two connectors that both name something go together only when it
     * is the same.
     */
    fits?: string | undefined;
    /**
     * How far apart two fingers stand that hold it here, such as the width of a part, in model units.
     */
    width?: number | undefined;
    /**
     * The joint that closes the fingers here, for the tool point of a gripper.
     */
    fingers?: FingerJoint | undefined;
    /**
     * Whether a tool point named `tcp` takes and holds things without fingers, as suction or a magnet does.
     * Other connectors always can.
     */
    holds?: boolean | undefined;
    /**
     * Whether what stands here in a cell leaves to the side, along the frame's `direction`, as out of a
     * fork. Left out, it leaves straight back.
     */
    sideways?: boolean | undefined;
}

/**
 * How a modelled body looks, and where it stands within its shape.
 * @beta
 */
export interface BodyLook {
    /**
     * Its color, such as `#c0c4c8`; a light gray when left out.
     */
    color?: string | undefined;
    /**
     * How much it looks like metal, from 0 to 1; 0 when left out.
     */
    metallic?: number | undefined;
    /**
     * How rough it is, from 0, a mirror, to 1, dull; 0.6 when left out.
     */
    roughness?: number | undefined;
    /**
     * Where it stands within the shape, once for each frame, so one screw can be there four times.
     * Left out, it stands once in the shape's own frame.
     */
    frames?: Base.Frame[] | undefined;
}

/**
 * A body turned about the normal of its frame, as on a lathe.
 * @beta
 */
export interface RevolvedBody extends BodyLook {
    /**
     * What kind of body it is.
     */
    type: "revolved";
    /**
     * The corners of its half section, each a distance from the axis and a height along it.
     */
    profile: Base.Point2[];
    /**
     * The radius its edges are rounded with, less where they are too short for it; sharp when left out.
     */
    rounding?: number | undefined;
    /**
     * How many flat pieces go around, 3 to 1,000; 48 when left out.
     */
    segments?: number | undefined;
}

/**
 * A body raised from a flat outline along the normal of its frame, X running along its direction.
 * @beta
 */
export interface ExtrudedBody extends BodyLook {
    /**
     * What kind of body it is.
     */
    type: "extruded";
    /**
     * The corners of its outline, in order.
     */
    outline: Base.Point2[];
    /**
     * Outlines inside it that stay open.
     */
    holes?: Base.Point2[][] | undefined;
    /**
     * How far it is raised.
     */
    depth: number;
    /**
     * How large it is at each height, roundings included, about its frame's origin: pairs of a rising
     * height, 0 to 1, and a scale. Left out, 1 throughout.
     */
    scales?: Base.Point2[] | undefined;
    /**
     * The radius the corners of the outline and the holes are rounded with; sharp when left out.
     */
    cornerRadius?: number | undefined;
    /**
     * The radius the edges round its bottom and top are rounded with; sharp when left out.
     */
    rounding?: number | undefined;
    /**
     * How far its top is turned against its bottom, in degrees, as the flutes of a drill are. It takes
     * `segments` pieces for each quarter turn, 10,000 at most: over 300 turns when `segments` is left out.
     */
    twist?: number | undefined;
    /**
     * How many straight pieces draw a quarter turn of a rounded corner or of the twist, 1 to 1,000; 8 when left out.
     */
    segments?: number | undefined;
}

/**
 * A body given by its triangles, such as one from a CAD kernel.
 * @beta
 */
export interface MeshBody extends BodyLook {
    /**
     * What kind of body it is.
     */
    type: "mesh";
    /**
     * Its triangles; its normals shade it, and without them it is shaded by its shape.
     */
    mesh: Base.IndexedMesh;
}

/**
 * One body of a modelled shape.
 * @beta
 */
export type ShapeBody = RevolvedBody | ExtrudedBody | MeshBody;

/**
 * The 3D shape a link is drawn as, and where it stands: a file, one named part of it, or a few bodies
 * modelled from sizes. Without a shape, or while its file cannot be loaded, a link is drawn as lines.
 * @beta
 */
export interface LinkShape {
    /**
     * The address of a glb, STL, Collada (`.dae`) or OBJ file. One that starts with `bitbybit:` is a path in
     * Bitbybit's own library, whose files can change or go away. Left out when `bodies` are given.
     */
    file?: string | undefined;
    /**
     * The name of the part of a glb, Collada or OBJ file that is this link, with all it holds. Left out, the
     * whole file.
     */
    part?: string | undefined;
    /**
     * The color of what has none in its file, such as an STL. Left out, it is drawn in the color of links.
     */
    color?: string | undefined;
    /**
     * The bodies it is modelled from, instead of a file.
     */
    bodies?: ShapeBody[] | undefined;
    /**
     * Where the shape's origin goes with the mechanism as modelled: X along the frame's direction and
     * up along its normal. Up is Y in a glb and Z in every other file and for bodies.
     */
    frame: Base.Frame;
    /**
     * How many model units one unit of the shape is; 1 when left out. A glb and a Collada file are in meters,
     * an STL often in millimeters.
     */
    scale?: number | undefined;
    /**
     * Whether the shape is turned over from side to side, which shows it the right way round in a
     * left-handed scene. The commands that give shapes set it by the coordinate system in force.
     */
    mirrored?: boolean | undefined;
}

/**
 * Something fastened to a link that its own shape does not show, such as a hose package, a valve box
 * or a sensor: a shape with a name. It moves with the link.
 * @beta
 */
export interface LinkAddOn extends LinkShape {
    /**
     * What it is called; each name is used once in a mechanism.
     */
    name: string;
    /**
     * Whether it is a piece of the link itself, for a link whose shape is in several files: a collision check
     * then takes it for the link. Left out, it is something of its own.
     */
    piece?: boolean | undefined;
}

/**
 * What is known about a link beyond the joints: its weight and the middle of it, which balance and
 * physics need, the shape it is drawn as, what is fastened to it and what it touches others with. A link
 * that carries joints and stands still itself is listed here too, by name.
 * @beta
 */
export interface MechanismLink {
    /**
     * The name the joints use for it.
     */
    name: string;
    /**
     * How heavy it is: in any unit for balance, the same for every link, and in kilograms for physics. Left
     * out, it does not count for balance, and physics estimates it from the shape.
     */
    mass?: number | undefined;
    /**
     * The middle of its mass, in the model's own coordinates; needed with `mass`.
     */
    center?: Base.Point3 | undefined;
    /**
     * How hard it is to turn about that middle, along the model's axes as modelled, as `mesh.massProperties`
     * gives it: the unit of the mass times square model units. Needs `mass`. Left out, physics works it
     * out from the shape.
     */
    inertia?: Base.InertiaTensor | undefined;
    /**
     * How well it grips what it touches: 0 is ice, 0.6 metal on metal, 1 rubber. Where both say, the larger
     * counts; 0.6 when neither does.
     */
    friction?: number | undefined;
    /**
     * What it touches others with in physics, in place of the shape it is drawn as: simple bodies, or files of
     * them. Each is wrapped without hollows. An empty list touches nothing.
     */
    contact?: LinkShape[] | undefined;
    /**
     * The shape it is drawn as.
     */
    shape?: LinkShape | undefined;
    /**
     * What is fastened to it, drawn beside its shape or its lines.
     */
    addOns?: LinkAddOn[] | undefined;
    /**
     * Whether it and its lines stay out of a drawing: for a link that only holds others. It has no shape and
     * no add-on; giving it one shows it.
     */
    hidden?: boolean | undefined;
}

/**
 * Links held together by joints, as plain JSON. A drawer, a four-bar linkage, a robot arm and a
 * humanoid are all described this way. Experimental: the format may still change.
 * @beta
 */
export interface Mechanism {
    /**
     * The version of this format, which `create` writes; 1 when left out. An older package refuses a
     * newer version by name instead of misreading it.
     */
    schemaVersion?: 1 | undefined;
    /**
     * The joints, of which at most 5,000 can move. Their own values, in this order, are what a pose is given by.
     */
    joints: MechanismJoint[];
    /**
     * The named frames that targets are given for.
     */
    connectors?: MechanismConnector[] | undefined;
    /**
     * The links whose weight counts for balance, and those that stand still and carry joints.
     */
    links?: MechanismLink[] | undefined;
    /**
     * The unit its lengths are in: `mm`, `cm`, `m` or `in`. `mount` and `toUnit` convert by it. Left out,
     * they are plain model units, and `mount` takes them to be in the other mechanism's.
     */
    unit?: `${Base.unitOfLengthEnum}` | undefined;
    /**
     * Which maker's robot or gripper it is, by its maker's name for it, as `modelInfo` reads it. Left out
     * for any other mechanism, and once it is mounted, carries something or was resized.
     */
    model?: string | undefined;
}

/**
 * One thing wrong with a mechanism: where it is, as a path such as `joints[2].frame`, and what
 * is wrong.
 * @beta
 */
export interface MechanismIssue {
    /**
     * Where in the mechanism the problem is.
     */
    path: string;
    /**
     * What is wrong, in a sentence.
     */
    message: string;
}

/**
 * One of the values a pose is given by: which joint it belongs to and what it measures.
 * @beta
 */
export interface MechanismValue {
    /**
     * The name of the joint.
     */
    joint: string;
    /**
     * What it measures.
     */
    kind: `${jointValueEnum}`;
    /**
     * The least it may be, when it has a limit.
     */
    least?: number | undefined;
    /**
     * The most it may be, when it has a limit.
     */
    most?: number | undefined;
    /**
     * The fastest it may change, when it has a speed limit: degrees or model units a second.
     */
    fastest?: number | undefined;
    /**
     * What it is where the mechanism is modelled.
     */
    modelled: number;
    /**
     * Whether nothing drives its joint, so that it follows from the others.
     */
    passive: boolean;
}

/**
 * What a mechanism is made of: its values in the order poses give them, its links, and how
 * freely it moves.
 * @beta
 */
export interface MechanismInfo {
    /**
     * The values a pose is given by, in order.
     */
    values: MechanismValue[];
    /**
     * The names of all links, those that stand still included.
     */
    links: string[];
    /**
     * How many values can be chosen freely once every loop is closed.
     */
    freedom: number;
    /**
     * How many of the rules that close the loops only repeat others, as in any flat linkage.
     */
    repeatedRules: number;
    /**
     * The size its accuracy is measured by, in model units: the distance across its joints and
     * connectors.
     */
    size: number;
}
