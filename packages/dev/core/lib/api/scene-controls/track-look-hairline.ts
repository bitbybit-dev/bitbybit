import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawNotch, drawNotchArrows, fadingEnds, litPath, openPath, restingPath, restingPoint } from "./track-look-tools";
import { HAIRLINE, NOTCH } from "./track-looks.constants";
import type { TrackFrame, TrackLook } from "./track-types";

const restFade = fadingEnds(HAIRLINE.restEdge, HAIRLINE.restFade);

const helloOf = ({ calm, age, order }: TrackFrame): number =>
    calm ? 0 : Math.sin(Math.PI * clamped((age - HAIRLINE.helloStart - order * HAIRLINE.helloGap) / HAIRLINE.helloTime, 0, 1)) ** 2;

function drawArc({ course, scale, value, surface, theme, tone, grab, open, visible }: TrackFrame): void {
    const { arc } = course;
    if (!arc) {
        return;
    }
    const alpha = open * visible;
    const { center, across, along, radius } = arc;
    surface.arc(center, across, along, {
        inner: 0, outer: radius, from: arc.radiansOf(scale.min), to: arc.radiansOf(value), innerAlpha: 0, outerAlpha: (HAIRLINE.arcAlpha + HAIRLINE.arcGrab * grab) * alpha,
    }, theme.accent);
    surface.line([center, course.pointAt(scale.min, 1)], 1, { color: theme.ink, alpha: (share) => HAIRLINE.spokeAlpha * share * alpha });
    surface.line([center, course.pointAt(value, 1)], 1, { color: tone, alpha: (share) => (HAIRLINE.spokeStart + HAIRLINE.spokeRise * share) * alpha });
}

export const HAIRLINE_LOOK: TrackLook = {
    lift: HAIRLINE.lift,
    tickRoom: HAIRLINE.tickRoom,
    numberInGrip: false,
    steady: false,
    rest: (frame, alpha) => {
        const { front, theme, view, coarse } = frame;
        const point = restingPoint(frame);
        const hello = helloOf(frame);
        const dash = restingPath(frame, HAIRLINE.restReach + HAIRLINE.helloReach * hello, view.unitsPerPixel(point), HAIRLINE.restSteps);
        front.line(dash, HAIRLINE.restHalo, { color: theme.paper, alpha: (share) => HAIRLINE.restHaloAlpha * alpha * restFade(share) });
        front.line(dash, HAIRLINE.rest, { color: theme.ink, alpha: (share) => (HAIRLINE.restAlpha + HAIRLINE.helloAlpha * hello) * alpha * restFade(share) });
        front.dot(point, coarse ? HAIRLINE.restPaperCoarse : HAIRLINE.restPaper, theme.paper, alpha * HAIRLINE.restPaperAlpha);
        front.dot(point, coarse ? HAIRLINE.restDotCoarse : HAIRLINE.restDot, theme.accent, alpha);
    },
    path: (frame) => {
        const { surface, theme, open, visible, grab, tone, sides } = frame;
        const alpha = open * visible;
        drawArc(frame);
        for (const side of sides) {
            const rest = openPath(frame, side);
            surface.line(rest, HAIRLINE.halo, { color: theme.paper, alpha: (share) => HAIRLINE.haloAlpha * (1 - share) * alpha });
            surface.line(rest, HAIRLINE.line, { color: theme.ink, alpha: (share) => (HAIRLINE.lineAlpha - HAIRLINE.lineFall * share) * alpha });
        }
        const lit = litPath(frame);
        surface.line(lit, HAIRLINE.litHalo, { color: theme.paper, alpha: HAIRLINE.litHaloAlpha * alpha });
        surface.glow(lit, HAIRLINE.litGlow, { color: theme.accent, alpha: (HAIRLINE.litGlowAlpha + HAIRLINE.litGlowGrab * grab) * alpha });
        surface.line(lit, HAIRLINE.lit, { color: tone, alpha });
    },
    tick: ({ surface, theme, grab }, { point, out, pixel, distance, seen, main }) => {
        const near = Math.exp(-((distance / (HAIRLINE.tickReach + HAIRLINE.tickReachGrab * grab)) ** 2));
        const end = add3(point, scale3(out, (main ? HAIRLINE.mainTick : HAIRLINE.tick) * pixel));
        surface.line([point, end], 1, { color: theme.ink, alpha: seen * (main ? HAIRLINE.mainTickAlpha : HAIRLINE.tickAlpha) * near });
    },
    grip: (frame, grip) => {
        const { hot, grab, main } = grip;
        drawNotch(frame, grip, NOTCH.reach + NOTCH.hot * hot + NOTCH.grab * grab, NOTCH.dot + NOTCH.dotHot * hot);
        if (main) {
            drawNotchArrows(frame, grip, NOTCH.tip + 2 * hot);
        }
    },
    nameShare: (pixels) => clamped((pixels - HAIRLINE.nameNear) / HAIRLINE.nameRise, 0, 1) * Math.exp(-((pixels / HAIRLINE.nameReach) ** 2)),
};
