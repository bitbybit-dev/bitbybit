import type { Base } from "@bitbybit-dev/base";
import type { PathPlace } from "@bitbybit-dev/base/lib/api/services/helpers/helper-types";
import type { SceneControlMark, SceneDialOptions, SceneDialPlace, SceneRailOptions, SceneRailPlace, SceneRepeatOptions, SceneRepeatPlace } from "./scene-kinds-types";
import type { LabelEntry } from "./scene-label-types";
import type { NumberScale } from "./scene-numbers-types";
import type { SceneStrokes } from "./scene-strokes";
import type { StrokeOffset } from "./scene-strokes-types";
import type { SceneRgb, SceneTheme } from "./scene-style-types";
import type { SceneView } from "./scene-view";

export type TrackSide = 1 | -1;

export type TrackOptions = SceneRailOptions | SceneDialOptions | SceneRepeatOptions;

export type TrackPlace = SceneRailPlace | SceneDialPlace | SceneRepeatPlace;

export interface TrackPlaced {
    readonly kind?: TrackOptions["kind"];
    readonly value?: string;
    readonly place: TrackPlace | (() => TrackPlace);
}

export type TrackOutline = (value: number) => readonly (readonly Base.Point3[])[];

export interface TrackMembership {
    readonly group: string;
    readonly silent: boolean;
}

export interface TrackArc {
    readonly center: Base.Point3;
    readonly across: Base.Vector3;
    readonly along: Base.Vector3;
    readonly radius: number;
    radiansOf(value: number): number;
}

export interface TrackLine {
    readonly corners: readonly number[];
    readonly turn: Base.Vector3;
    readonly middle: Base.Point3;
    readonly unitsPerValue: number;
    readonly scale: NumberScale;
    readonly loops: boolean;
    placeAt(value: number): PathPlace;
}

export interface TrackCourse {
    readonly arc: TrackArc | undefined;
    readonly bent: boolean;
    readonly corners: readonly number[];
    readonly scale: NumberScale;
    readonly centered: boolean;
    readonly loops: boolean;
    readonly facing: Base.Vector3 | undefined;
    readonly unitsPerValue: number;
    readonly origin: number;
    pointAt(value: number, side: TrackSide): Base.Point3;
    wayAt(value: number, side: TrackSide): Base.Vector3;
    ticksAt(value: number): Base.Vector3;
}

export interface TrackFrame {
    readonly course: TrackCourse;
    readonly scale: NumberScale;
    readonly span: number;
    readonly value: number;
    readonly side: TrackSide;
    readonly sides: readonly TrackSide[];
    readonly open: number;
    readonly hot: number;
    readonly grab: number;
    readonly visible: number;
    readonly ripple: number;
    readonly stepping: boolean;
    readonly dimension: boolean;
    readonly silent: boolean;
    readonly coarse: boolean;
    readonly still: boolean;
    readonly calm: boolean;
    readonly time: number;
    readonly age: number;
    readonly order: number;
    readonly tone: SceneRgb;
    readonly theme: SceneTheme;
    readonly view: SceneView;
    readonly surface: SceneStrokes;
    readonly front: SceneStrokes;
}

export interface TickRow {
    readonly origin: number;
    readonly every: number;
    readonly first: number;
    readonly last: number;
    readonly mainEvery: number;
}

export interface TrackTick {
    readonly value: number;
    readonly point: Base.Point3;
    readonly out: Base.Vector3;
    readonly pixel: number;
    readonly distance: number;
    readonly swell: number;
    readonly seen: number;
    readonly main: boolean;
    readonly passed: boolean;
}

export interface TrackGrip {
    readonly point: Base.Point3;
    readonly way: StrokeOffset;
    readonly alpha: number;
    readonly hot: number;
    readonly grab: number;
    readonly main: boolean;
}

export interface TrackLook {
    readonly lift: number;
    readonly tickRoom: number;
    readonly numberInGrip: boolean;
    readonly steady: boolean;
    rest(frame: TrackFrame, alpha: number): void;
    path(frame: TrackFrame): void;
    tick(frame: TrackFrame, tick: TrackTick): void;
    grip(frame: TrackFrame, grip: TrackGrip): void;
    nameShare(pixels: number, curved: boolean): number;
}

export interface TrackReach {
    readonly course: TrackCourse;
    readonly scale: NumberScale;
    readonly span: number;
    readonly view: SceneView;
    readonly steady: boolean;
}

export interface TrackSaying {
    readonly number: string;
    readonly unit: string;
    readonly note: string;
    readonly notice: string;
    readonly value: number;
    readonly marks: readonly SceneControlMark[];
    readonly holding: boolean;
    readonly lit: boolean;
    readonly pop: number;
    readonly entry: LabelEntry | undefined;
}
