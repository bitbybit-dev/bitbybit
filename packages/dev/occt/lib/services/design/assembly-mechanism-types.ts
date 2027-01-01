import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { StandingJoint } from "./joint-placement-types";
import type { Matrix } from "./placement";

export interface CarriedComponent {
    path: string;
    parent?: string;
    matrix: Matrix;
    weight?: Weight;
    isGroup?: boolean;
}

export interface Weight {
    mass: number;
    center: Inputs.Base.Point3;
    inertia: Inputs.Base.InertiaTensor;
}

export interface NamedFrame {
    name: string;
    on: string;
    frame: Inputs.Base.Frame;
}

export interface MechanismSource {
    components: readonly CarriedComponent[];
    joints: readonly StandingJoint[];
    connectors?: readonly NamedFrame[];
    unit?: NonNullable<Models.OCCT.DesignUnits["length"]>;
}
