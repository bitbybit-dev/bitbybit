import type * as Inputs from "../../api/inputs";

export interface EdgeEnds {
    readonly start: Inputs.Base.Point3;
    readonly end: Inputs.Base.Point3;
    readonly endDirection: Inputs.Base.Vector3;
    readonly startDirection: Inputs.Base.Vector3;
}

export interface StraightCorner {
    readonly index: number;
    readonly point: Inputs.Base.Point3;
}

export interface WireCorner extends StraightCorner {
    readonly turned: number;
    readonly room: number;
}

export interface PathTurn {
    readonly turn: number;
    readonly room: number;
}

export interface EdgeSample {
    readonly point: Inputs.Base.Point3;
    readonly direction: Inputs.Base.Vector3;
}
