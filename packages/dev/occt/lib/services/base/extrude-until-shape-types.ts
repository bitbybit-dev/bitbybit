import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";

export interface ShapeExtrudedUntil {
    readonly shape: TopoDS_Shape;
    readonly until: TopoDS_Shape;
    readonly direction?: Base.Vector3 | undefined;
    readonly skipUnstopped: boolean;
}
