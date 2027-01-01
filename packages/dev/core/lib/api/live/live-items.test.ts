import { AnsweredObjects, Clock, LiveResult, LiveVariable } from "@bitbybit-dev/base";
import type { GivenBackObjects } from "@bitbybit-dev/base";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameFunction } from "../render-loop-types";
import { LiveItems, flatItems, isAnyLive, itemsNow, valueNow } from "./live-items";
import type { ListWork } from "./live-lists-types";
import { LiveScene } from "./live-scene";

const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

const pairsOf = ({ first = [], second = [] }: Record<string, unknown[]>): unknown[] => first.flatMap(a => second.map(b => [a, b]));

describe("lists in which something changes", () => {
    let loop: FrameFunction[];
    let scene: LiveScene;
    let told: unknown[];

    const over = (lists: ListWork["lists"], work: ListWork["work"], others: Partial<ListWork> = {}): LiveItems =>
        scene.overLists({ lists, work, tell: error => { told.push(error); }, ...others }) as LiveItems;

    const frame = async (): Promise<void> => {
        [...loop].forEach(update => { update(20); });
        await settled();
    };

    beforeEach(() => {
        loop = [];
        scene = new LiveScene(() => loop);
        told = [];
    });

    describe("what the items are now", () => {
        it("should put the items of a list that changes in its place and keep the value of any other live value whole", () => {
            // Arrange
            const point = new LiveVariable([1, 2, 3]);
            const items = new LiveItems(() => [4, point, new LiveItems(() => [5, 6])]);

            // Act
            const now = itemsNow([0, point, items]);

            // Assert
            expect(now).toEqual([0, [1, 2, 3], 4, [1, 2, 3], 5, 6]);
        });

        it("should give one value for a list that changes, and any other value as it is", () => {
            // Arrange
            const values = [new LiveItems(() => [7, 8]), new LiveItems(() => []), new LiveResult(() => new LiveVariable("deep")), "plain", undefined];

            // Act
            const now = values.map(valueNow);

            // Assert
            expect(now).toEqual([7, undefined, "deep", "plain", undefined]);
        });

        it("should tell whether anything in a list changes", () => {
            // Arrange
            const lists = [[1, [new Clock()]], [1, new Clock()], []];

            // Act
            const live = lists.map(isAnyLive);

            // Assert
            expect(live).toEqual([false, true, false]);
        });
    });

    describe("taking lists apart", () => {
        it("should take apart a list that does not change as it is, and leave anything else alone", () => {
            // Arrange
            const things = [[1, [2, [3]]], "text", undefined];

            // Act
            const flat = things.map(flatItems);

            // Assert
            expect(flat).toEqual([[1, 2, [3]], "text", undefined]);
        });

        it("should follow a list that changes, and a list in which something does", () => {
            // Arrange
            const row = new LiveVariable([1, 2]);
            const [whole, among] = [flatItems(new LiveItems(() => [row.value, [9]])), flatItems([row, [9]])] as LiveItems[];
            const before = [whole!.value, among!.value];

            // Act
            row.value = [3];

            // Assert
            expect([before, whole!.value, among!.value]).toEqual([[[1, 2, 9], [1, 2, 9]], [3, 9], [3, 9]]);
        });
    });

    describe("working over them", () => {
        it("should do the work once, here and now, when nothing changes, and let its errors through", () => {
            // Arrange
            const work = vi.fn(pairsOf);

            // Act
            const pairs = over({ first: [1], second: [2, 3] }, work);
            const failing = (): unknown => over({ first: [1] }, () => { throw new Error("no"); });

            // Assert
            expect([pairs, work.mock.calls.length, told]).toEqual([[[1, 2], [1, 3]], 1, []]);
            expect(failing).toThrow("no");
        });

        it("should do it again over what the items are after a change, however many there are then", () => {
            // Arrange
            const count = new LiveVariable(1);
            const numbers = new LiveItems(() => Array.from({ length: count.value }, (_, at) => at));
            const pairs = over({ first: [numbers], second: ["a"] }, pairsOf);
            const before = pairs.value;

            // Act
            count.value = 3;

            // Assert
            expect([before, pairs.value]).toEqual([[[0, "a"]], [[0, "a"], [1, "a"], [2, "a"]]]);
        });

        it("should give the work lists of its own each time", () => {
            // Arrange
            const x = new LiveVariable(1);
            const still = [5];
            const lengths: number[] = [];
            const results = over({ x: [x], still }, ({ still: mine = [] }) => {
                mine.push(6);
                lengths.push(mine.length);
                return mine;
            });

            // Act
            [1, 2, 3].forEach(value => {
                x.value = value;
                expect(results.value).toEqual([5, 6]);
            });

            // Assert
            expect([lengths, still]).toEqual([[2, 2, 2], [5]]);
        });

        it("should hand on whole what the work follows by itself", () => {
            // Arrange
            const [pose, link] = [new Clock(), new LiveVariable("hand")];
            const work = vi.fn(({ link: links = [], pose: poses = [] }: Record<string, unknown[]>) => [...links, ...poses]);

            // Act
            const direct = over({ pose: [pose], link: ["foot"] }, work, { follows: ["pose"] });
            const lifted = over({ pose: [pose], link: [link] }, work, { follows: ["pose"] });

            // Assert
            expect([direct, lifted.value]).toEqual([["foot", pose], ["hand", pose]]);
        });

        it("should keep the last results until those of work that takes a while are there", async () => {
            // Arrange
            const width = new LiveVariable(1);
            const boxes = over({ width: [width] }, async ({ width: widths = [] }) => {
                await settled();
                return widths.map(each => `box ${String(each)}`);
            });
            const following = scene.follow(() => { void boxes.value; });
            const before = boxes.ready;
            await following.firstDone();

            // Act
            width.value = 2;
            const meanwhile = boxes.value;
            await settled();
            await settled();

            // Assert
            expect([before, meanwhile, boxes.value]).toEqual([false, ["box 1"], ["box 2"]]);
        });

        it("should give nothing while the work fails, tell why, and go on once it succeeds", async () => {
            // Arrange
            const width = new LiveVariable(0);
            const boxOf = (value: unknown): string => {
                if (value === 0) {
                    throw new Error("a box needs a width");
                }
                return `box ${String(value)}`;
            };
            const atOnce = over({ width: [width] }, ({ width: widths = [] }) => widths.map(boxOf));
            const later = over({ width: [width] }, async ({ width: widths = [] }) => {
                await settled();
                return widths.map(boxOf);
            });
            const after = over({ box: [atOnce] }, ({ box = [] }) => box.map(each => `${String(each)}, painted`));
            const failed = [atOnce.value, await later.firstAnswer(), after.value];
            const why = told.splice(0).map(error => (error as Error).message);

            // Act
            width.value = 4;

            // Assert
            await later.firstAnswer();
            await settled();
            expect([failed, why]).toEqual([[[], [], []], ["a box needs a width", "a box needs a width"]]);
            expect([atOnce.value, later.value, after.value, told]).toEqual([["box 4"], ["box 4"], ["box 4, painted"], [undefined, undefined]]);
        });

        it("should wait for an item that is not there yet, and take work that gives no list for work without results", async () => {
            // Arrange
            const shape = new LiveResult(async () => {
                await settled();
                return "shape";
            });
            const moved = over({ shape: [shape] }, ({ shape: shapes = [] }) => shapes.map(each => `${String(each)}, moved`));
            const silent = over({ time: [new Clock()] }, () => undefined);

            // Act
            const before = moved.ready;
            const first = await moved.firstAnswer();

            // Assert
            expect([before, first, silent.value, told]).toEqual([false, ["shape, moved"], [], []]);
        });
    });

    describe("what results leave behind", () => {
        it("should free a replaced result, but none that was given or is still a result", () => {
            // Arrange
            const [first, second] = [new LiveVariable("a"), new LiveVariable("given")];
            const freed: unknown[] = [];
            const results = over({ first: [first], second: [second] }, ({ first: made = [], second: given = [] }) => [`made of ${String(made[0])}`, "always", ...given], { free: result => { freed.push(result); } });
            const using = over({ results: [results] }, ({ results: all = [] }) => all);
            expect(using.value).toHaveLength(3);

            // Act
            first.value = "b";
            expect(results.value).toContain("made of b");
            const whileUsed = [...freed];
            expect(using.value).toContain("made of b");
            const whenReplaced = [...freed];
            using.end();
            results.end();

            // Assert
            expect([whileUsed, whenReplaced, freed]).toEqual([[], ["made of a"], ["made of a", "made of b", "always"]]);
        });

        it("should give back what a kernel made for a replaced result", async () => {
            // Arrange
            const asked: GivenBackObjects[] = [];
            const kernel = new AnsweredObjects("occ-shape", given => {
                asked.push(given);
                return Promise.resolve({ epoch: 1 });
            });
            scene.letsGoOf(kernel);
            const width = new LiveVariable(0);
            const boxes = over({ width: [width] }, async ({ width: widths = [] }) => {
                const call = kernel.sent();
                await Promise.resolve();
                const made = widths.map(hash => ({ type: "occ-shape", hash: hash as number }));
                kernel.received(made, call);
                return made;
            });
            scene.follow(() => { void boxes.value; });
            await settled();

            // Act
            for (const hash of [1, 2, 3, 4, 5]) {
                width.value = hash;
                await frame();
                await frame();
            }

            // Assert
            expect(asked.flatMap(({ objects }) => objects.map(({ hash }) => hash))).toEqual([2, 3, 4]);
            expect(boxes.value).toEqual([{ type: "occ-shape", hash: 5 }]);
        });

        it("should be worked out no more once it is ended, by itself or with the scene", async () => {
            // Arrange
            const x = new LiveVariable(1);
            const work = vi.fn(({ x: values = [] }: Record<string, unknown[]>) => values);
            const [ended, cleared] = [over({ x: [x] }, work), over({ x: [x] }, work)];
            expect([ended.value, cleared.value]).toEqual([[1], [1]]);

            // Act
            ended.end();
            scene.clear();
            x.value = 2;

            // Assert
            expect([ended.ready, cleared.ready, work.mock.calls.length]).toEqual([false, false, 2]);
            await expect(ended.firstAnswer()).rejects.toThrow();
        });
    });

    it("should be written to JSON as the same thing whatever is in it now", () => {
        // Arrange
        const items = new LiveItems(() => { throw new Error("read"); });

        // Act
        const written = JSON.stringify([items, new LiveVariable({ x: 1 })]);

        // Assert
        expect(written).toBe("[\"a list that changes\",{\"x\":1}]");
    });
});
