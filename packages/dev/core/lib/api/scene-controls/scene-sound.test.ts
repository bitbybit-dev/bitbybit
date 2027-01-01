import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SceneSound } from "./scene-sound";
import type { SceneSoundMoment, SceneSoundName } from "./scene-sound-types";
import { SCENE_SOUND_SETS } from "./scene-sound-sets.constants";

const MOMENTS: SceneSoundMoment[] = ["step", "mark", "hover", "wake", "open", "refuse", "deal", "throw", "snap", "set"];

const newParam = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });

class FakeAudio {
    currentTime = 0;
    sampleRate = 100;
    state = "suspended";
    destination = {};
    started = 0;
    stopped = 0;
    gains: ReturnType<typeof newParam>[] = [];
    readonly resume = vi.fn(() => {
        this.state = "running";
        return Promise.resolve();
    });
    readonly close = vi.fn(() => Promise.resolve());

    private node(more: object = {}): object {
        const node = { connect: (next: object) => next, start: () => { this.started++; }, stop: () => { this.stopped++; }, ...more };
        return node;
    }
    createGain(): object {
        const gain = newParam();
        this.gains.push(gain);
        return this.node({ gain });
    }
    createOscillator(): object { return this.node({ type: "", frequency: newParam(), detune: newParam() }); }
    createBiquadFilter(): object { return this.node({ type: "", frequency: newParam(), Q: newParam() }); }
    createBufferSource(): object { return this.node({ buffer: null }); }
    createConvolver(): object { return this.node({ buffer: null }); }
    createStereoPanner(): object { return this.node({ pan: newParam() }); }
    createDynamicsCompressor(): object { return this.node({ threshold: newParam(), ratio: newParam(), attack: newParam(), release: newParam() }); }
    createBuffer(_channels: number, length: number): object {
        const samples = new Float32Array(length);
        return { getChannelData: () => samples };
    }
}

describe("the sounds", () => {
    let audio: FakeAudio;
    let sound: SceneSound;

    beforeEach(() => {
        vi.stubGlobal("AudioContext", FakeAudio);
        audio = new FakeAudio();
        sound = new SceneSound(() => audio as never);
        audio.state = "running";
    });

    afterEach(() => { vi.unstubAllGlobals(); });

    it("are silent, and load nothing, until they are switched on", () => {
        // Arrange
        const context = vi.fn();
        const quiet = new SceneSound(context);

        // Act
        quiet.play("open");
        quiet.hum(0.5);
        quiet.place(0.5);
        quiet.resume();

        // Assert
        expect(context).not.toHaveBeenCalled();
    });

    it.each(Object.keys(SCENE_SOUND_SETS) as SceneSoundName[])("have every moment in the set %s", (name) => {
        // Arrange
        sound.use({ sound: name, volume: 1 });
        sound.enable(true);
        sound.resume();

        for (const moment of MOMENTS) {
            // Act
            audio.currentTime += 1;
            const before = audio.started;
            sound.play(moment, 0.5);

            // Assert
            expect(audio.started, moment).toBeGreaterThan(before);
        }
    });

    it("leave out steps that follow too quickly, and never a mark", () => {
        // Arrange
        sound.use({ sound: "chirp", volume: 1 });
        sound.enable(true);
        sound.resume();

        // Act
        audio.currentTime = 1;
        sound.play("step");
        audio.currentTime = 1.01;
        sound.play("step");
        const steps = audio.started;
        sound.play("mark");
        audio.currentTime = 1.05;
        sound.play("step");

        // Assert
        expect([steps, audio.started]).toEqual([1, 3]);
    });

    it("hum with the hand and stop when it lets go, or when the set changes", () => {
        // Arrange
        sound.enable(true);
        sound.resume();

        // Act
        sound.hum(0.2);
        audio.currentTime = 0.1;
        sound.hum(0.4);
        const humming = audio.started;
        sound.still();
        const stopped = audio.stopped;
        sound.hum(0.2);
        sound.use({ sound: "felt", volume: 1 });
        sound.hum(0.3);

        // Assert
        expect([humming, stopped]).toEqual([2, 2]);
        expect([audio.started, audio.stopped]).toEqual([4, 4]);
    });

    it("can be a set of one's own, at a volume of one's own", () => {
        // Arrange
        sound.use({ sound: { level: 0.5, sounds: { open: [{ kind: "tone", pitch: 440, time: 0.1, gain: 0.1 }] } }, volume: 0.5 });
        sound.enable(true);
        sound.resume();

        // Act
        sound.play("open");
        sound.play("hover");
        sound.hum(0.5);

        // Assert
        expect(audio.started).toBe(1);
        expect(audio.gains[0]!.value).toBeCloseTo(0.35);
    });

    it("wake up the audio of the browser and give it back at the end", () => {
        // Arrange
        audio.state = "suspended";

        // Act
        sound.enable(true);
        sound.resume();
        sound.dispose();

        // Assert
        expect(audio.resume).toHaveBeenCalledTimes(1);
        expect(audio.close).toHaveBeenCalledTimes(1);
        expect(sound.enabled).toBe(false);
    });

    describe("before and after the visitor touches the page", () => {
        const touch = { isActive: false };

        beforeEach(() => {
            touch.isActive = false;
            audio.state = "suspended";
            Object.defineProperty(navigator, "userActivation", { value: touch, configurable: true });
        });

        afterEach(() => { Reflect.deleteProperty(navigator, "userActivation"); });

        it("make no audio and keep nothing for later", () => {
            // Arrange
            const context = vi.fn(() => audio as never);
            const waiting = new SceneSound(context);

            // Act
            waiting.enable(true);
            waiting.resume();
            waiting.play("hover");
            waiting.hum(0.5);

            // Assert
            expect(context).not.toHaveBeenCalled();
        });

        it("play from the first touch on, also while the browser still wakes its audio up", () => {
            // Arrange
            audio.resume.mockImplementation(() => new Promise(() => undefined));
            sound.enable(true);

            // Act
            touch.isActive = true;
            sound.resume();
            sound.play("open");

            // Assert
            expect(audio.state).toBe("suspended");
            expect(audio.started).toBeGreaterThan(0);
        });

        it("rest while something else, such as a call, has taken the audio, until the next touch", () => {
            // Arrange
            touch.isActive = true;
            sound.enable(true);
            sound.play("open");
            const before = audio.started;

            // Act
            audio.state = "interrupted";
            sound.play("open");
            const during = audio.started;
            sound.resume();
            sound.play("open");

            // Assert
            expect(during).toBe(before);
            expect(audio.started).toBeGreaterThan(before);
        });

        it("stay silent when the browser refuses to wake its audio up", async () => {
            // Arrange
            audio.resume.mockImplementation(() => Promise.reject(new Error("Not allowed")));
            touch.isActive = true;
            sound.enable(true);

            // Act
            await Promise.resolve();
            await Promise.resolve();
            sound.play("open");

            // Assert
            expect(audio.started).toBe(0);
        });
    });
});
