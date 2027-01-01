import type { HeldSet, MoveAim, MoveRoom, RowRange } from "./solve-types";
import { addRow, rowsProduct, squaredRow } from "./dense-rows";
import { BOUND_SLACK, LET_GO_ROUNDS, MOVE_SLACK, WRONG_PULL } from "./solve.constants";

const AT_HIGH = 1;
const AT_LOW = -1;

export class HeldMoves {
    readonly move: Float64Array;
    readonly basis: Float64Array;
    readonly stops: Int8Array;
    private readonly isPressed: Uint8Array;
    private readonly pulls: Float64Array;
    private count = 0;
    private readonly reached: Float64Array;
    private readonly mixes: Float64Array;
    private readonly rows: Int32Array;
    private readonly stopped: Float64Array;
    private readonly slope: Float64Array;
    private readonly before: Float64Array;

    constructor(private readonly width: number, private readonly firstLimit: number, private readonly limits: number) {
        this.move = new Float64Array(width);
        this.basis = new Float64Array((width + 1) * width);
        this.stops = new Int8Array(width);
        this.isPressed = new Uint8Array(limits);
        this.pulls = new Float64Array(width);
        this.reached = new Float64Array(width + 1);
        this.mixes = new Float64Array((width + 1) * width);
        this.rows = new Int32Array(width);
        this.stopped = new Float64Array(width);
        this.slope = new Float64Array(width);
        this.before = new Float64Array(width);
    }

    nearest(slopes: Float64Array, kept: RowRange, room: MoveRoom, aim: MoveAim, guess?: HeldSet): boolean {
        if (!this.quick(slopes, kept, room, aim, guess)) {
            this.hold(undefined);
            this.move.fill(0);
            if (!this.goOn(slopes, kept, room, aim)) {
                return false;
            }
        }
        let isStuck = false;
        for (let round = 0; round < LET_GO_ROUNDS * (this.width + this.limits); round++) {
            const from = this.move.slice();
            if (!this.letGo(slopes, aim, isStuck)) {
                return true;
            }
            if (!this.goOn(slopes, kept, room, aim)) {
                return false;
            }
            isStuck = this.move.every((part, at) => Math.abs(part - from[at]!) <= BOUND_SLACK);
        }
        return true;
    }

    quick(slopes: Float64Array, kept: RowRange, room: MoveRoom, aim: MoveAim, guess?: HeldSet): boolean {
        this.hold(guess);
        do {
            if (!aim.moveOn(this.holdAll(slopes, kept, room))) {
                return false;
            }
        } while (this.stopWhereBlocked(slopes, room));
        return this.isAllowed(slopes, kept, room);
    }

    heldNow(): HeldSet {
        return { stops: this.stops.slice(), isPressed: this.isPressed.slice() };
    }

    holdOnly(held: HeldSet, slopes: Float64Array, kept: RowRange, room: MoveRoom): number {
        this.hold(held);
        return this.holdAll(slopes, kept, room);
    }

    sharesOf(pull: Float64Array): Float64Array {
        const shares = new Float64Array(this.firstLimit + this.limits);
        pull.forEach((part, at) => {
            this.slope[at] = -part;
        });
        this.readPulls();
        for (let held = 0; held < this.count; held++) {
            const row = this.rows[held]!;
            shares[row] = row < this.firstLimit ? this.pulls[held]! : Math.max(0, this.pulls[held]!);
        }
        return shares;
    }

    private hold(held: HeldSet | undefined): void {
        if (held === undefined) {
            this.stops.fill(0);
            this.isPressed.fill(0);
        } else {
            this.stops.set(held.stops);
            this.isPressed.set(held.isPressed);
        }
    }

    private holdAll(slopes: Float64Array, kept: RowRange, { low, high, limits }: MoveRoom): number {
        this.count = 0;
        this.stops.forEach((stop, at) => {
            this.stopped[at] = stop === AT_HIGH ? high[at]! : stop === AT_LOW ? low[at]! : 0;
        });
        for (let row = kept.from; row < kept.to; row++) {
            this.holdRow(slopes, row, 0);
        }
        for (let limit = 0; limit < this.limits; limit++) {
            if (this.isPressed[limit] === 1) {
                this.holdRow(slopes, this.firstLimit + limit, limits[limit]!);
            }
        }
        this.move.set(this.stopped);
        for (let row = 0; row < this.count; row++) {
            addRow(this.move, 0, this.basis, row, this.reached[row]!, this.width);
        }
        return this.count;
    }

    private holdRow(slopes: Float64Array, row: number, wanted: number): void {
        const { width, basis, count } = this;
        if (count >= width) {
            return;
        }
        let rest = wanted;
        for (let at = 0; at < width; at++) {
            const slope = slopes[row * width + at]!;
            basis[count * width + at] = this.stops[at] === 0 ? slope : 0;
            rest -= slope * this.stopped[at]!;
        }
        if (squaredRow(basis, this.reached, count, width, rest, this.mixes) > 0) {
            this.rows[count] = row;
            this.count++;
        }
    }

    private stopWhereBlocked(slopes: Float64Array, { low, high, limits }: MoveRoom): boolean {
        let isBlocked = false;
        for (let at = 0; at < this.width; at++) {
            const next = this.move[at]!;
            const stop = next > high[at]! + BOUND_SLACK ? AT_HIGH : next < low[at]! - BOUND_SLACK ? AT_LOW : 0;
            if (this.stops[at] === 0 && stop !== 0) {
                this.stops[at] = stop;
                isBlocked = true;
            }
        }
        for (let limit = 0; limit < this.limits; limit++) {
            if (this.isPressed[limit] === 0 && this.alongLimit(slopes, limit, this.move) > limits[limit]! + BOUND_SLACK) {
                this.isPressed[limit] = 1;
                isBlocked = true;
            }
        }
        return isBlocked;
    }

    private alongLimit(slopes: Float64Array, limit: number, move: Float64Array): number {
        return rowsProduct(slopes, this.firstLimit + limit, move, 0, this.width);
    }

    private isAllowed(slopes: Float64Array, kept: RowRange, room: MoveRoom): boolean {
        for (let row = kept.from; row < kept.to; row++) {
            if (Math.abs(rowsProduct(slopes, row, this.move, 0, this.width)) > MOVE_SLACK) {
                return false;
            }
        }
        return this.isPressed.every((pressed, limit) => pressed === 0 || Math.abs(this.alongLimit(slopes, limit, this.move) - room.limits[limit]!) <= MOVE_SLACK);
    }

    private goOn(slopes: Float64Array, kept: RowRange, room: MoveRoom, aim: MoveAim): boolean {
        do {
            this.before.set(this.move);
            if (!aim.moveOn(this.holdAll(slopes, kept, room))) {
                return false;
            }
        } while (this.stopAtFirst(slopes, room));
        return true;
    }

    private stopAtFirst(slopes: Float64Array, { low, high, limits }: MoveRoom): boolean {
        const { width, move, before } = this;
        let share = 1;
        let stopHere: (() => void) | undefined;
        const meets = (from: number, to: number, end: number, stop: () => void): void => {
            const met = Math.max(0, end - from) / (to - from);
            if (stopHere === undefined || met < share) {
                share = met;
                stopHere = stop;
            }
        };
        for (let at = 0; at < width; at++) {
            if (this.stops[at] !== 0) {
                continue;
            }
            if (move[at]! > high[at]! + BOUND_SLACK) {
                meets(before[at]!, move[at]!, high[at]!, () => { this.stops[at] = AT_HIGH; });
            } else if (move[at]! < low[at]! - BOUND_SLACK) {
                meets(-before[at]!, -move[at]!, -low[at]!, () => { this.stops[at] = AT_LOW; });
            }
        }
        for (let limit = 0; limit < this.limits; limit++) {
            const to = this.isPressed[limit] === 0 ? this.alongLimit(slopes, limit, move) : -Infinity;
            if (to > limits[limit]! + BOUND_SLACK) {
                meets(this.alongLimit(slopes, limit, before), to, limits[limit]!, () => { this.isPressed[limit] = 1; });
            }
        }
        if (stopHere === undefined) {
            return false;
        }
        for (let at = 0; at < width; at++) {
            move[at] = before[at]! + share * (move[at]! - before[at]!);
        }
        stopHere();
        return true;
    }

    private letGo(slopes: Float64Array, aim: MoveAim, isFirstOnly: boolean): boolean {
        const { width, slope, stops, pulls, firstLimit, count, rows } = this;
        let wrongest = WRONG_PULL * aim.slopeAt(slope);
        let free: (() => void) | undefined;
        const weigh = (wrong: number, letGo: () => void): void => {
            if (wrong > wrongest && !(isFirstOnly && free !== undefined)) {
                wrongest = wrong;
                free = letGo;
            }
        };
        this.readPulls();
        const inward = slope.slice();
        for (let held = 0; held < count; held++) {
            const row = rows[held]!;
            addRow(inward, 0, slopes, row, pulls[held]!, width);
            if (row >= firstLimit) {
                weigh(-pulls[held]! * Math.sqrt(rowsProduct(slopes, row, slopes, row, width)), () => { this.isPressed[row - firstLimit] = 0; });
            }
        }
        for (let at = 0; at < width; at++) {
            weigh(stops[at]! * inward[at]!, () => { stops[at] = 0; });
        }
        if (free === undefined) {
            return false;
        }
        free();
        return true;
    }

    private readPulls(): void {
        const { width, count, mixes, pulls } = this;
        for (let row = count - 1; row >= 0; row--) {
            let pull = -rowsProduct(this.basis, row, this.slope, 0, width);
            for (let later = row + 1; later < count; later++) {
                pull -= pulls[later]! * mixes[later * width + row]!;
            }
            pulls[row] = pull / mixes[row * width + row]!;
        }
    }
}
