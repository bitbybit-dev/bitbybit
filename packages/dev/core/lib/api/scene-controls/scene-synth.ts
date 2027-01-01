import { clamped, interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { ScenePitch, SceneSoundHum, SceneSoundLayer } from "./scene-sound-types";
import {
    AIR, BELL, HUM, LEAST_FALL, LIMITER, LOWEST_PITCH, OCTAVE, PAD, ROOM, SCALE_STEPS, SIDE_TIME, SILENCE, TAIL, TONE_ATTACK,
} from "./scene-synth.constants";

type LayerOf<K extends SceneSoundLayer["kind"]> = Extract<SceneSoundLayer, Record<"kind", K>>;

const noise = (): number => Math.random() * 2 - 1;

const octavesUp = (pitch: number, octaves: number): number => pitch * 2 ** octaves;

function pitchAt({ pitch, scale, rise }: ScenePitch, share: number): number {
    const step = SCALE_STEPS[Math.round(clamped(share, 0, 1) * (SCALE_STEPS.length - 1))] ?? 0;
    return (scale ? octavesUp(pitch, step / OCTAVE) : pitch) + (rise ?? 0) * clamped(share, 0, 1);
}

function roomOf(context: BaseAudioContext): AudioBuffer {
    const count = Math.floor(context.sampleRate * ROOM.seconds);
    const room = context.createBuffer(ROOM.channels, count, context.sampleRate);
    for (let channel = 0; channel < ROOM.channels; channel++) {
        const samples = room.getChannelData(channel);
        let soft = 0;
        for (let index = 0; index < count; index++) {
            const share = index / count;
            soft += (noise() - soft) * (ROOM.brightStart - ROOM.darkening * share);
            samples[index] = soft * (1 - share) ** ROOM.fade * Math.min(1, index / ROOM.rise);
        }
    }
    return room;
}

export class SceneHum {
    private readonly low: OscillatorNode;
    private readonly high: OscillatorNode;
    private readonly gain: GainNode;
    private speed = 0;
    private when: number;

    constructor(private readonly synth: SceneSynth, private readonly shape: SceneSoundHum, private share: number) {
        const { context } = synth;
        const filter = context.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = shape.cutoff;
        filter.Q.value = HUM.focus;
        this.low = context.createOscillator();
        this.high = context.createOscillator();
        this.gain = context.createGain();
        this.gain.gain.value = SILENCE;
        this.low.type = shape.wave;
        this.low.frequency.value = this.pitch(share);
        this.high.frequency.value = this.pitch(share) * shape.overtone;
        this.low.connect(filter);
        this.high.connect(filter);
        filter.connect(this.gain);
        synth.send(this.gain, HUM.room);
        this.low.start();
        this.high.start();
        this.when = context.currentTime;
    }

    follow(share: number): void {
        const now = this.synth.context.currentTime;
        const seconds = now - this.when;
        if (seconds < HUM.leastTime) {
            return;
        }
        const speed = Math.min(1, Math.abs(share - this.share) / seconds * HUM.speedShare);
        this.speed = interpolated(this.speed, speed, Math.min(1, seconds * HUM.follow));
        this.share = share;
        this.when = now;
        const { rest, gain, overtone } = this.shape;
        this.low.frequency.setTargetAtTime(this.pitch(share), now, HUM.glide);
        this.high.frequency.setTargetAtTime(this.pitch(share) * overtone, now, HUM.glide);
        this.gain.gain.setTargetAtTime(gain * interpolated(rest, 1, this.speed), now, HUM.swell);
    }

    stop(): void {
        const now = this.synth.context.currentTime;
        this.gain.gain.cancelScheduledValues(now);
        this.gain.gain.setTargetAtTime(0, now, HUM.fade);
        this.low.stop(now + HUM.stop);
        this.high.stop(now + HUM.stop);
    }

    private pitch(share: number): number {
        return octavesUp(this.shape.pitch, share * this.shape.octaves);
    }
}

export class SceneSynth {
    readonly out: GainNode;
    private readonly room: GainNode;
    private readonly side: StereoPannerNode;

    constructor(readonly context: BaseAudioContext) {
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = LIMITER.threshold;
        limiter.ratio.value = LIMITER.ratio;
        limiter.attack.value = LIMITER.attack;
        limiter.release.value = LIMITER.release;
        const echo = context.createConvolver();
        echo.buffer = roomOf(context);
        this.out = context.createGain();
        this.room = context.createGain();
        this.side = context.createStereoPanner();
        this.side.connect(this.out);
        this.room.connect(echo).connect(this.out);
        this.out.connect(limiter).connect(context.destination);
    }

    place(side: number): void {
        this.side.pan.setTargetAtTime(side, this.context.currentTime, SIDE_TIME);
    }

    send(node: AudioNode, room: number): void {
        node.connect(this.side);
        if (room > 0) {
            const share = this.context.createGain();
            share.gain.value = room;
            node.connect(share).connect(this.room);
        }
    }

    play(layer: SceneSoundLayer, share: number): void {
        const start = this.context.currentTime + (layer.delay ?? 0);
        switch (layer.kind) {
            case "tone": this.tone(layer, start, share); break;
            case "bell": this.bell(layer, start, share); break;
            case "air": this.air(layer, start, share); break;
            case "pad": this.pad(layer, start); break;
        }
    }

    private shaped({ time, gain, room }: SceneSoundLayer, start: number, attack: number): GainNode {
        const node = this.context.createGain();
        node.gain.setValueAtTime(SILENCE, start);
        node.gain.linearRampToValueAtTime(gain, start + attack);
        node.gain.exponentialRampToValueAtTime(SILENCE, start + Math.max(time, attack + LEAST_FALL));
        this.send(node, room ?? 0);
        return node;
    }

    private filtered(type: BiquadFilterType, pitch: number, focus: number, start: number): BiquadFilterNode {
        const filter = this.context.createBiquadFilter();
        filter.type = type;
        filter.Q.value = focus;
        filter.frequency.setValueAtTime(pitch, start);
        return filter;
    }

    private tone(layer: LayerOf<"tone">, start: number, share: number): void {
        const pitch = pitchAt(layer, share);
        const wave = this.context.createOscillator();
        wave.type = layer.wave ?? "sine";
        wave.frequency.setValueAtTime(pitch, start);
        wave.frequency.exponentialRampToValueAtTime(Math.max(LOWEST_PITCH, layer.to ?? pitch), start + layer.time);
        const out = this.shaped(layer, start, layer.attack ?? TONE_ATTACK);
        if (layer.cutoff === undefined) {
            wave.connect(out);
        } else {
            wave.connect(this.filtered("lowpass", layer.cutoff, 1, start)).connect(out);
        }
        wave.start(start);
        wave.stop(start + layer.time + TAIL);
    }

    private bell(layer: LayerOf<"bell">, start: number, share: number): void {
        const pitch = pitchAt(layer, share);
        const wave = this.context.createOscillator();
        const second = this.context.createOscillator();
        const depth = this.context.createGain();
        wave.frequency.value = pitch;
        second.frequency.value = pitch * layer.ratio;
        depth.gain.setValueAtTime(pitch * layer.depth, start);
        depth.gain.exponentialRampToValueAtTime(Math.max(BELL.leastDepth, pitch * layer.depth * BELL.left), start + layer.time * BELL.share);
        second.connect(depth).connect(wave.frequency);
        wave.connect(this.shaped(layer, start, layer.attack ?? BELL.attack));
        for (const each of [wave, second]) {
            each.start(start);
            each.stop(start + layer.time + TAIL);
        }
    }

    private air(layer: LayerOf<"air">, start: number, share: number): void {
        const pitch = pitchAt(layer, share);
        const { sampleRate } = this.context;
        const buffer = this.context.createBuffer(1, Math.ceil(sampleRate * layer.time), sampleRate);
        buffer.getChannelData(0).forEach((_, index, samples) => { samples[index] = noise(); });
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        const filter = this.filtered("bandpass", pitch, layer.focus ?? AIR.focus, start);
        filter.frequency.exponentialRampToValueAtTime(layer.to ?? pitch, start + layer.time);
        source.connect(filter).connect(this.shaped(layer, start, Math.max(AIR.leastAttack, layer.time * (layer.peak ?? AIR.peak))));
        source.start(start);
    }

    private pad(layer: LayerOf<"pad">, start: number): void {
        const filter = this.filtered("lowpass", layer.from, PAD.focus, start);
        filter.frequency.exponentialRampToValueAtTime(layer.to, start + layer.attack * PAD.opening);
        filter.frequency.exponentialRampToValueAtTime(layer.from, start + layer.time);
        filter.connect(this.shaped(layer, start, layer.attack));
        for (const note of layer.notes) {
            for (const cents of PAD.detune) {
                const wave = this.context.createOscillator();
                wave.type = "sawtooth";
                wave.frequency.value = note;
                wave.detune.value = cents;
                wave.connect(filter);
                wave.start(start);
                wave.stop(start + layer.time + TAIL);
            }
        }
    }
}
