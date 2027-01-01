import type { Simulation } from "../api/inputs/simulation-inputs";
import type { Stand } from "../mechanisms/mechanism-types";

export type RobotAxis = Simulation.RobotAxis;
export type ModelFacts = Readonly<Omit<Simulation.RobotModelInfo, "maker" | "speeds" | "sources" | "torques" | "movingMass">>;
export type Turn = readonly [number, number];

export interface ArmFacts extends Omit<Simulation.RobotModelInfo, "torques" | "movingMass"> {
    readonly axes: readonly RobotAxis[];
    readonly isModified?: boolean;
    readonly isToolTurned?: boolean;
}

export interface RobotModel extends Simulation.RobotModelInfo {
    readonly axes: readonly RobotAxis[];
    readonly isModified?: boolean;
    readonly isToolTurned?: boolean;
}

export interface UniversalArm extends ModelFacts {
    readonly d1: number;
    readonly a2: number;
    readonly a3: number;
    readonly d4: number;
    readonly d5: number;
    readonly d6: number;
    readonly speeds: readonly number[];
    readonly isEndless?: boolean;
}

export interface FactoryArm extends ModelFacts {
    readonly height: number;
    readonly shoulderOffset: number;
    readonly upperArm: number;
    readonly elbowOffset: number;
    readonly forearm: number;
    readonly flange: number;
    readonly turns: readonly Turn[];
    readonly speeds: readonly number[];
    readonly sources: readonly string[];
}

export interface InLineArm extends ModelFacts {
    readonly height: number;
    readonly upperArm: number;
    readonly forearm: number;
    readonly speeds: readonly number[];
}

export interface FlatArm extends ModelFacts {
    readonly upperArm: number;
}

export interface MakersModels<Facts> {
    readonly models: readonly string[];
    readonly factsOf: (model: string | undefined) => Facts | undefined;
    readonly build: (facts: Facts, unitsInMeter: number) => Simulation.Mechanism;
}

export interface Maker {
    readonly made: (mechanism: Simulation.Mechanism, stand: Stand) => Simulation.Mechanism;
    readonly withShapes: (inputs: Simulation.WithShapesDto) => Simulation.Mechanism;
}

export interface MakerRobot extends Stand {
    readonly model: string;
    readonly shapes: boolean;
}

export type RobotSizes<Dto> = Readonly<Omit<Dto, keyof Stand>>;
