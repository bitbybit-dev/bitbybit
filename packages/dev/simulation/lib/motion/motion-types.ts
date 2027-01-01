import type { Base, Clock } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { WayBack } from "./way-back";

export interface PathCorner {
    readonly origin: Base.Point3;
    readonly turn?: Base.Quaternion | undefined;
}

export interface PathStation extends PathCorner {
    readonly share: number;
}

export interface PathLeg {
    readonly from: PathCorner;
    readonly to: PathCorner;
    readonly length: number;
    readonly turned: number;
}

export interface PathArm {
    readonly linkLength: number;
    readonly size: number;
}

export interface JointValuePull {
    readonly part: "value";
    readonly at: number;
    readonly name: string;
}

export interface ConnectorPull {
    readonly part: "position" | "turn";
    readonly connector: string;
}

export type Pull = JointValuePull | ConnectorPull;

export type Range = readonly [least: number, most: number];

export interface PulledFrame {
    position?: Base.Point3;
    turn?: Base.Quaternion;
}

export interface ReadChanges {
    readonly values: ReadonlyMap<number, number>;
    readonly frames: ReadonlyMap<string, PulledFrame>;
}

export interface NumberNow {
    readonly now: number;
    readonly rest: number;
    readonly size: number;
    readonly isMoving: boolean;
}

export interface HurriedJoint {
    readonly joint: string;
    readonly speed: number;
    readonly fastest: number;
    readonly isTurn: boolean;
}

export interface PlayedMotion {
    readonly motion: Simulation.MechanismMotion;
    readonly clock: Clock;
}

export interface FollowedMotion extends PlayedMotion {
    readonly wayBack: WayBack;
    readonly leave: () => void;
}

export interface Stand {
    readonly pose: Simulation.MechanismPose;
    readonly reached: boolean;
    readonly message: string;
}

export interface GlideBack {
    readonly from: number[];
    readonly seconds: number;
    passed: number;
}

export type LiveSettings = Pick<Simulation.LiveMechanismDto, "mechanism" | "values" | "support"> & {
    readonly played?: PlayedMotion;
    readonly targets: Simulation.MechanismTarget[];
    readonly up: Base.Vector3;
    readonly handles: HandlesAsked;
};

export interface HandlesAsked {
    readonly which: Simulation.mechanismHandlesEnum;
    readonly names: readonly string[] | undefined;
    readonly offset: Base.Vector3;
}

export interface PieceOfBody {
    readonly body: number;
    readonly steps: number;
}

export interface LiveEnd {
    isOver: boolean;
    letGo: () => void;
}

export interface MadeLive<Live> {
    readonly make: (over: () => void) => Live;
    readonly made: ((live: Live) => (() => void) | void) | undefined;
}
