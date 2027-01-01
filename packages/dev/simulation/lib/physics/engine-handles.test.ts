import { Clock } from "@bitbybit-dev/base";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadedEngine, watchedEngine } from "../__test__/physics";
import { SimulationService } from "../api/simulation-service";
import type { EngineModule } from "./physics-types";

const broken = (): never => { throw new Error("out of memory"); };

describe("what is made in the engine", () => {
    let real: EngineModule;

    beforeAll(async () => { real = await loadedEngine(); });

    it.each(["mj_resetDataKeyframe", "mj_forward", "mj_stateSize", "mj_step"] as const)("should be freed when a run fails at %s", async name => {
        // Arrange
        const { engine, alive } = watchedEngine(real, { [name]: broken });
        const { cells, physics } = new SimulationService({ engine: async () => Promise.resolve(engine) });

        // Act
        const ran = physics.run({ scene: cells.part({}), seconds: 0.1 });

        // Assert
        await expect(ran).rejects.toThrow("out of memory");
        expect(alive()).toBe(0);
    });

    it.each(["mj_stateSize", "mj_getState"] as const)("should be freed when a live scene fails at %s, which says so", async name => {
        // Arrange
        const { engine, alive } = watchedEngine(real, { [name]: broken });
        const { cells, physics } = new SimulationService({ engine: async () => Promise.resolve(engine) });

        // Act
        const live = physics.live({ scene: cells.part({}), clock: new Clock() });
        await vi.waitFor(() => { expect(live.message).toBe("out of memory"); });

        // Assert
        expect([alive(), live.started]).toStrictEqual([0, false]);
        live.dispose();
    });

    it("should be told to whoever asked about what is made, once a live scene is disposed of", () => {
        // Arrange
        const left = new Set<unknown>();
        const { cells, physics } = new SimulationService({
            made: live => {
                left.add(live);
                return () => { left.delete(live); };
            },
            engine: async () => Promise.resolve(real),
        });
        const [first, second] = [1, 2].map(() => physics.live({ scene: cells.part({}), clock: new Clock() }));
        const before = [...left];

        // Act
        first!.dispose();

        // Assert
        expect([before, [...left]]).toStrictEqual([[first, second], [second]]);
        second!.dispose();
    });

    it("should be freed once when a live scene is disposed of twice", async () => {
        // Arrange
        const { engine, alive } = watchedEngine(real, {});
        const { cells, physics } = new SimulationService({ engine: async () => Promise.resolve(engine) });
        const live = physics.live({ scene: cells.part({}), clock: new Clock() });
        await vi.waitFor(() => { expect(live.started).toBe(true); });
        const before = alive();

        // Act
        live.dispose();
        live.dispose();

        // Assert
        expect([before, alive()]).toStrictEqual([3, 0]);
    });
});
