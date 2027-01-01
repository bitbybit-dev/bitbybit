import type { DesignAxis, DesignFaceReference, DesignFeatureBase, DesignJoin, DesignNumber, DesignPoint } from "./document";

/**
 * Sweeps a sketch's face `distance` along its normal, or along `direction`; `symmetric` puts half of
 * it on each side of the sketch. Every outline of the sketch is swept, so bolt holes drawn in one
 * sketch are one feature. Without `body` it starts a body named by its id; with `body` it joins that
 * body as `join` says, adding by default. `through` takes the place of `distance` where it cuts or
 * intersects the body: it goes past the body's far side however large the body grows, the way the
 * distance would, the other way with `flip`, or both ways when `symmetric`. `until` takes its place
 * too: the extrude ends where it meets that face of any body, flat or curved, the face going on past
 * its own edges where the sketch is wider, as far as a freeform one can; and `untilNext` ends it at
 * the first faces of `body` that stop the whole of it, going on round any that stop only a part. Both
 * go the way the distance would, or the other way with `flip`.
 * `secondDistance` makes a `distance` or a `through` also go that far to the other side of the
 * sketch. Its faces are named `start`, `end` and `side` (from each sketch command).
 */
export interface DesignExtrudeFeature extends DesignFeatureBase {
    type: "extrude";
    profile: string;
    distance?: DesignNumber;
    secondDistance?: DesignNumber;
    through?: boolean;
    until?: DesignFaceReference;
    untilNext?: boolean;
    flip?: boolean;
    symmetric?: boolean;
    direction?: DesignPoint;
    body?: string;
    join?: DesignJoin;
}

/**
 * Turns a sketch's face `angle` degrees (360 by default) about `axis`, every outline of the sketch at
 * once; outlines that turn through the same space become one ring. `symmetric` puts half of the angle
 * on each side of the sketch; `secondAngle` turns it that far to the other side as well. Bodies and
 * joins as for `extrude`; its faces are named `start`, `end` (none on a whole turn) and `side`.
 */
export interface DesignRevolveFeature extends DesignFeatureBase {
    type: "revolve";
    profile: string;
    axis: DesignAxis;
    angle?: DesignNumber;
    secondAngle?: DesignNumber;
    symmetric?: boolean;
    body?: string;
    join?: DesignJoin;
}

/**
 * Sweeps a sketch's face, every outline and hole of it, along the outline of the sketch `path`,
 * open or closed, which should start where the profile lies and cross it. A sharp corner of the path
 * is mitred, or rounded on its outer side where no mitre can be made. Bodies and joins as for
 * `extrude`; its faces are named `start`, `end` (none along a closed path) and `side` (from each
 * profile command).
 */
export interface DesignSweepFeature extends DesignFeatureBase {
    type: "sweep";
    profile: string;
    path: string;
    body?: string;
    join?: DesignJoin;
}

/**
 * Skins a surface through two or more sketches in order, closed into a solid unless `solid` is
 * false. Sketches with holes, or several outlines, are skinned outline by outline, so each needs as
 * many of them as the first; they are paired by where they lie in their sketches. An outline that
 * starts at another corner than the one before, or runs the other way, is lined up with it. Bodies
 * and joins as for `extrude`; its faces are named `start` (on the first profile), `end` (on the last)
 * and `side` (from each profile's commands).
 */
export interface DesignLoftFeature extends DesignFeatureBase {
    type: "loft";
    profiles: string[];
    solid?: boolean;
    body?: string;
    join?: DesignJoin;
}
