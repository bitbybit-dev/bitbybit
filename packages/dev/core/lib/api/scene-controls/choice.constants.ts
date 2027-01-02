export const CHOICE = {
    awake: 0.5, itemReach: 23, itemReachCoarse: 32, restRoom: 18, insideDistance: 24, edge: 12, stagger: 0.55, flyOut: 0.35, start: 0.72, tapBuzz: 8, chooseBuzz: 14,
    ringLeast: 62, ringLeastBold: 86, spacing: 54, spacingBold: 72, tight: 42, tightFrom: 13, labelRoom: 66, labelLift: 34, labelOrder: 14, closeGap: 34, closeRoom: 26,
    nameLine: 38, nameLineNoted: 54, nameReach: 90, nameReachLeast: 72, nameRoom: 5, nameQuiet: 0.72, namesShare: 0.7, stepsReach: 78, switchReach: 34, repeatAfter: 0.45, repeatEvery: 0.09,
    waveTime: 0.7, wave: 18, waveGrowth: 180, waveWidth: 3, waveAlpha: 0.35, centerDot: 3, faintest: 0.01,
} as const;

export const SWATCH = {
    band: [[-34, 0], [-16, 0.34], [16, 0.34], [34, 0]], bandQuiet: 0.6, thread: 0.22, quiet: 10.5, quietHot: 2, quietPaper: 3.5, quietPaperAlpha: 0.45, quietRim: 0.9, quietRimAlpha: 0.35, quietChosen: 4.5, quietLine: 1.2, quietHotAlpha: 0.6,
    bold: 21, boldHot: 0.24, small: 0.2, smallQuiet: 0.7, shadow: [[-1, 0.5], [6, 0.12], [11, 0]], shadowDrop: -3, shine: [[0, 0.95], [0.16, 0.6], [0.5, 0.12], [0.7, 0]], shineAlpha: 0.85, shineAside: [-0.3, 0.36],
    round: [[0, 0], [0.5, 0], [1, 0.5]], rimAlpha: 0.4, chosen: 5, chosenLine: 2.4, hotLine: 1.4, locked: 0.4, slash: 0.7, slashLine: 1.4, rest: 6.5, restPaper: 9,
} as const;

export const BUTTON = {
    radius: 13, hot: 1.5, paperAlpha: 0.62, line: 1.2, sign: 4.5, signLine: 1.5, halo: 26, haloAlpha: 0.4, boldLine: 2,
    switchHalf: 11, switchRadius: 12, switchSteps: 10, switchPaper: 30, switchPaperRows: [[0, 0.7], [0.75, 0.6], [1, 0]], knob: 6.5, offAlpha: 0.7,
} as const;
