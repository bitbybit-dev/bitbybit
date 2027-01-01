import type { Base, Inputs } from "@bitbybit-dev/base";

export type JointMotion = "fastened" | "revolute" | "slider" | "cylindrical" | "planar" | "ball" | "free";

export type ValuePart = "slide" | "turn" | "spin";

export type AxisName = "x" | "y" | "z";

export interface Axes extends Readonly<Record<AxisName, Base.Vector3>> {
    readonly origin: Base.Point3;
    readonly turn: Base.Quaternion;
}

export interface TreeJoint {
    readonly motion: JointMotion;
    readonly parent: number;
    readonly child: number;
    readonly axes: Axes;
    readonly childAxes?: Axes | undefined;
    readonly modelled?: readonly number[] | undefined;
}

export interface JointValue {
    readonly part: ValuePart;
    readonly axis: Base.Vector3;
    readonly modelled: number;
}

export interface TreeStep {
    readonly joint: TreeJoint;
    readonly firstValue: number;
    readonly values: readonly JointValue[];
    readonly unspun?: Base.Quaternion | undefined;
}

export interface MechanismTree {
    readonly links: number;
    readonly values: number;
    readonly steps: readonly TreeStep[];
    readonly movedBy: readonly (readonly number[])[];
}

export interface LinkPlace {
    readonly turn: Base.Quaternion;
    readonly move: Base.Vector3;
}

export interface ValueMove {
    readonly turning: Base.Vector3;
    readonly moving: Base.Vector3;
}

export interface Placement {
    readonly values: readonly number[];
    readonly treeValues: readonly number[];
    readonly links: LinkPlace[];
    readonly moves: ValueMove[];
    readonly ground?: LinkPlace;
}

export interface LinkMass {
    readonly link: number;
    readonly mass: number;
    readonly center: Base.Point3;
}

export interface FollowedValue {
    readonly source: number;
    readonly ratio: number;
    readonly shift: number;
}

export interface SpinLimit {
    readonly firstValue: number;
    readonly most: number;
}

export interface MechanismModel {
    readonly tree: MechanismTree;
    readonly follows: readonly FollowedValue[];
    readonly values: number;
    readonly least: number[];
    readonly most: number[];
    readonly paces: number[];
    readonly loops: readonly TreeJoint[];
    readonly driven: readonly number[];
    readonly spinLimits: readonly SpinLimit[];
    readonly masses: readonly LinkMass[];
    readonly size: number;
    readonly farthest: number;
}

export interface LimitWall {
    readonly inward: readonly number[];
    readonly value?: number;
    readonly swing?: number;
}

export interface HeldBack {
    readonly values: readonly number[];
    readonly swings: readonly number[];
}

export type PlaceTask = "point" | "direction" | "axis" | "frame";

export interface LinkTask {
    readonly task: PlaceTask;
    readonly link: number;
    readonly axes: Axes;
    readonly goal: Axes;
    readonly weight: number;
    readonly isKept: boolean;
}

export interface ValueTask {
    readonly task: "value";
    readonly value: number;
    readonly goal: number;
    readonly weight: number;
    readonly isKept: boolean;
}

export type MechanismTask = LinkTask | ValueTask;

export interface HeldParts {
    readonly moves: readonly AxisName[];
    readonly turns: "all" | "axis" | "none";
}

export interface Match extends HeldParts {
    readonly link: number;
    readonly axes: Axes;
    readonly onLink: number;
    readonly onAxes: Axes;
    readonly weight: number;
}

export interface Mismatch {
    readonly here: Axes;
    readonly held: Axes;
    readonly gap: Base.Vector3;
    readonly turn: Base.Vector3;
}

export interface Rule {
    readonly rows: number;
    readonly misses: (at: Placement) => number[];
    readonly slopes: (at: Placement) => number[][];
}

export interface KnownSlopes {
    readonly place: LinkPlace;
    readonly onPlace: LinkPlace;
    readonly rows: number[][];
}

export interface CarriedMass {
    readonly values: readonly number[];
    readonly carried: readonly number[];
    readonly weights: number[];
    readonly share: number;
}

export interface SupportSide {
    readonly normal: Base.Vector3;
    readonly offset: number;
}

export interface ReachProblem extends Omit<Inputs.Math.ClosestValuesDto, "start"> {
    slopes: NonNullable<Inputs.Math.ClosestValuesDto["slopes"]>;
    least: number[];
    most: number[];
    paces: number[];
}

export interface ReachSettings {
    readonly support?: readonly SupportSide[] | undefined;
    readonly before?: readonly number[] | undefined;
    readonly attempts?: number | undefined;
    readonly passes?: number | undefined;
}

export interface TaskMiss {
    readonly distance: number;
    readonly angle: number;
    readonly isMet: boolean;
}

export interface MechanismReached {
    readonly values: number[];
    readonly isReached: boolean;
    readonly isClosed: boolean;
    readonly isWithinLimits: boolean;
    readonly isSettled: boolean;
    readonly misses: readonly TaskMiss[];
    readonly passes: number;
}

export interface JointLine {
    readonly origin: Base.Point3;
    readonly along: Base.Vector3;
}

export interface ArmAngles {
    readonly found: readonly (readonly number[])[];
    readonly areAllFound: boolean;
}

export type ArmAxes = readonly [JointLine, JointLine, JointLine, JointLine, JointLine, JointLine];

export interface MechanismFreedom {
    readonly free: number;
    readonly repeated: number;
}

export interface FreeMoves {
    readonly binding: number;
    readonly moves: Inputs.Math.SingularValues;
    readonly directions: number;
}

export interface LinkMove {
    readonly move: Base.Vector3;
    readonly turn: Base.Vector3;
}

export interface LinkFreedom {
    readonly ways: number;
    readonly directions: number;
    readonly share: number;
    readonly slowest: LinkMove;
}

export interface PoseChain {
    readonly values: ReadonlySet<number>;
    readonly loops: readonly TreeJoint[];
}

export interface SharedValues {
    readonly values: ReadonlySet<number>;
    readonly members: ReadonlySet<number>;
}

export interface SolveGroup {
    readonly values: readonly number[];
    readonly loops: readonly TreeJoint[];
    readonly tasks: readonly MechanismTask[];
    readonly spinLimits: readonly SpinLimit[];
    readonly isSupported: boolean;
}

export interface GroupReached {
    readonly at: readonly number[];
    readonly found: Inputs.Math.ClosestValues;
    readonly passes: number;
}

export interface LinkPoses {
    readonly poses: readonly number[][];
    readonly isComplete: boolean;
    readonly isEndless: boolean;
    readonly beyondLimits: number;
}
