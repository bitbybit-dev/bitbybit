import { add3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { HAIRLINE_LOOK } from "./track-look-hairline";
import { drawNotch, drawNotchArrows } from "./track-look-tools";
import { HAIRLINE, NOTCH, PATH_STEPS, PLAIN } from "./track-looks.constants";
import { valuesBetween } from "./track-path";
import type { TrackFrame, TrackLook } from "./track-types";
import { FULL_TURN } from "./track.constants";

const endOf = ({ course: { arc }, scale: { min, max } }: TrackFrame): number => (arc ? Math.min(max, min + FULL_TURN / Math.abs(arc.radiansOf(1))) : max);

export const PLAIN_LOOK: TrackLook = {
    ...HAIRLINE_LOOK,
    tickRoom: PLAIN.tickRoom,
    steady: true,
    path: (frame) => {
        const { course, scale, value, front, theme, tone, open, visible, sides } = frame;
        const alpha = open * visible;
        if (course.arc) {
            const { center } = course.arc;
            front.line([center, course.pointAt(value, 1)], 1, { color: tone, alpha: (share) => (PLAIN.spokeStart + PLAIN.spokeRise * share) * alpha });
            front.dot(center, PLAIN.center, tone, alpha);
        }
        const values = valuesBetween(course, scale.min, endOf(frame), course.bent ? PATH_STEPS : 1);
        for (const side of sides) {
            const whole = values.map((each) => course.pointAt(each, side));
            front.line(whole, PLAIN.halo, { color: theme.paper, alpha: PLAIN.haloAlpha * alpha });
            front.line(whole, PLAIN.line, { color: tone, alpha });
        }
    },
    tick: ({ front, tone }, { point, out, pixel, seen, main }) => {
        const end = add3(point, scale3(out, (main ? HAIRLINE.mainTick : HAIRLINE.tick) * pixel));
        front.line([point, end], 1, { color: tone, alpha: seen * (main ? PLAIN.mainTickAlpha : PLAIN.tickAlpha) });
    },
    grip: (frame, grip) => {
        drawNotch(frame, grip, PLAIN.grip, NOTCH.dot);
        drawNotchArrows(frame, grip, NOTCH.tip);
    },
};
