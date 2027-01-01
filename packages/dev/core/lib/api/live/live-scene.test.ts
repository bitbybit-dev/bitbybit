import type { GivenBackObjects } from "@bitbybit-dev/base";
import { AnsweredObjects, Clock, LiveResult, LiveVariable } from "@bitbybit-dev/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameFunction } from "../render-loop-types";
import { LiveScene } from "./live-scene";
import type { CanBeDisposed, Playable } from "./live-scene-types";

const FRAME = 20;

const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

describe("a live scene", () => {
    let loop: FrameFunction[];
    let scene: LiveScene;
    let reported: ReturnType<typeof vi.fn>;

    const frame = async (milliseconds = FRAME): Promise<void> => {
        [...loop].forEach(update => { update(milliseconds); });
        await Promise.resolve();
    };

    beforeEach(() => {
        loop = [];
        scene = new LiveScene(() => loop);
        reported = vi.fn();
        vi.stubGlobal("reportError", reported);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe("its live values", () => {
        const EPOCH = 1;
        const SHAPE = "occ-shape";
        let kernel: AnsweredObjects;
        let asked: GivenBackObjects[];

        const boxOf = async (hash: number): Promise<{ type: string; hash: number }> => {
            const call = kernel.sent();
            await Promise.resolve();
            const box = { type: SHAPE, hash };
            kernel.received(box, call);
            return box;
        };

        const learnTheEpoch = async (): Promise<void> => {
            const mark = kernel.mark();
            kernel.hold(await boxOf(0), mark)();
            await settled();
            asked = [];
        };

        beforeEach(() => {
            asked = [];
            kernel = new AnsweredObjects(SHAPE, given => {
                asked.push(given);
                return Promise.resolve({ epoch: EPOCH });
            });
            scene.letsGoOf(kernel);
        });

        it("should give back a shape once a newer one has replaced it and what was made of it is done", async () => {
            // Arrange
            await learnTheEpoch();
            const width = new LiveVariable(1);
            const box = scene.value(() => boxOf(width.value));
            const drawn: number[] = [];
            await box.firstAnswer();
            scene.follow(() => { drawn.push(box.value.hash); });
            const wrapped = scene.value(() => ({ box: box.value }));
            expect(wrapped.value.box.hash).toBe(1);

            // Act
            width.value = 2;
            for (let turn = 0; turn < 2; turn += 1) {
                await frame();
                await settled();
            }
            const whileWrapped = asked.length;
            expect(wrapped.value.box.hash).toBe(2);
            await settled();

            // Assert
            expect([drawn, whileWrapped, asked]).toEqual([[1, 1, 2], 0, [{ epoch: EPOCH, objects: [{ type: SHAPE, hash: 1, answers: 1 }] }]]);
        });

        it("should keep the shapes a recipe only passes on or worked out without waiting", async () => {
            // Arrange
            await learnTheEpoch();
            const [first, second] = [await boxOf(1), await boxOf(2)];
            const isSecond = new LiveVariable(false);
            const [later, atOnce] = [scene.value(() => Promise.resolve(isSecond.value ? second : first)), scene.value(() => ({ box: isSecond.value ? second : first }))];
            await later.firstAnswer();
            expect(atOnce.ready).toBe(true);

            // Act
            isSecond.value = true;
            expect([await later.firstAnswer(), atOnce.value.box]).toHaveLength(2);
            await settled();

            // Assert
            expect([later.value, atOnce.value.box, asked]).toEqual([second, second, []]);
        });
    });

    describe("its clocks", () => {
        it("should move a playing clock on by the time of every frame but the first, whose time was not its own", async () => {
            // Arrange
            const clock = new Clock({ playing: true });
            scene.play(clock);

            // Act
            await frame(5000);
            const first = clock.time;
            await frame();
            await frame();

            // Assert
            expect([first, clock.time]).toEqual([0, 0.04]);
        });

        it("should not jump over the time a page was out of sight", async () => {
            // Arrange
            const clock = new Clock({ playing: true });
            scene.play(clock);
            await frame();

            // Act
            await frame(60000);

            // Assert
            expect(clock.time).toBe(0.25);
        });

        it("should take part in the frame loop only while a clock plays", async () => {
            // Arrange
            const clock = new Clock({ seconds: 0.03 });
            scene.play(clock);
            const resting = loop.length;

            // Act
            clock.play();
            const playing = loop.length;
            await frame();
            await frame();
            await frame();
            await frame();

            // Assert
            expect([resting, playing, loop.length, clock.time, clock.isPlaying]).toEqual([0, 1, 0, 0.03, false]);
        });

        it("should steer a clock by live values, and leave it alone once it is taken out of the scene", async () => {
            // Arrange
            const clock = new Clock({ playing: true });
            const speed = new LiveVariable(2);
            scene.play(clock, () => { clock.speed = speed.value; });
            await frame();
            await frame();
            const steered = clock.time;

            // Act
            scene.stop(clock);
            speed.value = 5;
            clock.pause();
            clock.play();
            await frame();
            await frame();

            // Assert
            expect([steered, clock.time, clock.speed, loop.length]).toEqual([0.04, 0.04, 2, 0]);
        });

        it("should go on with a clock it is given a second time by what steers it now", async () => {
            // Arrange
            const clock = new Clock({ playing: true });
            const [first, second] = [new LiveVariable(1), new LiveVariable(3)];
            scene.play(clock, () => { clock.speed = first.value; });

            // Act
            scene.play(clock, () => { clock.speed = second.value; });
            first.value = 7;
            await frame();
            await frame();

            // Assert
            expect([clock.time, clock.speed]).toEqual([0.06, 3]);
        });

        it("should not take a clock whose steering fails at once, and tell why", async () => {
            // Arrange
            const clock = new Clock({ playing: true });
            const speed = new LiveVariable(2);
            const steering = [(): void => { clock.speed = speed.value; }, (): void => { throw new Error("no such speed"); }];

            // Act
            const playing = (): void => { scene.play(clock, ...steering); };

            // Assert
            expect(playing).toThrow("no such speed");
            speed.value = 5;
            await frame();
            await frame();
            expect([clock.time, clock.speed, scene.isAtWork]).toEqual([0, 2, false]);
        });

        it("should let anything with a state of its own make as many steps as it needs", async () => {
            // Arrange
            const steps: number[] = [];
            const world: Playable = {
                isPlaying: true,
                advance: milliseconds => { steps.push(Math.round(milliseconds / 2)); },
                subscribe: () => () => undefined,
            };
            scene.play(world);

            // Act
            await frame();
            await frame();

            // Assert
            expect(steps).toEqual([0, 10]);
        });
    });

    describe("what a recipe starts", () => {
        const twoFrames = async (): Promise<void> => {
            await frame();
            await frame();
        };

        it("should end with its answer, and not be what the recipe follows", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const [clocks, swung]: [Clock[], number[]] = [[], []];
            const recipe = vi.fn(() => {
                const clock = new Clock({ playing: true });
                clocks.push(clock);
                scene.play(clock);
                scene.follow(() => { swung.push(clock.value * width.value); });
                return width.value;
            });
            const swing = scene.value(recipe);
            scene.follow(() => { expect(swing.value).toBeGreaterThan(0); });
            await twoFrames();
            const runsBefore = recipe.mock.calls.length;

            // Act
            width.value = 10;
            await twoFrames();
            swung.length = 0;
            await twoFrames();

            // Assert
            expect([runsBefore, recipe.mock.calls.length, clocks.map(({ time }) => time)]).toEqual([1, 2, [0.04, 0.06]]);
            expect(swung).toEqual([0.4, 0.6]);
        });

        it("should end when the recipe fails, at once or in the end", async () => {
            // Arrange
            const start = (): void => { scene.play(new Clock({ playing: true })); };
            const atOnce = scene.value((): number => {
                start();
                throw new Error("no box");
            });
            const inTheEnd = scene.value(async (): Promise<number> => {
                start();
                await settled();
                throw new Error("no box");
            });

            // Act
            const answers = await Promise.allSettled([atOnce.firstAnswer(), inTheEnd.firstAnswer()]);

            // Assert
            expect([answers.map(({ status }) => status), scene.isAtWork]).toEqual([["rejected", "rejected"], false]);
        });

        it("should be disposed of where it was noted, once a newer answer is there", () => {
            // Arrange
            const width = new LiveVariable(1);
            const disposed: number[] = [];
            const made = scene.value(() => {
                const { value } = width;
                scene.disposesOf({ dispose: () => { disposed.push(value); } });
                return value;
            });
            scene.disposesOf({ dispose: () => { disposed.push(0); } });
            const seen = [made.value, [...disposed]];

            // Act
            width.value = 2;
            seen.push(made.value, [...disposed]);
            made.end();
            seen.push([...disposed]);

            // Assert
            expect(seen).toEqual([1, [], 2, [1], [1, 2]]);
        });

        it("should be disposed of when the scene is cleared, made in a recipe or not, and each once", () => {
            // Arrange
            const disposed: string[] = [];
            const disposable = (name: string): CanBeDisposed => ({ dispose: () => { disposed.push(name); } });
            const made = scene.value(() => {
                scene.disposesOf(disposable("recipe"));
                return 1;
            });
            void made.value;
            const byRecipe = scene.gather(() => { scene.disposesOf(disposable("ended recipe")); });
            scene.disposesOf(disposable("script"));
            const letGo = scene.disposesOf(disposable("disposed of by the script"));

            // Act
            byRecipe.end();
            letGo();
            scene.clear();
            scene.clear();
            made.end();

            // Assert
            expect(disposed).toEqual(["ended recipe", "recipe", "script"]);
        });

        it("should each be disposed of when the scene is cleared, also after one that fails, which is reported", () => {
            // Arrange
            const disposed = vi.fn();
            const failure = new Error("out of memory");
            scene.play(new Clock({ playing: true }));
            scene.disposesOf({ dispose: () => { throw failure; } });
            scene.disposesOf({ dispose: disposed });

            // Act
            scene.clear();

            // Assert
            expect([disposed.mock.calls.length, reported.mock.calls, scene.isAtWork]).toEqual([1, [[failure]], false]);
        });

        it("should be disposed of once what follows it has ended, so that what is drawn of it stays as it is", () => {
            // Arrange
            const order: string[] = [];
            scene.follow(() => undefined, true, () => { order.push("ended"); });
            scene.disposesOf({ dispose: () => { order.push("disposed of"); } });

            // Act
            scene.clear();

            // Assert
            expect(order).toEqual(["ended", "disposed of"]);
        });

        it("should be ended by whoever gathers it, each their own", () => {
            // Arrange
            const [outer, inner] = [new Clock(), new Clock()];
            const all = scene.gather(() => {
                scene.play(outer);
                return scene.gather(() => { scene.play(inner); });
            });
            const states = [scene.isAtWork, all.hasStarted, all.made.hasStarted, scene.gather(() => 5).hasStarted];

            // Act
            all.end();
            states.push(scene.isAtWork);
            all.made.end();
            states.push(scene.isAtWork);

            // Assert
            expect(states).toEqual([true, true, true, false, true, false]);
        });
    });

    describe("what is done again", () => {
        it("should be told from what is done the first time, until its work in the background is over", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const seen: boolean[] = [];
            const box = scene.value(async () => {
                const now = width.value;
                seen.push(scene.isWorkingAgain);
                await settled();
                seen.push(scene.isWorkingAgain);
                if (now === 3) {
                    throw new Error("too wide");
                }
                return now;
            });
            const following = scene.follow(() => {
                void box.ready;
                seen.push(scene.isWorkingAgain);
            });
            await box.firstAnswer();
            const first = [...seen.splice(0), scene.isWorkingAgain];

            // Act
            for (const value of [2, 3]) {
                width.value = value;
                await frame();
                await settled();
                await settled();
                seen.push(scene.isWorkingAgain);
            }
            following.end();

            // Assert
            expect([first, seen]).toEqual([[false, false, false, false], [true, true, true, false, true, true, true, false]]);
        });

        it("should not count what had to wait for another value at first", async () => {
            // Arrange
            const box = new LiveResult(async () => {
                await settled();
                return "box";
            });
            const seen: boolean[] = [];
            const following = scene.follow(() => {
                const made = box.value;
                seen.push(scene.isWorkingAgain && made === "box");
            });

            // Act
            await settled();
            await frame();
            await following.firstDone();

            // Assert
            expect(seen).toEqual([false]);
        });
    });

    describe("what is let go of", () => {
        it("should stop a clock, and dispose of a live value, or of anything where that is asked", () => {
            // Arrange
            const clock = new Clock();
            const [value, mesh] = [Object.assign(new LiveVariable(1), { dispose: vi.fn() }), { dispose: vi.fn() }];
            scene.play(clock);

            // Act
            [clock, value, mesh, 5, undefined].forEach(made => { scene.release(made); });
            const before = mesh.dispose.mock.calls.length;
            scene.release(mesh, true);

            // Assert
            expect([scene.isAtWork, value.dispose.mock.calls.length, before, mesh.dispose.mock.calls.length]).toEqual([false, 1, 0, 1]);
        });
    });

    describe("what follows a live value", () => {
        it("should be done at once, and once in the next frame after changes", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const drawn: number[] = [];
            scene.follow(() => { drawn.push(width.value); });
            const atOnce = [...drawn, loop.length];

            // Act
            [2, 3, 4].forEach(value => { width.value = value; });
            const beforeTheFrame = [...drawn];
            await frame();
            await frame();

            // Assert
            expect([atOnce, beforeTheFrame, drawn, loop.length]).toEqual([[1, 0], [1], [1, 4], 0]);
        });

        it("should be done once more after changing what it had read, and go on following the rest", async () => {
            // Arrange
            const [width, widest] = [new LiveVariable(1), new LiveVariable(1)];
            const drawn: number[][] = [];
            scene.follow(() => {
                drawn.push([width.value, widest.value]);
                widest.value = Math.max(width.value, widest.value);
            });

            // Act
            for (const value of [5, 7]) {
                width.value = value;
                await frame();
                await frame();
                await frame();
            }

            // Assert
            expect([drawn, loop.length]).toEqual([[[1, 1], [5, 1], [5, 5], [7, 5], [7, 7]], 0]);
        });

        it("should be done in the very frame the clock was moved on in", async () => {
            // Arrange
            const clock = new Clock({ playing: true });
            scene.play(clock);
            const heights: number[] = [];
            const height = new LiveResult(() => clock.value * 100);
            scene.follow(() => { heights.push(height.value); });
            await frame();

            // Act
            await frame();
            await frame();

            // Assert
            expect(heights).toEqual([0, 2, 4]);
        });

        it("should be done one at a time when it takes a while, and end with the last change", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const [started, finished]: [number[], number[]] = [[], []];
            scene.follow(async () => {
                const now = width.value;
                started.push(now);
                await settled();
                finished.push(now);
            });

            // Act
            for (const value of [2, 3, 4]) {
                width.value = value;
                await frame();
            }
            const whileRunning = [...started];
            await settled();
            await frame();
            await settled();
            await frame();

            // Assert
            expect([whileRunning, started, finished, loop.length]).toEqual([[1], [1, 4], [1, 4], 0]);
        });

        it("should wait for the first answer it reads", async () => {
            // Arrange
            const shape = new LiveResult(async () => {
                await settled();
                return "box";
            });
            const drawn: string[] = [];

            // Act
            const following = scene.follow(() => { drawn.push(shape.value); });
            const before = [...drawn];
            await following.firstDone();

            // Assert
            expect([before, drawn]).toEqual([[], ["box"]]);
        });

        it("should be done no more once it is ended, or the scene is cleared", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const [ended, cleared] = [vi.fn(() => width.value), vi.fn(() => width.value)];
            const following = scene.follow(() => { ended(); });
            scene.follow(() => { cleared(); });
            const clock = new Clock({ playing: true });
            scene.play(clock);
            width.value = 2;

            // Act
            following.end();
            await frame();
            width.value = 3;
            scene.clear();
            await Promise.resolve();
            width.value = 4;
            clock.pause();
            clock.play();
            await frame();

            // Assert
            expect([ended.mock.calls.length, cleared.mock.calls.length, loop.length]).toEqual([1, 2, 0]);
        });

        it("should say once that it is over, whoever ends it and however often", () => {
            // Arrange
            const over = vi.fn();
            const [ended, cleared] = [1, 2].map(() => scene.gather(() => scene.follow(() => undefined, true, over)));

            // Act
            ended!.made.end();
            ended!.made.end();
            ended!.end();
            const once = over.mock.calls.length;
            scene.clear();
            cleared!.end();

            // Assert
            expect([once, over.mock.calls.length]).toEqual([1, 2]);
        });

        it("should start anew in a scene that was cleared", async () => {
            // Arrange
            scene.play(new Clock({ playing: true }));
            loop.length = 0;
            scene.clear();
            const clock = new Clock({ playing: true });

            // Act
            scene.play(clock);
            await frame();
            await frame();

            // Assert
            expect([loop.length, clock.time]).toEqual([1, 0.02]);
        });
    });

    it("should be at work while a clock was not stopped or something follows a live value, also at rest", () => {
        // Arrange
        const clock = new Clock({ playing: false });
        const states = [scene.isAtWork];

        // Act
        scene.play(clock);
        states.push(scene.isAtWork);
        scene.stop(clock);
        states.push(scene.isAtWork);
        const following = scene.follow(() => undefined);
        states.push(scene.isAtWork);
        following.end();
        states.push(scene.isAtWork);

        // Assert
        expect(states).toEqual([false, true, false, true, false]);
    });

    describe("what fails", () => {
        it("should fail for the caller the first time, and be followed no more", async () => {
            // Arrange
            const width = new LiveVariable(0);
            const work = vi.fn(() => {
                throw new Error(`no box is ${width.value} wide`);
            });

            // Act
            const following = (): unknown => scene.follow(work);

            // Assert
            expect(following).toThrow("no box is 0 wide");
            width.value = 1;
            await frame();
            expect([work.mock.calls.length, reported.mock.calls.length]).toEqual([1, 0]);
        });

        it("should give the first error of work that takes a while to who waits for it", async () => {
            // Arrange
            const work = async (): Promise<void> => {
                await settled();
                throw new Error("the worker is gone");
            };

            // Act
            const following = scene.follow(work);

            // Assert
            await expect(following.firstDone()).rejects.toThrow("the worker is gone");
            expect([following.isEnded, scene.isAtWork]).toEqual([true, false]);
        });

        it("should be no more the affair of who waits once the work was done", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const following = scene.follow(async () => {
                if (width.value === 2) {
                    throw new Error("too wide");
                }
                await Promise.resolve();
            });
            await following.firstDone();

            // Act
            width.value = 2;
            await frame();
            await settled();

            // Assert
            await expect(following.firstDone()).resolves.toBeUndefined();
            expect(following.isEnded).toBe(false);
        });

        it("should be reported once for work that takes a while and fails again and again", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const following = scene.follow(async () => {
                const isTooWide = width.value > 1;
                await Promise.resolve();
                if (isTooWide) {
                    throw new Error("too wide");
                }
            });
            await following.firstDone();

            // Act
            for (const value of [2, 3, 4]) {
                width.value = value;
                await frame();
                await settled();
                await frame();
            }

            // Assert
            expect(reported).toHaveBeenCalledTimes(1);
        });

        it("should end work that reads a live value that was ended", async () => {
            // Arrange
            const shape = new LiveResult(() => "box");
            const following = scene.follow(() => { expect(shape.value).toBe("box"); });

            // Act
            shape.end();
            await frame();

            // Assert
            expect([following.isEnded, reported.mock.calls.length]).toEqual([true, 0]);
        });

        it("should be reported once later on, leave everything else running and recover", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const [drawn, other]: [number[], number[]] = [[], []];
            scene.follow(() => {
                if (width.value > 1 && width.value < 5) {
                    throw new Error("too wide");
                }
                drawn.push(width.value);
            });
            scene.follow(() => { other.push(width.value); });

            // Act
            for (const value of [2, 3, 5, 4]) {
                width.value = value;
                await frame();
            }

            // Assert
            expect([drawn, other, reported.mock.calls.map(([error]) => (error as Error).message)]).toEqual([[1, 5], [1, 2, 3, 5, 4], ["too wide", "too wide"]]);
        });

        it("should be written to the console where a page has no way to report it", async () => {
            // Arrange
            vi.stubGlobal("reportError", undefined);
            const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
            const width = new LiveVariable(1);
            scene.follow(() => {
                if (width.value === 2) {
                    throw new Error("too wide");
                }
            });

            // Act
            width.value = 2;
            await frame();

            // Assert
            expect(written).toHaveBeenCalledTimes(1);
            written.mockRestore();
        });
    });
});
