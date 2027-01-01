import type * as Inputs from "../inputs";

export interface ClosestPoint {
    readonly index: number;
    readonly point: Inputs.Base.Point3;
    readonly distance: number;
}
