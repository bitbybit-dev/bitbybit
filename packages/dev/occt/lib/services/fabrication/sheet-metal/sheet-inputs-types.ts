import type { BitbybitOcctModule, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";

export interface HandedPart {
    readonly shape: TopoDS_Shape;
    readonly record: string;
    readonly roles: unknown;
}

export type SheetMade = ReturnType<BitbybitOcctModule["SheetPlate"]>;

export type SheetFaceSide = "inside" | "outside";

export interface FacePlane {
    readonly side: SheetFaceSide;
    readonly origin: number[];
    readonly normal: number[];
    readonly tolerance: number;
}

export interface PlacedOnPlane<T extends TopoDS_Shape> {
    readonly shape: T;
    readonly owned: T[];
}

export interface LineEnds {
    readonly from: unknown;
    readonly to: unknown;
}
