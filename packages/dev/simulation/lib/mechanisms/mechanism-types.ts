import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { Axes, MechanismModel, Placement, SpinLimit } from "../kinematics/kinematics-types";

export type JointValueName = `${Simulation.jointValueEnum}`;
export type JointType = `${Simulation.jointTypeEnum}`;
export type TargetType = `${Simulation.targetTypeEnum}`;

export type Issues = Simulation.MechanismIssue[];
export type Fields = Record<string, unknown>;
export type Room = readonly [least: number, most: number];
export type LengthUnit = Base.unitOfLengthEnum;

export interface Stand {
    readonly unit: LengthUnit;
    readonly frame?: Base.Frame | undefined;
}

export type Lengths<Name extends string> = Readonly<Record<Name, number>>;

export interface OwnValue {
    readonly joint: string;
    readonly kind: JointValueName;
    readonly modelled: number;
    readonly isPassive: boolean;
    readonly least: number;
    readonly most: number;
    readonly fastest: number;
}

export interface NamedAxes {
    readonly name: string;
    readonly link: number;
    readonly axes: Axes;
}

export interface ConnectorAxes extends NamedAxes {
    readonly fingers?: string;
    readonly sideways?: boolean;
}

export interface JointAxes extends NamedAxes {
    readonly type: JointType;
    readonly child: number;
    readonly isPassive: boolean;
    readonly childAxes: Axes;
    readonly closesLoop: boolean;
}

export interface LinkMarks {
    readonly places: Base.Point3[];
    carrier?: JointAxes;
}

export interface SwingLimit extends SpinLimit {
    readonly joint: string;
    readonly values: readonly number[];
}

export type GivenShape = Pick<Simulation.LinkShape, "file" | "part" | "scale" | "bodies"> & Pick<Stand, "unit">;

export type LinkLook = Pick<Simulation.MechanismLink, "shape" | "addOns">;

export interface CompiledMechanism {
    readonly model: MechanismModel;
    readonly links: readonly string[];
    readonly looks: ReadonlyMap<string, LinkLook>;
    readonly hidden: ReadonlySet<string>;
    readonly values: readonly OwnValue[];
    readonly unit?: Simulation.Mechanism["unit"];
    readonly connectors: readonly ConnectorAxes[];
    readonly joints: readonly JointAxes[];
    readonly swings: readonly SwingLimit[];
}

export interface ClosedMechanism {
    readonly placement: Placement;
    readonly isClosed: boolean;
    readonly stopped: readonly string[];
}

export interface RobotLoad {
    readonly payload: number;
    readonly left: number;
    readonly model: string;
}

export interface ReachReport {
    readonly targets: readonly Simulation.MechanismTarget[];
    readonly misses: readonly Simulation.TargetMiss[];
    readonly isReached: boolean;
    readonly isClosed: boolean;
    readonly isBalanced: boolean;
    readonly isSettled: boolean;
    readonly stopped: readonly string[];
    readonly angles: ReadonlySet<number>;
    readonly size: number;
}
