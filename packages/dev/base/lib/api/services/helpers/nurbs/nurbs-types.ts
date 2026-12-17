import type * as Inputs from "../../../inputs";

export interface CurveForm {
    readonly degree: number;
    readonly knots: Float64Array;
    readonly points: Float64Array;
    readonly stride: number;
}

export interface SurfaceForm {
    readonly degreeU: number;
    readonly degreeV: number;
    readonly knotsU: Float64Array;
    readonly knotsV: Float64Array;
    readonly points: Float64Array;
    readonly countU: number;
    readonly countV: number;
    readonly stride: number;
}

export interface KnotVector {
    readonly degree: number;
    readonly poleCount: number;
    readonly knots: ArrayLike<number> | undefined;
    readonly multiplicities: unknown;
    readonly periodic: boolean;
    readonly mostKnots?: number | undefined;
}

export interface KnotIssue {
    readonly property: "knots" | "multiplicities";
    readonly message: string;
}

export interface DistinctKnots {
    readonly knots: number[];
    readonly multiplicities: number[];
}

export interface BasisScratch {
    readonly degree: number;
    readonly order: number;
    readonly derivatives: Float64Array;
}

export interface CurveScratch {
    readonly basis: BasisScratch;
    readonly homogeneous: Float64Array;
    readonly order: number;
}

export interface SurfaceScratch {
    readonly basisU: BasisScratch;
    readonly basisV: BasisScratch;
    readonly rows: Float64Array;
    readonly homogeneous: Float64Array;
    readonly order: number;
}

export interface PeriodicDomain {
    readonly first: number;
    readonly last: number;
}

export interface WrappedKnots {
    readonly knots: number[];
    readonly multiplicities: number[];
    readonly points: Float64Array;
}

export interface BezierSegment {
    readonly form: CurveForm;
    readonly start: number;
    readonly end: number;
}

export interface RewrappedSurface {
    readonly form: SurfaceForm;
    readonly knots: DistinctKnots;
}

export interface SampledBasis {
    readonly spans: Int32Array;
    readonly values: Float64Array;
}

export interface CurveParts {
    readonly degree: number;
    readonly poles: Inputs.Base.Point3[];
    readonly weights?: number[] | undefined;
    readonly knots?: number[] | undefined;
    readonly multiplicities?: number[] | undefined;
    readonly periodic: boolean;
}

export interface SurfaceParts {
    readonly degreeU: number;
    readonly degreeV: number;
    readonly poles: Inputs.Base.Point3[][];
    readonly weights?: number[][] | undefined;
    readonly knotsU?: number[] | undefined;
    readonly multiplicitiesU?: number[] | undefined;
    readonly knotsV?: number[] | undefined;
    readonly multiplicitiesV?: number[] | undefined;
    readonly periodicU: boolean;
    readonly periodicV: boolean;
}

export interface SurfaceSides {
    readonly uStart?: Inputs.Base.surfaceContinuityEnum | undefined;
    readonly uEnd?: Inputs.Base.surfaceContinuityEnum | undefined;
    readonly vStart?: Inputs.Base.surfaceContinuityEnum | undefined;
    readonly vEnd?: Inputs.Base.surfaceContinuityEnum | undefined;
}

export interface PoleMoves {
    readonly poleIndexes: [number, number][];
    readonly translations: Inputs.Base.Vector3[];
    readonly locked?: boolean[][] | undefined;
    readonly refuseLocked: boolean;
}
