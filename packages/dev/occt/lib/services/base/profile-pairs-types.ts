import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type { Loop } from "./filled-profiles-types";

export interface PlacedLoops {
    readonly around: TopoDS_Shape;
    readonly loops: readonly Loop[];
    readonly holes: readonly (readonly Loop[])[];
}

export interface LoopPlace {
    readonly middle: Inputs.Base.Point3;
    readonly width: number;
    readonly holes: number;
    readonly level: number;
}

export interface LoopPair {
    readonly want: number;
    readonly offer: number;
    readonly isOdd: boolean;
    readonly apart: number;
}

export interface ProfileTurn {
    readonly axis: Inputs.Base.Vector3;
    readonly angle: number;
}

export interface LoopStart {
    readonly edge: number;
    readonly backwards: boolean;
}

export interface PointsPlacing {
    readonly before: (points: readonly Inputs.Base.Point3[]) => Inputs.Base.Point3[];
    readonly next: (points: readonly Inputs.Base.Point3[]) => Inputs.Base.Point3[];
}
