import { isTriple } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { isQuaternion, unitQuaternion } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/quaternions";
import type { GizmoGrip, GizmoPlace } from "./gizmo-types";
import { ALL_GRIPS, GIZMO_AXES, NO_PLACE } from "./gizmo.constants";
import type { SceneGizmoOptions, SceneGizmoValues } from "./scene-gizmo-types";
import { isSize } from "./scene-number-info";
import type { SceneValue } from "./scene-values-types";

export const gizmoKeys = ({ position, turn }: SceneGizmoValues): string[] => [position, turn].filter((key) => key !== undefined);

const isTurn = (value: SceneValue): boolean => isQuaternion(value) && unitQuaternion(value) !== undefined;

export const isGizmoValue = ({ position, turn }: SceneGizmoValues, key: string, value: SceneValue): boolean =>
    (key !== position || isTriple(value)) && (key !== turn || isTurn(value));

export function gizmoPlaceOf({ place }: SceneGizmoOptions): GizmoPlace | undefined {
    const { from = NO_PLACE.from, scale = NO_PLACE.scale, offset = NO_PLACE.offset } = (typeof place === "function" ? place() : place) ?? NO_PLACE;
    return isTriple(from) && isTriple(offset) && isSize(scale) && scale > 0 ? { from, scale, offset } : undefined;
}

export const gizmoGripsOf = ({ values, grips = ALL_GRIPS }: SceneGizmoOptions): GizmoGrip[] => [
    ...(values.position !== undefined && grips.includes("knob") ? [{ kind: "knob" } as const] : []),
    ...(values.position !== undefined && grips.includes("arrows") ? GIZMO_AXES.map((axis) => ({ kind: "arrow", axis }) as const) : []),
    ...(values.turn !== undefined && grips.includes("rings") ? GIZMO_AXES.map((axis) => ({ kind: "ring", axis }) as const) : []),
];

export function gizmoMistake(options: SceneGizmoOptions): string | undefined {
    const { size, place } = options;
    if (size !== undefined && !(isSize(size) && size > 0)) {
        return "The size of a gizmo needs a number of pixels above 0.";
    }
    if (gizmoGripsOf(options).length === 0) {
        return "A gizmo needs a grip to be taken by: arrows and a knob for its position, or rings for its turn.";
    }
    return typeof place !== "function" && gizmoPlaceOf(options) === undefined ? "The place of a gizmo needs three finite numbers to start from, three for an offset, and a scale above 0." : undefined;
}
