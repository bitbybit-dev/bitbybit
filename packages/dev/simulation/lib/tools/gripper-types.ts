import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";

export type Place = readonly [out: number, up: number];

export interface GripperFacts extends Readonly<Omit<Simulation.GripperModelInfo, "sources">> {
    readonly sources: readonly string[];
    readonly center: Readonly<Base.Point3>;
    readonly toolPoint: number;
    readonly flangeFront: Readonly<Base.Vector3>;
}

export interface SwingingGripper extends GripperFacts {
    readonly knuckle: Place;
    readonly finger: Place;
    readonly bar: Place;
    readonly face: number;
}

export interface SlidingGripper extends GripperFacts {
    readonly fingersAt: number;
}

export type MakerGripper = SwingingGripper | SlidingGripper;

export interface TipsApart {
    readonly width: number;
    readonly behind: number;
}

export interface FingerSlide {
    readonly half: number;
    readonly height: number;
}

export type FingerJoint = NonNullable<Simulation.MechanismConnector["fingers"]>;

export interface Fingers extends Pick<Simulation.Mechanism, "joints"> {
    readonly fingers: FingerJoint;
    readonly behind?: [number, number][];
}

export interface OpenFingers extends Fingers {
    readonly tip: Place;
}
