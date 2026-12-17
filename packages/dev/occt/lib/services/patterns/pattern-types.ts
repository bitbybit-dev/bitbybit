import type { TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";

export interface PatternMade {
    readonly shape: TopoDS_Shape;
    readonly record: string;
}

export interface ShapeAndReport<S, R> {
    shape: S;
    report: R;
}

export type PatternAffectors = readonly Models.OCCT.PatternAffector<unknown>[];

export interface AffectorEntry {
    readonly falloff: string;
    readonly radius: number;
    readonly strength: number;
    readonly mode?: string;
}

export interface FaceAndAffectorsGiven {
    readonly face: unknown;
    readonly affectors: unknown;
}

export interface CheckedAffectors {
    readonly affectors: Models.OCCT.PatternAffector<TopoDS_Shape>[];
    readonly affectorShapes: TopoDS_Shape[];
}

export interface FaceAndAffectors extends CheckedAffectors {
    readonly face: TopoDS_Face;
}
