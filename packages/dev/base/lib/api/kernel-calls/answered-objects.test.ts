import { beforeEach, describe, expect, it } from "vitest";
import { AnswerCounts } from "./answer-counts";
import { AnsweredObjects } from "./answered-objects";
import type { GivenBackObjects, KernelObjectReference } from "./answered-objects-types";

const SHAPE = "occ-shape";

const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

describe("the objects a worker answered with", () => {
    let kept: Set<string>;
    let counts: AnswerCounts;
    let asked: GivenBackObjects[];
    let isRefusing: boolean;
    let answered: AnsweredObjects;

    const call = (...hashes: string[]): KernelObjectReference[] => {
        const number = answered.sent();
        hashes.forEach(hash => kept.add(hash));
        counts.count(hashes);
        const answer = hashes.map(hash => ({ type: SHAPE, hash }));
        answered.received(answer, number);
        return answer;
    };

    const learnTheEpoch = async (): Promise<void> => {
        const mark = answered.mark();
        answered.hold(call("first"), mark)();
        await settled();
        kept.delete("first");
        asked = [];
    };

    const emptyTheCache = (): void => {
        kept.clear();
        counts.clear();
    };

    beforeEach(() => {
        kept = new Set();
        counts = new AnswerCounts();
        asked = [];
        isRefusing = false;
        answered = new AnsweredObjects(SHAPE, async given => {
            await Promise.resolve();
            asked.push(given);
            if (isRefusing) {
                throw new Error("'deleteUnshared' is not a call this worker knows");
            }
            if (given.epoch === counts.epoch) {
                given.objects.filter(object => counts.of(object.hash) === object.answers).forEach(object => kept.delete(String(object.hash)));
            }
            return { epoch: counts.epoch };
        });
    });

    it("should be deleted once their holder has let go of them", async () => {
        // Arrange
        await learnTheEpoch();
        const letGo = answered.hold({ faces: call("a", "b") }, answered.mark() - 1);
        const whileHeld = [...kept];

        // Act
        letGo();
        await settled();

        // Assert
        expect([whileHeld, [...kept]]).toEqual([["a", "b"], []]);
    });

    it("should only ask for the epoch the first time, as nothing was counted in one yet", async () => {
        // Act
        answered.hold(call("a"), answered.mark())();
        const mark = answered.mark();
        answered.hold(call("b"), mark)();
        await settled();

        // Assert
        expect(asked).toEqual([{ epoch: undefined, objects: [] }]);
    });

    it("should stay while somebody else was handed the same object, before or after", async () => {
        // Arrange
        await learnTheEpoch();
        call("before");
        const mark = answered.mark();
        const letGo = [answered.hold(call("before"), mark), answered.hold(call("after"), mark)];
        call("after");

        // Act
        letGo.forEach(go => { go(); });
        await settled();

        // Assert
        expect([...kept]).toEqual(["before", "after"]);
    });

    it("should be deleted once every holder of an identical call has let go of its answer", async () => {
        // Arrange
        await learnTheEpoch();
        const mark = answered.mark();
        const letGo = [answered.hold(call("same"), mark), answered.hold(call("same"), mark)];

        // Act
        letGo[0]!();
        await settled();
        const afterOne = [...kept];
        letGo[1]!();
        await settled();

        // Assert
        expect([afterOne, [...kept]]).toEqual([["same"], []]);
    });

    it("should be deleted again after they were made again", async () => {
        // Arrange
        await learnTheEpoch();
        const round = async (): Promise<number> => {
            const mark = answered.mark();
            const letGo = answered.hold(call("again"), mark);
            letGo();
            await settled();
            return kept.size;
        };

        // Act
        const left = [await round(), await round(), await round()];

        // Assert
        expect(left).toEqual([0, 0, 0]);
    });

    it("should stay when they were made before the mark, as others made them", async () => {
        // Arrange
        await learnTheEpoch();
        const made = call("made elsewhere");
        const mark = answered.mark();

        // Act
        answered.hold(made, mark)();
        answered.hold(made, mark)();
        await settled();

        // Assert
        expect([...kept]).toEqual(["made elsewhere"]);
    });

    it("should stay while a later value passes them on", async () => {
        // Arrange
        await learnTheEpoch();
        const made = call("passed on");
        const letGoOfTheFirst = answered.hold(made, 0);
        const letGoOfTheSecond = answered.hold({ shape: made[0], again: made[0] }, answered.mark());

        // Act
        letGoOfTheFirst();
        await settled();
        const whilePassedOn = [...kept];
        letGoOfTheSecond();
        await settled();

        // Assert
        expect([whilePassedOn, [...kept]]).toEqual([["passed on"], []]);
    });

    it("should stay when the cache was emptied since, as what is there now is another's", async () => {
        // Arrange
        await learnTheEpoch();
        const mark = answered.mark();
        const letGo = answered.hold(call("a"), mark);
        emptyTheCache();
        kept.add("a");
        counts.count(["a"]);

        // Act
        letGo();
        await settled();
        const letGoOfAnother = answered.hold(call("b"), answered.mark() - 1);
        letGoOfAnother();
        await settled();

        // Assert
        expect([...kept]).toEqual(["a"]);
    });

    it("should not be asked about again once the worker refused, until another worker takes over", async () => {
        // Arrange
        await learnTheEpoch();
        isRefusing = true;
        const round = async (): Promise<void> => {
            const mark = answered.mark();
            answered.hold(call("a"), mark)();
            await settled();
        };

        // Act
        await round();
        await round();
        const whileRefused = asked.length;
        isRefusing = false;
        answered.reset();
        await round();

        // Assert
        expect([whileRefused, asked.length, asked.at(-1)]).toEqual([1, 2, { epoch: undefined, objects: [] }]);
    });

    it("should not be noted before anybody marks", async () => {
        // Arrange
        const made = call("a");

        // Act
        answered.hold(made, 0)();
        await settled();

        // Assert
        expect(asked).toEqual([]);
    });
});
