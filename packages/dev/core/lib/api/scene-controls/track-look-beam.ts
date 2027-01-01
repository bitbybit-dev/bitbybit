import type { Base } from "@bitbybit-dev/base";
import { clamped, fractionOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, between3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawBoldArc, drawBoldRest } from "./track-look-bold";
import { litPath, openPath } from "./track-look-tools";
import { BEAM, BOLD } from "./track-looks.constants";
import type { TrackFrame, TrackLook } from "./track-types";

function drawSpark({ surface, theme, time, grab, still }: TrackFrame, lit: readonly Base.Point3[], alpha: number): void {
    if (still) {
        return;
    }
    const share = fractionOf(time * BEAM.sparkSpeed);
    const along = share * (lit.length - 1);
    const index = Math.floor(along);
    const point = between3(lit[index]!, lit[index + 1]!, along - index);
    surface.halo(point, BEAM.spark + BEAM.sparkGrab * grab, theme.ink, BEAM.sparkAlpha * alpha * Math.sin(Math.PI * share));
}

export const BEAM_LOOK: TrackLook = {
    lift: BOLD.lift,
    tickRoom: BEAM.tickRoom,
    numberInGrip: true,
    steady: false,
    rest: drawBoldRest,
    path: (frame) => {
        const { surface, theme, open, visible, grab, sides } = frame;
        const alpha = open * visible;
        drawBoldArc(frame);
        for (const side of sides) {
            const rest = openPath(frame, side);
            surface.line(rest, BEAM.bed, { color: theme.ink, alpha: BEAM.bedAlpha * alpha });
            surface.line(rest, BEAM.core, { color: theme.ink, alpha: BEAM.coreAlpha * alpha });
        }
        const lit = litPath(frame);
        surface.glow(lit, BEAM.glow + BEAM.glowGrab * grab, { color: theme.accent, alpha: (theme.dark ? BEAM.glowDark : BEAM.glowLight) * alpha });
        surface.line(lit, BEAM.lit, { color: theme.accent, alpha });
        surface.line(lit, BEAM.middle, { color: theme.dark ? theme.ink : theme.paper, alpha: BEAM.middleAlpha * alpha });
        drawSpark(frame, lit, alpha);
    },
    tick: ({ surface, theme }, { point, out, pixel, swell, seen, main, passed }) => {
        if (main) {
            const start = add3(point, scale3(out, BEAM.tickStart * pixel));
            const end = add3(point, scale3(out, (BEAM.tickEnd + BEAM.tickSwell * swell) * pixel));
            surface.line([start, end], BEAM.tickWidth, { color: passed ? theme.accent : theme.ink, alpha: seen * BEAM.tickAlpha });
        }
    },
    grip: () => undefined,
    nameShare: (pixels) => clamped((pixels - BEAM.nameNear) / BEAM.nameRise, 0, 1),
};
