import * as THREEJS from "three";
import { describe, expect, it, vi } from "vitest";
import type { RenderHook } from "./scene-controls-types";
import { hookIntoRender } from "./scene-render-hooks";

describe("hooks into the drawing of a scene", () => {
    const drawn = (scene: THREEJS.Scene): void => { scene.onBeforeRender(null as never, scene, null as never, null as never, null as never, null as never); };
    const ownHook = (scene: THREEJS.Scene): unknown => Object.getOwnPropertyDescriptor(scene, "onBeforeRender")?.value;

    it("are called after the one that was there, in the order they came", () => {
        // Arrange
        const scene = new THREEJS.Scene();
        const calls: string[] = [];
        scene.onBeforeRender = () => { calls.push("theirs"); };

        // Act
        hookIntoRender(scene, "onBeforeRender", () => { calls.push("first"); });
        hookIntoRender(scene, "onBeforeRender", () => { calls.push("second"); });
        drawn(scene);

        // Assert
        expect(calls).toEqual(["theirs", "first", "second"]);
    });

    it("leave no trace however they end", () => {
        // Arrange
        const theirs = vi.fn();
        const orders = [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0]];

        for (const order of orders) {
            for (const before of [undefined, theirs]) {
                const scene = new THREEJS.Scene();
                if (before) {
                    scene.onBeforeRender = before;
                }
                const ends = [0, 1, 2].map(() => hookIntoRender(scene, "onBeforeRender", vi.fn()));

                // Act
                order.forEach((index) => { ends[index]!(); });

                // Assert
                expect(ownHook(scene)).toBe(before);
            }
        }
    });

    it("do not pile up when a new one always comes before the old one ends", () => {
        // Arrange
        const scene = new THREEJS.Scene();
        const depth = vi.fn();
        scene.onBeforeRender = () => { depth(new Error().stack!.split("\n").length); };
        Error.stackTraceLimit = 500;
        let end = hookIntoRender(scene, "onBeforeRender", vi.fn());
        drawn(scene);

        // Act
        for (let index = 0; index < 50; index++) {
            const next = hookIntoRender(scene, "onBeforeRender", vi.fn());
            end();
            end = next;
        }
        drawn(scene);

        // Assert
        expect(depth.mock.calls[1]).toEqual(depth.mock.calls[0]);
    });

    it("stay out of the way of a hook put on top of them, and end twice without harm", () => {
        // Arrange
        const scene = new THREEJS.Scene();
        const [ours, others] = [vi.fn(), vi.fn()];
        const end = hookIntoRender(scene, "onBeforeRender", ours);
        const below = ownHook(scene) as RenderHook;
        const later: RenderHook = (...given) => {
            below(...given);
            others();
        };
        scene.onBeforeRender = later;

        // Act
        end();
        end();
        drawn(scene);

        // Assert
        expect([ours.mock.calls.length, others.mock.calls.length, ownHook(scene) === later]).toEqual([0, 1, true]);
    });
});
