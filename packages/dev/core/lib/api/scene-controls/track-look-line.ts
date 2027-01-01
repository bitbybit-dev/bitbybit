import { add3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { boldNameShare, drawBoldArc, drawBoldRest } from "./track-look-bold";
import { drawKnobArrows, drawKnobShadow, knobRadius, litPath, openPath, scaledRows } from "./track-look-tools";
import { BOLD, KNOB, LINE } from "./track-looks.constants";
import type { TrackLook } from "./track-types";

export const LINE_LOOK: TrackLook = {
    lift: BOLD.lift,
    tickRoom: LINE.tickRoom,
    numberInGrip: false,
    steady: false,
    rest: drawBoldRest,
    path: (frame) => {
        const { surface, theme, open, visible, grab, sides } = frame;
        const alpha = open * visible;
        drawBoldArc(frame);
        for (const side of sides) {
            surface.line(openPath(frame, side), LINE.rest, { color: theme.ink, alpha: (share) => (LINE.restAlpha - LINE.restFall * share) * alpha });
        }
        const lit = litPath(frame);
        surface.glow(lit, LINE.glow + LINE.glowGrab * grab, { color: theme.accent, alpha: (theme.dark ? LINE.glowDark : LINE.glowLight) * alpha });
        surface.line(lit, LINE.lit, { color: theme.accent, alpha });
    },
    tick: ({ surface, theme }, { point, out, pixel, swell, seen, main, passed }) => {
        const end = add3(point, scale3(out, ((main ? LINE.mainTick : LINE.tick) + LINE.tickSwell * swell) * pixel));
        const alpha = seen * (passed ? LINE.passedAlpha : LINE.tickAlpha + LINE.tickAlphaSwell * swell);
        surface.line([point, end], main ? LINE.mainTickWidth : LINE.tickWidth, { color: passed ? theme.accent : theme.ink, alpha });
    },
    grip: (frame, grip) => {
        const { front, theme } = frame;
        const { point, alpha, grab } = grip;
        const radius = knobRadius(frame, grip, KNOB.radius);
        drawKnobArrows(frame, grip, radius);
        drawKnobShadow(frame, grip, radius);
        front.dot(point, radius, theme.paper, alpha * (theme.dark ? KNOB.glassDark : KNOB.glassLight));
        front.disc(point, [[0, 0], [radius * KNOB.rimStart, 0], [radius - 1, theme.dark ? KNOB.rimDark : KNOB.rimLight]], theme.ink, alpha);
        front.disc(point, scaledRows(KNOB.shine, radius), theme.white, alpha * KNOB.shineAlpha, [radius * KNOB.shineX, radius * KNOB.shineY]);
        front.ring(point, radius, KNOB.edge, theme.dark ? theme.white : theme.ink, alpha);
        front.halo(point, KNOB.glow + KNOB.glowGrab * grab, theme.accent, alpha * KNOB.glowAlpha);
        front.dot(point, KNOB.dot + KNOB.dotGrab * grab, theme.accent, alpha);
    },
    nameShare: boldNameShare,
};
