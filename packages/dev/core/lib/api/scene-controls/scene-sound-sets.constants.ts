import type { SceneSoundLayer, SceneSoundName, SceneSoundSet } from "./scene-sound-types";

const BAR_OVERTONE = 3.98;
const BAR_OVERTONE_TIME = 0.28;
const BAR_OVERTONE_GAIN = 0.2;
const BAR_TAP_GAIN = 0.7;
const BAR_ROOM = 0.12;

const bar = (pitch: number, time: number, gain: number, delay: number = 0, room: number = BAR_ROOM, scale: boolean = false): SceneSoundLayer[] => [
    { kind: "tone", pitch, scale, time, gain, delay, room },
    { kind: "tone", pitch: pitch * BAR_OVERTONE, scale, time: time * BAR_OVERTONE_TIME, gain: gain * BAR_OVERTONE_GAIN, delay },
    { kind: "air", pitch: 800, time: 0.018, gain: gain * BAR_TAP_GAIN, focus: 0.8, peak: 0.05, delay },
];

const inTurn = (pitches: readonly number[], gap: number, layers: (pitch: number, delay: number) => readonly SceneSoundLayer[]): SceneSoundLayer[] =>
    pitches.flatMap((pitch, index) => layers(pitch, index * gap));

const DRIFT: SceneSoundSet = {
    level: 0.68,
    hum: { pitch: 146.8, octaves: 1, wave: "sawtooth", cutoff: 620, gain: 0.05, rest: 0.22, overtone: 1.5 },
    sounds: {
        step: [{ kind: "bell", pitch: 740, scale: true, ratio: 3.01, depth: 0.9, time: 0.06, gain: 0.03, room: 0.22 }],
        mark: [
            { kind: "bell", pitch: 370, scale: true, ratio: 2.76, depth: 1.7, time: 0.42, gain: 0.1, room: 0.45 },
            { kind: "tone", pitch: 130, to: 78, time: 0.14, gain: 0.16 },
        ],
        hover: [{ kind: "bell", pitch: 1174, ratio: 2, depth: 0.4, time: 0.08, gain: 0.016, attack: 0.008, room: 0.35 }],
        wake: [{ kind: "bell", pitch: 1174, ratio: 2, depth: 0.4, time: 0.08, gain: 0.016, attack: 0.008, room: 0.35 }],
        open: [
            { kind: "pad", notes: [146.8, 220, 329.6], time: 0.95, gain: 0.036, from: 260, to: 2300, attack: 0.2, room: 0.5 },
            { kind: "air", pitch: 500, to: 2400, time: 0.45, gain: 0.03, room: 0.4 },
        ],
        refuse: [
            { kind: "bell", pitch: 174.6, ratio: 0.5, depth: 2.4, time: 0.17, gain: 0.11, room: 0.25 },
            { kind: "bell", pitch: 146.8, ratio: 0.5, depth: 2.4, time: 0.24, gain: 0.11, delay: 0.13, room: 0.25 },
        ],
        deal: [{ kind: "bell", pitch: 587, scale: true, ratio: 1.5, depth: 0.7, time: 0.16, gain: 0.028, room: 0.5 }],
        throw: [
            { kind: "tone", pitch: 170, to: 680, time: 0.34, gain: 0.05, attack: 0.08, room: 0.4 },
            { kind: "air", pitch: 500, to: 3600, time: 0.34, gain: 0.05, peak: 0.7, room: 0.4 },
        ],
        snap: [
            { kind: "tone", pitch: 126, to: 41, time: 0.32, gain: 0.36 },
            { kind: "bell", pitch: 208, ratio: 1.73, depth: 4, time: 0.24, gain: 0.08, room: 0.35 },
            { kind: "air", pitch: 5200, to: 1700, time: 0.26, gain: 0.035, delay: 0.03, peak: 0.1, room: 0.3 },
        ],
        set: [
            { kind: "pad", notes: [146.8, 220, 329.6, 370, 554.4], time: 2.4, gain: 0.05, from: 300, to: 3400, attack: 0.4, room: 0.6 },
            ...inTurn([587, 880, 987.8, 1479, 2348], 0.1, (pitch, delay) => [{ kind: "bell", pitch, ratio: 3.01, depth: 0.8, time: 0.7, gain: 0.03, delay: 0.25 + delay, room: 0.8 }]),
        ],
    },
};

const SERVO: SceneSoundSet = {
    level: 1.15,
    hum: { pitch: 82, octaves: 1.2, wave: "sawtooth", cutoff: 780, gain: 0.07, rest: 0, overtone: 2.02 },
    sounds: {
        step: [{ kind: "air", pitch: 3400, rise: 900, time: 0.016, gain: 0.14, focus: 5, peak: 0.05 }],
        mark: [
            { kind: "air", pitch: 1500, time: 0.035, gain: 0.26, focus: 2.5, peak: 0.03 },
            { kind: "tone", pitch: 330, to: 115, time: 0.06, gain: 0.16, wave: "triangle" },
            { kind: "bell", pitch: 1180, ratio: 1.47, depth: 1.4, time: 0.11, gain: 0.03 },
        ],
        hover: [{ kind: "air", pitch: 4800, time: 0.012, gain: 0.05, focus: 4, peak: 0.05 }],
        wake: [{ kind: "air", pitch: 4800, time: 0.012, gain: 0.05, focus: 4, peak: 0.05 }],
        open: [
            { kind: "tone", pitch: 72, to: 188, time: 0.36, gain: 0.07, wave: "sawtooth", attack: 0.05, cutoff: 850, room: 0.1 },
            { kind: "air", pitch: 1100, to: 3000, time: 0.34, gain: 0.03 },
            { kind: "air", pitch: 1500, time: 0.03, gain: 0.2, focus: 2.5, peak: 0.03, delay: 0.35 },
        ],
        refuse: [
            { kind: "tone", pitch: 98, to: 90, time: 0.1, gain: 0.16, wave: "sawtooth", cutoff: 700 },
            { kind: "tone", pitch: 98, to: 90, time: 0.1, gain: 0.16, wave: "sawtooth", cutoff: 700, delay: 0.13 },
        ],
        deal: [{ kind: "air", pitch: 2300, rise: 1300, time: 0.02, gain: 0.12, focus: 3.5, peak: 0.05 }],
        throw: [
            { kind: "air", pitch: 1700, to: 420, time: 0.28, gain: 0.1, focus: 0.9, peak: 0.12 },
            { kind: "tone", pitch: 230, to: 88, time: 0.22, gain: 0.04, wave: "sawtooth", cutoff: 900 },
        ],
        snap: [
            { kind: "tone", pitch: 158, to: 54, time: 0.14, gain: 0.34, wave: "triangle" },
            { kind: "air", pitch: 950, time: 0.05, gain: 0.26, focus: 1.5, peak: 0.03 },
            { kind: "bell", pitch: 640, ratio: 1.83, depth: 1.8, time: 0.2, gain: 0.045, room: 0.12 },
            { kind: "air", pitch: 1900, time: 0.02, gain: 0.16, focus: 3, peak: 0.04, delay: 0.075 },
            { kind: "air", pitch: 6200, to: 3300, time: 0.26, gain: 0.04, focus: 0.8, peak: 0.08, delay: 0.08 },
        ],
        set: [
            { kind: "tone", pitch: 74, to: 222, time: 0.6, gain: 0.07, wave: "sawtooth", attack: 0.1, cutoff: 900, room: 0.2 },
            ...inTurn([1500, 1500, 1500], 0.12, (pitch, delay) => [{ kind: "air", pitch, time: 0.03, gain: 0.2, focus: 2.5, peak: 0.03, delay: 0.32 + delay }]),
            ...inTurn([293.7, 440], 0, (pitch) => [{ kind: "bell", pitch, ratio: 2, depth: 1.2, time: 0.9, gain: 0.06, delay: 0.62, room: 0.35 }]),
        ],
    },
};

const FELT: SceneSoundSet = {
    level: 0.8,
    sounds: {
        step: bar(587.3, 0.055, 0.045, 0, 0, true),
        mark: bar(293.7, 0.3, 0.15, 0, BAR_ROOM, true),
        hover: [{ kind: "tone", pitch: 587.3, time: 0.06, gain: 0.022, attack: 0.006 }],
        wake: [{ kind: "tone", pitch: 587.3, time: 0.06, gain: 0.022, attack: 0.006 }],
        open: [...bar(293.7, 0.32, 0.07), ...bar(440, 0.4, 0.07, 0.08)],
        refuse: [...bar(196, 0.16, 0.13), ...bar(164.8, 0.22, 0.13, 0.12)],
        deal: bar(440, 0.1, 0.04, 0, 0.05, true),
        throw: [{ kind: "air", pitch: 1300, to: 480, time: 0.2, gain: 0.05, focus: 0.8 }],
        snap: [
            { kind: "tone", pitch: 146, to: 88, time: 0.18, gain: 0.32 },
            { kind: "air", pitch: 420, time: 0.035, gain: 0.26, focus: 0.8, peak: 0.04 },
        ],
        set: inTurn([293.7, 370, 440, 587.3, 740], 0.085, (pitch, delay) => bar(pitch, 0.7, 0.1, delay, 0.3)),
    },
};

const CHIRP: SceneSoundSet = {
    level: 1,
    sounds: {
        step: [{ kind: "tone", pitch: 1900, rise: 900, to: 1500, time: 0.022, gain: 0.035, wave: "triangle" }],
        mark: [{ kind: "tone", pitch: 1100, rise: 700, to: 700, time: 0.07, gain: 0.12, wave: "triangle" }],
        hover: [{ kind: "tone", pitch: 900, to: 1050, time: 0.04, gain: 0.02 }],
        wake: [{ kind: "air", pitch: 500, to: 2600, time: 0.28, gain: 0.05 }],
        open: [{ kind: "air", pitch: 500, to: 2600, time: 0.28, gain: 0.05 }],
        refuse: [
            { kind: "tone", pitch: 220, to: 180, time: 0.09, gain: 0.09, wave: "square" },
            { kind: "tone", pitch: 200, to: 160, time: 0.11, gain: 0.09, wave: "square", delay: 0.1 },
        ],
        deal: [{ kind: "air", pitch: 2200, rise: 1300, to: 3400, time: 0.07, gain: 0.05 }],
        throw: [{ kind: "air", pitch: 3000, to: 400, time: 0.3, gain: 0.09 }],
        snap: [
            { kind: "tone", pitch: 190, to: 62, time: 0.14, gain: 0.32, wave: "triangle" },
            { kind: "air", pitch: 1800, to: 700, time: 0.04, gain: 0.12 },
        ],
        set: inTurn([523, 659, 784, 1047], 0.07, (pitch, delay) => [{ kind: "tone", pitch, time: 0.5, gain: 0.07, delay }]),
    },
};

export const SCENE_SOUND_SETS: Readonly<Record<SceneSoundName, SceneSoundSet>> = { drift: DRIFT, servo: SERVO, felt: FELT, chirp: CHIRP };
