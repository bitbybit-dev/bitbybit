import type { Base } from "../../../inputs/base-inputs";

export interface Moments {
    readonly volume: number;
    readonly size: number;
    readonly first: Base.Vector3;
    readonly second: Base.InertiaTensor;
}
