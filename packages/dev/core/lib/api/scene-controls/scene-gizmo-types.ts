import type { Base } from "@bitbybit-dev/base";
import type { SceneControlUpdate } from "./scene-controls-types";

/**
 * Where the numbers of a gizmo are counted from, and where it stands.
 * @beta Fields may be added.
 */
export interface SceneGizmoPlace {
    /** The place where the position is `[0, 0, 0]`; the origin of the scene when left out. */
    from?: Base.Point3 | undefined;
    /** How many scene units one unit of the position is, 1 when left out: 0.01 for centimeters in a scene of meters. */
    scale?: number | undefined;
    /**
     * How far beside the thing the gizmo stands, in scene units along the axes of the scene; on the
     * thing when left out. A thin line joins the two, and the thing still turns about its own place.
     */
    offset?: Base.Vector3 | undefined;
}

/**
 * The names of the values a gizmo changes. One that is left out is not offered; a change carries
 * every one that is named, also the one that stays as it was.
 * @beta Fields may be added.
 */
export interface SceneGizmoValues {
    /** The name of the list that holds the position, as three numbers. The `min` and `max` of the value hold for each of the three; without them it moves without limits. */
    position?: string | undefined;
    /** The name of the list that holds the turn, as a quaternion `[x, y, z, w]`. It turns without limits: a `min` and `max` of the value are not used. */
    turn?: string | undefined;
}

/**
 * One kind of grip of a gizmo: an arrow for each axis, a ring about each axis, or the knob in the
 * middle that moves freely across the screen.
 * @beta More may be added.
 */
export type SceneGizmoGripKind = "arrows" | "rings" | "knob";

/**
 * A handle that moves something in every direction and turns it about every axis, such as the tool of
 * a robot or the hand of a figure. It stands where the application says the thing is, so when the
 * application answers with another place than the one asked for, as an arm does that cannot reach any
 * farther, the handle stays with the thing.
 * @beta Fields may be added.
 */
export interface SceneGizmoOptions {
    /** Says that this is a gizmo. */
    kind: "gizmo";
    /** The names of the values it changes. */
    values: SceneGizmoValues;
    /** The name of the control itself; the names of the values joined by a dot when left out. */
    id?: string | undefined;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** Where the position is counted from and how far beside the thing it stands, or a function that gives it anew for every frame. */
    place?: SceneGizmoPlace | (() => SceneGizmoPlace) | undefined;
    /** Whether the arrows and rings turn with the thing or keep to the axes of the scene; `own` when left out. */
    axes?: "own" | "scene" | undefined;
    /** Which grips it has; all that its values allow when left out. */
    grips?: readonly SceneGizmoGripKind[] | undefined;
    /** The radius of its rings in pixels, whatever the distance; 58 when left out. */
    size?: number | undefined;
    /** The distance one step of a move along an arrow is, in units of the position; 0 moves freely, as it does when left out. The knob always moves freely, and a `step` of the value is not used. */
    moveStep?: number | undefined;
    /** The degrees one step of a turn is; 0 turns freely, as it does when left out. */
    turnStep?: number | undefined;
}
