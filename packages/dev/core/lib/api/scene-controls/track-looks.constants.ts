export const PATH_STEPS = 56;

export const HAIRLINE = {
    lift: 38, tickRoom: 7,
    halo: 3.2, haloAlpha: 0.22, line: 1, lineAlpha: 0.5, lineFall: 0.4,
    litHalo: 3.6, litHaloAlpha: 0.3, litGlow: 9, litGlowAlpha: 0.2, litGlowGrab: 0.3, lit: 1.3,
    arcAlpha: 0.05, arcGrab: 0.07, spokeAlpha: 0.3, spokeStart: 0.15, spokeRise: 0.6,
    tick: 3.5, mainTick: 7, tickAlpha: 0.5, mainTickAlpha: 0.75, tickReach: 60, tickReachGrab: 40,
    nameNear: 14, nameRise: 14, nameReach: 120,
    restReach: 10, helloReach: 80, restHalo: 3.6, restHaloAlpha: 0.32, rest: 1.2, restAlpha: 0.75, helloAlpha: 0.25, restSteps: 10, restFade: 0.6, restEdge: 0.04,
    restPaper: 3.8, restPaperCoarse: 4.6, restPaperAlpha: 0.85, restDot: 2, restDotCoarse: 2.6,
    helloStart: 0.6, helloGap: 0.16, helloTime: 1.5,
} as const;

export const NOTCH = {
    reach: 8, hot: 2.5, grab: 3, halo: 5, haloAlpha: 0.55, line: 1.7, otherAlpha: 0.6,
    paper: 4.6, paperAlpha: 0.9, glow: 16, glowAlpha: 0.3, glowGrab: 0.5, dot: 2.3, dotHot: 0.7,
    tip: 13, arrow: 3, arrowLine: 1.3, arrowGrab: 0.6, arrowAlpha: 0.9,
} as const;

export const PLAIN = {
    tickRoom: 9, halo: 3.6, haloAlpha: 0.45, line: 1.2, tickAlpha: 0.55, mainTickAlpha: 0.9, spokeStart: 0.15, spokeRise: 0.35, center: 1.8, grip: 9,
} as const;

export const BOLD = {
    lift: 40, arcInner: 0.02, arcAlpha: 0.1, arcGrab: 0.1,
    restReach: 17, restSteps: 8, restShade: 6.5, restShadeAlpha: 0.5, restGlow: 8, restGlowBreath: 4, restGlowAlpha: 0.2, restGlowRise: 0.3, rest: 2.6, restFade: 0.5, restEdge: 0.06,
    restPaper: 5, restPaperAlpha: 0.9, restRing: 1.4, restDot: 1.8, breath: 2.1, breathGap: 1.7, calmBreath: 0.6,
    nameNear: 12, nameRise: 10,
} as const;

export const KNOB = {
    radius: 11.5, small: 0.4, hot: 2, grab: 2.5, arrowGap: 10, arrowHot: 3, arrow: 4.2, arrowLine: 2, arrowAlpha: 0.55, arrowHotAlpha: 0.45, nudge: 1.2, nudgeSpeed: 4,
    shadow: [[-1, 0.45], [5, 0.12], [9, 0]], shadowAlpha: 0.7, shadowDrop: -2,
    glassDark: 0.62, glassLight: 0.86, rimDark: 0.32, rimLight: 0.12, rimStart: 0.55,
    shine: [[0, 0.7], [0.24, 0.35], [0.5, 0]], shineAlpha: 0.8, shineX: -0.32, shineY: 0.42,
    edge: 1.7, glow: 12, glowGrab: 6, glowAlpha: 0.6, dot: 3.2, dotGrab: 1.6,
} as const;

export const LINE = {
    tickRoom: 7, rest: 1.3, restAlpha: 0.5, restFall: 0.25, glow: 10, glowGrab: 5, glowDark: 0.42, glowLight: 0.26, lit: 2,
    tick: 4, mainTick: 8, tickSwell: 9, tickWidth: 1.1, mainTickWidth: 1.5, passedAlpha: 0.75, tickAlpha: 0.42, tickAlphaSwell: 0.35,
} as const;

export const BEAM = {
    tickRoom: 7, bed: 9, bedAlpha: 0.13, core: 1, coreAlpha: 0.35, glow: 17, glowGrab: 7, glowDark: 0.5, glowLight: 0.3, lit: 5.5, middle: 2, middleAlpha: 0.85,
    spark: 11, sparkGrab: 5, sparkAlpha: 0.5, sparkSpeed: 0.55,
    tickStart: 8, tickEnd: 12, tickSwell: 5, tickWidth: 1.4, tickAlpha: 0.6, nameNear: 34, nameRise: 14,
} as const;

export const BEADS = {
    lift: 38, tickRoom: 13, bead: 2.1, mainBead: 0.9, swell: 3.4, wave: 0.5, waveSpeed: 9, waveLength: 0.08, waveReach: 120, beadAlpha: 0.42, beadAlphaSwell: 0.3,
    halo: 11, haloSwell: 8, haloDark: 0.24, haloLight: 0.12,
    radius: 12, glow: 14, glowAlpha: 0.25, glowGrab: 0.25, shine: [[0, 0.75], [0.35, 0.3], [0.6, 0]], shineX: -0.28, shineY: 0.34, edge: 2.2,
} as const;
