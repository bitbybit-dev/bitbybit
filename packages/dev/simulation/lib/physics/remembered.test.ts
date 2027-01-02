import { describe, expect, it } from "vitest";
import type { PlayedRow } from "./physics-types";
import { KEPT_NUMBERS, ROW_NUMBERS } from "./physics.constants";
import { Remembered } from "./remembered";

const ROWS_KEPT = 4;
const WIDE = KEPT_NUMBERS / ROWS_KEPT - ROW_NUMBERS;

const rowAt = (time: number, count = 1, forces: readonly number[] = []): PlayedRow => ({ time, values: new Float64Array(count).fill(time), forces });

const shortened = (...values: number[]): Float32Array => Float32Array.from(values);

const filledTo = (last: number, count: number): Remembered => {
    const remembered = new Remembered();
    for (let time = 0; time <= last; time++) {
        remembered.addRow(rowAt(time, count));
        remembered.addState({ time, state: Float64Array.of(time) });
    }
    return remembered;
};

describe("what a live scene remembers", () => {
    it("should begin at zero while nothing was added", () => {
        // Arrange
        const remembered = new Remembered();

        // Act
        const { earliest } = remembered;

        // Assert
        expect(earliest).toBe(0);
    });

    it("should keep every row until they hold more numbers than it keeps, and drop the older half then", () => {
        // Arrange
        const full = filledTo(ROWS_KEPT - 1, WIDE);
        const before = full.earliest;

        // Act
        full.addRow(rowAt(ROWS_KEPT, WIDE));

        // Assert
        expect([before, full.earliest, full.latest.time]).toStrictEqual([0, 3, 4]);
        expect(full.around(3.5, []).map(row => row?.time)).toStrictEqual([3, 4]);
    });

    it("should count what a row takes beside its numbers, so a small scene is not kept for ever", () => {
        // Arrange
        const remembered = new Remembered();
        const most = Math.floor(KEPT_NUMBERS / (ROW_NUMBERS + 1));
        for (let time = 0; time < most; time++) {
            remembered.addRow(rowAt(time));
        }
        const before = remembered.earliest;

        // Act
        remembered.addRow(rowAt(most));

        // Assert
        expect([before, remembered.earliest > 0]).toStrictEqual([0, true]);
    });

    it("should keep the forces of a row with it", () => {
        // Arrange
        const remembered = new Remembered();

        // Act
        remembered.addRow(rowAt(0, 1, [150, 0.1]));

        // Assert
        expect(remembered.latest.forces).toStrictEqual([150, 0.1]);
    });

    it("should go on from the state at its earliest row once older ones are dropped", () => {
        // Arrange
        const remembered = filledTo(ROWS_KEPT - 1, WIDE);

        // Act
        remembered.addRow(rowAt(ROWS_KEPT, WIDE));

        // Assert
        expect([0, 2.9, 3, 9].map(time => remembered.stateBefore(time)?.time)).toStrictEqual([3, 3, 3, 3]);
    });

    it.each([
        ["between two of its rows", 1.5, [1, 2]],
        ["at a row", 2, [2, 3]],
        ["between its last row and the ones played last", 3.25, [3, 3.5]],
        ["between the ones played last", 3.6, [3.5, 3.75]],
        ["at the last of them", 3.75, [3.75, 3.75]],
    ])("should find the rows around a time %s", (_case, time, expected) => {
        // Arrange
        const remembered = filledTo(3, 1);

        // Act
        const around = remembered.around(time, [rowAt(3.5), rowAt(3.75)]);

        // Assert
        expect(around.map(row => row.time)).toStrictEqual(expected);
    });

    it("should give the row played last where it remembers none", () => {
        // Arrange
        const last = rowAt(5);

        // Act
        const around = new Remembered().around(4, [last]);

        // Assert
        expect(around).toStrictEqual([last, last]);
    });

    it("should forget what came after a moment", () => {
        // Arrange
        const remembered = filledTo(3, 1);

        // Act
        remembered.goBackTo(rowAt(1.5));

        // Assert
        expect(remembered.latest).toStrictEqual({ time: 1, values: shortened(1), forces: [] });
        expect(remembered.stateBefore(3)).toStrictEqual({ time: 1, state: Float64Array.of(1) });
    });

    it("should begin at the moment it goes back to when every row came after it", () => {
        // Arrange
        const remembered = filledTo(ROWS_KEPT - 1, WIDE);
        remembered.addRow(rowAt(ROWS_KEPT, WIDE));

        // Act
        remembered.goBackTo(rowAt(2.5));

        // Assert
        expect([remembered.earliest, remembered.latest]).toStrictEqual([2.5, { time: 2.5, values: shortened(2.5), forces: [] }]);
    });
});
