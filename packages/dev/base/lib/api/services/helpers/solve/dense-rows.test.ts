import { describe, expect, it } from "vitest";
import { addDampedStep, factorInPlace, filledColumns, rowsProduct, singularRows, solveFactored, squaredRow } from "./dense-rows";

const closeTo = (received: ArrayLike<number>, expected: readonly number[], digits = 9): void => {
    expect(received).toHaveLength(expected.length);
    expected.forEach((value, at) => expect(received[at]).toBeCloseTo(value, digits));
};

describe("dense rows", () => {
    it("should square rows to the earlier ones, carry the values they give, and leave out one they already hold", () => {
        // Arrange
        const width = 3;
        const rows = [[2, 0, 0], [1, 1, 0], [5, 3, 0]];
        const wanted = [4, 5, 19];
        const basis = new Float64Array((width + 1) * width);
        const reached = new Float64Array(width + 1);

        // Act
        const found = rows.reduce((count, row, at) => {
            basis.set(row, count * width);
            return squaredRow(basis, reached, count, width, wanted[at]!) > 0 ? count + 1 : count;
        }, 0);

        // Assert
        expect(found).toBe(2);
        closeTo(basis.subarray(0, 6), [1, 0, 0, 0, 1, 0]);
        closeTo(reached.subarray(0, 2), [2, 3]);
    });

    it.each([
        ["fewer rows than columns", [[1, 0, 1], [0, 1, 1]], [3, 4]],
        ["more rows than columns", [[1, 0], [0, 1], [1, 1], [2, -1]], [1, 2, 4, 0]],
    ])("should give the damped least squares step for %s", (_, rows, misses) => {
        // Arrange
        const width = rows[0]!.length;
        const side = Math.max(rows.length, width);
        const damping = 0.1;
        const flat = Float64Array.from(rows.flat());
        const step = new Float64Array(width);
        const costOf = (move: ArrayLike<number>): number => rows.reduce((sum, _row, at) => sum + (misses[at]! - rowsProduct(flat, at, Float64Array.from(move), 0, width)) ** 2, damping * Array.from(move).reduce((sum, part) => sum + part * part, 0));

        // Act
        addDampedStep(flat, rows.length, width, Float64Array.from(misses), damping, new Float64Array(side * side), new Float64Array(side), step);

        // Assert
        const least = costOf(step);
        for (let at = 0; at < width; at++) {
            expect(costOf(step.map((part, index) => (index === at ? part + 1e-3 : part)))).toBeGreaterThan(least);
            expect(costOf(step.map((part, index) => (index === at ? part - 1e-3 : part)))).toBeGreaterThan(least);
        }
    });

    it("should not move along a way that no row holds, however many rows there are and however light the damping", () => {
        // Arrange
        const width = 3;
        const damping = 1e-14;
        const rows = Float64Array.from([1, -1, 0, 0.3, 0.4, -0.7, 0.1, 0.1, -0.2, 2, -3, 1, 0.7, -0.2, -0.5]);
        const wanted = [0.2, -0.1, -0.1];
        const count = rows.length / width;
        const misses = Float64Array.from({ length: count }, (_, row) => rowsProduct(rows, row, Float64Array.from(wanted), 0, width));
        const step = new Float64Array(width);

        // Act
        addDampedStep(rows, count, width, misses, damping, new Float64Array(count * count), new Float64Array(count), step);

        // Assert
        closeTo(step, wanted, 9);
    });

    it("should factor a matrix with gaps in its rows and solve by it, by its first rows alone too", () => {
        // Arrange
        const size = 4;
        const matrix = [[4, 0, 0, 0], [0, 9, 0, 0], [0, 3, 5, 0], [2, 0, 1, 6]];
        const whole = matrix.map((row, at) => row.map((part, column) => (column <= at ? part : matrix[column]![at]!)));
        const factor = Float64Array.from(matrix.flat());
        const goal = [1, -2, 0.5, 3];
        const timesGoal = (used: number): Float64Array => Float64Array.from({ length: size }, (_, row) => (row < used ? goal.slice(0, used).reduce((sum, part, at) => sum + whole[row]![at]! * part, 0) : 7));
        const [all, firstTwo] = [timesGoal(size), timesGoal(2)];

        // Act
        const isPositive = factorInPlace(factor, size);
        solveFactored(factor, size, all);
        solveFactored(factor, size, firstTwo, 2);

        // Assert
        expect(isPositive).toBe(true);
        closeTo(all, goal);
        closeTo(firstTwo, [1, -2, 7, 7]);
    });

    it("should tell that a matrix is not positive", () => {
        // Act
        const isPositive = factorInPlace(Float64Array.from([1, 0, 2, 1]), 2);

        // Assert
        expect(isPositive).toBe(false);
    });

    it("should list the columns of a row that hold something", () => {
        // Arrange
        const filled = new Int32Array(4).fill(-1);

        // Act
        const count = filledColumns(Float64Array.from([9, 9, 9, 9, 0, 3, 0, -1]), 1, 4, filled);

        // Assert
        expect(Array.from(filled.subarray(0, count))).toStrictEqual([1, 3]);
    });

    it("should find singular values largest first, with the unit mixes of the rows they belong to", () => {
        // Arrange
        const rows = Float64Array.from([0, 2, 0, 3, 0, 4, 0, 0, 0]);

        // Act
        const { sizes, shares } = singularRows(rows, 3, 3);

        // Assert
        closeTo(sizes, [5, 2, 0]);
        closeTo(shares.map(Math.abs), [0, 1, 0, 1, 0, 0, 0, 0, 1]);
    });

    it("should give mixes that turn slanted rows into rows square to each other, as long as the singular values", () => {
        // Arrange
        const rows = Float64Array.from([1, 2, 3, 4, 2, 1, 0, -1, 0.5, 0.5, 2, 1]);
        const [count, width] = [3, 4];

        // Act
        const { sizes, shares } = singularRows(rows, count, width);

        // Assert
        const mixed = Float64Array.from({ length: count * width }, (_, at) => rowsProduct(shares, Math.floor(at / width), Float64Array.from([0, 1, 2].map(row => rows[row * width + at % width]!)), 0, count));
        for (let row = 0; row < count; row++) {
            for (let other = 0; other < count; other++) {
                expect(rowsProduct(mixed, row, mixed, other, width)).toBeCloseTo(row === other ? sizes[row]! ** 2 : 0, 9);
            }
        }
    });
});
