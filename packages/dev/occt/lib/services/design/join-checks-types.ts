import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import type { DesignRun } from "./state";

export type JoinRun = Pick<DesignRun, "occt" | "occ">;

export type Combine = (keepEdges: boolean) => Models.OCCT.ShapeWithHistories<TopoDS_Shape>;

export interface CheckedJoin extends Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
    readonly isIdle: boolean;
}

export interface CheckedUnion {
    readonly made: Models.OCCT.ShapeWithHistories<TopoDS_Shape>;
    readonly shared: number;
}
