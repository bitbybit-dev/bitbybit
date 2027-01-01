import type { Base } from "@bitbybit-dev/base";
import { clamped, interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add2, leftOf2, scale2, subtract2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { StrokeOffset, StrokeRow } from "./scene-strokes-types";
import { KNOB, NOTCH, PATH_STEPS } from "./track-looks.constants";
import { valuesBetween } from "./track-path";
import type { TrackFrame, TrackGrip, TrackSide } from "./track-types";

export function pathBetween({ course, span }: TrackFrame, from: number, to: number, side: TrackSide): Base.Point3[] {
    return valuesBetween(course, from, to, course.bent ? Math.max(2, Math.ceil(Math.abs(to - from) / span * PATH_STEPS)) : 1).map((value) => course.pointAt(value, side));
}

export function litPath(frame: TrackFrame): Base.Point3[] {
    const { course, value, scale } = frame;
    return course.centered ? [course.pointAt(value, -1), course.pointAt(value, 1)] : pathBetween(frame, scale.min, value, 1);
}

export const openPath = (frame: TrackFrame, side: TrackSide): Base.Point3[] =>
    pathBetween(frame, frame.value, interpolated(frame.value, frame.scale.max, clamped(frame.open, 0, 1)), side);

export function restingPath({ course, scale, value }: TrackFrame, pixels: number, units: number, steps: number): Base.Point3[] {
    const reach = pixels * units / (course.unitsPerValue || 1);
    const middle = course.centered ? 0 : value;
    const start = course.bent && !course.loops ? Math.max(scale.min, Math.min(middle, scale.max - 2 * reach)) : middle - reach;
    return Array.from({ length: steps + 1 }, (_, index) => course.pointAt(start + 2 * reach * index / steps, 1));
}

export const restingPoint = ({ course, value }: TrackFrame): Base.Point3 => course.pointAt(course.centered ? 0 : value, 1);

export const fadingEnds = (edge: number, power: number) => (share: number): number => Math.sin(Math.PI * clamped(share, edge, 1 - edge)) ** power;

export function chevron(way: StrokeOffset, tip: number, size: number): StrokeOffset[] {
    const back = scale2(way, tip - size);
    const aside = scale2(leftOf2(way), size);
    return [add2(back, aside), scale2(way, tip), subtract2(back, aside)];
}

export function drawNotch({ front, theme, tone }: TrackFrame, { point, way, alpha, grab, main }: TrackGrip, reach: number, dot: number): void {
    const across = scale2(leftOf2(way), reach);
    const stroke = [scale2(across, -1), across];
    front.flat(point, stroke, NOTCH.halo, { color: theme.paper, alpha: alpha * NOTCH.haloAlpha });
    front.flat(point, stroke, NOTCH.line, { color: tone, alpha: alpha * (main ? 1 : NOTCH.otherAlpha) });
    front.dot(point, NOTCH.paper, theme.paper, alpha * NOTCH.paperAlpha);
    front.halo(point, NOTCH.glow, theme.accent, alpha * (NOTCH.glowAlpha + NOTCH.glowGrab * grab));
    front.dot(point, dot, theme.accent, alpha);
}

export function drawNotchArrows({ front, theme }: TrackFrame, { point, way, alpha, hot, grab }: TrackGrip, tip: number): void {
    const strength = alpha * clamped(hot, 0, 1) * (1 - NOTCH.arrowGrab * clamped(grab, 0, 1)) * NOTCH.arrowAlpha;
    for (const side of [-1, 1]) {
        front.flat(point, chevron(scale2(way, side), tip, NOTCH.arrow), NOTCH.arrowLine, { color: theme.ink, alpha: strength });
    }
}

export const scaledRows = (rows: readonly StrokeRow[], radius: number): StrokeRow[] => rows.map(([share, strength]): StrokeRow => [share * radius, strength]);

export const rowsAround = (rows: readonly StrokeRow[], radius: number): StrokeRow[] => rows.map(([offset, strength]): StrokeRow => [radius + offset, strength]);

export function drawKnobArrows({ front, theme, time, still }: TrackFrame, { point, way, alpha, hot, grab }: TrackGrip, radius: number): void {
    const nudge = still ? 0 : Math.sin(time * KNOB.nudgeSpeed) * KNOB.nudge * (1 - grab);
    const tip = radius + KNOB.arrowGap + nudge + KNOB.arrowHot * hot;
    for (const side of [-1, 1]) {
        front.flat(point, chevron(scale2(way, side), tip, KNOB.arrow), KNOB.arrowLine, { color: theme.ink, alpha: alpha * (KNOB.arrowAlpha + KNOB.arrowHotAlpha * hot) });
    }
}

export function drawKnobShadow({ front, theme }: TrackFrame, { point, alpha }: TrackGrip, radius: number): void {
    front.disc(point, rowsAround(KNOB.shadow, radius), theme.shade, alpha * KNOB.shadowAlpha, [0, KNOB.shadowDrop]);
}

export const knobRadius = ({ open }: TrackFrame, { hot, grab }: TrackGrip, radius: number): number =>
    radius * interpolated(KNOB.small, 1, open) + KNOB.hot * hot + KNOB.grab * grab;
