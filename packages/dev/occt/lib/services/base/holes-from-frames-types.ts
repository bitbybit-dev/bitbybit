import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";

export interface HoleMouth {
    readonly counterboreDiameter: number;
    readonly counterboreDepth: number;
    readonly countersinkDiameter: number;
    readonly countersinkAngle: number;
}

export interface HoleSizes extends HoleMouth {
    readonly diameter: number;
    readonly depth: number;
    readonly tipAngle: number;
}

export interface HolesFromFrames extends HoleSizes {
    readonly shape: TopoDS_Shape;
    readonly frames: readonly Base.Frame[];
}

export interface HoleStart {
    readonly rise: number;
    readonly bottom: number;
}

export type ProfilePoint = readonly [radius: number, below: number];
