import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { LengthUnit } from "../mechanisms/mechanism-types";

export interface PreparedShape {
    readonly mesh: Base.PreparedMesh;
    readonly center: Base.Point3;
    readonly radius: number;
}

export interface Body {
    readonly name: string;
    readonly pose: number;
    readonly link: string;
    readonly names: readonly string[];
    readonly isAddOn: boolean;
    readonly isStill: boolean;
    readonly shape: Simulation.LinkShape;
    readonly matrix: Base.TransformMatrix;
}

export interface SceneItem extends Omit<Body, "shape" | "isStill"> {
    readonly shape: Simulation.LinkShape | undefined;
    readonly isPiece: boolean;
}

export interface StandingBody extends Body {
    readonly prepared: PreparedShape;
    readonly transformation: Base.TransformMatrixes;
    readonly center: Base.Point3;
}

export interface SceneBodies {
    readonly bodies: readonly Body[];
    readonly bare: readonly string[];
    readonly mayMeet: (first: Body, second: Body) => boolean;
}

export interface JoinedLinks {
    readonly isJoined: (first: string, second: string) => boolean;
    readonly isTogether: (first: string, second: string) => boolean;
    readonly isGrounded: (link: string) => boolean;
}

export interface Stand {
    readonly own: string;
    readonly holder: string;
    readonly isFork: boolean;
    readonly hands: readonly ReadonlySet<string>[];
}

export type Passing = Pick<Stand, "own" | "holder" | "hands">;

export interface Contact {
    readonly first: StandingBody;
    readonly second: StandingBody;
    readonly near: Base.MeshClearance3;
}

export interface CollisionAsked {
    readonly distance: number;
    readonly unit: LengthUnit;
    readonly allowed: readonly Simulation.AllowedContact[];
}

export interface ToldReport extends Pick<Simulation.CollisionReport, "pairs" | "unchecked"> {
    readonly unit: string | undefined;
    readonly loading: readonly string[];
}
