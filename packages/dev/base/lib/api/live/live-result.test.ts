import { describe, expect, it, vi } from "vitest";
import { Changes, Clock, EndedError, LiveResult, LiveVariable, NotReadyError } from "./index";
import type { ReadLive } from "./index";

const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

const answeredLater = <T>(): { promise: Promise<T>; answer: (value: T) => void; fail: (error: Error) => void } => {
    let [answer, fail]: [(value: T) => void, (error: Error) => void] = [() => undefined, () => undefined];
    const promise = new Promise<T>((resolve, reject) => { [answer, fail] = [resolve, reject]; });
    return { promise, answer, fail };
};

describe("a live value worked out from others", () => {
    it("should follow what its recipe reads", () => {
        // Arrange
        const width = new LiveVariable(2);
        const height = new LiveVariable(3);
        const area = new LiveResult(() => width.value * height.value);
        const before = area.value;

        // Act
        width.value = 10;

        // Assert
        expect([before, area.value]).toEqual([6, 30]);
    });

    it("should run its recipe only when it is read and something it read has changed", () => {
        // Arrange
        const width = new LiveVariable(1);
        const other = new LiveVariable(1);
        const recipe = vi.fn(() => width.value);
        const made = new LiveResult(recipe);
        const beforeReading = recipe.mock.calls.length;

        // Act
        [made.value, made.value].forEach(value => { expect(value).toBe(1); });
        other.value = 2;
        width.value = 1;
        const unchanged = [made.value, recipe.mock.calls.length];
        width.value = 5;
        width.value = 6;

        // Assert
        expect([beforeReading, unchanged, made.value, recipe.mock.calls.length]).toEqual([0, [1, 1], 6, 2]);
    });

    it("should follow only what the last run read", () => {
        // Arrange
        const usesFirst = new LiveVariable(true);
        const first = new LiveVariable("a");
        const second = new LiveVariable("b");
        const recipe = vi.fn(() => usesFirst.value ? first.value : second.value);
        const chosen = new LiveResult(recipe);
        expect(chosen.value).toBe("a");
        usesFirst.value = false;
        expect(chosen.value).toBe("b");

        // Act
        first.value = "changed";

        // Assert
        expect([chosen.value, recipe.mock.calls.length]).toEqual(["b", 2]);
    });

    it("should run every recipe once for one change, and never on a mix of old and new", () => {
        // Arrange
        const source = new LiveVariable(1);
        const doubled = new LiveResult(() => source.value * 2);
        const tripled = new LiveResult(() => source.value * 3);
        const recipe = vi.fn(() => [doubled.value, tripled.value]);
        const both = new LiveResult(recipe);
        const seen: number[][] = [];
        both.subscribe(() => { seen.push(both.value); });

        // Act
        source.value = 2;

        // Assert
        expect([seen, recipe.mock.calls.length]).toEqual([[[4, 6]], 2]);
    });

    it("should tell its followers once until somebody reads it again", () => {
        // Arrange
        const source = new LiveVariable(1);
        const made = new LiveResult(() => source.value);
        const told = vi.fn();
        const leave = made.subscribe(told);

        // Act
        source.value = 2;
        source.value = 3;
        const unread = told.mock.calls.length;
        expect(made.value).toBe(3);
        source.value = 4;
        const read = told.mock.calls.length;
        leave();
        expect(made.value).toBe(4);
        source.value = 5;

        // Assert
        expect([unread, read, told.mock.calls.length]).toEqual([1, 2, 2]);
    });

    it("should hold on to nothing of a source after a change nobody read", () => {
        // Arrange
        const source = new LiveVariable(1);
        const outdated = vi.spyOn(LiveResult.prototype, "outdate");
        const forgotten = new LiveResult(() => source.value);
        expect(forgotten.value).toBe(1);

        // Act
        source.value = 2;
        source.value = 3;
        source.value = 4;

        // Assert
        expect(outdated).toHaveBeenCalledTimes(1);
        outdated.mockRestore();
    });

    it("should fail with the error of its recipe, and recover with the next change", () => {
        // Arrange
        const source = new LiveVariable(0);
        const recipe = vi.fn(() => {
            if (source.value === 0) {
                throw new Error("cannot divide by 0");
            }
            return 1 / source.value;
        });
        const inverse = new LiveResult(recipe);
        const read = (): number => inverse.value;
        expect(read).toThrow("cannot divide by 0");
        expect(read).toThrow("cannot divide by 0");
        const failed = [inverse.ready, recipe.mock.calls.length];

        // Act
        source.value = 4;

        // Assert
        expect([failed, inverse.ready, inverse.value]).toEqual([[false, 1], true, 0.25]);
    });

    it("should refuse to be worked out from itself", () => {
        // Arrange
        const itself: { made?: LiveResult<number> } = {};
        itself.made = new LiveResult((): number => itself.made!.value + 1);

        // Act
        const read = (): number => itself.made!.value;

        // Assert
        expect(read).toThrow("cannot be worked out from itself");
        expect(itself.made.ready).toBe(false);
    });

    it("should refuse to be worked out from itself through others that take a while", async () => {
        // Arrange
        const others: { second?: LiveResult<number> } = {};
        const recipe = vi.fn(async () => await Promise.resolve(others.second!.value + 1));
        const first = new LiveResult(recipe);
        others.second = new LiveResult(async () => await Promise.resolve(first.value + 1));

        // Act
        const answer = first.firstAnswer();

        // Assert
        await expect(answer).rejects.toThrow("A live value cannot be worked out from itself.");
        await settled();
        expect(recipe.mock.calls.length).toBeLessThan(4);
    });

    it("should refuse to be worked out from itself where each reads the other late", async () => {
        // Arrange
        const others: { second?: LiveResult<number> } = {};
        const runs = vi.fn();
        const first = new LiveResult<number>(async read => {
            runs();
            await settled();
            return read(others.second!) + 1;
        });
        others.second = new LiveResult<number>(async read => {
            await settled();
            return read(first) + 1;
        });

        // Act
        const answers = await Promise.allSettled([first.firstAnswer(), others.second.firstAnswer()]);

        // Assert
        expect(answers.map(answer => answer.status === "rejected" ? (answer.reason as Error).message : "")).toEqual(Array(2).fill("A live value cannot be worked out from itself."));
        expect(runs.mock.calls.length).toBeLessThan(4);
    });

    it("should follow what it reads after a wait with what it is given for that, and nothing else it reads then", async () => {
        // Arrange
        const [width, height, depth] = [new LiveVariable(2), new LiveVariable(3), new LiveVariable(4)];
        const recipe = vi.fn(async (read: ReadLive) => {
            const wide = width.value;
            await settled();
            return [wide, read(height), depth.value];
        });
        const size = new LiveResult(recipe);
        const seen = [await size.firstAnswer()];

        // Act
        for (const [changed, to] of [[depth, 40], [height, 30], [width, 20]] as const) {
            changed.value = to;
            void size.ready;
            await settled();
            await settled();
            seen.push(size.value);
        }

        // Assert
        expect([seen, recipe.mock.calls.length]).toEqual([[[2, 3, 4], [2, 3, 4], [2, 30, 40], [20, 30, 40]], 3]);
    });

    it("should take up a change of what it read late, made while it was still at work", async () => {
        // Arrange
        const height = new LiveVariable(1);
        const size = new LiveResult(async read => {
            await settled();
            const high = read(height);
            await settled();
            return high;
        });
        const told = vi.fn();
        size.subscribe(told);
        await settled();

        // Act
        height.value = 2;
        while (told.mock.calls.length < 2) {
            await settled();
            void size.ready;
        }

        // Assert
        expect(size.value).toBe(2);
    });

    it("should follow anything that keeps a state of its own and tells of its changes", () => {
        // Arrange
        const changes = new Changes();
        const world = { height: 10, get position(): number { changes.read(); return this.height; } };
        const drawn = new LiveResult(() => [0, world.position, 0]);
        const before = drawn.value;

        // Act
        [1, 2, 3].forEach(() => { world.height -= 1; });
        changes.tell();

        // Assert
        expect([before, drawn.value]).toEqual([[0, 10, 0], [0, 7, 0]]);
    });

    it("should follow a clock", () => {
        // Arrange
        const clock = new Clock({ playing: true });
        const height = new LiveResult(() => clock.value * 2);
        const before = height.value;

        // Act
        clock.advance(1500);

        // Assert
        expect([before, height.value]).toEqual([0, 3]);
    });
});

describe("a live value worked out in the background", () => {
    it("should not be ready before its first answer, and tell when it is there", async () => {
        // Arrange
        const later = answeredLater<string>();
        const made = new LiveResult(() => later.promise);
        const told = vi.fn();
        made.subscribe(told);
        const before = made.ready;
        const read = (): string => made.value;
        expect(read).toThrow(NotReadyError);

        // Act
        later.answer("a shape");
        await settled();

        // Assert
        expect([before, told.mock.calls.length, made.ready, made.value]).toEqual([false, 1, true, "a shape"]);
    });

    it("should keep its last answer until the next is there", async () => {
        // Arrange
        const source = new LiveVariable(1);
        const made = new LiveResult(async () => {
            const width = source.value;
            await settled();
            return `box ${width}`;
        });
        made.subscribe(() => undefined);
        await vi.waitFor(() => { expect(made.ready).toBe(true); });
        source.value = 2;

        // Act
        const meanwhile = made.value;

        // Assert
        expect(meanwhile).toBe("box 1");
        await vi.waitFor(() => { expect(made.value).toBe("box 2"); });
    });

    it("should work out one answer at a time and take up every change made meanwhile in one more", async () => {
        // Arrange
        const source = new LiveVariable(1);
        const asked: { width: number; answer: (value: string) => void }[] = [];
        const made = new LiveResult(() => {
            const width = source.value;
            const { promise, answer } = answeredLater<string>();
            asked.push({ width, answer });
            return promise;
        });
        const read = (): string | undefined => made.ready ? made.value : undefined;
        made.subscribe(() => { read(); });

        // Act
        [2, 3, 4].forEach(width => { source.value = width; read(); });
        const whileRunning = asked.map(({ width }) => width);
        asked[0]!.answer("first");
        await settled();
        const afterFirst = [read(), asked.map(({ width }) => width)];
        asked[1]!.answer("second");
        await settled();

        // Assert
        expect([whileRunning, afterFirst, read(), asked.length]).toEqual([[1], ["first", [1, 4]], "second", 2]);
    });

    it.each([
        ["succeeds", (): undefined => undefined],
        ["fails", (): never => { throw new Error("too wide"); }],
    ])("should tell of what its own recipe changed after reading it, and go on following everything, when it %s", (_, ending) => {
        // Arrange
        const [source, most] = [new LiveVariable(1), new LiveVariable(1)];
        const seen: number[][] = [];
        const made = new LiveResult(() => {
            seen.push([source.value, most.value]);
            most.value = Math.max(source.value, most.value);
            ending();
        });
        const told = vi.fn();
        made.subscribe(told);
        const atFirst = told.mock.calls.length;

        // Act
        source.value = 5;
        void made.ready;
        const afterReading = told.mock.calls.length;
        void made.ready;
        source.value = 7;

        // Assert
        expect([atFirst, afterReading, told.mock.calls.length]).toEqual([0, 2, 3]);
        expect(seen).toEqual([[1, 1], [5, 1], [5, 5]]);
    });

    it("should have a recipe that reads it wait for its first answer", async () => {
        // Arrange
        const later = answeredLater<number>();
        const shape = new LiveResult(() => later.promise);
        const recipe = vi.fn((width: number) => width * 2);
        const doubled = new LiveResult(() => recipe(shape.value));
        const inBackground = new LiveResult(async () => await Promise.resolve(shape.value + 1));
        [doubled, inBackground].forEach(live => { live.subscribe(() => undefined); });
        const before = [doubled.ready, inBackground.ready, recipe.mock.calls.length];

        // Act
        later.answer(5);
        await settled();
        const { value } = doubled;
        await vi.waitFor(() => { expect(inBackground.ready).toBe(true); });

        // Assert
        expect([before, value, inBackground.value]).toEqual([[false, false, 0], 10, 6]);
    });

    it("should fail when its recipe rejects, and be worked out again after the next change", async () => {
        // Arrange
        const source = new LiveVariable(0);
        const made = new LiveResult(async () => {
            const radius = source.value;
            await settled();
            if (radius === 0) {
                throw new Error("the radius is 0");
            }
            return radius;
        });
        const told = vi.fn();
        made.subscribe(told);
        await vi.waitFor(() => { expect(told).toHaveBeenCalled(); });
        const read = (): number => made.value;
        expect(read).toThrow("the radius is 0");

        // Act
        source.value = 3;

        // Assert
        await vi.waitFor(() => { expect(made.ready).toBe(true); });
        expect(made.value).toBe(3);
    });

    it("should give an answer back only once it is replaced and nobody works with it any more", async () => {
        // Arrange
        const source = new LiveVariable(1);
        const freed: string[] = [];
        const later = [answeredLater<string>(), answeredLater<string>()];
        const shape = new LiveResult(() => `shape ${source.value}`, made => () => { freed.push(made); });
        const wrapped = new LiveResult(() => ({ shape: shape.value }));
        const mesh = new LiveResult(async () => {
            const given = wrapped.value.shape;
            return `${given} ${await later[source.value - 1]!.promise}`;
        });
        expect(mesh.ready).toBe(false);

        // Act
        source.value = 2;
        expect([shape.value, wrapped.value.shape]).toEqual(["shape 2", "shape 2"]);
        const whileMeshed = [...freed];
        later[0]!.answer("meshed");
        await settled();
        const whileShown = [mesh.value, [...freed]];
        later[1]!.answer("meshed");
        await settled();

        // Assert
        expect([whileMeshed, whileShown, mesh.value, freed]).toEqual([[], ["shape 1 meshed", []], "shape 2 meshed", ["shape 1"]]);
    });

    it("should let go of what a failed run worked with", async () => {
        // Arrange
        const source = new LiveVariable(1);
        const freed: number[] = [];
        const shape = new LiveResult(() => source.value, made => () => { freed.push(made); });
        const failing = new LiveResult(() => { throw new Error(`cannot use ${shape.value}`); });
        expect(failing.ready).toBe(false);

        // Act
        source.value = 2;
        const { value } = shape;
        await settled();

        // Assert
        expect([value, freed]).toEqual([2, [1]]);
    });

    describe("whose answer cannot be held", () => {
        const heldOnly = (most: number, freed: string[]) => (made: number): (() => void) => {
            if (made > most) {
                throw new Error(`no room for ${made}`);
            }
            return () => { freed.push(`result ${made}`); };
        };

        it("should fail as when its recipe does, let go of what it worked with, and recover with the next change", () => {
            // Arrange
            const source = new LiveVariable(7);
            const freed: string[] = [];
            const shape = new LiveResult(() => source.value, made => () => { freed.push(`shape ${made}`); });
            const recipe = vi.fn(() => shape.value);
            const result = new LiveResult(recipe, heldOnly(5, freed));
            const read = (): number => result.value;

            // Act
            const messages = [read, read].map(act => { try { return act(); } catch (error) { return (error as Error).message; } });
            const failed = [result.ready, recipe.mock.calls.length];
            source.value = 3;

            // Assert
            expect([messages, failed]).toEqual([["no room for 7", "no room for 7"], [false, 1]]);
            expect([result.value, freed]).toEqual([3, ["shape 7"]]);
        });

        it("should fail as when its recipe does in the background too, and tell those who follow and wait", async () => {
            // Arrange
            const source = new LiveVariable(7);
            const uncaught = vi.fn();
            process.on("unhandledRejection", uncaught);
            const result = new LiveResult(async () => await Promise.resolve(source.value), heldOnly(5, []));
            const told = vi.fn();
            result.subscribe(told);

            // Act
            const waiting = result.firstAnswer();

            // Assert
            await expect(waiting).rejects.toThrow("no room for 7");
            await settled();
            process.off("unhandledRejection", uncaught);
            expect([told.mock.calls.length, uncaught.mock.calls.length, result.ready]).toEqual([1, 0, false]);
            source.value = 3;
            expect(await result.firstAnswer()).toBe(3);
        });

        it("should fail, not wait, when holding it reads a live value that is not there yet", async () => {
            // Arrange
            const room = new LiveResult(() => answeredLater<number>().promise);
            const result = new LiveResult(() => 7, made => {
                const left = room.value - made;
                return () => left;
            });

            // Act
            const waiting = result.firstAnswer();

            // Assert
            await expect(waiting).rejects.toThrow(NotReadyError);
        });
    });

    it("should let go of its answer once it is ended, and be worked out no more", async () => {
        // Arrange
        const source = new LiveVariable(1);
        const freed: string[] = [];
        const recipe = vi.fn(() => `shape ${source.value}`);
        const shape = new LiveResult(recipe, made => () => { freed.push(made); });
        const drawn = new LiveResult(() => `${shape.value}, drawn`);
        expect(drawn.value).toBe("shape 1, drawn");

        // Act
        shape.end();
        const whileDrawn = [...freed];
        drawn.end();
        source.value = 2;

        // Assert
        expect([whileDrawn, freed, shape.ready, recipe.mock.calls.length]).toEqual([[], ["shape 1"], false, 1]);
        expect(() => shape.value).toThrow(NotReadyError);
        await expect(shape.firstAnswer()).rejects.toThrow(NotReadyError);
    });

    it("should stop those who wait and let go of a late answer when it is ended while it is worked out", async () => {
        // Arrange
        const later = answeredLater<string>();
        const freed: string[] = [];
        const shape = new LiveResult(() => later.promise, made => () => { freed.push(made); });
        const waiting = shape.firstAnswer();

        // Act
        shape.end();

        // Assert
        await expect(waiting).rejects.toThrow(NotReadyError);
        later.answer("shape");
        await settled();
        expect([shape.ready, freed]).toEqual([false, ["shape"]]);
    });

    it("should stop those whose recipe reads it when it is ended while it is worked out", async () => {
        // Arrange
        const shape = new LiveResult(() => answeredLater<string>().promise);
        const drawn = new LiveResult(() => `${shape.value}, drawn`);
        const waiting = drawn.firstAnswer();

        // Act
        shape.end();

        // Assert
        await expect(waiting).rejects.toThrow(EndedError);
    });

    it("should stay ended when its recipe fails after that", async () => {
        // Arrange
        const source = new LiveVariable(1);
        const later = answeredLater<string>();
        const shape = new LiveResult(async read => {
            await settled();
            read(source);
            return await later.promise;
        });
        expect(shape.ready).toBe(false);
        await settled();

        // Act
        shape.end();
        later.fail(new Error("no such shape"));
        await settled();

        // Assert
        expect(() => shape.value).toThrow(EndedError);
        await expect(shape.firstAnswer()).rejects.toThrow(EndedError);
    });

    it("should give its new answer, tell those who follow it and report the error when giving the last one back fails", async () => {
        // Arrange
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const failure = new Error("already gone");
        const giveBack = () => (): void => { throw failure; };
        const source = new LiveVariable(1);
        const [now, later] = [new LiveResult(() => source.value, giveBack), new LiveResult(() => Promise.resolve(source.value), giveBack)];
        const told = vi.fn();
        expect([now.value, await later.firstAnswer()]).toEqual([1, 1]);
        later.subscribe(told);

        // Act
        source.value = 2;
        const answer = now.value;
        expect(later.value).toBe(1);
        told.mockClear();
        await settled();

        // Assert
        vi.unstubAllGlobals();
        expect([answer, later.value]).toEqual([2, 2]);
        expect(told).toHaveBeenCalledTimes(1);
        expect(reported.mock.calls).toEqual([[failure], [failure]]);
    });

    it("should be written to JSON as what it is now, and as nothing while it is not there", () => {
        // Arrange
        const width = new LiveVariable(2);
        const values = { width, area: new LiveResult(() => width.value ** 2), shape: new LiveResult(() => Promise.resolve("shape")) };

        // Act
        const written = JSON.stringify(values);

        // Assert
        expect(written).toBe("{\"width\":2,\"area\":4}");
    });
});
