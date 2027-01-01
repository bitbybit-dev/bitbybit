import type { TopoDS_Face } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";
import type { Reach } from "./extrude-until-types";

export interface StopSurface {
    readonly reachAlong: (along: Base.Vector3, lean: number) => Reach;
    readonly asFarAs: (past: number) => TopoDS_Face;
}

export interface StraightSides {
    readonly axis: Base.Vector3;
    readonly opening: number;
    readonly within: (margin: number) => TopoDS_Face;
}

export interface Ring {
    readonly seam: Base.Point3;
    readonly centre: Base.Point3;
}
