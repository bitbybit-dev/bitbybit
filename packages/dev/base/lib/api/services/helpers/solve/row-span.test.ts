import { describe, expect, it } from "vitest";
import { RowSpan } from "./row-span";

const spanOf = (rows: readonly (readonly number[])[]): RowSpan => new RowSpan(Float64Array.from(rows.flat()), rows.length, rows[0]!.length);

describe("rows that say nothing new", () => {
    it("should be named with the earlier rows they are made of", () => {
        // Act
        const { independent, repeated } = spanOf([[2, 0, 0, 0], [0, 0, 5, 0], [0, 3, 0, 0], [1, 1, 0, 0], [0, 0, 0, 1]]);

        // Assert
        expect(independent).toStrictEqual([0, 1, 2, 4]);
        expect(repeated.map(({ row, shares }) => [row, shares.map(share => share.row)])).toStrictEqual([[3, [0, 2]]]);
        expect(repeated[0]!.shares.map(({ share }) => share)).toStrictEqual([expect.closeTo(Math.SQRT1_2, 12), expect.closeTo(Math.SQRT1_2, 12)]);
    });

    it("should count a row of zeros as made of nothing", () => {
        // Act
        const { independent, repeated } = spanOf([[1, 0], [0, 0]]);

        // Assert
        expect(independent).toStrictEqual([0]);
        expect(repeated).toStrictEqual([{ row: 1, shares: [] }]);
    });

    it.each([[1e-3, 2], [1e-5, 2], [1e-8, 1]])("should tell rows apart that lean away from each other by %s: %i of them", (lean, count) => {
        // Act
        const { independent } = spanOf([[1, 0, 0], [1, lean, 0]]);

        // Assert
        expect(independent).toHaveLength(count);
    });

    it("should count rows as one that lean away from each other by less than it is told to part", () => {
        // Arrange
        const rows = Float64Array.from([1, 0, 0, 1, 1e-3, 0, 1, 1, 0]);

        // Act
        const [close, apart] = [new RowSpan(rows, 3, 3, 1e-2), new RowSpan(rows, 3, 3)];

        // Assert
        expect([close.independent, apart.independent]).toStrictEqual([[0, 2], [0, 1]]);
    });

    it.each([1e-2, 1e-3, 1e-4])("should see a row repeat two that lean away from each other by only %s", lean => {
        // Arrange
        const [along, across] = [[0.3, -0.7, 0.2, 0.9, -0.4], [0.8, 0.1, -0.6, 0.3, 0.5]] as const;
        const leaning = along.map((part, at) => part + lean * across[at]!);

        // Act
        const { independent, repeated } = spanOf([along, leaning, across]);

        // Assert
        expect(independent).toStrictEqual([0, 1]);
        expect(repeated.map(({ row, shares }) => [row, shares.map(share => share.row)])).toStrictEqual([[2, [0, 1]]]);
    });

    it("should part a direction into what no row sees and a share of each row", () => {
        // Arrange
        const rows = [[1, 1, 0, 0], [0, 1, 1, 0], [1, 2, 1, 0]];
        const direction = [3, 1, 2, 5];
        const span = spanOf(rows);

        // Act
        const { left, shares } = span.split(Float64Array.from(direction));

        // Assert
        for (const row of rows) {
            expect(row.reduce((sum, part, at) => sum + part * left[at]!, 0)).toBeCloseTo(0, 14);
        }
        expect(left[3]).toBe(5);
        expect(left[0]).toBeCloseTo(4 / 3, 12);
        expect(shares.map(({ row }) => row)).toStrictEqual([0, 1]);
        direction.forEach((part, at) => expect(shares.reduce((sum, { row, share }) => sum + share * rows[row]![at]! / span.lengths[row]!, left[at]!)).toBeCloseTo(part, 12));
    });

    it("should leave nothing of a direction that two rows close to each other see", () => {
        // Arrange
        const [along, across] = [[0.3, -0.7, 0.2, 0.9, -0.4], [0.8, 0.1, -0.6, 0.3, 0.5]] as const;
        const leaning = along.map((part, at) => part + 1e-5 * across[at]!);

        // Act
        const { left } = spanOf([along, leaning]).split(Float64Array.from([0.4, 0.9, 0.2, -0.3, 0.6]));

        // Assert
        const [seenAlong, seenAcross] = [along, across].map(row => Math.abs(row.reduce((sum, part, at) => sum + part * left[at]!, 0)));
        expect(seenAlong).toBeLessThan(1e-15);
        expect(seenAcross).toBeLessThan(1e-10);
    });
});
