export const SILENCE = 0.0001;
export const LOWEST_PITCH = 20;
export const TAIL = 0.03;
export const LEAST_FALL = 0.01;

export const SCALE_STEPS: readonly number[] = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export const OCTAVE = 12;

export const ROOM = { seconds: 1.7, channels: 2, brightStart: 0.5, darkening: 0.42, fade: 3.2, rise: 240 } as const;
export const LIMITER = { threshold: -12, ratio: 6, attack: 0.002, release: 0.12 } as const;
export const SIDE_TIME = 0.02;

export const TONE_ATTACK = 0.003;
export const BELL = { attack: 0.002, left: 0.02, leastDepth: 0.01, share: 0.7 } as const;
export const AIR = { focus: 1.2, peak: 0.3, leastAttack: 0.001 } as const;
export const PAD = { focus: 2, detune: [-6, 6], opening: 1.4 } as const;

export const HUM = { focus: 3, room: 0.25, glide: 0.035, swell: 0.05, speedShare: 1.5, follow: 14, leastTime: 0.008, fade: 0.05, stop: 0.4 } as const;
export const VOLUME_TOP = 1.4;
export const SIDE_REACH = 0.45;
export const STEP_GAP = 0.024;
