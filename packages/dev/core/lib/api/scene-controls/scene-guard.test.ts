import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SceneGuard } from "./scene-guard";

describe("asking the application", () => {
    let guard: SceneGuard;

    const fails = (mistake: string) => (): string => { throw new Error(mistake); };
    const isReported = (): boolean => {
        try {
            vi.advanceTimersByTime(0);
            return false;
        } catch {
            return true;
        }
    };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout"] });
        guard = new SceneGuard();
    });

    afterEach(() => { vi.useRealTimers(); });

    it("gives the answer, or nothing while there is a mistake", () => {
        // Act
        const answers = [guard.ask(() => "here", "rail"), guard.ask(fails("gone"), "rail"), guard.ask(() => "back", "rail")];

        // Assert
        expect(answers).toEqual(["here", undefined, "back"]);
        expect(guard.isFailing("rail")).toBe(false);
        expect(isReported()).toBe(true);
    });

    it("reports a mistake once, however often it comes back, and another one as well", () => {
        // Arrange
        const ask = (call: () => string): boolean => {
            guard.ask(call, "rail");
            return isReported();
        };

        // Act
        const told = [fails("gone"), fails("gone"), fails("gone at 2"), (): string => "back", fails("gone"), (): string => "back", fails("locked")].map(ask);

        // Assert
        expect(told).toEqual([true, false, false, false, false, false, true]);
    });

    it("knows its owners apart and forgets the one that left", () => {
        // Arrange
        guard.works("rail", fails("gone"));
        const first = isReported();

        // Act
        const other = [guard.works("dial", () => undefined), guard.works("pad", fails("gone")), isReported()];
        guard.forget("rail");
        const forgotten = guard.isFailing("rail");
        guard.works("rail", fails("gone"));

        // Assert
        expect(first).toBe(true);
        expect(other).toEqual([true, false, true]);
        expect(forgotten).toBe(false);
        expect(isReported()).toBe(true);
    });
});
