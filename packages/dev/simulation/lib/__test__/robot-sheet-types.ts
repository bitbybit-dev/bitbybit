import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";

export type Turn = [number, number];

export type StrengthSheet = Required<Pick<Simulation.RobotModelInfo, "movingMass" | "sources">> & Pick<Simulation.RobotModelInfo, "torques">;

export interface RobotSheet extends Omit<Simulation.RobotModelInfo, "movingMass" | "torques"> {
    readonly limits: Turn[];
    readonly values: number[];
    readonly place: Base.Point3;
    readonly normal: Base.Vector3;
    readonly direction: Base.Vector3;
}
