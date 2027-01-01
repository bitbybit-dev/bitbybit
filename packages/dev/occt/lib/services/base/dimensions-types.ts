import type * as Inputs from "../../api/inputs";

export interface Arrow {
    tipPoint: Inputs.Base.Point3;
    direction: Inputs.Base.Vector3;
    normal: Inputs.Base.Vector3;
    size: number;
    angle: number;
    flipped: boolean;
}
