import { InputError } from "../kernel-calls/errors";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Clock } from "./clock";
import { LiveResult } from "./live-result";

describe("a running clock", () => {
    let clock: Clock;

    beforeEach(() => {
        clock = new Clock({ seconds: 2 });
    });

    it("should stand at 0 until it is played, whatever time passes", () => {
        // Act
        clock.advance(500);

        // Assert
        expect([clock.time, clock.isPlaying]).toEqual([0, false]);
    });

    it("should move on by the time that passed, times its speed", () => {
        // Arrange
        clock.speed = 2;
        clock.play();

        // Act
        clock.advance(250);

        // Assert
        expect([clock.time, clock.speed]).toEqual([0.5, 2]);
    });

    it("should stop at its end, and start over when it is played again", () => {
        // Arrange
        clock.play();
        clock.advance(5000);
        const ended = [clock.time, clock.isPlaying];

        // Act
        clock.play();

        // Assert
        expect({ ended, again: [clock.time, clock.isPlaying] }).toEqual({ ended: [2, false], again: [0, true] });
    });

    it("should start over at its end by itself when it loops", () => {
        // Arrange
        clock.loops = true;
        clock.play();

        // Act
        clock.advance(2500);

        // Assert
        expect([clock.time, clock.isPlaying]).toEqual([0.5, true]);
    });

    it("should run back to 0 at a negative speed, and from its end when it is played there", () => {
        // Arrange
        clock.speed = -1;
        clock.play();
        const from = clock.time;

        // Act
        clock.advance(9000);

        // Assert
        expect([from, clock.time, clock.isPlaying]).toEqual([2, 0, false]);
    });

    it("should stand at its end from the start when it is made to run back and to play", () => {
        // Arrange
        const back = new Clock({ seconds: 2, speed: -1, playing: true });
        const from = back.time;

        // Act
        back.advance(500);

        // Assert
        expect([from, back.time, back.isPlaying]).toEqual([2, 1.5, true]);
    });

    it("should run back over its start when it loops", () => {
        // Arrange
        clock.loops = true;
        clock.speed = -1;
        clock.play();
        clock.seek(0.5);

        // Act
        clock.advance(1000);

        // Assert
        expect([clock.time, clock.isPlaying]).toEqual([1.5, true]);
    });

    it("should run on for ever without an end", () => {
        // Arrange
        const endless = new Clock({ loops: true });
        endless.play();

        // Act
        endless.advance(3_600_000);

        // Assert
        expect([endless.time, endless.isPlaying, endless.seconds]).toEqual([3600, true, undefined]);
    });

    it("should move back to an end that is set before its time, and run on when the end is taken away", () => {
        // Arrange
        const told: number[] = [];
        clock.seek(1.5);
        clock.subscribe(milliseconds => { told.push(milliseconds); });

        // Act
        clock.seconds = 1;
        const shortened = clock.time;
        clock.seconds = 5;
        clock.seconds = undefined;
        clock.play();
        clock.advance(9000);

        // Assert
        expect([shortened, clock.time, clock.isPlaying, clock.seconds, told]).toEqual([1, 10, true, undefined, [0, 0, 9000]]);
    });

    it("should stop at 0 when it runs back without an end", () => {
        // Arrange
        const endless = new Clock({ speed: -1 });
        endless.seek(1);
        endless.play();
        endless.advance(4000);
        const ended = [endless.time, endless.isPlaying];

        // Act
        endless.play();
        endless.advance(16);

        // Assert
        expect({ ended, again: [endless.time, endless.isPlaying] }).toEqual({ ended: [0, false], again: [0, false] });
    });

    it("should jump no further than its start and its end", () => {
        // Act
        const jumps = [-1, 1.25, 7].map(time => {
            clock.seek(time);
            return clock.time;
        });

        // Assert
        expect(jumps).toEqual([0, 1.25, 2]);
    });

    it("should tell of every change of its time and of its start and stop, and of nothing else", () => {
        // Arrange
        const changed = vi.fn();
        clock.subscribe(changed);

        // Act
        const told = [() => clock.pause(), () => clock.advance(5), () => clock.play(), () => clock.play(), () => clock.advance(0), () => clock.advance(5), () => clock.seek(1), () => clock.pause()].map(act => {
            changed.mockClear();
            act();
            return changed.mock.calls.length;
        });

        // Assert
        expect(told).toEqual([0, 0, 1, 0, 0, 1, 1, 1]);
    });

    it.each([
        ["speed", (): unknown => clock.speed, (): void => { clock.speed = 3; }, 3],
        ["seconds", (): unknown => clock.seconds, (): void => { clock.seconds = 5; }, 5],
        ["loops", (): unknown => clock.loops, (): void => { clock.loops = true; }, true],
    ])("should have what reads its `%s` follow it, and tell those who follow its time nothing of it", (_, read, set, expected) => {
        // Arrange
        const [told, followed] = [vi.fn(), vi.fn()];
        const recipe = vi.fn(read);
        const made = new LiveResult(recipe);
        clock.subscribe(told);
        made.subscribe(followed);
        const before = made.value;

        // Act
        set();
        const after = made.value;
        set();

        // Assert
        expect(before).not.toBe(expected);
        expect([after, made.value, recipe.mock.calls.length, followed.mock.calls.length, told.mock.calls.length]).toEqual([expected, expected, 2, 1, 0]);
    });

    it("should tell no one who left, also when they leave while they are told", () => {
        // Arrange
        const told: string[] = [];
        const leave = clock.subscribe(() => {
            told.push("first");
            leave();
        });
        clock.subscribe(() => told.push("second"));

        // Act
        clock.seek(1);
        clock.seek(2);

        // Assert
        expect(told).toEqual(["first", "second", "second"]);
    });

    it("should tell no one whom an earlier one sent away in the same telling", () => {
        // Arrange
        const second = vi.fn();
        const leaves: (() => void)[] = [];
        clock.subscribe(() => leaves.forEach(leave => leave()));
        leaves.push(clock.subscribe(second));

        // Act
        clock.seek(1);

        // Assert
        expect(second).not.toHaveBeenCalled();
    });

    it("should tell how much time passed, whatever its speed, and none when it is moved by hand", () => {
        // Arrange
        const told: number[] = [];
        clock.speed = 3;
        clock.subscribe(milliseconds => told.push(milliseconds));

        // Act
        clock.play();
        clock.advance(40);
        clock.seek(1);
        clock.pause();

        // Assert
        expect(told).toEqual([0, 40, 0, 0]);
    });

    it("should keep each of two askings by the same function apart", () => {
        // Arrange
        const changed = vi.fn();
        clock.subscribe(changed);
        const leave = clock.subscribe(changed);
        leave();

        // Act
        clock.seek(1);

        // Assert
        expect(changed).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["seconds", (): unknown => new Clock({ seconds: 0 })],
        ["seconds", (): unknown => new Clock({ seconds: Infinity })],
        ["seconds", (): unknown => { clock.seconds = -1; return clock; }],
        ["speed", (): unknown => new Clock({ seconds: 1, speed: NaN })],
        ["speed", (): unknown => { clock.speed = Infinity; return clock; }],
        ["time", (): unknown => clock.seek(NaN)],
        ["milliseconds", (): unknown => clock.advance(NaN)],
    ])("should refuse a `%s` that makes no sense", (property, act) => {
        // Arrange
        let refused: unknown;

        // Act
        try {
            act();
        } catch (thrown) {
            refused = thrown;
        }

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property });
    });
});
