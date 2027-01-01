export const SHAPED_HEIGHT = 1.75;

export const HEIGHTS = {
    hips: 0.95, waist: 1.05, chest: 1.42, neck: 1.5, nod: 1.55, crown: 1.75, shoulder: 1.42, elbow: 1.12, cuff: 1, wrist: 0.86, hand: 0.78, thigh: 0.9, knee: 0.5, ankle: 0.08,
} as const;

export const ASIDE = { arm: 0.2, leg: 0.1 } as const;
export const FOOT = { heel: -0.05, toe: 0.17 } as const;

export const SWINGS = { waist: 45, shoulder: 120, hip: 95 } as const;

export const TURNS = {
    neck: [-80, 80], nod: [-40, 40], elbow: [0, 145], cuff: [-85, 85], wrist: [-70, 70], knee: [0, 150], ankle: [-50, 45], tilt: [-25, 25],
} as const;

export const BODY_MASSES = { pelvis: [0.142, 0.95], chest: [0.355, 1.25], neck: [0.01, 1.52], head: [0.071, 1.63] } as const;
export const ARM_MASSES = { "upper arm": [0.028, 1.27], forearm: [0.009, 1.055], cuff: [0.007, 0.93], hand: [0.006, 0.8] } as const;
export const LEG_MASSES = { thigh: [0.1, 0.72], shin: [0.0465, 0.32], heel: [0.002, 0.08], foot: [0.0125, 0.03] } as const;

export const STANCE_WEIGHTS = { hips: 0.5, chest: 0.3 } as const;

export const SHAPED_MASS = 70;
export const MUSCLE_GIVE = 10;
export const MUSCLES = {
    waist: 200, neck: 30, nod: 30, shoulder: 80, elbow: 70, "forearm turn": 20, wrist: 20, hip: 250, knee: 250, ankle: 160, "foot tilt": 80,
} as const;
