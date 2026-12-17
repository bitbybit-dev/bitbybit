import { describe, expect, it } from "vitest";
import { identityRows, rowCountOf, sparseRowsBuilder, sparseRowsInto, sparseRowsProduct, weightedPointInto } from "./sparse-rows";

const POINTS = [0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 8];

describe("sparse rows", () => {
    it("should build rows from entries, one row per call to end a row", () => {
        // Arrange
        const builder = sparseRowsBuilder();

        // Act
        builder.add(1, 0.5);
        builder.add(2, 0.5);
        builder.endRow();
        builder.endRow();
        builder.add(3, 1);
        builder.endRow();
        const rows = builder.rows();

        // Assert
        expect(Array.from(rows.rowStart)).toEqual([0, 2, 2, 3]);
        expect(Array.from(rows.column)).toEqual([1, 2, 3]);
        expect(Array.from(rows.weight)).toEqual([0.5, 0.5, 1]);
        expect(rowCountOf(rows)).toBe(3);
    });

    it("should weigh points into an output at the place asked, leaving the rest untouched", () => {
        // Arrange
        const output = new Float64Array([9, 9, 9, 9, 9]);

        // Act
        weightedPointInto([1, 3], [0.25, 0.75], 0, 2, POINTS, output, 1);

        // Assert
        expect(Array.from(output)).toEqual([9, 0.5, 0, 6, 9]);
    });

    it("should apply every row to the points, three numbers per row", () => {
        // Arrange
        const rows = { rowStart: [0, 1, 3], column: [2, 1, 3], weight: [1, 0.5, 0.5] };

        // Act
        const output = sparseRowsInto(rows, POINTS, new Float32Array(6));

        // Assert
        expect(Array.from(output)).toEqual([0, 4, 0, 1, 0, 4]);
    });

    it("should give identity rows that copy every point", () => {
        // Act
        const output = sparseRowsInto(identityRows(4), POINTS, new Float64Array(12));

        // Assert
        expect(Array.from(output)).toEqual(POINTS);
    });

    it("should multiply rows so that applying the product equals applying one after the other", () => {
        // Arrange
        const right = { rowStart: [0, 2, 4, 5], column: [0, 1, 1, 2, 3], weight: [0.5, 0.5, 0.25, 0.75, 1] };
        const left = { rowStart: [0, 2, 3], column: [2, 0, 1], weight: [0.5, 0.5, 1] };

        // Act
        const product = sparseRowsProduct(left, right, 4);

        // Assert
        const twice = sparseRowsInto(left, sparseRowsInto(right, POINTS, new Float64Array(9)), new Float64Array(6));
        expect(Array.from(sparseRowsInto(product, POINTS, new Float64Array(6)))).toEqual(Array.from(twice));
        expect(Array.from(product.column)).toEqual([0, 1, 3, 1, 2]);
        expect(Array.from(product.weight)).toEqual([0.25, 0.25, 0.5, 0.25, 0.75]);
    });

    it("should leave the rows it multiplies unchanged", () => {
        // Arrange
        const left = { rowStart: [0, 2], column: [1, 0], weight: [0.5, 0.5] };
        const right = identityRows(2);
        const before = JSON.stringify([left, Array.from(right.weight)]);

        // Act
        sparseRowsProduct(left, right, 2);

        // Assert
        expect(JSON.stringify([left, Array.from(right.weight)])).toBe(before);
    });
});
