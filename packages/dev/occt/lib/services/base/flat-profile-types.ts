import type { Base } from "../../api/inputs";

export interface FlatProfile {
    readonly origin: Base.Point3;
    readonly normal: Base.Vector3;
    readonly reach: number;
}
