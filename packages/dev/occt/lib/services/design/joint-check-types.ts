import type { Known } from "./document-check-types";
import type { DesignLibrary } from "./library";

export interface JointCheck {
    known: Known;
    library: DesignLibrary;
    byId: ReadonlyMap<string, Record<string, unknown>>;
    movedBy: Map<string, string>;
}

export interface PlacedJoint {
    joint: Record<string, unknown>;
    index: number;
}
