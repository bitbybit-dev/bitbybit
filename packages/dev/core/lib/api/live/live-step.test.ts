import { Clock, LiveVariable } from "@bitbybit-dev/base";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameFunction } from "../render-loop-types";
import { LiveItems } from "./live-items";
import { LiveScene } from "./live-scene";
import { liveStep } from "./live-step";

interface Mesh { readonly width: number; readonly dispose: () => void }

describe("a step that is done again", () => {
    let loop: FrameFunction[];
    let scene: LiveScene;

    const frame = async (): Promise<void> => {
        [...loop].forEach(update => { update(20); });
        await Promise.resolve();
    };

    beforeEach(() => {
        loop = [];
        scene = new LiveScene(() => loop);
    });

    it("should be done once, with nothing to free results, while nothing it was given changes", () => {
        // Arrange
        const work = vi.fn(({ width = [] }: Record<string, unknown[]>, free: unknown) => [width.length, free]);

        // Act
        const made = liveStep({ width: [1, 2], height: [] }, { scene }, work);

        // Assert
        expect([made, scene.isAtWork]).toEqual([[2, undefined], false]);
    });

    it("should be done again after a change, also when nobody looks at its results", async () => {
        // Arrange
        const width = new LiveVariable(1);
        const seen: unknown[] = [];
        const made = liveStep({ width: [width, 5] }, { scene }, ({ width: widths }) => {
            seen.push(widths);
            return widths;
        });

        // Act
        width.value = 2;
        await frame();

        // Assert
        expect([made instanceof LiveItems, seen]).toEqual([true, [[1, 5], [2, 5]]]);
    });

    it("should give nothing while a list that changes has nothing in it, whatever else is empty", async () => {
        // Arrange
        const names = new LiveVariable<unknown[]>(["one"]);
        const work = vi.fn(({ name = [] }: Record<string, unknown[]>) => name);
        const made = liveStep({ name: [new LiveItems(() => names.value)], unset: [] }, { scene }, work) as LiveItems;
        const seen = [made.value];

        // Act
        names.value = [];
        await frame();
        seen.push(made.value);

        // Assert
        expect([seen, work.mock.calls.length]).toEqual([[["one"], []], 1]);
    });

    it("should hand on whole what its method follows by itself, and do nothing again for it", async () => {
        // Arrange
        const width = new LiveVariable(1);
        const work = vi.fn((lists: Record<string, unknown[]>) => lists["entity"]);

        // Act
        const made = liveStep({ entity: [width] }, { scene, follows: ["entity"] }, work);
        width.value = 2;
        await frame();

        // Assert
        expect([made, work.mock.calls.length]).toEqual([[width], 1]);
    });

    it("should free what newer results replace: clocks always, objects of the scene where they are its own", async () => {
        // Arrange
        const width = new LiveVariable(1);
        const disposed: string[] = [];
        const step = (disposes: boolean | undefined, name: string): unknown => liveStep({ width: [width] }, { scene, disposes }, ({ width: widths }) => {
            const now = widths?.[0] as number;
            const clock = new Clock();
            scene.play(clock);
            const mesh: Mesh = { width: now, dispose: () => { disposed.push(`${name} ${String(now)}`); } };
            return [clock, mesh];
        });
        const made = [step(true, "own"), step(undefined, "shared")] as LiveItems[];

        // Act
        width.value = 2;
        await frame();

        // Assert
        expect([disposed, made.map(({ value }) => value.length)]).toEqual([["own 1"], [2, 2]]);
        made.forEach(items => { items.end(); });
        await frame();
        expect(disposed).toEqual(["own 1", "own 2"]);
    });
});
