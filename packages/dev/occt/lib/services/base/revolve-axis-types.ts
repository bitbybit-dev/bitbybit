import type { Base } from "../../api/inputs";

export interface RevolveAxis {
    readonly direction: Base.Vector3;
    readonly shift?: Base.Vector3 | undefined;
}
