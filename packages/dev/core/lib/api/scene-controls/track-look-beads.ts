import { boldNameShare, drawBoldArc, drawBoldRest } from "./track-look-bold";
import { drawKnobArrows, drawKnobShadow, knobRadius, scaledRows } from "./track-look-tools";
import { BEADS } from "./track-looks.constants";
import type { TrackLook } from "./track-types";

export const BEADS_LOOK: TrackLook = {
    lift: BEADS.lift,
    tickRoom: BEADS.tickRoom,
    numberInGrip: false,
    steady: false,
    rest: drawBoldRest,
    path: drawBoldArc,
    tick: ({ surface, theme, grab, still, time }, { point, distance, swell, seen, main, passed }) => {
        const wave = still ? 0 : grab * BEADS.wave * Math.sin(time * BEADS.waveSpeed - distance * BEADS.waveLength) * Math.exp(-distance / BEADS.waveReach);
        const radius = BEADS.bead + (main ? BEADS.mainBead : 0) + BEADS.swell * swell + wave;
        surface.dot(point, radius, passed ? theme.accent : theme.ink, seen * (passed ? 1 : BEADS.beadAlpha + BEADS.beadAlphaSwell * swell));
        if (passed) {
            surface.halo(point, BEADS.halo + BEADS.haloSwell * swell, theme.accent, seen * (theme.dark ? BEADS.haloDark : BEADS.haloLight));
        }
    },
    grip: (frame, grip) => {
        const { front, theme } = frame;
        const { point, alpha, grab } = grip;
        const radius = knobRadius(frame, grip, BEADS.radius);
        drawKnobArrows(frame, grip, radius);
        drawKnobShadow(frame, grip, radius);
        front.halo(point, radius + BEADS.glow, theme.accent, alpha * (BEADS.glowAlpha + BEADS.glowGrab * grab));
        front.dot(point, radius, theme.accent, alpha);
        front.disc(point, scaledRows(BEADS.shine, radius), theme.white, alpha, [radius * BEADS.shineX, radius * BEADS.shineY]);
        front.ring(point, radius, BEADS.edge, theme.white, alpha);
    },
    nameShare: boldNameShare,
};
