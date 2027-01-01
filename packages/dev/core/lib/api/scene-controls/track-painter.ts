import type { Base } from "@bitbybit-dev/base";
import { clamped, degreesOf, interpolated, roundedToStep, smoothstep, wrappedIndex } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { between3, cross3, distance3, length3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneControlLook } from "./scene-controls-types";
import type { SceneCameraPose } from "./scene-host-types";
import { strideOf } from "./scene-numbers";
import type { NumberScale } from "./scene-numbers-types";
import type { StrokeOffset } from "./scene-strokes-types";
import { pixelsBetween } from "./scene-view";
import type { ScreenPoint } from "./scene-view-types";
import { drawDimension } from "./track-dimension";
import { BEADS_LOOK } from "./track-look-beads";
import { BEAM_LOOK } from "./track-look-beam";
import { HAIRLINE_LOOK } from "./track-look-hairline";
import { LINE_LOOK } from "./track-look-line";
import { PLAIN_LOOK } from "./track-look-plain";
import type { TickRow, TrackArc, TrackFrame, TrackLook, TrackSide } from "./track-types";
import { ARC_TICKS, DIMENSION, QUARTER_TURN, QUARTERS, TICK_DECADE, TICK_MULTIPLES, TRACK } from "./track.constants";

const TRACK_LOOKS: Readonly<Record<SceneControlLook, TrackLook>> = { hairline: HAIRLINE_LOOK, line: LINE_LOOK, beam: BEAM_LOOK, beads: BEADS_LOOK };
const LEVEL: StrokeOffset = [1, 0];

export const trackLookOf = (look: SceneControlLook, plain: boolean): TrackLook => (plain ? PLAIN_LOOK : TRACK_LOOKS[look]);

export function pixelsPerValue({ course, value, view }: TrackFrame): number {
    const point = course.pointAt(value, 1);
    const pixels = course.unitsPerValue / view.unitsPerPixel(point);
    return course.bent ? pixels : pixels * length3(cross3(course.wayAt(value, 1), view.towardsEye(point)));
}

export function tickMultiple(pixelsPerStep: number, room: number): number {
    const least = room / pixelsPerStep;
    if (least <= 1) {
        return 1;
    }
    const decade = TICK_DECADE ** Math.floor(Math.log10(least));
    return TICK_MULTIPLES.map((multiple) => multiple * decade).find((multiple) => multiple >= least) ?? decade * TICK_DECADE;
}

const tickOrigin = ({ min, step }: NumberScale): number => (Math.abs(roundedToStep(min, step, 0) - min) < step * TRACK.tickSlack ? 0 : min);

const ticksFrom = (origin: number, every: number, { min, max }: NumberScale): Omit<TickRow, "mainEvery"> =>
    ({ origin, every, first: Math.ceil((min - origin) / every - TRACK.tickSlack), last: Math.floor((max - origin) / every + TRACK.tickSlack) });

function ticksRound({ course, scale, view }: TrackFrame, arc: TrackArc, room: number): TickRow {
    const degrees = Math.abs(degreesOf(arc.radiansOf(1)));
    const pixels = course.unitsPerValue / view.unitsPerPixel(arc.center) / degrees;
    const isOnSteps = (apart: number): boolean => scale.step <= 0 || Math.abs(roundedToStep(apart, scale.step * degrees, 0) - apart) < TRACK.tickSlack;
    const wide = ARC_TICKS.filter((apart) => apart * pixels >= room);
    const apart = wide.find(isOnSteps) ?? wide[0] ?? QUARTER_TURN;
    const row = ticksFrom(0, apart / degrees, scale);
    const mainEvery = QUARTER_TURN / apart;
    return { ...row, last: Math.min(row.last, row.first + QUARTERS * mainEvery - 1), mainEvery };
}

function ticksOf(frame: TrackFrame, look: TrackLook): TickRow | undefined {
    const { course: { arc }, scale } = frame;
    if (look.steady && arc) {
        return ticksRound(frame, arc, look.tickRoom);
    }
    const step = strideOf(scale);
    const perStep = pixelsPerValue(frame) * step;
    return perStep > 0 ? { ...ticksFrom(tickOrigin({ ...scale, step }), step * tickMultiple(perStep, look.tickRoom), scale), mainEvery: TRACK.mainEvery } : undefined;
}

function ticksNear({ first, last }: TickRow, grip: number, loops: boolean): number[] {
    const count = last - first + 1;
    if (count <= 2 * TRACK.mostTicks) {
        return Array.from({ length: Math.max(0, count) }, (_, index) => first + index);
    }
    const start = loops ? grip - TRACK.mostTicks : clamped(grip - TRACK.mostTicks, first, last - 2 * TRACK.mostTicks);
    return Array.from({ length: 2 * TRACK.mostTicks + 1 }, (_, index) => first + wrappedIndex(start + index - first, count));
}

function isInPicture({ x, y, ahead }: ScreenPoint, { width, height }: SceneCameraPose): boolean {
    const margin = TRACK.tickMargin;
    return ahead && x > -margin && y > -margin && x < width + margin && y < height + margin;
}

function drawTicks(frame: TrackFrame, look: TrackLook, side: TrackSide, grip: ScreenPoint): void {
    const { course, scale, value: shown, open, visible, grab, theme, view } = frame;
    const row = ticksOf(frame, look);
    if (!row) {
        return;
    }
    const step = strideOf(scale);
    const { origin, every, mainEvery } = row;
    for (const index of ticksNear(row, Math.round((shown - origin) / every), course.loops)) {
        const value = origin + index * every;
        const passed = value <= shown + step * TRACK.tickSlack;
        const share = clamped((value - shown) / (scale.max - shown || 1), 0, 1);
        const seen = (passed || look.steady ? 1 : smoothstep((open - share * TRACK.tickShare) / TRACK.tickRise)) * open * visible;
        const point = course.pointAt(value, side);
        const screen = view.project(point);
        if (seen <= TRACK.faintest || !isInPicture(screen, view.pose)) {
            continue;
        }
        const distance = pixelsBetween(screen, grip);
        const swell = Math.exp(-((distance / TRACK.tickSwellReach) ** 2)) * (TRACK.tickSwell + TRACK.tickSwellGrab * grab) * interpolated(TRACK.tickSwellCalm, 1, theme.playfulness);
        look.tick(frame, { value, point, out: course.ticksAt(value), pixel: view.unitsPerPixel(point), distance, swell, seen, main: index % mainEvery === 0, passed });
    }
}

function drawStepper({ front, theme }: TrackFrame, point: Base.Point3, alpha: number): void {
    const sign = TRACK.stepperSign;
    for (const side of [-1, 1]) {
        const x = side * TRACK.stepperGap;
        front.dot(point, TRACK.stepperRadius, theme.paper, alpha * TRACK.stepperPaper, [x, 0]);
        front.ring(point, TRACK.stepperRadius, TRACK.stepperEdge, theme.accent, alpha, [x, 0]);
        front.flat(point, [[x - sign, 0], [x + sign, 0]], 2, { color: theme.ink, alpha });
        if (side > 0) {
            front.flat(point, [[x, -sign], [x, sign]], 2, { color: theme.ink, alpha });
        }
    }
}

function drawGrip(frame: TrackFrame, look: TrackLook, side: TrackSide): void {
    const { course, value, open, hot, grab, visible, ripple, theme, front, view } = frame;
    const point = course.pointAt(value, side);
    const main = !course.centered || side === frame.side;
    if (!look.steady && ripple < TRACK.rippleTime) {
        const share = ripple / TRACK.rippleTime;
        front.ring(point, TRACK.rippleStart + TRACK.rippleGrowth * smoothstep(share), TRACK.rippleWidth * (1 - share) + TRACK.rippleLeast, theme.accent, (1 - share) * TRACK.rippleAlpha * open * theme.playfulness);
    }
    if (open <= TRACK.faintest) {
        return;
    }
    const alpha = smoothstep(open) * visible;
    if (frame.stepping) {
        drawStepper(frame, point, alpha);
        return;
    }
    const way = view.wayOf(point, course.wayAt(value, side)) ?? LEVEL;
    look.grip(frame, { point, way, alpha, hot: main ? hot : hot * TRACK.othersAlpha, grab, main });
}

export function drawTrack(frame: TrackFrame, look: TrackLook, busy: number, clearance: Base.Vector2): void {
    const { open, visible, sides, course, value, view } = frame;
    if (open > TRACK.gone) {
        look.path(frame);
        for (const side of sides) {
            drawTicks(frame, look, side, view.project(course.pointAt(value, side)));
        }
    }
    const left = look.steady ? 1 - clamped(open, 0, 1) : 1;
    if (frame.dimension && left > TRACK.gone) {
        drawDimension(frame, visible * left * interpolated(1, DIMENSION.hushed, busy), clearance);
    }
    const resting = frame.silent ? 0 : (1 - open) * visible * interpolated(1, TRACK.hushed, busy);
    if (!frame.dimension && resting > TRACK.faintest) {
        look.rest(frame, resting);
    }
    for (const side of sides) {
        drawGrip(frame, look, side);
    }
}

export function drawOutline({ surface, theme }: TrackFrame, paths: readonly (readonly Base.Point3[])[], alpha: number, refused: boolean = false): void {
    for (const path of paths) {
        surface.line(path, TRACK.outlineHalo, { color: theme.paper, alpha: TRACK.outlineHaloAlpha * alpha });
        surface.line(path, TRACK.outline, { color: theme.accent, alpha: (refused ? TRACK.outlineRefused : 1) * alpha });
    }
}

const cornersOf = (path: readonly Base.Point3[], unitsPerPixel: number): Base.Point3[][] => path.slice(1).flatMap((end, index) => {
    const start = path[index]!;
    const share = Math.min(TRACK.ghostCornerMost, TRACK.ghostCorner * unitsPerPixel / (distance3(start, end) || 1));
    return [[start, between3(start, end, share)], [between3(end, start, share), end]];
});

export function drawGhost({ surface, theme, view }: TrackFrame, paths: readonly (readonly Base.Point3[])[], alpha: number): void {
    const parts = theme.quiet ? paths.flatMap((path) => cornersOf(path, view.unitsPerPixel(path[0] ?? view.pose.target))) : paths;
    for (const part of parts) {
        surface.line(part, TRACK.ghost, { color: theme.ink, alpha });
    }
}
