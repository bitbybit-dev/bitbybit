import { Clock } from "@bitbybit-dev/base";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadedEngine, watchedEngine } from "../../__test__/physics";
import type { EngineModule } from "../../physics/physics-types";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const FRAME = 50;
const MOST_FRAMES = 200;
const END = 0.1;
const SPACE = { gravity: [1, 0, 0] as [number, number, number], floor: false };

describe("a clock with physics that is slower than real time", () => {
    const made: Simulation.LivePhysics[] = [];
    let real: EngineModule;
    let now = 0;

    beforeAll(async () => { real = await loadedEngine(); });

    beforeEach(() => {
        now = 0;
        vi.spyOn(performance, "now").mockImplementation(() => now);
    });

    afterEach(() => {
        made.splice(0).forEach(live => { live.dispose(); });
        vi.restoreAllMocks();
    });

    const liveAt = async (clock: Clock, millisecondsPerStep: number): Promise<Simulation.LivePhysics> => {
        const { engine } = watchedEngine(real, {
            mj_step: (model, data) => {
                now += millisecondsPerStep;
                real.mj_step(model, data);
            },
        });
        const { cells, physics } = new SimulationService({ engine: async () => Promise.resolve(engine) });
        const live = physics.live({ scene: cells.create({ objects: [cells.object({ name: "puck", mechanism: cells.part({}), loose: true })] }), clock, ...SPACE });
        made.push(live);
        await vi.waitFor(() => { expect(live.started).toBe(true); });
        return live;
    };

    it("should run to its end and stop there", async () => {
        // Arrange
        const clock = new Clock({ seconds: END, playing: true });
        const live = await liveAt(clock, 4);
        let frames = 0;

        // Act
        while (clock.isPlaying && frames < MOST_FRAMES) {
            clock.advance(FRAME);
            frames += 1;
        }

        // Assert
        expect([clock.time, clock.isPlaying]).toStrictEqual([END, false]);
        expect(live.values[0]!).toBeCloseTo(END ** 2 / 2, 3);
    });

    it("should stay where somebody stops it on the way", async () => {
        // Arrange
        const clock = new Clock({ seconds: END, playing: true });
        clock.subscribe(() => {
            if (clock.time > 0.03) {
                clock.pause();
            }
        });
        await liveAt(clock, 4);

        // Act
        Array.from({ length: MOST_FRAMES }).forEach(() => { clock.advance(FRAME); });

        // Assert
        expect(clock.isPlaying).toBe(false);
        expect(clock.time).toBeLessThanOrEqual(0.05);
    });

    it("should play a loop up to its end before it starts over", async () => {
        // Arrange
        const clock = new Clock({ seconds: END, loops: true, playing: true });
        await liveAt(clock, 4);
        const times = [0];

        // Act
        do {
            clock.advance(FRAME);
            times.push(clock.time);
        } while (times.at(-1)! > times.at(-2)! && times.length < MOST_FRAMES);

        // Assert
        expect(times.length).toBeLessThan(MOST_FRAMES);
        expect(times.at(-2)!).toBeGreaterThan(END - 0.02);
    });

    it("should give a heavy scene no more of a frame because a light one shares it", async () => {
        // Arrange
        const clock = new Clock({ playing: true });
        await liveAt(clock, 4);
        await liveAt(clock, 40);

        // Act
        const spent = Array.from({ length: 5 }, () => {
            const before = now;
            clock.advance(200);
            return now - before;
        });

        // Assert
        expect(Math.max(...spent)).toBeLessThan(60);
        expect(clock.time).toBeGreaterThanOrEqual(5 * 0.004);
    });

    it("should let every scene take its time when somebody moves the clock by hand", async () => {
        // Arrange
        const clock = new Clock();
        await liveAt(clock, 4);
        await liveAt(clock, 5);

        // Act
        clock.seek(END);

        // Assert
        expect(clock.time).toBe(END);
    });
});
