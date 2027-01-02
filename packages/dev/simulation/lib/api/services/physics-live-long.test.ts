import { Clock } from "@bitbybit-dev/base";
import { describe, expect, it, vi } from "vitest";
import { loadedEngine } from "../../__test__/physics";
import type * as PhysicsConstants from "../../physics/physics.constants";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

vi.mock("../../physics/physics.constants", async importOriginal => ({ ...await importOriginal<typeof PhysicsConstants>(), KEPT_NUMBERS: 300, ROW_NUMBERS: 0 }));

const { cells, physics } = new SimulationService({ engine: loadedEngine });

const FRAME = 16;
const SCENE: Simulation.Cell = cells.create({ objects: [cells.object({ name: "puck", mechanism: cells.part({ length: 0.2, width: 0.2, height: 0.2, mass: 2 }), loose: true })] });

const play = (live: Simulation.LivePhysics, seconds: number): void => {
    for (let played = 0; played < seconds * 1000; played += FRAME) {
        live.clock.advance(FRAME);
    }
};

describe("a live scene that ran for longer than it remembers", () => {
    it("should say that it became unstable when a push does so right at the earliest moment it can go back to", async () => {
        // Arrange
        const live = physics.live({ scene: SCENE, clock: new Clock({ playing: true }), gravity: [0, 0, 0], floor: false });
        await vi.waitFor(() => { expect(live.started).toBe(true); });
        play(live, 3.2);

        // Act
        live.push({ link: "puck: part", force: [1e15, 0, 0], time: 2.001 });
        const { values, message } = live;
        live.dispose();

        // Assert
        expect(values.every(Number.isFinite)).toBe(true);
        expect(message).toContain("became unstable");
    });
});
