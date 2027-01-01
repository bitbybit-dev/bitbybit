import type * as Inputs from "../../../inputs";
import type { RuleSet, SettledRules } from "../solve/solve-types";

export type RuleKind = "difference" | "distance" | "equalLengths" | "side" | "turn" | "middle" | "midwayOnLine" | "squareToLine" | "arcLength";

export interface SketchRule {
    readonly kind: RuleKind;
    readonly at: readonly number[];
    readonly amounts: readonly number[];
    readonly constraint: number;
    readonly given: readonly number[];
    readonly pair?: number;
}

export interface FarReading {
    readonly constraint: number;
    readonly inner: number | undefined;
}

export interface SharedPoints {
    readonly points: ReadonlySet<number>;
    readonly given: readonly number[];
}

export interface TouchedPoint {
    readonly point: number;
    readonly given: readonly number[];
}

export interface LostShape {
    readonly part: string;
    readonly size: "length" | "radius" | "round shape" | "distance" | "opening";
    readonly other?: string | undefined;
}

export interface SketchLimit extends LostShape {
    readonly rule: SketchRule;
    readonly drawn: number;
}

export interface GivenWithDrawing {
    readonly still?: readonly string[];
    readonly asked?: number;
    readonly pulled?: readonly string[] | undefined;
    readonly isPulledAway?: boolean | undefined;
}

export interface FlatSketch {
    readonly start: Float64Array;
    readonly rules: readonly SketchRule[];
    readonly limits: readonly SketchLimit[];
    readonly readings: readonly FarReading[];
    readonly points: ReadonlyMap<string, number>;
    readonly radii: ReadonlyMap<string, number>;
    readonly unit: number;
    readonly shift: Inputs.Base.Point2;
    readonly weights?: Float64Array | undefined;
}

export interface WayAcross {
    readonly values: readonly number[];
    readonly size: number;
    readonly asked: number;
    readonly from: number;
    readonly to: number;
}

export type LineEnds = readonly [number, number];

export type PartKind = "point" | "line" | "circle" | "arc";

export type AskedKind = PartKind | "round";

export interface ConstraintForm {
    readonly of: readonly (readonly AskedKind[])[];
    readonly value?: "any" | "above 0";
    readonly isEitherWay?: boolean;
    readonly said?: string;
}

export interface HeldConstraint {
    readonly constraint: Inputs.Constraints.SketchConstraint;
    readonly place: number;
}

export interface RoundEdge {
    readonly share: 1 | -1;
    readonly size: number;
}

export interface EdgeSide extends RoundEdge {
    readonly at: number;
    readonly radius: number;
}

export interface MeasuredRound {
    readonly center: Inputs.Base.Point2;
    readonly radius: number;
    readonly sweep?: number;
}

export interface PartPlace {
    readonly kind: PartKind;
    readonly at?: Inputs.Base.Point2 | undefined;
}

export interface WorstMiss {
    readonly miss: number;
    readonly by: number;
}

export interface MissedPart extends WorstMiss {
    readonly constraint: number;
}

export interface UnevenArc extends WorstMiss {
    readonly part: string;
}

export interface SettledSketch {
    readonly sketch: Inputs.Constraints.ConstrainedSketch;
    readonly flat: FlatSketch;
    readonly rules: RuleSet;
    readonly settled: SettledRules;
    readonly misread: readonly number[];
}

export interface SettledTurns {
    readonly flat: FlatSketch;
    readonly settled: SettledRules;
}

export interface SketchConflict {
    readonly constraints: readonly string[];
    readonly lost: readonly LostShape[];
}

export type Fields = Readonly<Record<string, unknown>>;

export interface PlacedFields {
    readonly fields: Fields;
    readonly path: string;
}
