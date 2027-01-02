import { GlobalCDNProvider, messageOf } from "@bitbybit-dev/base";
import type { Simulation } from "@bitbybit-dev/simulation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextBase } from "./context";
import { physicsEngineFromCDN } from "./physics-engine";
import { createSharedServices } from "./shared-services";

const scriptOf = (code: string): string => `data:text/javascript,${encodeURIComponent(code)}`;

describe("the physics engine", () => {
    const published = GlobalCDNProvider.PHYSICS_ENGINE_URL;
    const library = GlobalCDNProvider.BITBYBIT_LIBRARY_URL;

    beforeEach(() => { vi.restoreAllMocks(); });

    afterEach(() => {
        vi.unstubAllGlobals();
        GlobalCDNProvider.PHYSICS_ENGINE_URL = published;
        GlobalCDNProvider.BITBYBIT_LIBRARY_URL = library;
    });

    it("should come from the address it is given, started", async () => {
        // Arrange
        GlobalCDNProvider.PHYSICS_ENGINE_URL = scriptOf("export default async () => ({ name: 'engine' });");

        // Act
        const engine = await physicsEngineFromCDN();

        // Assert
        expect(engine).toStrictEqual({ name: "engine" });
    });

    it("should come from Bitbybit's library, in a folder of its version", async () => {
        // Arrange
        GlobalCDNProvider.BITBYBIT_LIBRARY_URL = "https://library.invalid";

        // Act
        const loading = physicsEngineFromCDN();

        // Assert
        await expect(loading).rejects.toThrow(/https:\/\/library\.invalid\/physics\/mujoco-\d+\.\d+\.\d+\/mujoco\.js/);
    });

    it("should be asked for anew after it did not come, though the runtime remembers a file that failed", async () => {
        // Arrange
        GlobalCDNProvider.PHYSICS_ENGINE_URL = scriptOf("if (globalThis.isOnline !== true) { throw new Error('offline'); } export default async () => 'engine';");
        const first = await physicsEngineFromCDN().catch((thrown: unknown) => messageOf(thrown));
        vi.stubGlobal("isOnline", true);

        // Act
        const engine = await physicsEngineFromCDN();

        // Assert
        expect([first, engine]).toStrictEqual([expect.stringContaining("could not be loaded: offline"), "engine"]);
    });

    it("should refuse a file that is something else, by its address", async () => {
        // Arrange
        GlobalCDNProvider.PHYSICS_ENGINE_URL = scriptOf("export const engine = 1;");

        // Act
        const loading = physicsEngineFromCDN();

        // Assert
        await expect(loading).rejects.toThrow("is not MuJoCo's `mujoco.js`");
    });

    it("should be asked for only when physics runs, by the loader the context holds then", async () => {
        // Arrange
        const context = new ContextBase();
        const { simulation } = createSharedServices(context);
        const load = vi.fn(() => Promise.reject(new Error("no network")));
        context.loadPhysicsEngine = load;
        const arm = simulation.robots.sixAxisArm({});
        await simulation.physics.checkLoads({ scene: arm });
        const asksBefore = load.mock.calls.length;

        // Act
        const running = simulation.physics.run({ scene: arm, seconds: 1 });

        // Assert
        await expect(running).rejects.toThrow("The physics engine did not load: no network");
        expect([asksBefore, load.mock.calls.length]).toStrictEqual([0, 1]);
    });

    it("should no longer run a live scene once the frame loop is cleared, as a new run of a script does", async () => {
        // Arrange
        const context = new ContextBase();
        const { simulation, time } = createSharedServices(context);
        context.loadPhysicsEngine = async () => Promise.reject(new Error("no network"));
        const running = (): Simulation.LivePhysics => simulation.physics.live({ scene: simulation.robots.sixAxisArm({}), clock: time.clock({}) });
        const cleared = running();

        // Act
        context.clearRenderLoop();
        const later = running();
        await vi.waitFor(() => { expect(later.message).toBe("The physics engine did not load: no network"); });

        // Assert
        expect(cleared.message).toBe("The physics engine is loading.");
    });
});
