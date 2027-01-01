export const LABEL_MARGIN = 12;
export const LABEL_EDGE = 8;
export const LABEL_TOUCHABLE = 0.4;
export const LABEL_FADED = 0.01;
export const NUMBER_RANK = { ON: -30, BESIDE: -6 } as const;
export const UNIT_GAP = 4;
export const FALLBACK_LETTER = 0.6;
export const SOLIDER_IN_LIGHT = 0.5;

export const READOUT = {
    number: /^[\d\p{P}\s°−-]+$/u, numberSize: 23, numberWeight: 300, numberLine: 31, textSize: 13.5, textWeight: 500, textLine: 25,
    unitSize: 11, unitDrop: 4, unitAlpha: 0.6, noteSize: 10, noteLine: 14, noteSpacing: 0.7, noteAlpha: 0.72, noteDrop: 3, lift: 1.5,
    padding: 22, squareRadius: 2, roundRadius: 14, underline: 1.2, underlineAlpha: 0.28,
    darkPlate: [12, 15, 20, 0.68], lightPlate: [255, 255, 255, 0.8],
} as const;

export const PLATE = {
    size: 16, line: 30, padding: 13, unitSize: 12, weight: 650, radius: 17, unitDrop: 1, unitAlpha: 0.65, noteSize: 11, noteLine: 15, noteDrop: 3, lift: 2, drop: 0.5,
    shadow: "rgba(0,0,0,.35)", shadowBlur: 10, shadowDrop: 3, litEdge: 1.6,
    darkPlate: [16, 20, 26, 0.88], lightPlate: [255, 255, 255, 0.95],
    darkEdge: ["rgba(255,255,255,.45)", "rgba(255,255,255,.08)"], lightEdge: ["rgba(0,0,0,.10)", "rgba(0,0,0,.22)"],
} as const;

export const GRIP = { size: 15, line: 32, padding: 25, arrowInset: 12, arrowReach: 2.5, arrowHeight: 4.5, arrowWidth: 2 } as const;

export const SIZE = {
    size: 13, quietWeight: 400, weight: 600, unitSize: 10.5, unitDrop: 1, unitAlpha: 0.65, line: 20, padding: 6, noteLine: 13, noteDrop: 1,
    darkPlate: [12, 15, 20, 0.62], lightPlate: [255, 255, 255, 0.82],
} as const;

export const TAG = {
    size: 11, line: 15, padding: 5, weight: 500, squareRadius: 2, roundRadius: 4, drop: 0.5,
    darkPlate: [16, 20, 26, 0.62], lightPlate: [255, 255, 255, 0.86], darkQuietPlate: [16, 20, 26, 0.42], lightQuietPlate: [255, 255, 255, 0.7],
    darkText: "rgba(255,255,255,.82)", lightText: "rgba(20,24,30,.82)",
} as const;

export const ENTRY = {
    quietSize: 23, quietWeight: 300, size: 18, weight: 650, unitSize: 11, unitGap: 5, unitDrop: 4, unitAlpha: 0.6, rangeSize: 10, rangeWeight: 500, rangeY: 35, rangeAlpha: 0.62,
    leastWidth: 34, padding: 26, height: 45, y: 17, edge: 1.2, selectionAlpha: 0.32, selectionHeight: 1.12, caretWidth: 1.4, caretHeight: 1.04, caretGap: 0.5,
    darkPlate: [12, 15, 20, 0.92], lightPlate: [255, 255, 255, 0.97],
} as const;
