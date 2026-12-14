import type { Base } from "../../../api/inputs";

export interface RecordNamed {
    id: string;
    feature: string;
}

export interface RecordLink extends RecordNamed {
    regions: [string, string];
}

export interface RecordPlane {
    readonly origin: Base.Point3;
    readonly normal: Base.Vector3;
}

export type SettingsObject = Record<string, unknown>;

export interface SheetLookColors {
    readonly regionColor: string;
    readonly bendColor: string;
    readonly formedColor: string;
    readonly formColor: string;
    readonly wallColor: string | undefined;
    readonly insideColor: string | undefined;
    readonly outsideColor: string | undefined;
    readonly edgeColor: string;
    readonly tangentEdgeColor: string;
}

export interface SheetFaceKinds {
    readonly regions: number[];
    readonly bends: number[];
    readonly formed: number[];
    readonly forms: number[];
    readonly walls: number[];
}

export interface SheetFaceSides {
    readonly inside: number[];
    readonly outside: number[];
}
