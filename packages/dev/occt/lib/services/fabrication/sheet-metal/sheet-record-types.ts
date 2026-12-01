import type { Base } from "../../../api/inputs";

export interface RecordFaces {
    readonly inside: readonly number[];
    readonly outside: readonly number[];
}

export interface RecordRegion {
    id: string;
    feature: string;
    readonly frame: Base.Frame;
    readonly faces: RecordFaces;
}

export interface RecordNamed {
    id: string;
    feature: string;
}

export interface RecordLink extends RecordNamed {
    regions: [string, string];
}

export interface RecordBendFaces {
    readonly inner: readonly number[];
    readonly outer: readonly number[];
    readonly ends: readonly number[];
}

export interface RecordPlane {
    readonly origin: Base.Point3;
    readonly normal: Base.Vector3;
}

export interface RecordAxis {
    readonly origin: Base.Point3;
    readonly direction: Base.Vector3;
}

export interface RecordBend extends RecordLink {
    readonly direction: string;
    readonly axis: RecordAxis;
    readonly faces: RecordBendFaces;
}

export interface RecordForm extends RecordNamed {
    readonly faces: readonly number[];
}

export interface RecordFormed extends RecordNamed {
    readonly faces: RecordFaces;
}

export interface SheetRecordData {
    readonly version: number;
    readonly thickness: number;
    readonly settings: Record<string, unknown>;
    readonly regions: RecordRegion[];
    readonly bends: RecordBend[];
    readonly seams: RecordLink[];
    readonly forms: RecordForm[];
    readonly formed?: RecordFormed[];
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
