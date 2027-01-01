import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";

export type Turn = [number, number];

export interface RobotSheet extends Simulation.RobotModelInfo {
    readonly limits: Turn[];
    readonly values: number[];
    readonly place: Base.Point3;
    readonly normal: Base.Vector3;
    readonly direction: Base.Vector3;
}
