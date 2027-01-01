export const PARTS = {
    markerReach: 18, markerReachCoarse: 28, closeReach: 22, tapBuzz: 12, flight: 0.95, flightHome: 0.85, fitRoom: 1.6, leastHeight: 0.4,
    surveyEvery: 0.4, surveyCost: 30, pickCost: 6, pickEvery: 0.2, candidates: 4, locateBudget: 3,
    rimStrength: 0.95, fillStrength: 0.13, rimPixels: 1.6, glowGone: 0.004,
    edge: 28, crossOut: 56, cross: 4.2, crossLine: 1.9, crossPlate: 14, crossPaper: 0.9, crossPaperQuiet: 0.55, crossRing: 1.3, crossRingAlpha: 0.6,
    labelQuiet: 48, label: 42, labelSmall: 0.8, labelOrder: 14, faintest: 0.02, hushed: 0.15, touching: 0.03, markerRoom: 18, bodyRoom: 24,
} as const;

export const QUIET_MARKER = {
    pulseSpeed: 0.22, pulseGap: 0.21, pulseStill: 0.3, pulse: 6, pulseGrowth: 13, pulseAlpha: 0.5, paper: 7, paperAlpha: 0.5, ring: 6, ringAlpha: 0.9, hot: 2, dot: 1.8, dotHot: 0.6,
    stemStart: 12, stemEnd: 28, stemAlpha: 0.5,
} as const;

export const BOLD_MARKER = {
    pulseSpeed: 0.6, pulseSpeedFound: 0.28, pulseGap: 0.27, pulseStill: 0.4, pulse: 7, pulseGrowth: 17, pulseGrowthFound: 9, pulseWidth: 1.4, pulseAlpha: 0.95, pulseAlphaFound: 0.4,
    shadow: [[8, 0.4], [12, 0.1], [16, 0]], shadowAlpha: 0.6, disc: 8, discAlpha: 0.85, hot: 2, ring: 1.5, found: 3.2, sign: 3.4, signLine: 1.8,
} as const;

export const MILLISECONDS = 1000;
export const MIDDLE = 0.5;
