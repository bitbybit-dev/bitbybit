import type { HeldMoves } from "./held-moves";
import type { MoveAim } from "./solve-types";
import { addRow, factorInPlace, rowsProduct, solveFactored } from "./dense-rows";
import { FLAT_SHARE, LEAST_PIVOT, MOST_RAISES, NUDGE, NUDGE_ROUNDS, TIGHTENED, UNFELT_BEND, UNFELT_CURVE } from "./solve.constants";

export class BentPull implements MoveAim {
    readonly curves: Float64Array;
    readonly goal: Float64Array;
    private readonly factor: Float64Array;
    private readonly free: Float64Array;
    private steepest = 0;
    private unfelt = 0;
    private shift = 0;

    constructor(private readonly width: number, private readonly held: HeldMoves) {
        this.curves = new Float64Array(width * width);
        this.goal = new Float64Array(width);
        this.factor = new Float64Array(width * width);
        this.free = new Float64Array(width);
    }

    get isBent(): boolean {
        return this.steepest > this.unfelt && this.steepest < Infinity;
    }

    begin(pullSize: number): void {
        this.unfelt = Math.max(LEAST_PIVOT, UNFELT_CURVE * pullSize);
        this.steepest = this.curves.reduce((most, curve) => Math.max(most, Math.abs(curve)), 0);
    }

    forget(): void {
        this.steepest = 0;
    }

    goBackBy(away: Float64Array): void {
        this.shift = UNFELT_BEND * this.steepest;
        this.goal.fill(0);
        addRow(this.goal, 0, away, 0, this.shift, this.width);
    }

    bringOn(share: number, find: () => boolean): void {
        this.shift = Math.max(share, FLAT_SHARE) * this.steepest;
        if (!this.isRaisedUntil(find)) {
            this.held.move.fill(0);
        }
    }

    pushOffSaddle(count: number): void {
        const { width, goal, free } = this;
        this.shift = FLAT_SHARE * this.steepest;
        if (this.isFactored(count) || !this.isRaisedUntil(() => this.isFactored(count))) {
            return;
        }
        free.fill(1);
        for (let round = 0; round < NUDGE_ROUNDS; round++) {
            this.project(free, count);
            solveFactored(this.factor, width, free);
            const length = Math.sqrt(rowsProduct(free, 0, free, 0, width));
            free.forEach((part, at) => {
                free[at] = part / length;
            });
        }
        const push = (rowsProduct(free, 0, goal, 0, width) < 0 ? -NUDGE : NUDGE) * this.shift;
        addRow(goal, 0, free, 0, push, width);
    }

    moveOn(count: number): boolean {
        const { width, free, held: { move } } = this;
        this.slopeAt(free);
        free.forEach((part, at) => {
            free[at] = -part;
        });
        this.project(free, count);
        if (!this.isFactored(count)) {
            return false;
        }
        solveFactored(this.factor, width, free);
        this.project(free, count);
        addRow(move, 0, free, 0, 1, width);
        return true;
    }

    slopeAt(slope: Float64Array): number {
        const { width, curves, goal, shift, held: { move } } = this;
        for (let at = 0; at < width; at++) {
            slope[at] = rowsProduct(curves, at, move, 0, width) + shift * move[at]! - goal[at]!;
        }
        return Math.sqrt(rowsProduct(goal, 0, goal, 0, width));
    }

    gain(): number {
        const { width, curves, goal, held: { move } } = this;
        let gain = 0;
        for (let at = 0; at < width; at++) {
            gain += move[at]! * (2 * goal[at]! - rowsProduct(curves, at, move, 0, width));
        }
        return gain;
    }

    private isRaisedUntil(isFound: () => boolean): boolean {
        for (let raise = 0; raise < MOST_RAISES; raise++) {
            if (isFound()) {
                return true;
            }
            this.shift *= TIGHTENED;
        }
        return false;
    }

    private project(row: Float64Array, count: number): void {
        const { width, held: { basis, stops } } = this;
        for (let at = 0; at < width; at++) {
            row[at] = stops[at] === 0 ? row[at]! : 0;
        }
        for (let held = 0; held < count; held++) {
            addRow(row, 0, basis, held, -rowsProduct(row, 0, basis, held, width), width);
        }
    }

    private isFactored(count: number): boolean {
        const { width, curves, factor, steepest, shift, held: { basis, stops } } = this;
        for (let row = 0; row < width; row++) {
            for (let at = 0; at < width; at++) {
                factor[row * width + at] = stops[row] === 0 && stops[at] === 0 ? curves[row * width + at]! : 0;
            }
        }
        const bent = new Float64Array(width);
        for (let held = 0; held < count; held++) {
            for (let at = 0; at < width; at++) {
                bent[at] = rowsProduct(factor, at, basis, held, width);
            }
            addRow(bent, 0, basis, held, -(rowsProduct(bent, 0, basis, held, width) + steepest) / 2, width);
            for (let row = 0; row < width; row++) {
                addRow(factor, row, basis, held, -bent[row]!, width);
                addRow(factor, row, bent, 0, -basis[held * width + row]!, width);
            }
        }
        for (let at = 0; at < width; at++) {
            factor[at * width + at] = factor[at * width + at]! + (stops[at] === 0 ? shift : steepest);
        }
        return factorInPlace(factor, width);
    }
}
