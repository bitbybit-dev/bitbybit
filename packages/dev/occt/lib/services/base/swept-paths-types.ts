import type { TopoDS_Edge, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";

export interface WireInPieces {
    readonly wire: TopoDS_Wire;
    readonly edges: readonly TopoDS_Edge[];
    readonly pieces: readonly (readonly number[])[];
}
