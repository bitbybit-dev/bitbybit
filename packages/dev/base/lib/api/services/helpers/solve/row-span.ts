import type { DirectionInRows, RepeatedRow } from "./solve-types";
import { addRow, filledColumns, rowsProduct, solveFactored } from "./dense-rows";
import { CLOSE_SHARE, FELT_SHARE, REPEATED_SHARE } from "./solve.constants";

export class RowSpan {
    readonly independent: number[] = [];
    readonly repeated: RepeatedRow[] = [];
    readonly lengths: Float64Array;
    private readonly rows: Float64Array;
    private readonly factor: Float64Array;
    private readonly starts: number[] = [];

    constructor(rows: Float64Array, private readonly count: number, private readonly width: number, private readonly apart = REPEATED_SHARE) {
        this.rows = rows.slice();
        this.lengths = new Float64Array(count);
        this.factor = new Float64Array(count * count);
        const filled = new Int32Array(width);
        for (let row = 0; row < count; row++) {
            this.takeIn(row, filled);
        }
    }

    split(direction: Float64Array): DirectionInRows {
        const { rows, width, count, factor, independent } = this;
        const left = direction.slice();
        const shares = new Float64Array(independent.length);
        for (let round = 0; round < 2; round++) {
            const seen = Float64Array.from(independent, row => rowsProduct(rows, row, left, 0, width));
            solveFactored(factor, count, seen, seen.length);
            independent.forEach((row, at) => {
                addRow(left, 0, rows, row, -seen[at]!, width);
                shares[at] = shares[at]! + seen[at]!;
            });
        }
        return { left, shares: independent.map((row, at) => ({ row, share: shares[at]! })) };
    }

    private takeIn(row: number, filled: Int32Array): void {
        const { rows, count, width, factor, independent, starts, lengths } = this;
        const length = Math.sqrt(rowsProduct(rows, row, rows, row, width));
        lengths[row] = length;
        for (let column = row * width; column < (row + 1) * width; column++) {
            rows[column] = length === 0 ? 0 : rows[column]! / length;
        }
        const columns = filledColumns(rows, row, width, filled);
        const at = independent.length;
        let rest = length === 0 ? 0 : 1;
        let start = at;
        for (let other = 0; other < at; other++) {
            const to = independent[other]! * width;
            let sum = 0;
            for (let index = 0; index < columns; index++) {
                sum += rows[row * width + filled[index]!]! * rows[to + filled[index]!]!;
            }
            start = sum !== 0 && start === at ? other : start;
            for (let k = Math.max(start, starts[other]!); k < other; k++) {
                sum -= factor[at * count + k]! * factor[other * count + k]!;
            }
            const share = other < start ? 0 : sum / factor[other * count + other]!;
            factor[at * count + other] = share;
            rest -= share * share;
        }
        if (rest < CLOSE_SHARE) {
            const { left, shares } = this.split(rows.slice(row * width, (row + 1) * width));
            rest = rowsProduct(left, 0, left, 0, width);
            if (rest <= this.apart * this.apart) {
                this.repeated.push({ row, shares: shares.filter(({ share }) => Math.abs(share) > FELT_SHARE) });
                return;
            }
        }
        factor[at * count + at] = Math.sqrt(rest);
        independent.push(row);
        starts.push(start);
    }
}
