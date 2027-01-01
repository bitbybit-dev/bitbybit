import type { Base } from "@bitbybit-dev/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import type { SceneRepeatOptions } from "./scene-kinds-types";

const sofa: SceneRepeatOptions = { kind: "repeat", value: "seats", update: "live", place: { from: [-1.5, 0, 0], direction: [1, 0, 0], size: 0.6 } };

describe("a row of modules", () => {
    let bench: Bench;

    const at = (count: number): [number, number] => bench.host.screen([-1.5 + count * 0.6, 0, 0]);
    const start = (options: Partial<SceneRepeatOptions> = {}): void => {
        bench = new Bench({ seats: { value: 2, min: 1, max: 5 } });
        bench.controls.add({ ...sofa, ...options });
        bench.hand.move(at(2));
        bench.host.run(0.3);
    };
    const pull = (from: number, to: number): void => {
        bench.hand.down(at(from));
        bench.sweep(at(from), at(to));
        bench.host.run(0.3);
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("grows and shrinks by whole modules, within its limits", () => {
        // Arrange
        start();

        // Act
        pull(2, 3.9);
        bench.hand.up(at(3.9));
        bench.host.run(0.3);
        pull(4, 0.2);
        bench.hand.up(at(0.2));

        // Assert
        expect(bench.finals).toEqual([{ seats: 4 }, { seats: 1 }]);
        expect(bench.made.every(([{ seats }]) => Number.isInteger(seats))).toBe(true);
    });

    it("outlines its modules up to the longest row while it is pulled, and none at rest", () => {
        // Arrange
        const module = vi.fn((index: number): Base.Point3[][] => [[[index, 0, 0], [index + 1, 0, 0]]]);
        start({ module });
        const atRest = module.mock.calls.length;

        // Act
        pull(2, 4);
        const drawn = new Set(module.mock.calls.map(([index]) => index));
        module.mockClear();
        bench.hand.up(at(4));
        bench.host.run(2);
        module.mockClear();
        bench.host.run(0.2);

        // Assert
        expect(atRest).toBe(0);
        expect([...drawn].sort()).toEqual([0, 1, 2, 3, 4]);
        expect(module).not.toHaveBeenCalled();
    });
});
