import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";

export interface GripperSheet {
    model: string;
    info: Omit<Simulation.GripperModelInfo, "model" | "sources">;
    tcp: number;
    center: Base.Point3;
    flange: Base.Vector3;
    joint: string;
    closedAt: number;
    pins: Record<string, [out: number, up: number]>;
}
