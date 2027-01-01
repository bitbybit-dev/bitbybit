import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import type * as Inputs from "../../api/inputs";
import type { ExtrudeExtent } from "./extrude-extent-types";
import type { FaceNames } from "./names";

export interface Outline {
    wire: TopoDS_Shape;
    owned: boolean;
}

export type Sweeping = Models.OCCT.DesignExtrudeFeature | Models.OCCT.DesignRevolveFeature | Models.OCCT.DesignSweepFeature | Models.OCCT.DesignLoftFeature;

export interface NamedShape {
    shape: TopoDS_Shape;
    names: FaceNames;
}

export interface SketchShape {
    shape: TopoDS_Shape;
    commands: (string | undefined)[];
    normal: [number, number, number];
    frame: Inputs.Base.Frame;
}

export type PrismSweep = (extent: ExtrudeExtent) => NamedShape;

export interface FusedPieces extends NamedShape {
    shared: number;
}

export interface ProfileTurn {
    readonly before: number;
    readonly angle: number;
}

export interface IdlePieces {
    idle: number;
    pieces: number;
}

export interface BodyValue {
    body: string;
}

export interface UncheckedExpression {
    expr: unknown;
}
