import type * as Inputs from "../../../inputs";
import type { SingularRows } from "./solve-types";
import { DEPENDENT_SHARE, LEAST_PIVOT, MOST_SWEEPS, ONLY_ROUNDING, ORTHOGONAL_SHARE, STEADY_SHARE } from "./solve.constants";

const ORTHOGONAL_ROUNDS = 2;

export const rowsProduct = (a: Float64Array, aRow: number, b: Float64Array, bRow: number, width: number): number => {
    let sum = 0;
    const aStart = aRow * width;
    const bStart = bRow * width;
    for (let column = 0; column < width; column++) {
        sum += a[aStart + column]! * b[bStart + column]!;
    }
    return sum;
};

export const addRow = (target: Float64Array, targetRow: number, source: Float64Array, sourceRow: number, share: number, width: number): void => {
    const to = targetRow * width;
    const from = sourceRow * width;
    for (let column = 0; column < width; column++) {
        target[to + column] = target[to + column]! + share * source[from + column]!;
    }
};

export const squaredRow = (basis: Float64Array, reached: Float64Array, count: number, width: number, wanted: number, mixes?: Float64Array): number => {
    const before = Math.sqrt(rowsProduct(basis, count, basis, count, width));
    if (before === 0) {
        return 0;
    }
    let rest = wanted;
    mixes?.fill(0, count * width, (count + 1) * width);
    for (let round = 0; round < ORTHOGONAL_ROUNDS; round++) {
        for (let row = 0; row < count; row++) {
            const share = rowsProduct(basis, count, basis, row, width);
            addRow(basis, count, basis, row, -share, width);
            rest -= share * reached[row]!;
            if (mixes !== undefined) {
                mixes[count * width + row] = mixes[count * width + row]! + share;
            }
        }
    }
    const left = Math.sqrt(rowsProduct(basis, count, basis, count, width));
    if (!(left > DEPENDENT_SHARE * before)) {
        return 0;
    }
    for (let column = 0; column < width; column++) {
        basis[count * width + column] = basis[count * width + column]! / left;
    }
    reached[count] = rest / left;
    if (mixes !== undefined) {
        mixes[count * width + count] = left;
    }
    return left;
};

const firstFilled = (matrix: Float64Array, start: number, before: number): number => {
    let column = 0;
    while (column < before && matrix[start + column] === 0) {
        column++;
    }
    return column;
};

export const factorInPlace = (matrix: Float64Array, size: number): boolean => {
    let isPositive = true;
    const starts = new Int32Array(size);
    for (let row = 0; row < size; row++) {
        const first = firstFilled(matrix, row * size, row);
        starts[row] = first;
        for (let column = first; column <= row; column++) {
            let sum = matrix[row * size + column]!;
            for (let k = Math.max(first, starts[column]!); k < column; k++) {
                sum -= matrix[row * size + k]! * matrix[column * size + k]!;
            }
            isPositive &&= row !== column || sum > LEAST_PIVOT;
            matrix[row * size + column] = row === column ? Math.sqrt(Math.max(sum, LEAST_PIVOT)) : sum / matrix[column * size + column]!;
        }
    }
    return isPositive;
};

export const solveFactored = (factor: Float64Array, size: number, values: Float64Array, used = size): void => {
    for (let row = 0; row < used; row++) {
        let sum = values[row]!;
        for (let k = 0; k < row; k++) {
            sum -= factor[row * size + k]! * values[k]!;
        }
        values[row] = sum / factor[row * size + row]!;
    }
    for (let row = used - 1; row >= 0; row--) {
        let sum = values[row]!;
        for (let k = row + 1; k < used; k++) {
            sum -= factor[k * size + row]! * values[k]!;
        }
        values[row] = sum / factor[row * size + row]!;
    }
};

export const filledColumns = (rows: Float64Array, row: number, width: number, filled: Int32Array): number => {
    let count = 0;
    for (let column = 0; column < width; column++) {
        if (rows[row * width + column] !== 0) {
            filled[count++] = column;
        }
    }
    return count;
};

const productsWithEarlier = (rows: Float64Array, row: number, width: number, filled: Int32Array, into: Float64Array, start: number): void => {
    const from = row * width;
    const count = filledColumns(rows, row, width, filled);
    for (let other = 0; other <= row; other++) {
        const to = other * width;
        let sum = 0;
        for (let at = 0; at < count; at++) {
            const column = filled[at]!;
            sum += rows[from + column]! * rows[to + column]!;
        }
        into[start + other] = sum;
    }
};

const addStepAlongRows = (rows: Float64Array, count: number, width: number, misses: Float64Array, damping: number, matrix: Float64Array, right: Float64Array, step: Float64Array): void => {
    const filled = new Int32Array(width);
    for (let row = 0; row < count; row++) {
        productsWithEarlier(rows, row, width, filled, matrix, row * count);
        matrix[row * (count + 1)] = matrix[row * (count + 1)]! + damping;
        right[row] = misses[row]!;
    }
    factorInPlace(matrix, count);
    solveFactored(matrix, count, right);
    for (let row = 0; row < count; row++) {
        addRow(step, 0, rows, row, right[row]!, width);
    }
};

const rowsSaying = (rows: Float64Array, count: number, width: number): number => {
    let saying = 0;
    for (let row = 0; row < count; row++) {
        saying += rowsProduct(rows, row, rows, row, width) > 0 ? 1 : 0;
    }
    return saying;
};

const hasUnheldDirection = (factor: Float64Array, size: number): boolean => {
    for (let row = 0; row < size; row++) {
        const pivot = factor[row * (size + 1)]!;
        if (pivot * pivot <= STEADY_SHARE * rowsProduct(factor, row, factor, row, size)) {
            return true;
        }
    }
    return false;
};

export const addDampedStep = (rows: Float64Array, count: number, width: number, misses: Float64Array, damping: number, matrix: Float64Array, right: Float64Array, step: Float64Array): void => {
    if (rowsSaying(rows, count, width) <= width) {
        addStepAlongRows(rows, count, width, misses, damping, matrix, right, step);
        return;
    }
    matrix.fill(0, 0, width * width);
    right.fill(0, 0, width);
    for (let row = 0; row < count; row++) {
        const start = row * width;
        for (let column = 0; column < width; column++) {
            const entry = rows[start + column]!;
            if (entry !== 0) {
                right[column] = right[column]! + entry * misses[row]!;
                for (let other = 0; other <= column; other++) {
                    matrix[column * width + other] = matrix[column * width + other]! + entry * rows[start + other]!;
                }
            }
        }
    }
    for (let column = 0; column < width; column++) {
        matrix[column * width + column] = matrix[column * width + column]! + damping;
    }
    factorInPlace(matrix, width);
    if (hasUnheldDirection(matrix, width)) {
        addStepAlongRows(rows, count, width, misses, damping, matrix, right, step);
        return;
    }
    solveFactored(matrix, width, right);
    for (let column = 0; column < width; column++) {
        step[column] = step[column]! + right[column]!;
    }
};

export const singularRows = (rows: Float64Array, count: number, width: number, within = ORTHOGONAL_SHARE): SingularRows => {
    const mixes = Float64Array.from({ length: count * count }, (_, at) => (at % (count + 1) === 0 ? 1 : 0));
    const turned = rows.slice(0, count * width);
    for (let sweep = 0, isSquare = false; sweep < MOST_SWEEPS && !isSquare; sweep++) {
        isSquare = true;
        for (let first = 0; first < count - 1; first++) {
            for (let second = first + 1; second < count; second++) {
                const a = rowsProduct(turned, first, turned, first, width);
                const b = rowsProduct(turned, second, turned, second, width);
                const shared = rowsProduct(turned, first, turned, second, width);
                if (Math.abs(shared) > within * Math.sqrt(a * b)) {
                    isSquare = false;
                    turnPair(turned, first, second, width, a, b, shared, mixes, count);
                }
            }
        }
    }
    const sizes = Float64Array.from({ length: count }, (_, row) => Math.sqrt(rowsProduct(turned, row, turned, row, width)));
    const order = Array.from(sizes.keys()).sort((first, second) => sizes[second]! - sizes[first]!);
    const rowsOf = (source: Float64Array, length: number): Float64Array => Float64Array.from({ length: count * length }, (_, at) => source[order[Math.floor(at / length)]! * length + at % length]!);
    return { sizes: Float64Array.from(order, row => sizes[row]!), shares: rowsOf(mixes, count), turned: rowsOf(turned, width) };
};

const turnPair = (turned: Float64Array, first: number, second: number, width: number, a: number, b: number, shared: number, mixes: Float64Array, count: number): void => {
    const ratio = (b - a) / (2 * shared);
    const tangent = (ratio >= 0 ? 1 : -1) / (Math.abs(ratio) + Math.sqrt(1 + ratio * ratio));
    const cosine = 1 / Math.sqrt(1 + tangent * tangent);
    const sine = cosine * tangent;
    turnRows(turned, first, second, width, cosine, sine);
    turnRows(mixes, first, second, count, cosine, sine);
};

const turnRows = (rows: Float64Array, first: number, second: number, width: number, cosine: number, sine: number): void => {
    for (let column = 0; column < width; column++) {
        const a = rows[first * width + column]!;
        const b = rows[second * width + column]!;
        rows[first * width + column] = cosine * a - sine * b;
        rows[second * width + column] = sine * a + cosine * b;
    }
};

const unitBelow = (largest: number): number => (largest === 0 ? 1 : 2 ** Math.floor(Math.log2(largest)));

export const singularValues = (rows: readonly (readonly number[])[]): Inputs.Math.SingularValues => {
    const width = rows[0]?.length ?? 0;
    const table = Float64Array.from(rows.flat());
    const unit = unitBelow(table.reduce((most, entry) => Math.max(most, Math.abs(entry)), 0));
    const { sizes, shares, turned } = singularRows(table.map(entry => entry / unit), rows.length, width);
    const seen = ONLY_ROUNDING * (sizes[0] ?? 0);
    const kept = Array.from(sizes, size => (size > seen ? size : 0));
    const rowOf = (source: Float64Array, row: number, length: number): number[] => Array.from(source.subarray(row * length, (row + 1) * length));
    return {
        sizes: kept.map(size => size * unit),
        left: kept.map((_, row) => rowOf(shares, row, rows.length)),
        right: kept.map((size, row) => rowOf(turned, row, width).map(part => (size === 0 ? 0 : part / size))),
    };
};
