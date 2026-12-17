import type * as Models from "../../api/models";
import { FREEFORM_CONTINUITY, FREEFORM_SIDES } from "./constants";

type Side = typeof FREEFORM_SIDES[number];

const DIRECTION_OF_SIDE: Readonly<Record<Side, number>> = { uStart: 0, uEnd: 0, vStart: 1, vEnd: 1 };

/** The continuity a freeform face feature asks of each side its surface has, leaving out the sides along a direction in which the surface closes on itself. */
export function heldSides(feature: Models.OCCT.DesignFreeformFaceFeature, periodic: readonly [boolean, boolean]): [Side, Models.OCCT.DesignSurfaceContinuity][] {
    const all = feature.continuity ?? FREEFORM_CONTINUITY;
    return FREEFORM_SIDES.filter(side => !periodic[DIRECTION_OF_SIDE[side]]).map(side => [side, feature.sides?.[side] ?? all]);
}
