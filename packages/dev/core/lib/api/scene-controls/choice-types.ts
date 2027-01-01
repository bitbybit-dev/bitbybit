import type { Base } from "@bitbybit-dev/base";

export type ChoiceForm = "swatches" | "names" | "switch" | "steps";

export interface ChoiceLayout {
    readonly spots: readonly Base.Vector2[];
    readonly reach: Base.Vector2;
    readonly radius: number;
    readonly closeSpot: Base.Vector2;
}

export interface ChoiceSpotState {
    readonly at: Base.Point3;
    readonly out: number;
    readonly hot: number;
    readonly chosen: boolean;
    readonly locked: boolean;
}
