import type { RowSpan } from "./row-span";

export interface ValueProblem {
    readonly values: number;
    readonly levels: readonly number[];
    readonly limits: number;
    readonly low: Float64Array;
    readonly high: Float64Array;
    readonly pace: Float64Array;
    readonly measure: (values: Float64Array, errors: Float64Array) => void;
    readonly slopes: (slopes: Float64Array) => void;
    readonly bends?: ((shares: Float64Array, bends: Float64Array) => void) | undefined;
}

export interface SolveSettings {
    readonly near?: ArrayLike<number> | undefined;
    readonly passes?: number | undefined;
    readonly tolerance?: number | undefined;
}

export interface ClosestValues {
    readonly values: Float64Array;
    readonly errors: Float64Array;
    readonly passes: number;
    readonly isMet: boolean;
    readonly areLevelsMet: readonly boolean[];
    readonly isWithinLimits: boolean;
    readonly isCutShort: boolean;
    readonly misses: readonly number[];
}

export interface RowRange {
    readonly from: number;
    readonly to: number;
}

export interface SingularRows {
    readonly sizes: Float64Array;
    readonly shares: Float64Array;
    readonly turned: Float64Array;
}

export type ValueRule = (values: number[]) => number[];

export type ValueRuleSlopes = (values: number[]) => number[][];

export interface AskedRules {
    readonly start: readonly number[];
    readonly misses: ValueRule;
    readonly slopes?: ValueRuleSlopes | undefined;
    readonly levels?: readonly number[] | undefined;
    readonly limits?: ValueRule | undefined;
    readonly limitSlopes?: ValueRuleSlopes | undefined;
    readonly least: readonly number[];
    readonly most: readonly number[];
    readonly paces: readonly number[];
}

export interface RuleBlock {
    readonly name: "misses" | "limits";
    readonly rows: number;
    readonly at: number;
    readonly sign: 1 | -1;
    readonly rule: ValueRule;
    readonly slopes: ValueRuleSlopes;
}

export interface SolveState {
    readonly values: Float64Array;
    readonly errors: Float64Array;
    readonly slopes: Float64Array;
}

export interface MoveRoom {
    readonly low: Float64Array;
    readonly high: Float64Array;
    readonly limits: Float64Array;
}

export interface HeldSet {
    readonly stops: Int8Array;
    readonly isPressed: Uint8Array;
}

export interface MoveAim {
    readonly moveOn: (held: number) => boolean;
    readonly slopeAt: (slope: Float64Array) => number;
}

export interface Aim {
    readonly isExact: boolean;
    readonly direct: () => void;
    readonly gain: () => number;
    readonly ease: () => void;
    readonly tighten: () => void;
}

export interface Closer {
    readonly miss: number;
    readonly longest: number;
    readonly isSettled: boolean;
    readonly isShort: boolean;
}

export interface Restored {
    readonly isMet: boolean;
    readonly isCutShort: boolean;
}

export interface FreePull {
    readonly pull: Float64Array;
    readonly lengths: number;
    readonly missed: number;
}

export interface ValueLink {
    readonly first: number;
    readonly second: number;
    readonly shift: number;
    readonly isChoice?: boolean | undefined;
}

export interface KnownDifferences {
    readonly ground: number;
    readonly between: (first: number, second: number) => number | undefined;
    readonly numberOf: (value: number) => number | undefined;
}

export type SlopeTaker = (value: number, slope: number) => void;

export interface RuleSet {
    readonly values: number;
    readonly rules: number;
    readonly limits: number;
    readonly reads: (member: number) => readonly number[];
    readonly miss: (member: number, values: ArrayLike<number>, takeSlope?: SlopeTaker) => number;
    readonly link: (rule: number, known: KnownDifferences, values: ArrayLike<number>) => ValueLink | "settled" | undefined;
    readonly weightOf?: ((value: number) => number) | undefined;
    readonly sizeAtFirst?: ((limit: number) => number) | undefined;
}

export interface RuleGroup {
    readonly rules: readonly number[];
    readonly limits: readonly number[];
    readonly own: readonly number[];
}

export interface SettleSettings {
    readonly held: number;
    readonly passes: number;
    readonly reach: number;
}

export interface SettledRules {
    readonly values: Float64Array;
    readonly isMet: boolean;
    readonly pressed: readonly number[];
}

export interface RowShare {
    readonly row: number;
    readonly share: number;
}

export interface RepeatedRow {
    readonly row: number;
    readonly shares: readonly RowShare[];
}

export interface DirectionInRows {
    readonly left: Float64Array;
    readonly shares: readonly RowShare[];
}

export interface SpanSettings {
    readonly more?: Float64Array | undefined;
    readonly apart?: number | undefined;
}

export interface SpannedRules {
    readonly members: readonly number[];
    readonly own: readonly number[];
    readonly columns: ReadonlyMap<number, number>;
    readonly span: RowSpan;
}

export interface OpenBends {
    readonly all: Float64Array;
    readonly felt: Float64Array;
    readonly least: number;
    readonly width: number;
}

export interface RepeatedRule {
    readonly rule: number;
    readonly by: readonly number[];
}

export interface RuleClash {
    readonly rules: readonly number[];
    readonly limits: readonly number[];
}

export interface RuleReport {
    readonly free: number;
    readonly loose: readonly boolean[];
    readonly repeated: readonly RepeatedRule[];
    readonly clashes: readonly RuleClash[];
}
