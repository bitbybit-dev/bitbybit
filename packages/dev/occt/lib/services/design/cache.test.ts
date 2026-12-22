import { describe, it, expect, beforeAll, vi } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { DesignOutcome } from "./cache";
import { KEPT_ANSWERS } from "./constants";
import { DesignCache, hashBytes, hashText, stableJson } from "./cache";
import { release } from "../base/release";

describe("design cache", () => {
    let kernel: BitbybitOcctModule;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
    }, 120_000);

    const outcome = (): DesignOutcome & { shape: TopoDS_Shape } => ({ kind: "body", shape: new kernel.TopoDS_Shape(), names: [] });

    it("should hand back what it keeps and count it", () => {
        // Arrange
        const cache = new DesignCache(4);
        const kept = outcome();
        cache.keep("a", kept);

        // Act
        const found = cache.take("a");
        const missing = cache.take("b");

        // Assert
        expect(found).toBe(kept);
        expect(missing).toBeUndefined();
        expect(cache.size).toBe(1);
    });

    it("should free the least recently used outcomes beyond its capacity, never one in use", () => {
        // Arrange
        const cache = new DesignCache(2);
        const [a, b, c, d] = [outcome(), outcome(), outcome(), outcome()];
        cache.keep("a", a);
        cache.keep("b", b);
        cache.keep("c", c);
        cache.keep("d", d);
        cache.take("a");

        // Act
        cache.trim(new Set(["b"]));

        // Assert
        expect(cache.size).toBe(2);
        expect(cache.take("c")).toBeUndefined();
        expect(cache.take("d")).toBeUndefined();
        expect([a.shape.isDeleted(), b.shape.isDeleted(), c.shape.isDeleted(), d.shape.isDeleted()]).toEqual([false, false, true, true]);
    });

    it("should keep more than its capacity when a build used them all", () => {
        // Arrange
        const cache = new DesignCache(1);
        cache.keep("a", outcome());
        cache.keep("b", outcome());

        // Act
        cache.trim(new Set(["a", "b"]));

        // Assert
        expect(cache.size).toBe(2);
    });

    it("should free every shape on clear, and free a shape only once", () => {
        // Arrange
        const cache = new DesignCache(4);
        const kept = outcome();
        cache.keep("a", kept);

        // Act
        cache.clear();
        release(kept.shape);

        // Assert
        expect(cache.size).toBe(0);
        expect(kept.shape.isDeleted()).toBe(true);
    });

    describe("answers about a body", () => {
        it("should ask once for each question of each body, however the question's keys are ordered, and hand out a list of its own every time", () => {
            // Arrange
            const cache = new DesignCache(4);
            const answer = vi.fn(() => [3, 1, 2]);

            // Act
            const first = cache.answersOf("a")(["select", { count: 3, point: [0, 0, 0] }], answer);
            first.push(9);
            const again = cache.answersOf("a")(["select", { point: [0, 0, 0], count: 3 }], answer);
            again.reverse();
            const third = cache.answersOf("a")(["select", { point: [0, 0, 0], count: 3 }], answer);

            // Assert
            expect(third).toEqual([3, 1, 2]);
            expect(answer).toHaveBeenCalledTimes(1);
            cache.answersOf("a")(["select", { count: 4, point: [0, 0, 0] }], answer);
            cache.answersOf("b")(["select", { count: 3, point: [0, 0, 0] }], answer);
            expect(answer).toHaveBeenCalledTimes(3);
        });

        it("should keep no answer that failed", () => {
            // Arrange
            const answers = new DesignCache(4).answersOf("a");

            // Act & Assert
            expect(() => answers(["select"], () => { throw new Error("refused"); })).toThrow("refused");
            expect(answers(["select"], () => [1])).toEqual([1]);
        });

        it("should drop the answers used longest ago past the most it keeps", () => {
            // Arrange
            const cache = new DesignCache(4);
            const answers = cache.answersOf("a");
            const answer = vi.fn(() => [1]);
            for (let at = 0; at < KEPT_ANSWERS; at++) {
                answers([at], () => [at]);
            }

            // Act
            answers([0], answer);
            answers(["one more"], () => [1]);

            // Assert
            expect(answers([0], answer)).toEqual([0]);
            expect(answer).not.toHaveBeenCalled();
            answers([1], answer);
            expect(answer).toHaveBeenCalledTimes(1);
        });

        it.each(["clear", "forget"] as const)("should drop every answer on %s", drop => {
            // Arrange
            const cache = new DesignCache(4);
            cache.answersOf("a")(["select"], () => [1]);

            // Act
            cache[drop]();

            // Assert
            expect(cache.answersOf("a")(["select"], () => [2])).toEqual([2]);
        });
    });

    it("should write equal values the same way whatever their key order, leaving out undefined properties", () => {
        // Act
        const first = stableJson({ b: [1, { d: 2, c: undefined }], a: "x" });
        const second = stableJson({ a: "x", b: [1, { d: 2 }] });

        // Assert
        expect(first).toBe("{\"a\":\"x\",\"b\":[1,{\"d\":2}]}");
        expect(second).toBe(first);
        expect(stableJson(undefined)).toBe("null");
    });

    it("should hash text to its cyrb53 number in base 36, and bytes as the text they spell", () => {
        // Act
        const hashes = [hashText("plate"), hashText("plate"), hashText("plates"), hashText("")];
        const fromBytes = hashBytes(new TextEncoder().encode("plate"));

        // Assert
        expect(hashes).toEqual(["20hqibyscq0", "20hqibyscq0", "29kns1zival", "wvjl67o803"]);
        expect(fromBytes).toBe("20hqibyscq0");
    });
});
