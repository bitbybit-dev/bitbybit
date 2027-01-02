import { describe, expect, it, vi } from "vitest";
import { SceneValues } from "./scene-values";
import type { SceneValueChange } from "./scene-values-types";

describe("a store of values", () => {
    it("tells the change function and every listener about each change", () => {
        // Arrange
        const changes: SceneValueChange[] = [];
        const listener = vi.fn();
        const values = new SceneValues({ width: { value: 160 }, finish: { value: "oak" } }, (change) => { changes.push(change); });
        const stop = values.subscribe(listener);

        // Act
        void values.preview({ width: 170 });
        values.set("finish", "ash");
        stop();
        void values.cancel({ width: 160 });

        // Assert
        expect(changes).toEqual([
            { changes: { width: 170 }, final: false, values: { width: 170, finish: "oak" } },
            { changes: { finish: "ash" }, final: true, values: { width: 170, finish: "ash" } },
            { changes: { width: 160 }, final: true, values: { width: 160, finish: "ash" } },
        ]);
        expect(listener).toHaveBeenCalledTimes(2);
        expect(values.all()).toEqual({ width: 160, finish: "ash" });
    });

    it("tells everyone else when one listener throws, and leaves the mistake to be reported", () => {
        // Arrange
        vi.useFakeTimers({ toFake: ["setTimeout"] });
        const [changed, other] = [vi.fn(), vi.fn()];
        const values = new SceneValues({ width: { value: 160 } }, changed);
        values.subscribe(() => { throw new Error("No such input"); });
        values.subscribe(other);

        // Act
        values.set("width", 170);

        // Assert
        expect([changed.mock.calls.length, other.mock.calls.length, values.get("width")]).toEqual([1, 1, 170]);
        expect(() => vi.runAllTimers()).toThrow("No such input");
        vi.useRealTimers();
    });

    it("hands the promise of the change function on, so the controls can wait for the model", async () => {
        // Arrange
        const values = new SceneValues({ width: { value: 160 } }, () => Promise.resolve());

        // Act
        const answer = values.commit({ width: 170 });

        // Assert
        expect(answer).toBeInstanceOf(Promise);
        await expect(answer).resolves.toBeUndefined();
    });

    it("changes limits without calling the change function, and leaves the first description alone", () => {
        // Arrange
        const changed = vi.fn();
        const values = new SceneValues({ width: { value: 160, max: 220 } }, changed);
        const before = values.describe("width");

        // Act
        values.limit("width", { max: 200, disabled: true });

        // Assert
        expect(values.describe("width")).toEqual({ value: 160, max: 200, disabled: true });
        expect(before).toEqual({ value: 160, max: 220 });
        expect(changed).not.toHaveBeenCalled();
    });

    it("names a value it does not have", () => {
        // Arrange
        const values = new SceneValues({ width: { value: 160 } });

        // Act & Assert
        expect(values.get("depth")).toBeUndefined();
        expect(values.describe("depth")).toBeUndefined();
        expect(() => { values.set("depth", 1); }).toThrow("no value called \"depth\". The values are width.");
    });
});
