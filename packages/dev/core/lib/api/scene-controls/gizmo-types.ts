import type { Base } from "@bitbybit-dev/base";

export type GizmoAxis = 0 | 1 | 2;

export type GizmoAxes = readonly [Base.Vector3, Base.Vector3, Base.Vector3];

export interface GizmoNumbers {
    readonly position: Base.Point3;
    readonly turn: Base.Quaternion;
}

export interface GizmoPlace {
    readonly from: Base.Point3;
    readonly scale: number;
    readonly offset: Base.Vector3;
}

export interface GizmoStand {
    readonly thing: Base.Point3;
    readonly at: Base.Point3;
    readonly turn: Base.Quaternion;
}

export type GizmoGrip =
    | { readonly kind: "knob" }
    | { readonly kind: "arrow", readonly axis: GizmoAxis }
    | { readonly kind: "ring", readonly axis: GizmoAxis };

export interface GizmoShape {
    readonly thing: Base.Point3;
    readonly at: Base.Point3;
    readonly axes: GizmoAxes;
    readonly ring: number;
    readonly arrow: number;
    readonly room: number;
    readonly knobRoom: number;
    readonly grips: readonly GizmoGrip[];
}

export interface GizmoArc {
    readonly points: readonly Base.Point3[];
    readonly hidden: number;
}

export interface GizmoTaken {
    readonly numbers: GizmoNumbers;
    readonly stand: GizmoStand;
    readonly scale: number;
}

export interface GizmoPull extends GizmoTaken {
    readonly grip: GizmoGrip;
    readonly axis: Base.Vector3;
    readonly slide: Base.Vector2 | undefined;
    readonly from: Base.Point3 | undefined;
    along: number;
    reached: number;
}

export interface GizmoBounds {
    readonly min: number;
    readonly max: number;
    readonly moveStep: number;
    readonly turnStep: number;
}

export interface GizmoFrame {
    readonly shape: GizmoShape;
    readonly open: number;
    readonly hot: number;
    readonly grab: number;
    readonly visible: number;
    readonly grip: GizmoGrip | undefined;
    readonly start: Base.Point3 | undefined;
}

export interface GizmoInk {
    readonly lit: number;
    readonly alpha: number;
}
