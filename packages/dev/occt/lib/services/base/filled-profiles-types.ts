import type { TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import type { OccHelper } from "../../occ-helper";
import type { KernelObjects } from "./release-types";

export type Swept = Models.OCCT.ShapeWithHistories<TopoDS_Shape>;

export type SweptFaces = Pick<Models.OCCT.ShapeHistory, "facesFromEdges" | "firstFaces" | "lastFaces">;

export interface SweptLoops {
    readonly shape: TopoDS_Shape;
    readonly histories: readonly SweptFaces[];
}

export type SweepLoops = (loops: TopoDS_Wire[]) => SweptLoops;

export type ProfilePairing = "inOrder" | "byPlace";

export interface SweepOptions {
    readonly sweep: SweepLoops;
    readonly cutsHoles: boolean;
    readonly pairing: ProfilePairing;
}

export interface FilledSweep extends SweepOptions {
    readonly och: OccHelper;
    readonly own: KernelObjects["own"];
}

export interface Loop {
    readonly wire: TopoDS_Wire;
    readonly edges: readonly number[];
}

export interface FilledProfile {
    readonly shape: TopoDS_Shape;
    readonly face: TopoDS_Face | undefined;
    readonly regions: readonly (readonly Loop[])[];
}

export interface LoopFaces {
    readonly edges: readonly number[];
    readonly faces: SweptFaces;
}

export interface SweptPiece {
    readonly shape: TopoDS_Shape;
    readonly loops: readonly (readonly LoopFaces[])[];
}
