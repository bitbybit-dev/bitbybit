import type { Base } from "@bitbybit-dev/base";
import type { ScenePadMark } from "./scene-kinds-types";
import type { NumberScale } from "./scene-numbers-types";
import type { SceneView } from "./scene-view";

export type PadAxis = 0 | 1;

export type PadScales = readonly [first: NumberScale, second: NumberScale];

export interface PadPlane {
    readonly from: Base.Point3;
    readonly normal: Base.Vector3;
    readonly ways: readonly [first: Base.Vector3, second: Base.Vector3];
    readonly facing: Base.Vector3 | undefined;
    readonly unitsPerNumber: Base.Vector2;
    pointAt(numbers: Base.Vector2): Base.Point3;
    numbersAt(point: Base.Point3): Base.Vector2;
}

export interface PadFound {
    readonly numbers: Base.Vector2;
    readonly inside: boolean;
}

export interface PadGrasp {
    readonly slide: PadAxis | undefined;
    readonly side: number;
}

export interface PadSheetPlace {
    readonly shares: Base.Vector2;
    readonly away: Base.Vector2;
    readonly pixels: number;
    readonly depth: number;
}

export interface PadArea {
    readonly bent: boolean;
    readonly closed: readonly [first: boolean, second: boolean];
    readonly facing: Base.Vector3 | undefined;
    pointAt(numbers: Base.Vector2): Base.Point3;
    waysAt(numbers: Base.Vector2): readonly [first: Base.Vector3, second: Base.Vector3];
    unitsAt(numbers: Base.Vector2): Base.Vector2;
    graspAt(view: SceneView, numbers: Base.Vector2): PadGrasp;
    under(view: SceneView, x: number, y: number, now: Base.Vector2, grasp: PadGrasp): PadFound | undefined;
}

export interface PadFrame {
    readonly area: PadArea;
    readonly scales: PadScales;
    readonly numbers: Base.Vector2;
    readonly start: Base.Vector2;
    readonly open: number;
    readonly hot: number;
    readonly grab: number;
    readonly visible: number;
    readonly dimension: boolean;
    readonly marks: readonly ScenePadMark[];
}
