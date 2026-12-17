const COORDINATES = 3;
const Y = 1;
const Z = 2;
const UNSEEN = -1;

export interface SparseRows {
    readonly rowStart: ArrayLike<number>;
    readonly column: ArrayLike<number>;
    readonly weight: ArrayLike<number>;
}

export interface CompressedRows extends SparseRows {
    readonly rowStart: Int32Array;
    readonly column: Int32Array;
    readonly weight: Float64Array;
}

export interface SparseRowsBuilder {
    readonly add: (column: number, weight: number) => void;
    readonly endRow: () => void;
    readonly rows: () => CompressedRows;
}

export const rowCountOf = (rows: SparseRows): number => rows.rowStart.length - 1;

export const weightedPointInto = (column: ArrayLike<number>, weight: ArrayLike<number>, from: number, to: number, points: ArrayLike<number>, output: Float32Array | Float64Array, at: number): void => {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let entry = from; entry < to; entry++) {
        const point = column[entry]! * COORDINATES;
        const share = weight[entry]!;
        x += share * points[point]!;
        y += share * points[point + Y]!;
        z += share * points[point + Z]!;
    }
    output[at] = x;
    output[at + Y] = y;
    output[at + Z] = z;
};

export const sparseRowsInto = <T extends Float32Array | Float64Array>(rows: SparseRows, points: ArrayLike<number>, output: T): T => {
    const { rowStart, column, weight } = rows;
    const count = rowCountOf(rows);
    for (let row = 0; row < count; row++) {
        weightedPointInto(column, weight, rowStart[row]!, rowStart[row + 1]!, points, output, row * COORDINATES);
    }
    return output;
};

export const sparseRowsBuilder = (): SparseRowsBuilder => {
    const rowStart: number[] = [0];
    const column: number[] = [];
    const weight: number[] = [];
    return {
        add: (index, share) => {
            column.push(index);
            weight.push(share);
        },
        endRow: () => {
            rowStart.push(column.length);
        },
        rows: () => ({ rowStart: Int32Array.from(rowStart), column: Int32Array.from(column), weight: Float64Array.from(weight) }),
    };
};

export const identityRows = (count: number): CompressedRows => ({
    rowStart: Int32Array.from({ length: count + 1 }, (_, row) => row),
    column: Int32Array.from({ length: count }, (_, row) => row),
    weight: new Float64Array(count).fill(1),
});

export const sparseRowsProduct = (left: SparseRows, right: SparseRows, columnCount: number): CompressedRows => {
    const sums = new Float64Array(columnCount);
    const seenInRow = new Int32Array(columnCount).fill(UNSEEN);
    const touched = new Int32Array(columnCount);
    const count = rowCountOf(left);
    const rowStart = new Int32Array(count + 1);
    const column: number[] = [];
    const weight: number[] = [];
    for (let row = 0; row < count; row++) {
        let found = 0;
        for (let entry = left.rowStart[row]!; entry < left.rowStart[row + 1]!; entry++) {
            const middle = left.column[entry]!;
            const share = left.weight[entry]!;
            for (let inner = right.rowStart[middle]!; inner < right.rowStart[middle + 1]!; inner++) {
                const target = right.column[inner]!;
                if (seenInRow[target] !== row) {
                    seenInRow[target] = row;
                    sums[target] = 0;
                    touched[found++] = target;
                }
                sums[target] = sums[target]! + share * right.weight[inner]!;
            }
        }
        const ordered = touched.subarray(0, found).sort();
        for (let at = 0; at < found; at++) {
            column.push(ordered[at]!);
            weight.push(sums[ordered[at]!]!);
        }
        rowStart[row + 1] = column.length;
    }
    return { rowStart, column: Int32Array.from(column), weight: Float64Array.from(weight) };
};
