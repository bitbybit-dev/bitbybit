export const TRACK = {
    awake: 0.4, touchable: 0.6, othersAlpha: 0.25, hushed: 0.15,
    pointingAtEye: 0.972, stepperSteps: 5, stepperRadius: 14, stepperGap: 19, stepperSign: 5, stepperEdge: 1.5, stepperPaper: 0.9,
    lineRoom: 12, onLine: 6, gripRoom: 18, arcSamples: 24, reach: 22, reachCoarse: 34, reachBeam: 26, reachStepper: 22, numberRoom: 3, numberRoomCoarse: 9, dragStart: 6,
    pull: 9, pullGap: 0.25, leastStepPixels: 0.05, freeRange: 60, slowRange: 90, slowest: 0.2, finePace: 0.6, stick: 0.82, give: 0.035, giveSoftness: 0.12,
    searchSteps: 200, searchOver: 8, searchLoyalty: 14, searchFine: 16, searchHold: 24,
    shownTolerance: 0.005, popSpeed: 5, tapBuzz: 8, markBuzz: 10, endBuzz: 18, gripStartTick: 0.3,
    rippleTime: 0.5, rippleStart: 13, rippleGrowth: 26, rippleWidth: 2, rippleLeast: 0.4, rippleAlpha: 0.8,
    labelLiftCoarse: 74, labelLiftGrab: 5, labelSmall: 0.7, labelGap: 12, stemStart: 15, stemAlpha: 0.45, entryLift: 38, gripLabelSmall: 0.6, gripLabelHot: 0.07, gripLabelPop: 0.04,
    labelOrder: 14, gripOrder: 12, nameOrder: 6, nameOut: 24, nameClash: 34, nameStart: 0.4, nameSpeed: 1.4, nameAlpha: 0.7, nameHot: 0.3,
    tickShare: 0.55, tickRise: 0.45, tickSwellReach: 42, tickSwell: 0.55, tickSwellGrab: 0.75, tickSwellCalm: 0.45, mainEvery: 5, tickSlack: 1e-6, tickMargin: 40, mostTicks: 600, faintest: 0.02,
    outlineHalo: 3.4, outlineHaloAlpha: 0.3, outline: 1.3, outlineRefused: 0.35, ghost: 1.2, ghostStart: 0.55, ghostEnd: 0.2, ghostNear: 0.01, ghostCorner: 34, ghostCornerMost: 0.5, helloEnd: 6, overshoot: 0.05, gone: 0.01,
} as const;

export const DIMENSION = {
    halo: 3.2, haloAlpha: 0.28, line: 1.1, alpha: 0.8, awake: 0.45, bar: 5.5, extension: 20, extensionAlpha: 0.45, paper: 3.6, paperCoarse: 4.6, dot: 2, dotCoarse: 2.6, hushed: 0.4,
    order: 8, outside: 16, leastPixels: 46, clearance: 3, first: 1000,
} as const;

export const STRAIGHT = { arc: undefined, bent: false, corners: [], loops: false } as const;

export const SETTLED_RIPPLE = 9;
export const TICK_DECADE = 10;
export const TICK_MULTIPLES: readonly number[] = [1, 2, 5, 10];
export const ARC_TICKS: readonly number[] = [1, 2, 5, 10, 15, 30, 45, 90];
export const TICKS_LEAN = 0.5;
export const FULL_TURN = 2 * Math.PI;
export const QUARTER_TURN = 90;
export const QUARTERS = 4;
export const LOOP_SLACK = 1e-6;
export const LINE_SAMPLES = 96;
export const MOST_BEYOND = 0.05;
export const MOST_CORNERS = 240;
export const STRAIGHT_TURN = 1e-4;
export const CORNER_SLACK = 1e-6;
