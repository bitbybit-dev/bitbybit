import type { Base } from "@bitbybit-dev/base";
import type { PadAxis, PadGrasp } from "./pad-types";
import type { SceneSpring } from "./scene-spring";
import type { SceneView } from "./scene-view";

export type ShapeLists = readonly (readonly number[])[];

export interface ShapeGrasp extends PadGrasp {
    readonly lifts: boolean;
}

export interface ShapeCourse {
    readonly count: number;
    readonly axes: readonly PadAxis[];
    readonly facing: Base.Vector3 | undefined;
    pointAt(index: number, numbers: Base.Vector2): Base.Point3;
    wayAt(index: number, axis: PadAxis): Base.Vector3;
    graspAt(view: SceneView, index: number, numbers: Base.Vector2): ShapeGrasp;
    under(view: SceneView, x: number, y: number, index: number, start: Base.Vector2, grasp: ShapeGrasp): Base.Vector2 | undefined;
}

export interface ShapePoint {
    readonly numbers: readonly [first: SceneSpring, second: SceneSpring];
    readonly light: SceneSpring;
}

export interface ShapeNearest {
    readonly index: number;
    readonly pixels: number;
}

export interface ShapeGrip {
    readonly index: number;
    readonly start: Base.Point3 | undefined;
    readonly travels: readonly (readonly Base.Point3[])[];
    readonly ways: readonly Base.Vector2[] | undefined;
}

export interface ShapeFrame {
    readonly points: readonly Base.Point3[];
    readonly lights: readonly number[];
    readonly lines: readonly (readonly Base.Point3[])[];
    readonly cage: readonly Base.Point3[];
    readonly grip: ShapeGrip | undefined;
    readonly open: number;
    readonly hot: number;
    readonly grab: number;
    readonly visible: number;
}
