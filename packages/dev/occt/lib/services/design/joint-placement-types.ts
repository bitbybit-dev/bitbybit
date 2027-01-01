import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { JointStand } from "./joint-values-types";
import type { Matrix } from "./placement";

export interface PlacedConnector {
    frame: Inputs.Base.Frame;
    on: string;
}

export type Connectors = ReadonlyMap<string, PlacedConnector>;

export interface Placing {
    joint: Models.OCCT.DesignJoint;
    path: string;
    isReplica?: boolean;
}

export interface Placement {
    matrix: Matrix;
    stand?: JointStand;
}

export interface JointEnds {
    target: Inputs.Base.Frame;
    targetOn?: string;
    connectorOn: string;
}

export interface StandingJoint extends JointEnds {
    joint: Omit<Models.OCCT.DesignBuiltJoint, "frame">;
    parent?: string;
    declaredAt: string;
    isReplica?: boolean;
    closing?: ClosingFrames;
}

export interface ClosingFrames {
    frame: Inputs.Base.Frame;
    childFrame: Inputs.Base.Frame;
    isOpen: boolean;
}
