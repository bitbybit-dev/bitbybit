import type { BaseBitByBit } from "@bitbybit-dev/base";
import type * as Simulation from "@bitbybit-dev/simulation/lib/api/inputs";
import type * as Models from "../../api/models";
import type { Connectors, StandingJoint } from "./joint-placement-types";
import type { DesignValues } from "./values";

export interface PlacedLevel {
    parameters: DesignValues;
    prefix: string;
    parent?: string;
    components: readonly Models.OCCT.DesignBuiltComponent[];
    joints: readonly StandingJoint[];
    placed: Map<string, Connectors>;
    isLeftOut: (component: string, connector: string) => boolean;
    problem: (path: string, message: string) => void;
    base: BaseBitByBit;
}

export interface Apart {
    distance: number;
    angle: number;
}

export interface ClosedLoops {
    closing: readonly StandingJoint[];
    loops: readonly ReadonlySet<StandingJoint>[];
    values: readonly Simulation.Simulation.MechanismValue[];
    reached: Simulation.Simulation.MechanismReach;
    pose: Simulation.Simulation.MechanismPose;
}

export interface StandingValue extends Simulation.Simulation.MechanismValue {
    stands: number;
}
