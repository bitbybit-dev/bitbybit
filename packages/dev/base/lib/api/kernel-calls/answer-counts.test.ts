import { describe, expect, it } from "vitest";
import { AnswerCounts } from "./answer-counts";

describe("the counts of answers", () => {
    it("should count an answer once for each object it named, a number and its text being one key", () => {
        // Arrange
        const counts = new AnswerCounts();

        // Act
        counts.count([7, "7", "other"]);
        counts.count([7]);

        // Assert
        expect([7, "7", "other", "never"].map(hash => counts.of(hash))).toEqual([2, 2, 1, 0]);
    });

    it("should forget every count and begin an epoch no other cache had when it is cleared", () => {
        // Arrange
        const counts = new AnswerCounts();
        counts.count(["a"]);
        const epochs = [counts.epoch, new AnswerCounts().epoch];

        // Act
        counts.clear();

        // Assert
        expect(counts.of("a")).toBe(0);
        expect(new Set([...epochs, counts.epoch, new AnswerCounts().epoch]).size).toBe(4);
    });
});
