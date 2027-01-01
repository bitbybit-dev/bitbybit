import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../../api/inputs/simulation-inputs";
import type { LinkPlace } from "../../kinematics/kinematics-types";

export type UrdfMotion = "turns" | "slides" | "plane" | "ball" | "free" | "none";

export interface UrdfFile {
    readonly written: string;
    readonly scale: Base.Vector3;
}

export interface UrdfPiece {
    readonly place: LinkPlace;
    readonly color: string | undefined;
    readonly isHidden: boolean;
    readonly file?: UrdfFile | undefined;
    readonly body?: Simulation.ShapeBody | undefined;
}

export interface UrdfLink {
    readonly name: string;
    readonly mass: number | undefined;
    readonly middle: LinkPlace;
    readonly inertia: Base.InertiaTensor | undefined;
    readonly visuals: readonly UrdfPiece[];
    readonly collisions: readonly UrdfPiece[];
}

export interface UrdfFollows {
    readonly joint: string;
    readonly multiplier: number;
    readonly offset: number;
}

export interface UrdfJoint {
    readonly name: string;
    readonly motion: UrdfMotion;
    readonly parent: string;
    readonly child: string;
    readonly place: LinkPlace;
    readonly axis: Base.Vector3;
    readonly limits: readonly [least: number, most: number] | undefined;
    readonly speed: number | undefined;
    readonly effort: number | undefined;
    readonly damping: number | undefined;
    readonly friction: number | undefined;
    readonly follows: UrdfFollows | undefined;
}

export interface KnownJoints {
    readonly byName: ReadonlyMap<string, UrdfJoint>;
    readonly leaders: ReadonlyMap<string, UrdfFollows | undefined>;
}

export interface UrdfRobot {
    readonly name: string;
    readonly links: readonly UrdfLink[];
    readonly joints: readonly UrdfJoint[];
}

export interface ReadPiece {
    readonly shape?: Simulation.LinkShape | undefined;
    readonly body?: Simulation.ShapeBody | undefined;
}

export interface PiecesUsed {
    readonly pieces: readonly UrdfPiece[];
    readonly left: readonly UrdfPiece[];
    readonly isPart: boolean;
}

export type FilesAsked = Pick<Simulation.UrdfInfo, "files" | "notes">;

export interface PlacedUrdfJoint extends UrdfJoint {
    readonly stands: LinkPlace;
    readonly value: number;
}

export interface PlacedUrdf {
    readonly root: string;
    readonly links: ReadonlyMap<string, LinkPlace>;
    readonly joints: readonly PlacedUrdfJoint[];
}

export interface UrdfAsked {
    readonly urdf: string;
    readonly folder?: string | undefined;
    readonly tip?: string | undefined;
}
