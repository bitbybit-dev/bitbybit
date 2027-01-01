import type { DividerScale } from "./divider-types";

export const DIVIDER = {
    awake: 0.5, bayDistance: 6, cutReach: 11, cutReachCoarse: 22, sideRoom: 0.12, endRoom: 0.05, numberRoom: 4, numberRoomCoarse: 9, dragStart: 5,
    throwShare: 0.55, slack: 1e-9, twice: 350, tapBuzz: 8, splitBuzz: 14, removeBuzz: 20, flashTime: 0.5, faintest: 0.02, shownTolerance: 0.0005,
    reach: 0.5, halo: 3.4, haloAlpha: 0.35, glow: 8, glowAlpha: 0.4, line: 1.2, lineHot: 1.8, quietAlpha: 0.75, notch: 4.5, notchHot: 7, notchGrab: 2, notchHalo: 4.6, notchLine: 1.6, notchPaper: 0.5,
    plusPaper: 6, plus: 3.4, plusLine: 1.1, plusPaperAlpha: 0.4, plusAlpha: 0.7, dashes: 13, dashShare: 0.55, dashSpeed: 0.6, dash: 2,
    addRadius: 7.5, addHalo: 24, addSign: 4.4, addLine: 2, tipLift: 32, tipLiftCoarse: 70, tipEdge: 0.15, labelGap: 6, sizeOrder: 5, tipOrder: 14, flashGlow: 26, flashLeast: 4, flashLine: 3, leastLabel: 14, middle: 0.5,
} as const;

export const ONE_BAY: DividerScale = { min: 0, max: 1, step: 0, unit: "", gap: 0, least: 0, most: 0, stride: 1 };
