import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import type { Axes } from "../kinematics/kinematics-types";
import type { CompiledMechanism, Lengths } from "../mechanisms/mechanism-types";
import type { PathCorner } from "../motion/motion-types";

export type RackGiven = Resolved.Simulation.ToolRackDto | Resolved.Simulation.CutterRackDto;
export type RackBodies = Lengths<"arm" | "thickness" | "beam" | "post" | "foot">;
export type RackSizes = Lengths<"spacing" | "height" | "opening" | "reach"> & RackBodies;
export type TableSizes = Lengths<"length" | "width" | "height">;
export type PedestalSizes = Lengths<"width" | "height">;

export type CellPlace = Simulation.CellStand;

export interface CellPiece {
    readonly name: string;
    readonly mechanism: Simulation.Mechanism;
    readonly own: CompiledMechanism;
    readonly starts: CellPlace | undefined;
}

export type CellPieces = ReadonlyMap<string, CellPiece>;

export type Stands = ReadonlyMap<string, CellPlace>;

export type ValuesNow = ReadonlyMap<string, readonly number[]>;

export interface CellMoment {
    readonly stands: Stands;
    readonly passing?: Stands;
    readonly values: ValuesNow;
}

export interface TimedValues {
    readonly times: number[];
    readonly values: (readonly number[])[];
}

export interface ArmInCell {
    readonly mechanism: Simulation.Mechanism;
    readonly pieces: readonly CellPiece[];
    readonly leftOut: ReadonlySet<number>;
}

export interface PointInCell {
    readonly piece: CellPiece;
    readonly connector: Simulation.MechanismConnector;
}

export interface Station {
    readonly seconds: number;
    readonly at: PathCorner;
}

export interface TimedRow {
    readonly seconds: number;
    readonly values: readonly number[];
}

export type Paces = Pick<ProgramSettings, "speed" | "turnSpeed">;

export interface LoopTiming {
    readonly seconds?: number | undefined;
    readonly least?: number;
    readonly paces?: Paces;
}

export interface ValueSet {
    readonly piece: CellPiece;
    readonly at: number;
    readonly value: number;
}

export interface Grip {
    readonly closed: ValueSet;
    readonly opened: ValueSet;
}

export interface PointedAt {
    readonly point: PointInCell;
    readonly goals: readonly Axes[];
}

export interface PlayedPose {
    readonly pose: Simulation.CellPose;
    readonly message: string;
}

export interface PoseAtTime extends PlayedPose {
    readonly time: number;
}

export type ProgramSettings = Pick<Resolved.Simulation.CellProgramDto, "steps" | "values" | "turnSpeed" | "changeSeconds"> & {
    readonly robot: string;
    readonly speed: number;
    readonly workingSpeed: number;
    readonly distance: number;
    readonly isLeftHanded: boolean;
};
