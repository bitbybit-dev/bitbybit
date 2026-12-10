import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { SheetRecord } from "../../api/models/sheet-metal/sheet-record";
import type { FaceNames } from "./names";
import type { BodyState, SketchState } from "./state";

export type SheetStartFeature = Models.OCCT.DesignSheetPlateFeature | Models.OCCT.DesignSheetContourFeature | Models.OCCT.DesignSheetLoftFeature | Models.OCCT.DesignSheetSweepFeature;

export type SheetChangeFeature = Models.OCCT.DesignSheetFlangeFeature | Models.OCCT.DesignSheetHemFeature | Models.OCCT.DesignSheetBendFeature
    | Models.OCCT.DesignSheetLanceFeature | Models.OCCT.DesignSheetJoinFeature | Models.OCCT.DesignSheetCloseCornerFeature | Models.OCCT.DesignSheetRipFeature
    | Models.OCCT.DesignSheetTabFeature | Models.OCCT.DesignSheetCutFeature | Models.OCCT.DesignSheetRoundCornersFeature | Models.OCCT.DesignSheetFormFeature
    | Models.OCCT.DesignSheetGussetFeature;

export type SheetFeature = SheetStartFeature | SheetChangeFeature;

export type SheetFeatureType = SheetFeature["type"];

export type SheetPart = Models.OCCT.SheetPart<TopoDS_Shape>;

/** What telling a sheet body from another reads of a feature: its type, whether a mirror keeps its original, and whether it may be suppressed. */
export interface SheetFlowFeature {
    readonly type: string;
    readonly keepOriginal?: unknown;
    readonly suppressed?: unknown;
}

/** The inputs of an `occt.fabrication.sheetMetal` call by name. */
export type Values = Record<string, unknown>;

/** A sheet body as a sheet feature reads it: as the build holds it, its record read, and as the API takes it. */
export interface SheetBody {
    readonly body: BodyState;
    readonly record: SheetRecord;
    readonly part: SheetPart;
}

/** A body whose names a sheet call carries, and which of the call's histories carries them. */
export interface SheetSource {
    readonly names: FaceNames;
    readonly history: number;
}

/**
 * A sheet feature's call before it runs: the API method and its inputs, the faces and edges it took by
 * index, the bodies whose names carry through it, for a plate the sketch whose commands name its
 * walls, and for a flange drawn by an outline the command of each of the outline's edges in the
 * order its rims are numbered.
 */
export interface Prepared {
    readonly method: string;
    readonly inputs: Values;
    readonly faces: Record<string, number>;
    readonly edges: Record<string, number | number[]>;
    readonly sources: readonly SheetSource[];
    readonly walls?: SketchState;
    readonly rims?: readonly (string | undefined)[];
    readonly gauge?: number;
    readonly profileShift?: Inputs.Base.Vector3;
}

/** The region inside face a tab joins, and how far its profile moves to lie on that face's plane when it was drawn on the region's outside face. */
export interface TabSide {
    readonly face: number;
    readonly shift?: Inputs.Base.Vector3;
}

/** A round-corners feature's corners as the API takes them, points in their order, and the edge each edge reference took, in its order. */
export interface ChosenCorners {
    readonly points: readonly [number, number, number][];
    readonly edges: readonly number[];
}

/** A flange's outline as the API takes it, with the sketch command of each of its edges along the wire. */
export interface DrawnOutline {
    readonly wire: TopoDS_Shape;
    readonly commands: readonly (string | undefined)[];
}

/** What writing a sheet feature as TypeScript needs of the exporter that writes the rest. */
export interface SheetCodeWriting {
    readonly code: (value: unknown) => string;
    readonly variable: (id: string) => string;
    readonly named: (id: string, name: string) => void;
    readonly fresh: (id: string, suffix?: string) => string;
    readonly line: (text: string) => void;
    readonly outline: (sketchId: string) => string;
}
