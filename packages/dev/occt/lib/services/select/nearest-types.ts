import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";

/** The faces or edges of a shape the nearest are chosen among, and the kernel call that measures them: four numbers each, the mass and then the centre. */
export interface NearestCandidates {
    readonly occ: BitbybitOcctModule;
    readonly elements: readonly TopoDS_Shape[];
    readonly candidates: readonly number[];
    readonly measure: (elements: TopoDS_Shape[]) => ArrayLike<number>;
}

/** An element whose centre was measured, its place in the order it was chosen among, and how far its centre lies from the point. */
export interface MeasuredElement {
    readonly index: number;
    readonly position: number;
    readonly distance: number;
}
