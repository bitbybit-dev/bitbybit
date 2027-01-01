import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { GivenParameters, StructureImportContext } from "./import-types";
import type { MeasuredShape } from "./measured-shape";

export type History = Models.OCCT.DesignStructureHistory;
export type HistoryStep = Models.OCCT.DesignStructureStep;
export type HistoryPick = Models.OCCT.DesignStructurePick;
export type HistoryStop = Models.OCCT.DesignFromStructureStop;

export interface RebuildContext extends StructureImportContext {
    unit: Inputs.Base.unitOfLengthEnum;
    parameters: GivenParameters;
}

export interface StoredShapes {
    after(step: number): MeasuredShape | undefined;
}

export interface RebuildAsk {
    history: History;
    stored: StoredShapes;
    coloured: readonly (readonly number[])[];
}

export interface ShapeOfBody {
    body: string;
    shape: TopoDS_Shape;
}

export interface RebuiltBody {
    body: string;
    features: Models.OCCT.DesignFeature[];
    starts: ShapeOfBody[];
    coloured: Models.OCCT.DesignFaceReference[][];
    unconstrained: string[];
    unattached: string[];
}

export interface MadeBody extends Omit<RebuiltBody, "coloured"> {
    steps: number;
}

export interface Rebuilt {
    made?: RebuiltBody;
    stops: HistoryStop[];
    kept: number;
}

export interface RebuiltFrom extends Rebuilt {
    part: string;
    steps: number;
}

export interface BodyStart extends ShapeOfBody {
    owner: string;
    step: number;
    asset: Models.OCCT.DesignAsset;
    data: Uint8Array;
}

export interface MadeFeature {
    feature: Models.OCCT.DesignFeature;
    owner: string;
}

export interface MadeSteps {
    starts: readonly BodyStart[];
    features: readonly MadeFeature[];
    steps: ReadonlyMap<number, string>;
}

export interface MadeSoFar extends MadeSteps {
    lost: ReadonlySet<string>;
    freed: ReadonlySet<string>;
}

export interface BrokenBody {
    body: string;
    step?: number;
    reason: string;
}

export type Comparing = "last" | "masses" | "whole";

export interface MassAt {
    amount: number;
    centre: Inputs.Base.Point3;
}

export interface HoldingFace {
    index?: number;
    held: number;
}
