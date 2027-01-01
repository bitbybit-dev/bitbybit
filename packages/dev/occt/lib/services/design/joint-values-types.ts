import type * as Models from "../../api/models";
import type { JOINT_VALUES } from "./joint-values";

export type JointType = Models.OCCT.DesignJointType;
export type JointValueName = typeof JOINT_VALUES[number];

export type JointValues = Pick<Models.OCCT.DesignBuiltJoint, JointValueName>;

export interface JointStand {
    values: JointValues;
    limits: Models.OCCT.DesignBuiltJointLimits;
}
