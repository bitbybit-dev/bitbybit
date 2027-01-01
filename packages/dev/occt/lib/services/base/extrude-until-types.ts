import type { TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";
import type * as Models from "../../api/models";

export type StopRefusal = "alongProfile" | "alongFace" | "behind" | "eitherWay" | "nothingAhead" | "open" | "partlyPast" | "past" | "throughProfile";

export type Refuse = (reason: StopRefusal) => Error;

export interface Plane {
    readonly origin: Base.Point3;
    readonly normal: Base.Vector3;
}

export interface Reach {
    readonly past: number;
    readonly meets: boolean;
}

export interface Span {
    readonly least: number;
    readonly most: number;
    readonly size: number;
}

export interface StopFace {
    readonly face: TopoDS_Face;
    readonly plane?: Plane | undefined;
}

export type Stop = { readonly body: TopoDS_Shape } | StopFace;

export interface SweptPrism {
    readonly shape: TopoDS_Shape;
    readonly starts: readonly number[];
    readonly ends: readonly number[];
}

export interface ExtrudeUntil<P extends SweptPrism> {
    readonly profile: TopoDS_Shape;
    readonly plane: Plane;
    readonly ways: readonly Base.Vector3[];
    readonly stop: Stop;
    readonly skipsUnstopped: boolean;
    readonly sweep: (along: Base.Vector3, length: number) => P;
    readonly refuse: Refuse;
}

export interface PieceFaces {
    readonly first: number;
    readonly count: number;
}

export interface CutPiece extends PieceFaces {
    readonly shape: TopoDS_Shape;
    readonly goesPast: boolean;
}

export interface CutSolid {
    readonly pieces: readonly CutPiece[];
    readonly count: number;
    readonly history?: Models.OCCT.ShapeHistory | undefined;
}

export interface EndedSolid {
    readonly faces: PieceFaces;
    readonly pieces: readonly PieceFaces[];
    readonly count: number;
    readonly history?: Models.OCCT.ShapeHistory | undefined;
}

export interface EndedPrism<P extends SweptPrism> {
    readonly shape: TopoDS_Shape;
    readonly prism: Omit<P, "shape">;
    readonly solids: readonly EndedSolid[];
}
