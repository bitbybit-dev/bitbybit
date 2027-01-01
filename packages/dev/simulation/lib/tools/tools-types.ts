import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";

export type Body = Simulation.ShapeBody;

export type Look = Pick<Simulation.BodyLook, "color" | "metallic" | "roughness">;

export type Turning = Partial<Pick<Simulation.RevolvedBody, "rounding" | "segments" | "frames">>;

export type Raising = Partial<Pick<Simulation.ExtrudedBody, "holes" | "cornerRadius" | "rounding" | "twist" | "scales" | "segments" | "frames">>;

export type Span = readonly [from: number, to: number];

export interface Weight {
    readonly mass: number;
    readonly center: Base.Point3;
}

export type ToolSizes<Name extends string> = Readonly<Record<Name | "mass", number>>;

export type EndMillSizes = ToolSizes<"diameter" | "length" | "cornerRadius" | "tipDiameter" | "angle" | "collar"> & {
    readonly tip: `${Simulation.endMillTipEnum}`;
};

export interface MillTip {
    readonly end: number;
    readonly corner: number;
    readonly slope: number;
}

export interface FlutedPart {
    readonly body: Body;
    readonly length: number;
}

export interface BowSizes {
    readonly depth: number;
    readonly mass: number;
    readonly reach: number;
    readonly spot: WireSpot;
}

export interface WireSpot {
    readonly look: Look;
    readonly radius: number;
    readonly length: number;
}

export interface WheelPlaces {
    readonly side: number;
    readonly near: number;
    readonly far: number;
}

export interface WireRun {
    readonly from: Base.Point3;
    readonly out: Base.Vector3;
    readonly along: Base.Vector3;
    readonly length: number;
}
