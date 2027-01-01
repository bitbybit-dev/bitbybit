import { afterEach, describe, expect, it, vi } from "vitest";
import { Changes, LiveResult, LiveValue, LiveVariable } from "./index";

describe("changes", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("should tell everyone who asked, and nobody who left", () => {
        // Arrange
        const changes = new Changes<[passed: number]>();
        const [stays, leaves] = [vi.fn(), vi.fn()];
        changes.subscribe(stays);
        const leave = changes.subscribe(leaves);
        changes.tell(1);

        // Act
        leave();
        changes.tell(2);

        // Assert
        expect([stays.mock.calls, leaves.mock.calls]).toEqual([[[1], [2]], [[1]]]);
    });

    it("should keep telling a function that asked twice until it left twice", () => {
        // Arrange
        const changes = new Changes();
        const told = vi.fn();
        const [leave] = [changes.subscribe(told), changes.subscribe(told)];

        // Act
        leave();
        changes.tell();

        // Assert
        expect(told).toHaveBeenCalledTimes(1);
    });

    it("should not tell somebody who left while the others were told", () => {
        // Arrange
        const changes = new Changes();
        const second = vi.fn();
        const left = { leave: (): void => undefined };
        changes.subscribe(() => { left.leave(); });
        left.leave = changes.subscribe(second);

        // Act
        changes.tell();

        // Assert
        expect(second).not.toHaveBeenCalled();
    });

    it("should tell nobody once it is cleared", () => {
        // Arrange
        const changes = new Changes();
        const told = vi.fn();
        changes.subscribe(told);

        // Act
        changes.clear();
        changes.tell();

        // Assert
        expect(told).not.toHaveBeenCalled();
    });

    it("should tell the others when one who is told fails, and report why", () => {
        // Arrange
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const changes = new Changes();
        const [error, told] = [new Error("the label is gone"), vi.fn()];
        changes.subscribe(() => { throw error; });
        changes.subscribe(told);

        // Act
        changes.tell();

        // Assert
        expect([told.mock.calls.length, reported.mock.calls]).toEqual([1, [[error]]]);
    });

    it("should not have a recipe that changes something follow what those who are told read", () => {
        // Arrange
        const [given, seen] = [new LiveVariable(1), new LiveVariable(0)];
        const height = new LiveVariable(1);
        given.subscribe(() => { expect(height.value).toBeGreaterThan(0); });
        const recipe = vi.fn(() => {
            given.value = seen.value + 5;
            return given.value;
        });
        const result = new LiveResult(recipe);
        expect(result.value).toBe(5);

        // Act
        height.value = 2;
        expect(result.value).toBe(5);

        // Assert
        expect(recipe).toHaveBeenCalledTimes(1);
    });

    it("should do nothing when it is read outside a recipe", () => {
        // Arrange
        const changes = new Changes();

        // Act
        changes.read();

        // Assert
        expect(changes.outdateReaders()).toEqual([]);
    });
});

describe("a live variable", () => {
    it("should tell of a new value, and not when it is set to what it is", () => {
        // Arrange
        const width = new LiveVariable(4);
        const told = vi.fn();
        width.subscribe(told);

        // Act
        width.value = 4;
        const unchanged = told.mock.calls.length;
        width.value = 5;

        // Assert
        expect([unchanged, told.mock.calls.length, width.value, width.ready]).toEqual([0, 1, 5, true]);
    });
});

describe("work that is not followed", () => {
    it("should give what it gives, without the recipe around it following what it read", () => {
        // Arrange
        const [followed, unfollowed] = [new LiveVariable(1), new LiveVariable(10)];
        const sum = new LiveResult(() => LiveValue.withoutFollowing(() => unfollowed.value) + followed.value);
        const seen = [sum.value];

        // Act
        unfollowed.value = 20;
        seen.push(sum.value);
        followed.value = 2;
        seen.push(sum.value);

        // Assert
        expect(seen).toEqual([11, 11, 22]);
    });
});
