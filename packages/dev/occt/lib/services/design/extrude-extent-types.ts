import type * as Inputs from "../../api/inputs";

export type Farther = (middle: Inputs.Base.Point3) => number;

export interface ExtrudeExtent {
    readonly along: Inputs.Base.Vector3;
    readonly before: number;
    readonly length: number;
}
