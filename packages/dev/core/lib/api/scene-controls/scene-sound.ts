import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { SceneControlStyle } from "./scene-controls-types";
import type { SceneSoundMoment, SceneSoundSet } from "./scene-sound-types";
import { SCENE_SOUND_SETS } from "./scene-sound-sets.constants";
import { SceneHum, SceneSynth } from "./scene-synth";
import { SIDE_REACH, STEP_GAP, VOLUME_TOP } from "./scene-synth.constants";

const isLive = (context: BaseAudioContext): context is AudioContext => typeof AudioContext !== "undefined" && context instanceof AudioContext;

const wasTouched = (known: boolean): boolean => (globalThis.navigator as Navigator | undefined)?.userActivation?.isActive ?? known;

const soundSetOf = (sound: SceneControlStyle["sound"]): SceneSoundSet => {
    if (typeof sound !== "string") {
        return sound;
    }
    const names = Object.keys(SCENE_SOUND_SETS);
    if (!names.includes(sound)) {
        throw new Error(`There is no set of sounds called "${sound}". The sets are ${names.join(", ")}.`);
    }
    return SCENE_SOUND_SETS[sound];
};

export class SceneSound {
    private on = false;
    private set: SceneSoundSet = SCENE_SOUND_SETS.drift;
    private volume = 1;
    private synth: SceneSynth | undefined;
    private humming: SceneHum | undefined;
    private lastStep = -1;
    private waking = false;

    constructor(private readonly context: () => BaseAudioContext | undefined) { }

    get enabled(): boolean { return this.on; }

    use(style: Pick<SceneControlStyle, "sound" | "volume">): void {
        const set = soundSetOf(style.sound);
        if (set !== this.set) {
            this.still();
        }
        this.set = set;
        this.volume = style.volume;
        this.applyVolume();
    }

    enable(on: boolean): void {
        this.on = on;
        if (on) {
            this.resume(false);
        } else {
            this.still();
        }
    }

    resume(byHand: boolean = true): void {
        const context = this.on && wasTouched(byHand) ? this.ready()?.context : undefined;
        if (context && isLive(context) && context.state !== "running" && context.state !== "closed") {
            this.waking = true;
            context.resume().catch(() => { this.waking = false; });
        }
    }

    place(share: number): void {
        this.audible()?.place(clamped(share * 2 - 1, -1, 1) * SIDE_REACH);
    }

    play(moment: SceneSoundMoment, share: number = 0): void {
        const synth = this.audible();
        if (!synth) {
            return;
        }
        const now = synth.context.currentTime;
        if (moment === "step" && now - this.lastStep < STEP_GAP) {
            return;
        }
        if (moment === "step" || moment === "mark") {
            this.lastStep = now;
        }
        for (const layer of this.set.sounds[moment] ?? []) {
            synth.play(layer, share);
        }
    }

    hum(share: number): void {
        const synth = this.audible();
        if (!synth || !this.set.hum) {
            return;
        }
        if (this.humming) {
            this.humming.follow(clamped(share, 0, 1));
        } else {
            this.humming = new SceneHum(synth, this.set.hum, clamped(share, 0, 1));
        }
    }

    still(): void {
        this.humming?.stop();
        this.humming = undefined;
    }

    dispose(): void {
        this.still();
        this.on = false;
        const context = this.synth?.context;
        if (context && isLive(context)) {
            context.close().catch(() => undefined);
        }
        this.synth = undefined;
    }

    private audible(): SceneSynth | undefined {
        const synth = this.on ? this.synth : undefined;
        if (!synth || !isLive(synth.context)) {
            return synth;
        }
        if (synth.context.state === "running") {
            this.waking = false;
            return synth;
        }
        return this.waking ? synth : undefined;
    }

    private ready(): SceneSynth | undefined {
        if (!this.synth) {
            const context = this.context();
            this.synth = context && new SceneSynth(context);
            this.applyVolume();
        }
        return this.synth;
    }

    private applyVolume(): void {
        if (this.synth) {
            this.synth.out.gain.value = this.volume * VOLUME_TOP * this.set.level;
        }
    }
}
