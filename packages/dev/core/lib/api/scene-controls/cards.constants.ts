import type { SpringFeel } from "./scene-spring-types";

export const CARDS = {
    small: 620, quietCard: [128, 154], boldCard: [138, 186], boldSmall: [104, 142], fitSide: 8, fitGap: 5, fitLeast: 72, fitMost: 96, fitText: 38, side: 14, sideSmall: 8, bottom: 34, bottomSmall: 26, liftMost: 0.4,
    rowGap: 0.07, fanGap: 0.93, fanLeast: 0.5, fanTurn: 0.052, fanDrop: 5, fanFrom: 0.3, fanMost: 5, playful: 0.4, spread: 0.22, spreadSmall: 0.08, spreadUnder: 0.9,
    ringStep: 0.5, ringMost: 1.35, ringFade: 0.3, ringYaw: 0.9, ringRadius: 2.6, ringEdge: 0.35, ringSmall: 0.62, ringRise: 14,
    margin: 20, dealWait: 0.12, dealGap: 0.05, dealDrop: 26, dealTurn: 1.6, dealSmall: 0.08, dealStill: 0.97, fadeIn: 7, fadeOut: 5, gone: 0.01, solid: 0.9,
    hotSize: 1.02, hotSizeBold: 1.13, hotSizeSmall: 1.1, hotLift: 7, hotLiftBold: 30, hotLiftSmall: 20, tilt: 0.62, tiltUp: 0.5, tiltMost: 0.6, leaveSize: 0.6, reachBelow: 10, betweenDistance: 10,
    dragStart: 9, throwUp: 90, throwNear: 150, dragTurn: 0.006, dragTurnMost: 0.35, tapBuzz: 8, landBuzz: 14, flickReach: 6, edgeRoom: 60, edgeSpeed: 4, shakeTime: 0.45, shakeSpeed: 46, shakeReach: 9, shakeStill: 9,
    flight: 0.44, flightQuiet: 0.3, arc: 60, flightSize: 1.1, flightSmall: 0.1, flightFade: 0.82, tieRoom: 4, tieKnee: 0.45, tieFirst: 0.4, tieSpeed: 9, tieAlpha: 0.5, tieRing: 5, tieDot: 1.6, tieAfter: 0.9, runner: 3,
    aim: 26, aimGrowth: 34, aimSpeed: 1.4, aimLine: 2, aimRing: 1.4, order: 20, hotOrder: 100, topOrder: 200, whyOrder: 220, whyRoom: 24, whyRoomSmall: 50, whySide: 130, closeAside: 26, closeAsideSmall: -6, closeAbove: 14, closeAboveSmall: 34, roomAbove: 44,
    diamondX: 15, diamondY: 16, shimmer: 9, shimmerGrowth: 5, shimmerSpeed: 3.4, shimmerLine: 1.4, shimmerAlpha: 0.8, waveTime: 0.6, zoom: 1.25,
} as const;

export const CARD_FACE = {
    text: 40, textSmall: 34, side: 12, sideSmall: 7, title: 13, titleSmall: 12, titleWeight: 500, noteWeight: 400, note: 11, noteSmall: 10, titleUp: 27, titleUpSmall: 24, noteUp: 11.5, noteUpSmall: 10, noteAlpha: 0.6, lockedAlpha: 0.28, chosenLine: 2,
    radius: 2, roundRadius: 13, dark: [14, 18, 24], light: [255, 255, 255], darkPlate: 0.66, darkHot: 0.82, lightPlate: 0.78, lightHot: 0.94, edge: 0.16, edgeHot: 0.5, diamond: 3, diamondLine: 1.1, lockLine: 1.3, lockAt: 0.37,
    boldRadius: 3, boldRound: 12, boldTitle: 14.5, boldTitleWeight: 650, boldNote: 11.5, boldTitleUp: 30, boldNoteUp: 13, boldNoteAlpha: 0.62, boldText: 46, shadowBlur: 15, chosenBlur: 17, shadowDrop: 6, darkShadow: "rgba(0,0,0,.6)", lightShadow: "rgba(0,0,0,.28)",
    darkFill: ["#2a323d", "#0e1217"], lightFill: ["#ffffff", "#e9edf1"], darkEdge: "rgba(255,255,255,.22)", lightEdge: "rgba(0,0,0,.12)", shine: ["rgba(255,255,255,.16)", "rgba(255,255,255,.03)", "rgba(255,255,255,0)"], shineStops: [0, 0.42, 0.43], shineReach: 0.7,
    check: 9, checkAt: 18, checkLine: 2.2, checkMark: [[-4, 0], [-1, 3.2], [4.2, -3]], chosenEdge: 2, boldWidth: 138,
} as const;

export const ELLIPSIS = "…";
export const HALF_TURN = Math.PI;
export const DIAMOND_TURN = HALF_TURN / 4;

export const SLIDING: SpringFeel = { stiffness: 150, damping: 0.8 };
export const TURNING: SpringFeel = { stiffness: 170, damping: 0.7 };
export const SIZING: SpringFeel = { stiffness: 210, damping: 0.72 };
export const LIFTING: SpringFeel = { stiffness: 320, damping: 0.68 };
export const TILTING: SpringFeel = { stiffness: 220, damping: 0.8 };
