import type { Base } from "../../api/inputs";

export interface NearestOnEdge {
    readonly distance: number;
    readonly direction: Base.Vector3;
}
