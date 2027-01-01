import type { Base } from "@bitbybit-dev/base";
import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { SceneRgb } from "./scene-style-types";

export interface PlaneNumbers {
    readonly offset: number;
    readonly turn: number;
    readonly tilt: number;
}

export interface PlaneStand {
    readonly rest: FrameAxes;
    readonly now: FrameAxes;
    readonly numbers: PlaneNumbers;
    readonly width: number;
    readonly height: number;
    readonly scale: number;
}

export interface PlaneArrow {
    readonly from: Base.Point3;
    readonly tip: Base.Point3;
    readonly endOn: boolean;
    readonly comesNearer: boolean;
}

export interface PlaneFrame {
    readonly corners: readonly Base.Point3[];
    readonly arrows: readonly PlaneArrow[];
    readonly hot: number | undefined;
    readonly heat: number;
    readonly open: number;
    readonly visible: number;
    readonly tone: SceneRgb;
}
