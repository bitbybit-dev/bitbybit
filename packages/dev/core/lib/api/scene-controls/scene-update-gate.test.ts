import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SceneControlUpdate } from "./scene-controls-types";
import { SceneUpdateGate } from "./scene-update-gate";
import { SceneValues } from "./scene-values";
import type { SceneValueChanges, SceneValuesPort } from "./scene-values-types";

interface Sent {
    how: string;
    value: unknown;
    done: () => void;
    fail: (reason: Error) => void;
}

describe("when the model follows", () => {
    let sent: Sent[];
    let answers: boolean;
    let kept: number;
    let port: SceneValuesPort;

    const send = (how: string) => ({ width: value }: SceneValueChanges): Promise<void> | undefined => {
        if (!answers) {
            sent.push({ how, value, done: () => undefined, fail: () => undefined });
            return undefined;
        }
        return new Promise((resolve, reject) => { sent.push({ how, value, done: resolve, fail: reject }); });
    };
    const calls = (): string[] => sent.map(({ how, value }) => `${how} ${String(value)}`);
    const settle = async (index: number): Promise<void> => {
        sent[index]!.done();
        await vi.advanceTimersByTimeAsync(0);
    };
    const gateOf = (mode: SceneControlUpdate): SceneUpdateGate => new SceneUpdateGate(port, mode, () => undefined);

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
        sent = [];
        answers = true;
        kept = 0;
        port = { describe: () => ({ value: kept }), preview: send("preview"), commit: send("commit"), cancel: send("cancel"), subscribe: () => () => undefined };
    });

    afterEach(() => { vi.useRealTimers(); });

    it("live never sends a value before the model has shown the one before, and skips the ones in between", async () => {
        // Arrange
        const gate = gateOf("live");

        // Act
        gate.move({ width: 1 });
        gate.move({ width: 2 });
        gate.move({ width: 3 });
        const first = calls();
        await settle(0);

        // Assert
        expect(first).toEqual(["preview 1"]);
        expect(calls()).toEqual(["preview 1", "preview 3"]);
    });

    it("live lets the final value wait for a preview still being shown, and drops the values before it", async () => {
        // Arrange
        const gate = gateOf("live");

        // Act
        gate.move({ width: 1 });
        gate.move({ width: 2 });
        gate.commit({ width: 3 });
        const before = calls();
        await settle(0);

        // Assert
        expect(before).toEqual(["preview 1"]);
        expect(calls()).toEqual(["preview 1", "commit 3"]);
    });

    it("on pause sends the value once the hand has rested", () => {
        // Arrange
        const gate = gateOf("pause");

        // Act
        gate.move({ width: 1 });
        vi.advanceTimersByTime(100);
        gate.move({ width: 2 });
        vi.advanceTimersByTime(100);
        const moving = calls();
        vi.advanceTimersByTime(100);

        // Assert
        expect(moving).toEqual([]);
        expect(calls()).toEqual(["preview 2"]);
        expect(gate.waits).toBe(true);
    });

    it("on release sends the final value alone", () => {
        // Arrange
        const gate = gateOf("release");

        // Act
        gate.move({ width: 1 });
        gate.move({ width: 2 });
        vi.advanceTimersByTime(5000);
        gate.commit({ width: 2 });

        // Assert
        expect(calls()).toEqual(["commit 2"]);
    });

    it.each([[40, "live"], [400, "pause"], [2000, "release"]])("on auto turns a rebuild of %d ms into %s", async (time, mode) => {
        // Arrange
        const gate = gateOf("auto");

        // Act
        gate.move({ width: 1 });
        vi.advanceTimersByTime(time);
        await settle(0);

        // Assert
        expect(gate.mode).toBe(mode);
    });

    it("takes back only what was sent", async () => {
        // Arrange
        const untouched = gateOf("release");
        const previewed = gateOf("live");

        // Act
        untouched.move({ width: 1 });
        untouched.cancel({ width: 0 });
        const nothing = calls();
        previewed.move({ width: 1 });
        previewed.cancel({ width: 0 });
        await settle(0);

        // Assert
        expect(nothing).toEqual([]);
        expect(calls()).toEqual(["preview 1", "cancel 0"]);
    });

    it("keeps showing the final value until the application has it, and gives up after a moment", () => {
        // Arrange
        answers = false;
        const gate = gateOf("release");

        // Act
        gate.commit({ width: 5 });
        const right = gate.held("width");
        vi.advanceTimersByTime(300);
        const later = gate.held("width");
        gate.commit({ width: 6 });
        kept = 6;
        gate.portChanged();

        // Assert
        expect([right, later, gate.held("width")]).toEqual([5, undefined, undefined]);
    });

    it("goes on after a rebuild that failed, and leaves the failure to be reported", async () => {
        // Arrange
        const reported: unknown[] = [];
        const listener = (reason: unknown): void => { reported.push(reason); };
        process.on("unhandledRejection", listener);
        const gate = gateOf("live");
        const failure = new Error("The kernel gave up");

        // Act
        gate.move({ width: 1 });
        gate.move({ width: 2 });
        sent[0]!.fail(failure);
        await vi.advanceTimersByTimeAsync(0);
        await new Promise((resolve) => { setImmediate(resolve); });
        process.off("unhandledRejection", listener);

        // Assert
        expect(calls()).toEqual(["preview 1", "preview 2"]);
        expect(reported).toEqual([failure]);
    });

    it("on auto shows the last value once a slow rebuild has made it wait for a pause", async () => {
        // Arrange
        const gate = gateOf("auto");

        // Act
        gate.move({ width: 1 });
        vi.advanceTimersByTime(200);
        gate.move({ width: 2 });
        vi.advanceTimersByTime(300);
        await settle(0);
        const slow = calls();
        vi.advanceTimersByTime(200);

        // Assert
        expect(gate.mode).toBe("pause");
        expect(slow).toEqual(["preview 1"]);
        expect(calls()).toEqual(["preview 1", "preview 2"]);
    });

    it("on pause goes on following a hand that rested or moved while the model was rebuilt", async () => {
        // Arrange
        const gate = gateOf("pause");

        // Act
        gate.move({ width: 1 });
        vi.advanceTimersByTime(200);
        gate.move({ width: 2 });
        vi.advanceTimersByTime(300);
        await settle(0);
        const rested = calls();
        gate.move({ width: 3 });
        vi.advanceTimersByTime(100);
        await settle(1);
        const moving = calls();
        vi.advanceTimersByTime(200);

        // Assert
        expect(rested).toEqual(["preview 1", "preview 2"]);
        expect(moving).toEqual(["preview 1", "preview 2"]);
        expect(calls()).toEqual(["preview 1", "preview 2", "preview 3"]);
    });

    it("keeps a final value that waits for the model when a newer change is given up", async () => {
        // Arrange
        const gate = gateOf("live");

        // Act
        gate.move({ width: 1 });
        gate.commit({ width: 5 });
        gate.move({ width: 6 });
        gate.cancel({ width: 5 });
        const held = gate.held("width");
        await settle(0);

        // Assert
        expect(held).toBe(5);
        expect(calls()).toEqual(["preview 1", "commit 5"]);
    });

    it("loses no final value when another one follows it while the model is rebuilt", async () => {
        // Arrange
        const gate = gateOf("live");
        const commit = vi.spyOn(port, "commit");
        const held = (): unknown[] => [gate.held("width"), gate.held("depth"), gate.held("height")];

        // Act
        gate.move({ width: 1 });
        gate.commit({ width: 5 });
        gate.commit({ depth: 7 });
        const waiting = held();
        await settle(0);
        gate.commit({ height: 9 });
        const running = held();
        gate.move({ height: 10 });
        gate.cancel({ height: 9 });
        const givenUp = held();
        await settle(1);

        // Assert
        expect(waiting).toEqual([5, 7, undefined]);
        expect(running).toEqual([5, 7, 9]);
        expect(givenUp).toEqual([5, 7, 9]);
        expect(commit.mock.calls).toEqual([[{ width: 5, depth: 7 }], [{ height: 9 }]]);
    });

    it("goes on showing a final value on its way when a newer change is given up", async () => {
        // Arrange
        const gate = gateOf("live");

        // Act
        gate.commit({ width: 5 });
        gate.move({ width: 6 });
        gate.cancel({ width: 5 });
        const held = gate.held("width");
        kept = 5;
        await settle(0);
        const shown = gate.held("width");
        const paused = gateOf("release");
        paused.commit({ width: 5 });
        await settle(1);
        paused.move({ width: 6 });
        paused.cancel({ width: 5 });

        // Assert
        expect([held, shown, paused.held("width")]).toEqual([5, undefined, undefined]);
        expect(calls()).toEqual(["commit 5", "commit 5"]);
    });

    it("goes on after an application that throws, and leaves its mistake to be reported", () => {
        // Arrange
        answers = false;
        const gate = gateOf("live");
        vi.spyOn(port, "commit").mockImplementationOnce(() => { throw new Error("No such size"); });

        // Act
        const commit = (): void => { gate.commit({ width: 5 }); };

        // Assert
        expect(commit).not.toThrow();
        expect(() => { vi.advanceTimersByTime(0); }).toThrow("No such size");
        vi.advanceTimersByTime(300);
        expect(gate.held("width")).toBeUndefined();
        gate.move({ width: 6 });
        expect(calls()).toEqual(["preview 6"]);
    });

    it.each<[string, unknown]>([["true", true], ["a number", 7], ["an object", { width: 1 }], ["null", null]])("goes on with an application that answers %s where no answer was asked for", (_, answer) => {
        // Arrange
        const gate = gateOf("live");
        const made: unknown[] = [];
        vi.spyOn(port, "preview").mockImplementation((changes) => {
            made.push(changes["width"]);
            return answer as undefined;
        });

        // Act
        gate.move({ width: 1 });
        gate.move({ width: 2 });

        // Assert
        expect(made).toEqual([1, 2]);
        expect(gate.waits).toBe(false);
    });

    it("waits for anything that can be waited for, and not only for a promise of its own", async () => {
        // Arrange
        const gate = gateOf("live");
        const done: (() => void)[] = [];
        const made: unknown[] = [];
        vi.spyOn(port, "preview").mockImplementation((changes) => {
            made.push(changes["width"]);
            return Object.assign(Object.create(null) as Promise<void>, { then: (shown: () => void) => { done.push(shown); } });
        });

        // Act
        gate.move({ width: 1 });
        gate.move({ width: 2 });
        await vi.advanceTimersByTimeAsync(0);
        const before = [...made];
        done[0]!();
        await vi.advanceTimersByTimeAsync(0);

        // Assert
        expect(before).toEqual([1]);
        expect(made).toEqual([1, 2]);
    });

    it.each(["commit", "cancel"] as const)("sends a %s after five seconds although the preview before it never ends", async (final) => {
        // Arrange
        const gate = gateOf("live");

        // Act
        gate.move({ width: 1 });
        vi.advanceTimersByTime(2000);
        gate[final]({ width: 2 });
        vi.advanceTimersByTime(2900);
        const waiting = calls();
        vi.advanceTimersByTime(200);
        const sentAnyway = calls();
        await settle(0);
        gate.move({ width: 3 });
        const overtaken = calls();
        await settle(1);

        // Assert
        expect(waiting).toEqual(["preview 1"]);
        expect(sentAnyway).toEqual(["preview 1", `${final} 2`]);
        expect(overtaken).toEqual(sentAnyway);
        expect(calls()).toEqual([...sentAnyway, "preview 3"]);
    });

    it.each(["commit", "cancel"] as const)("still sends a %s that was waiting when it is disposed, and nothing else", async (final) => {
        // Arrange
        const changed = vi.fn();
        const gate = new SceneUpdateGate(port, "live", changed);

        // Act
        gate.move({ width: 1 });
        gate.move({ width: 2 });
        gate[final]({ width: 3 });
        gate.dispose();
        await settle(0);
        await settle(1);

        // Assert
        expect(calls()).toEqual(["preview 1", `${final} 3`]);
        expect(changed).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    describe("and the page changes a value while the model is rebuilt", () => {
        let done: (() => void)[];
        let made: [changes: SceneValueChanges, final: boolean][];
        let values: SceneValues;
        let gate: SceneUpdateGate;

        const rebuilt = async (): Promise<void> => {
            done.shift()?.();
            await vi.advanceTimersByTimeAsync(0);
        };

        beforeEach(() => {
            done = [];
            made = [];
            values = new SceneValues({ width: { value: 1 }, depth: { value: 1 }, height: { value: 1 } }, ({ changes, final }) => {
                made.push([changes, final]);
                return new Promise((resolve) => { done.push(resolve); });
            });
            gate = new SceneUpdateGate(values, "live", () => undefined);
            values.subscribe(() => { gate.portChanged(); });
        });

        it("lets the change of the page win over a final value that still waits", async () => {
            // Arrange
            gate.move({ width: 1.2, depth: 1.2 });
            gate.commit({ width: 1.5, depth: 1.5 });
            const waiting = gate.held("width");

            // Act
            values.set("width", 0.5);
            const shown = [gate.held("width") ?? values.get("width"), gate.held("depth")];
            await rebuilt();
            await rebuilt();
            await rebuilt();

            // Assert
            expect(waiting).toBe(1.5);
            expect(shown).toEqual([0.5, 1.5]);
            expect(values.all()).toEqual({ width: 0.5, depth: 1.5, height: 1 });
            expect(made).toEqual([[{ width: 1.2, depth: 1.2 }, false], [{ width: 0.5 }, true], [{ depth: 1.5 }, true]]);
        });

        it("sends nothing when the page has changed all that waited", async () => {
            // Arrange
            gate.move({ width: 1.2 });
            gate.commit({ width: 1.5 });

            // Act
            values.set("width", 0.5);
            await rebuilt();
            await rebuilt();

            // Assert
            expect(values.get("width")).toBe(0.5);
            expect(made).toEqual([[{ width: 1.2 }, false], [{ width: 0.5 }, true]]);
        });

        it("shows the value of the page at once, also when the final value is on its way", () => {
            // Arrange
            gate.commit({ width: 1.5 });

            // Act
            values.set("width", 0.5);

            // Assert
            expect(gate.held("width") ?? values.get("width")).toBe(0.5);
        });

        it("keeps a final value that is newer than the change of the page", async () => {
            // Arrange
            gate.move({ width: 1.2 });
            values.set("width", 0.5);

            // Act
            gate.commit({ width: 1.5 });
            values.set("height", 2);
            const waiting = gate.held("width");
            await rebuilt();

            // Assert
            expect(waiting).toBe(1.5);
            expect(values.all()).toEqual({ width: 1.5, depth: 1, height: 2 });
        });

        it("keeps the final value of an application that takes each value later, or as another number", async () => {
            // Arrange
            let taken = 1;
            const late: SceneValuesPort = { ...port, describe: () => ({ value: taken }) };
            const slow = new SceneUpdateGate(late, "live", () => undefined);
            slow.move({ width: 1.23 });
            slow.commit({ width: 1.68 });

            // Act
            taken = 1.2;
            slow.portChanged();
            await settle(0);

            // Assert
            expect(calls()).toEqual(["preview 1.23", "commit 1.68"]);
        });
    });

    it("sends no value the hand was still moving when it is disposed", async () => {
        // Arrange
        const live = gateOf("live");
        const paused = gateOf("pause");

        // Act
        live.move({ width: 1 });
        live.move({ width: 2 });
        live.dispose();
        paused.move({ width: 3 });
        paused.dispose();
        await settle(0);
        vi.advanceTimersByTime(1000);

        // Assert
        expect(calls()).toEqual(["preview 1"]);
    });
});
