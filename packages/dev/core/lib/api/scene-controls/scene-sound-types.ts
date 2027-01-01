/**
 * The built-in sets of sounds: soft and spacious, the clicks of a machine, muted wood, or short
 * electronic chirps.
 * @beta More may be added.
 */
export type SceneSoundName = "drift" | "servo" | "felt" | "chirp";

/**
 * What every layer of a sound shares.
 * @beta Fields may be added.
 */
export interface SceneSoundShared {
    /** How long it lasts, in seconds. */
    time: number;
    /** How loud it gets, from 0 to 1. */
    gain: number;
    /** How long to wait before it starts, in seconds. */
    delay?: number | undefined;
    /** How much of it echoes in the room, from 0 to 1. */
    room?: number | undefined;
}

/**
 * A pitch in hertz, and how it follows the number being changed.
 * @beta Fields may be added.
 */
export interface ScenePitch {
    /** The pitch at the lowest number. */
    pitch: number;
    /** Whether it climbs two octaves of a five-note scale towards the highest number. */
    scale?: boolean | undefined;
    /** How many hertz it gains towards the highest number. */
    rise?: number | undefined;
}

/**
 * One layer of a sound: a plain tone, a bell, a breath of air or a chord that opens up.
 * @beta More may be added.
 */
export type SceneSoundLayer =
    | (SceneSoundShared & ScenePitch & {
        /** A plain tone. */
        kind: "tone";
        /** The shape of the wave; a sine when left out. */
        wave?: OscillatorType | undefined;
        /** The pitch it slides to, in hertz. */
        to?: number | undefined;
        /** How long it takes to reach its full strength, in seconds. */
        attack?: number | undefined;
        /** Everything above this pitch is softened, in hertz. */
        cutoff?: number | undefined;
    })
    | (SceneSoundShared & ScenePitch & {
        /** A tone colored by a second one, as a bell is. */
        kind: "bell";
        /** The pitch of the second tone as a multiple of the first. */
        ratio: number;
        /** How strongly the second tone colors the first. */
        depth: number;
        /** How long it takes to reach its full strength, in seconds. */
        attack?: number | undefined;
    })
    | (SceneSoundShared & ScenePitch & {
        /** Filtered noise, for clicks and breaths. */
        kind: "air";
        /** The pitch the filter slides to, in hertz. */
        to?: number | undefined;
        /** How narrow the filter is. */
        focus?: number | undefined;
        /** Where in its time it is loudest, from 0 to 1. */
        peak?: number | undefined;
    })
    | (SceneSoundShared & {
        /** A chord that brightens and fades. */
        kind: "pad";
        /** The pitches of the chord, in hertz. */
        notes: readonly number[];
        /** How bright it starts, in hertz. */
        from: number;
        /** How bright it gets, in hertz. */
        to: number;
        /** How long it takes to reach its full strength, in seconds. */
        attack: number;
    });

/**
 * A note that glides with the number while it is dragged and swells with the speed of the hand.
 * @beta Fields may be added.
 */
export interface SceneSoundHum {
    /** The pitch at the lowest number, in hertz. */
    pitch: number;
    /** How many octaves it climbs towards the highest number. */
    octaves: number;
    /** The shape of the wave. */
    wave: OscillatorType;
    /** Everything above this pitch is softened, in hertz. */
    cutoff: number;
    /** How loud it gets, from 0 to 1. */
    gain: number;
    /** How much of it stays while the hand rests, from 0 to 1. */
    rest: number;
    /** The pitch of a second note as a multiple of the first. */
    overtone: number;
}

/**
 * The moments that make a sound: a step passing by, a mark or a limit reached, a grip under the
 * pointer, a control waking up, a part opening or closing, something that cannot be done, a card
 * dealt, something thrown, something new falling into place, and a matching set completed.
 * @beta More may be added.
 */
export type SceneSoundMoment = "step" | "mark" | "hover" | "wake" | "open" | "refuse" | "deal" | "throw" | "snap" | "set";

/**
 * A set of sounds, made of layers when they are played, so nothing is downloaded.
 * @beta Fields may be added.
 */
export interface SceneSoundSet {
    /** Evens out how loud this set is beside others, 1 for no change. */
    level: number;
    /** The note that follows a drag; none when left out. */
    hum?: SceneSoundHum | undefined;
    /** The layers of each moment; a moment left out is silent. */
    sounds: Partial<Record<SceneSoundMoment, readonly SceneSoundLayer[]>>;
}
