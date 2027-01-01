import type { TopoDS_Shape, TopoDS_Wire, BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type { KernelHistory } from "./history";
import type { KernelObjects } from "./release-types";

export interface PathCorners {
    readonly isSmooth: boolean;
    readonly isSlight: boolean;
    readonly canMitre: boolean;
}

export type CornerFailure = "occt.pipe.tinyCorners" | "occt.pipe.pieceTooShort" | "occt.pipe.brokenCorner";

export type HistoryOf = (input: TopoDS_Shape) => KernelHistory;

export type PipeRead = (historyOf: HistoryOf) => void;

export interface PipeRun {
    readonly occ: BitbybitOcctModule;
    readonly own: KernelObjects["own"];
    readonly path: TopoDS_Wire;
    readonly profiles: readonly TopoDS_Shape[];
    readonly placings: readonly TopoDS_Shape[];
    readonly liesAlong: () => boolean;
    readonly makeSolid: boolean;
    readonly frenet: boolean;
}

export interface CorneredRun extends PipeRun {
    readonly fills: boolean;
}

export interface PipeResult {
    readonly shape: TopoDS_Shape;
    readonly historyOf: HistoryOf;
}

export interface PipeMade {
    readonly closed: PipeResult;
    readonly result: () => PipeResult;
}

export type GluedPipe = ReturnType<BitbybitOcctModule["PipeJointed"]>;

export interface MitredRun {
    readonly occ: BitbybitOcctModule;
    readonly own: KernelObjects["own"];
    readonly path: TopoDS_Wire;
    readonly profile: TopoDS_Shape;
    readonly placing: TopoDS_Shape;
    readonly makeSolid: boolean;
    readonly capsFirst: boolean;
}

export interface PathStart {
    readonly point: Inputs.Base.Point3;
    readonly direction: Inputs.Base.Vector3;
}
