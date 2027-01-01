import { InputError } from "@bitbybit-dev/base";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadedEngine } from "../__test__/physics";
import { EngineSource } from "./engine-source";
import type { EngineModule } from "./physics-types";

const NO_MODULE = new Error("The physics engine did not load: what came is no MuJoCo module.");

describe("where the physics engine comes from", () => {
    let real: EngineModule;

    beforeAll(async () => { real = await loadedEngine(); });

    it("should load the engine once for all who ask", async () => {
        // Arrange
        const load = vi.fn(async () => Promise.resolve(real));
        const source = new EngineSource(load);

        // Act
        const arrived = await Promise.all([source.arrived(), source.arrived()]);

        // Assert
        expect(arrived.every(engine => engine === real)).toBe(true);
        expect(load).toHaveBeenCalledTimes(1);
    });

    it("should take an engine that is a function with everything on it", async () => {
        // Arrange
        const { MjModel, MjData, DoubleBuffer, mj_step, mjtObj, mjtState } = real;
        const engine = Object.assign((): undefined => undefined, { MjModel, MjData, DoubleBuffer, mj_step, mjtObj, mjtState });
        const source = new EngineSource(async () => Promise.resolve(engine));

        // Act
        const arrived = await source.arrived();

        // Assert
        expect(arrived).toBe(engine);
    });

    it.each<[string, unknown]>([["nothing", undefined], ["a text", "mujoco"], ["another module", { default: 1 }], ["a function that still has to be called", (): undefined => undefined]])("should refuse %s in place of an engine", async (_case, came) => {
        // Arrange
        const source = new EngineSource(async () => Promise.resolve(came));

        // Act
        const arriving = source.arrived();

        // Assert
        await expect(arriving).rejects.toStrictEqual(NO_MODULE);
    });

    it("should load again after it failed", async () => {
        // Arrange
        const load = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(new Error("no way through")).mockResolvedValue(real);
        const source = new EngineSource(load);

        // Act
        const first = source.arrived();
        await expect(first).rejects.toThrow("The physics engine did not load: no way through");
        const second = await source.arrived();

        // Assert
        expect(second).toBe(real);
    });

    it("should say how to give a service its engine when it has none", async () => {
        // Arrange
        const source = new EngineSource();

        // Act
        const arriving = source.arrived();

        // Assert
        await expect(arriving).rejects.toStrictEqual(new InputError("Physics runs on the MuJoCo engine, and none was given: hand `new SimulationService` an `engine`, a function that loads `@mujoco/mujoco`."));
    });
});
