import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { Farther } from "./extrude-extent-types";
import type { Drilling } from "./hole-types";
import type { NamedShape, Sweeping } from "./steps-types";

export type Repeating = Models.OCCT.DesignLinearPatternFeature | Models.OCCT.DesignPolarPatternFeature | Models.OCCT.DesignMirrorFeature;

export type RepeatingFeatures = Repeating & { features: string[] };

export type Repeatable = Models.OCCT.DesignHoleFeature | RepeatableSweep;

export type RepeatableSweep = Sweeping | Models.OCCT.DesignBossFeature | Models.OCCT.DesignPocketFeature;

export interface Copying {
    copies: number;
    copy: (shape: TopoDS_Shape, index: number) => TopoDS_Shape;
    placing: (index: number) => Inputs.Base.TransformMatrixes;
    farther: Farther;
}

export interface CopyCount {
    made: number;
    idle: number;
}

export type CopyCounts = Record<"add" | "cut", CopyCount>;

export interface MovingFields {
    type?: unknown;
    keepOriginal?: unknown;
}

export interface RepeatedShape extends NamedShape {
    join: "add" | "cut";
}

export interface RepeatedHoles {
    drilling: Drilling;
}

export type Repeated = RepeatedShape | RepeatedHoles;
