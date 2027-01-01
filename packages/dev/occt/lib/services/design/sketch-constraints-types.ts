import type * as Inputs from "@bitbybit-dev/base/lib/api/inputs";
import type * as Models from "../../api/models";
import type { CubicPiece, Piece, QuadraticPiece, Vec2 } from "../sketch/outline";
import type { DesignValueMap, ParameterChoice } from "./values-types";

export type SketchFeature = Models.OCCT.DesignSketchFeature;

export type Loop = Models.OCCT.DesignLoop;

export type SketchPoint = Models.OCCT.DesignSketchPoint;

export type PenCommand = Models.OCCT.DesignPenCommand;

interface OfType<Type> {
    readonly type: Type;
}

export type CommandOf<Type extends PenCommand["type"]> = Extract<PenCommand, OfType<Type>>;

export type Pair = readonly [Models.OCCT.DesignNumber, Models.OCCT.DesignNumber];

export type Constraint = Inputs.Constraints.SketchConstraint;

export type Solution = Omit<Inputs.Constraints.SketchSolution, "sketch">;

export interface PlacedLoop {
    readonly loop: Loop;
    readonly path: string;
    readonly name: string;
    readonly isKeptClosed?: boolean;
}

export interface PlacedPoint {
    readonly point: SketchPoint;
    readonly path: string;
}

export interface SketchDrawing {
    readonly loops: readonly PlacedLoop[];
    readonly points: readonly PlacedPoint[];
}

export interface MovedDrawing {
    readonly loops: readonly Loop[];
    readonly points: readonly SketchPoint[];
}

export interface DrawnPoint {
    readonly written: SketchPoint;
    readonly at: Vec2;
}

export interface DrawnCommand {
    readonly written: PenCommand;
    readonly given: Readonly<Record<string, unknown>>;
    readonly name: string;
}

export interface DrawnPiece {
    readonly piece: Piece;
    readonly from: string;
    readonly to: string;
}

export type CurvePiece = QuadraticPiece | CubicPiece;

export type DrawnCurve = DrawnCommand & DrawnPiece;

export interface DrawnPen {
    readonly loop: Loop;
    readonly start: Vec2;
    readonly startId: string;
    readonly isKeptClosed: boolean;
    readonly commands: readonly (DrawnCommand & Partial<DrawnPiece>)[];
}

export interface ConstrainedPens {
    readonly pens: readonly DrawnPen[];
    readonly places: readonly DrawnPoint[];
    readonly sketch: Inputs.Constraints.ConstrainedSketch;
    readonly still: readonly string[];
    readonly asked: number;
    readonly names: ReadonlySet<string>;
    readonly pulled: readonly string[];
    readonly isPulledAway: boolean;
}

export interface Pull {
    readonly id: string;
    readonly way: number;
}

export type PulledPlaces = NonNullable<Models.OCCT.DesignSketchChoice["pulled"]>;

export interface SketchChoice extends ParameterChoice {
    pulled?: PulledPlaces | undefined;
}

export interface SolvedPlaces {
    readonly points: ReadonlyMap<string, Vec2>;
    readonly radii: ReadonlyMap<string, number>;
    readonly size: number;
}

export interface WrittenNumber {
    readonly written: Models.OCCT.DesignNumber;
    readonly value: number;
}

export interface WrittenPair {
    readonly written: [Models.OCCT.DesignNumber, Models.OCCT.DesignNumber];
    readonly value: Vec2;
}

export interface MovedCommand {
    readonly written: PenCommand;
    readonly cursor: Vec2;
}

export interface PlacedSketch {
    readonly feature: SketchFeature;
    readonly path: string;
}

export type SketchCheck = (feature: SketchFeature, path: string, values: DesignValueMap) => void;

export interface SolvedSketchFeature {
    readonly feature: SketchFeature;
    readonly solution: Solution;
}

export type Fields = Readonly<Record<string, unknown>>;

export interface WrittenPen {
    readonly pen: readonly Fields[];
    readonly path: string;
}

export interface CommandParts {
    readonly kind?: "line" | "circle" | "arc";
    readonly points: readonly string[];
}

export interface Travel {
    readonly line: string;
    readonly turn: number;
}
