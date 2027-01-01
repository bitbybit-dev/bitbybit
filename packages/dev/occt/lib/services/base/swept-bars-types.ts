import type { BitbybitOcctModule, EmbindEnumValue, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { KernelObjects } from "./release-types";

export interface BarRun {
    readonly occ: BitbybitOcctModule;
    readonly own: KernelObjects["own"];
    readonly path: TopoDS_Wire;
    readonly outline: TopoDS_Wire;
    readonly profile: TopoDS_Shape;
    readonly makeSolid: boolean;
    readonly trihedron: EmbindEnumValue;
    readonly frenet: boolean;
    readonly forceApproxC1: boolean;
}
