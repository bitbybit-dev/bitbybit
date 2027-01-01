import type { Base } from "@bitbybit-dev/base";
import { axesAlong, unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { quaternionAbout, quaternionProduct, quaternionTurned } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/quaternions";
import { clamped, degreesOf, roundedToStep, shortestAngle } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, cross3, distance2, dot2, dot3, polar2, scale2, scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { reachAlong } from "./arrow-pull";
import type { GizmoArc, GizmoAxes, GizmoBounds, GizmoGrip, GizmoNumbers, GizmoPull, GizmoShape, GizmoTaken } from "./gizmo-types";
import { GIZMO, GIZMO_FACING, SCENE_AXES } from "./gizmo.constants";
import type { SceneView } from "./scene-view";
import { FULL_TURN } from "./track.constants";

export const axesOfTurn = (turn: Base.Quaternion): GizmoAxes => [quaternionTurned(turn, SCENE_AXES[0]), quaternionTurned(turn, SCENE_AXES[1]), quaternionTurned(turn, SCENE_AXES[2])];

const angleOf = (axis: Base.Vector3, away: Base.Vector3): number => {
    const { x, y } = axesAlong([0, 0, 0], axis)!;
    return Math.atan2(dot3(away, y), dot3(away, x));
};

export function ringPoints({ at, axes, ring }: GizmoShape, axis: number): Base.Point3[] {
    const { x, y } = axesAlong(at, axes[axis]!)!;
    return Array.from({ length: GIZMO.ringSteps + 1 }, (_, step) => {
        const [across, along] = polar2(ring, FULL_TURN * step / GIZMO.ringSteps);
        return add3(at, add3(scale3(x, across), scale3(y, along)));
    });
}

export function frontOfRing(view: SceneView, shape: GizmoShape, axis: number): GizmoArc {
    const { at, ring } = shape;
    const eye = view.towardsEye(at);
    const isInFront = (point: Base.Point3): boolean => dot3(subtract3(point, at), eye) >= -GIZMO_FACING.behind * ring;
    const whole = ringPoints(shape, axis);
    const points = whole.slice(1);
    const hidden = points.findIndex((point) => !isInFront(point));
    if (hidden === -1) {
        return { points: whole, hidden: 0 };
    }
    const seen = [...points.slice(hidden), ...points.slice(0, hidden)].filter(isInFront);
    return { points: seen, hidden: 1 - seen.length / points.length };
}

export const arrowSpan = ({ at, axes, arrow, ring }: GizmoShape, axis: number, share: number = 1): [Base.Point3, Base.Point3] =>
    [add3(at, scale3(axes[axis]!, ring * GIZMO.arrowStart * share)), add3(at, scale3(axes[axis]!, arrow * share))];

export const arrowSight = (view: SceneView, { at, axes }: GizmoShape, axis: number): number =>
    clamped((GIZMO_FACING.arrowGone - Math.abs(dot3(axes[axis]!, view.towardsEye(at)))) / (GIZMO_FACING.arrowGone - GIZMO_FACING.arrowFull), 0, 1);

function pixelsToGrip(view: SceneView, shape: GizmoShape, grip: GizmoGrip, x: number, y: number): number {
    switch (grip.kind) {
        case "knob": {
            const middle = view.project(shape.at);
            return middle.ahead ? distance2([middle.x, middle.y], [x, y]) - shape.knobRoom : Infinity;
        }
        case "arrow": return arrowSight(view, shape, grip.axis) > 0 ? view.pixelsToLine(arrowSpan(shape, grip.axis), x, y) - shape.room : Infinity;
        case "ring": return view.pixelsToLine(frontOfRing(view, shape, grip.axis).points, x, y) - shape.room;
    }
}

export function gripAt(view: SceneView, shape: GizmoShape, x: number, y: number): GizmoGrip | undefined {
    const within = shape.grips.map((grip): [GizmoGrip, number] => [grip, pixelsToGrip(view, shape, grip, x, y)]).filter(([, pixels]) => pixels <= 0);
    const nearestOf = (kind: GizmoGrip["kind"]): GizmoGrip | undefined =>
        within.filter(([grip]) => grip.kind === kind).sort(([, first], [, second]) => first - second)[0]?.[0];
    return nearestOf("knob") ?? nearestOf("arrow") ?? nearestOf("ring");
}

export const isSameGrip = (first: GizmoGrip | undefined, second: GizmoGrip | undefined): boolean =>
    first?.kind === second?.kind && (first === undefined || first.kind === "knob" || second === undefined || second.kind === "knob" || first.axis === second.axis);

function alongArrow(view: SceneView, { stand: { at }, axis }: GizmoPull, x: number, y: number): number | undefined {
    const along = view.alongLine(x, y, at, axis);
    return Number.isFinite(along) ? along : undefined;
}

function withinSight(view: SceneView, { stand: { at }, axis }: GizmoPull, along: number): number {
    const pixel = view.unitsPerPixel(at);
    const growth = view.unitsPerPixel(add3(at, scale3(axis, pixel))) / pixel - 1;
    const farthest = growth === 0 ? Infinity : pixel * (GIZMO.smallest - 1) / Math.abs(growth);
    return growth > 0 ? Math.min(along, farthest) : Math.max(along, -farthest);
}

function aroundRing(view: SceneView, { stand: { at }, axis }: GizmoPull, x: number, y: number): number | undefined {
    const point = view.onPlane(x, y, at, axis);
    return point && angleOf(axis, subtract3(point, at));
}

export function pulledFrom(view: SceneView, shape: GizmoShape, taken: GizmoTaken, grip: GizmoGrip, x: number, y: number): GizmoPull {
    const { at } = taken.stand;
    if (grip.kind === "knob") {
        return { ...taken, grip, axis: view.pose.forward, slide: undefined, from: view.onPlane(x, y, at, view.pose.forward), along: 0, reached: 0 };
    }
    const axis = shape.axes[grip.axis];
    const eye = view.towardsEye(at);
    const isEdgeOn = grip.kind === "ring" && Math.abs(dot3(axis, eye)) < GIZMO_FACING.edgeOn;
    const towards = unitOf(cross3(axis, eye));
    const way = isEdgeOn && towards ? view.wayOf(at, towards) : undefined;
    const slide = way && scale2(way, view.unitsPerPixel(at) / shape.ring);
    const pull: GizmoPull = { ...taken, grip, axis, slide, from: undefined, along: 0, reached: 0 };
    pull.along = slide ? dot2(slide, [x, -y]) : (grip.kind === "arrow" ? alongArrow : aroundRing)(view, pull, x, y) ?? 0;
    return pull;
}

const roomAround = (number: number, { min, max }: GizmoBounds): Pick<GizmoBounds, "min" | "max"> => ({ min: Math.min(min, number), max: Math.max(max, number) });

function keptWithin(from: number, to: number, bounds: GizmoBounds): number {
    const { min, max } = roomAround(from, bounds);
    return clamped(to, min, max);
}

function alongAxis({ position }: GizmoNumbers, axis: Base.Vector3, wished: number, bounds: GizmoBounds): Base.Point3 {
    const steering = axis.map((share) => Math.abs(share) < GIZMO.leaning ? 0 : share) as Base.Vector3;
    const { back, most } = reachAlong(steering, position.map((number) => {
        const { min, max } = roomAround(number, bounds);
        return { min: min - number, max: max - number };
    }));
    const stepped = roundedToStep(wished, bounds.moveStep, 0);
    const along = clamped(stepped, back, most);
    const moved = (number: number, share: number): number => {
        const step = along === stepped && Math.abs(share) > GIZMO.alongAxis ? bounds.moveStep : 0;
        return keptWithin(number, roundedToStep(number + share * along, step, number), bounds);
    };
    return [moved(position[0], axis[0]), moved(position[1], axis[1]), moved(position[2], axis[2])];
}

const freely = ({ position }: GizmoNumbers, away: Base.Vector3, bounds: GizmoBounds): Base.Point3 =>
    [keptWithin(position[0], position[0] + away[0], bounds), keptWithin(position[1], position[1] + away[1], bounds), keptWithin(position[2], position[2] + away[2], bounds)];

export function pulledTo(view: SceneView, pull: GizmoPull, x: number, y: number, bounds: GizmoBounds): GizmoNumbers | undefined {
    const { grip, numbers, stand, scale, axis, slide } = pull;
    if (grip.kind === "knob") {
        const point = view.onPlane(x, y, stand.at, axis);
        return point && { position: freely(numbers, scale3(subtract3(point, pull.from ?? stand.at), 1 / scale), bounds), turn: numbers.turn };
    }
    if (grip.kind === "arrow") {
        const along = alongArrow(view, pull, x, y);
        return along === undefined ? undefined : { position: alongAxis(numbers, axis, withinSight(view, pull, along - pull.along) / scale, bounds), turn: numbers.turn };
    }
    const now = slide ? dot2(slide, [x, -y]) : aroundRing(view, pull, x, y);
    if (now === undefined) {
        return undefined;
    }
    pull.reached = slide ? now - pull.along : shortestAngle(pull.reached, now - pull.along, FULL_TURN);
    const angle = roundedToStep(degreesOf(pull.reached), bounds.turnStep, 0);
    return { position: numbers.position, turn: angle === 0 ? numbers.turn : quaternionProduct(quaternionAbout(axis, angle), stand.turn) };
}
