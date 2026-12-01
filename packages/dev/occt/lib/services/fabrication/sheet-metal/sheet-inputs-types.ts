import type { BitbybitOcctModule, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";

export interface HandedPart {
    readonly shape: TopoDS_Shape;
    readonly record: string;
    readonly roles: unknown;
}

export type SheetMade = ReturnType<BitbybitOcctModule["SheetPlate"]>;

export interface LineEnds {
    readonly from: unknown;
    readonly to: unknown;
}
