import type { Base } from "@bitbybit-dev/base";
import { clamped, interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, between3, distance3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawKnob, drawRestDot } from "./control-knob";
import { arrowSight, arrowSpan, frontOfRing, isSameGrip, ringPoints } from "./gizmo-pull";
import type { GizmoAxis, GizmoFrame, GizmoGrip, GizmoInk } from "./gizmo-types";
import { GIZMO, GIZMO_LOOK } from "./gizmo.constants";
import type { StageTools } from "./scene-stage-types";
import { fadingEnds } from "./track-look-tools";

const fadingAway = (share: number): number => 1 - share;

function inkOf(frame: GizmoFrame, grip: GizmoGrip): GizmoInk {
    const isMine = isSameGrip(frame.grip, grip);
    const others = interpolated(1, GIZMO_LOOK.others, clamped(frame.grab, 0, 1));
    return { lit: isMine ? clamped(frame.hot, 0, 1) : 0, alpha: frame.visible * (isMine ? 1 : others) };
}

function drawArrowGrip(tools: StageTools, frame: GizmoFrame, axis: GizmoAxis): void {
    const { front, theme, view } = tools;
    const { shape, open } = frame;
    const { lit, alpha } = inkOf(frame, { kind: "arrow", axis });
    const share = interpolated(GIZMO.restReach, 1, clamped(open, 0, 1));
    const seen = alpha * arrowSight(view, shape, axis) * interpolated(GIZMO_LOOK.rest, 1, clamped(open, 0, 1));
    if (seen <= GIZMO_LOOK.gone) {
        return;
    }
    const span = arrowSpan(shape, axis, share);
    const color = between3(theme.ink, theme.accent, lit);
    const strength = seen * interpolated(GIZMO_LOOK.alpha, 1, lit);
    front.glow(span, GIZMO_LOOK.glow, { color: theme.accent, alpha: seen * lit * GIZMO_LOOK.glowAlpha });
    front.line(span, interpolated(GIZMO_LOOK.line, GIZMO_LOOK.lit, lit), { color, alpha: strength });
    const way = view.wayOf(shape.at, shape.axes[axis]);
    if (way && open > GIZMO.awake) {
        front.head(span[1], way, [GIZMO_LOOK.headLength * open, GIZMO_LOOK.headHalf * open], { color, alpha: strength });
    }
}

function drawRingGrip(tools: StageTools, frame: GizmoFrame, axis: GizmoAxis): void {
    const { front, theme, view } = tools;
    const { shape, open, grab } = frame;
    const { lit, alpha } = inkOf(frame, { kind: "ring", axis });
    const seen = alpha * clamped(open, 0, 1);
    if (seen <= GIZMO_LOOK.gone) {
        return;
    }
    const color = between3(theme.ink, theme.accent, lit);
    const { points, hidden } = frontOfRing(view, shape, axis);
    const softened = fadingEnds(0, GIZMO_LOOK.softEnds * clamped(hidden / GIZMO_LOOK.softFrom, 0, 1));
    front.line(ringPoints(shape, axis), GIZMO_LOOK.line, { color, alpha: seen * interpolated(GIZMO_LOOK.back, GIZMO_LOOK.alpha, lit * clamped(grab, 0, 1)) });
    front.glow(points, GIZMO_LOOK.glow, { color: theme.accent, alpha: seen * lit * GIZMO_LOOK.glowAlpha });
    front.line(points, interpolated(GIZMO_LOOK.line, GIZMO_LOOK.lit, lit), { color, alpha: (share) => seen * interpolated(GIZMO_LOOK.alpha, 1, lit) * softened(share) });
}

function drawGuide({ front, theme }: StageTools, { shape, grip, grab, visible, start }: GizmoFrame): void {
    const alpha = visible * clamped(grab, 0, 1);
    if (alpha <= GIZMO_LOOK.gone) {
        return;
    }
    if (grip?.kind === "arrow") {
        for (const side of [-1, 1]) {
            const far: Base.Point3 = add3(shape.at, scale3(shape.axes[grip.axis], side * shape.ring * GIZMO_LOOK.guide));
            front.line([shape.at, far], 1, { color: theme.accent, alpha: (share) => alpha * GIZMO_LOOK.guideAlpha * fadingAway(share) });
        }
    }
    if (start && grip?.kind !== "ring") {
        front.ring(start, GIZMO_LOOK.start, 1, theme.ink, alpha * GIZMO_LOOK.startAlpha);
    }
}

function drawStem({ front, theme }: StageTools, { shape: { thing, at }, visible }: GizmoFrame): void {
    if (distance3(thing, at) > 0) {
        front.line([thing, at], GIZMO_LOOK.stem, { color: theme.ink, alpha: visible * GIZMO_LOOK.stemAlpha });
    }
}

export function drawGizmo(tools: StageTools, frame: GizmoFrame): void {
    const { shape, open, visible, grip } = frame;
    drawStem(tools, frame);
    drawGuide(tools, frame);
    for (const each of shape.grips) {
        if (each.kind === "ring") {
            drawRingGrip(tools, frame, each.axis);
        }
    }
    for (const each of shape.grips) {
        if (each.kind === "arrow") {
            drawArrowGrip(tools, frame, each.axis);
        }
    }
    const { lit, alpha } = inkOf(frame, { kind: "knob" });
    const awake = shape.grips.some(({ kind }) => kind === "knob") ? clamped(open, 0, 1) : 0;
    drawRestDot(tools, shape.at, visible * (1 - awake));
    drawKnob(tools, shape.at, { alpha: alpha * awake, hot: lit, grab: grip?.kind === "knob" ? frame.grab : 0, ways: [] });
}
