import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { fadingEnds, restingPath, restingPoint } from "./track-look-tools";
import { BOLD } from "./track-looks.constants";
import type { TrackFrame } from "./track-types";

const restFade = fadingEnds(BOLD.restEdge, BOLD.restFade);

export function drawBoldRest(frame: TrackFrame, alpha: number): void {
    const { front, theme, view, still, time, order } = frame;
    const point = restingPoint(frame);
    const breath = still ? BOLD.calmBreath : (1 + Math.sin(time * BOLD.breath + order * BOLD.breathGap)) / 2;
    const dash = restingPath(frame, BOLD.restReach, view.unitsPerPixel(point), BOLD.restSteps);
    front.line(dash, BOLD.restShade, { color: theme.dark ? theme.shade : theme.paper, alpha: (share) => BOLD.restShadeAlpha * alpha * restFade(share) });
    front.glow(dash, BOLD.restGlow + BOLD.restGlowBreath * breath, { color: theme.accent, alpha: (share) => (BOLD.restGlowAlpha + BOLD.restGlowRise * breath) * alpha * restFade(share) });
    front.line(dash, BOLD.rest, { color: theme.accent, alpha: (share) => alpha * restFade(share) });
    front.dot(point, BOLD.restPaper, theme.paper, alpha * BOLD.restPaperAlpha);
    front.ring(point, BOLD.restPaper, BOLD.restRing, theme.dark ? theme.ink : theme.accent, alpha);
    front.dot(point, BOLD.restDot, theme.accent, alpha);
}

export function drawBoldArc({ course, scale, value, surface, theme, grab, open, visible }: TrackFrame): void {
    const { arc } = course;
    if (arc) {
        const alpha = open * visible;
        surface.arc(arc.center, arc.across, arc.along, {
            inner: 0, outer: arc.radius, from: arc.radiansOf(scale.min), to: arc.radiansOf(value),
            innerAlpha: BOLD.arcInner * alpha, outerAlpha: (BOLD.arcAlpha + BOLD.arcGrab * grab) * alpha,
        }, theme.accent);
    }
}

export const boldNameShare = (pixels: number, curved: boolean): number => (curved ? clamped((pixels - BOLD.nameNear) / BOLD.nameRise, 0, 1) : 1);
