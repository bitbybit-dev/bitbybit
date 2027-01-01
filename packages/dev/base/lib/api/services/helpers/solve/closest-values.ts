import type { Aim, Closer, ClosestValues, FreePull, HeldSet, MoveAim, MoveRoom, Restored, RowRange, SolveSettings, SolveState, ValueProblem } from "./solve-types";
import { BentPull } from "./bent-pull";
import { addDampedStep, addRow, filledColumns, rowsProduct } from "./dense-rows";
import { HeldMoves } from "./held-moves";
import { RowSpan } from "./row-span";
import { ACCEPTED_MISS, BOUND_SLACK, DAMPING_FLOOR, EASED, FIRST_DAMPING, HAIR, HALVED, LEAST_BEND, LEAST_DAMPING, LEAST_GAIN, LEAST_RETRY_DAMPING, LEAST_RETURN, LONGEST_MOVE, MEETING_SHARE, MOST_PASSES, MOST_RESTORING_PASSES, MOST_RETURNS, MOST_SHORT_STEPS, MOST_TRIES, PATIENCE, RETURN_TRIES, ROUNDING, SETTLED_MOVE, SLOW_SHARE, STILL_PULL, TIGHTENED, TRUSTED, UNFELT, UNFELT_SLOPE, WIDENED } from "./solve.constants";

const NOTHING: RowRange = { from: 0, to: 0 };

const rowsIn = ({ from, to }: RowRange): number[] => Array.from({ length: to - from }, (_, at) => from + at);

const longestOf = (move: Float64Array): number => {
    let longest = 0;
    for (let at = 0; at < move.length; at++) {
        longest = Math.max(longest, Math.abs(move[at]!));
    }
    return longest;
};

const roomFor = (width: number, limits: number): MoveRoom => ({ low: new Float64Array(width), high: new Float64Array(width), limits: new Float64Array(limits) });

class ClosestValuesSearch {
    private readonly width: number;
    private readonly wanted: number;
    private readonly rowCount: number;
    private readonly accepted: number;
    private readonly tolerance: number;
    private readonly near: Float64Array;
    private readonly values: Float64Array;
    private readonly errors: Float64Array;
    private readonly settled: Float64Array;
    private readonly slopes: Float64Array;
    private readonly free: Float64Array;
    private readonly misses: Float64Array;
    private readonly matrix: Float64Array;
    private readonly right: Float64Array;
    private readonly held: HeldMoves;
    private readonly bent: BentPull;
    private readonly room: MoveRoom;
    private readonly stillRoom: MoveRoom;
    private damping = FIRST_DAMPING;
    private bend = 0;
    private lastHeld: HeldSet | undefined;
    private longest = LONGEST_MOVE;
    private isCutShort = false;
    private leftOut: readonly boolean[] | undefined;

    constructor(private readonly problem: ValueProblem, start: ArrayLike<number>, near: ArrayLike<number>, accepted: number) {
        const { values: width, levels, limits, low, high } = problem;
        this.width = width;
        this.wanted = levels[levels.length - 1] ?? 0;
        this.rowCount = this.wanted + limits;
        this.accepted = accepted;
        this.tolerance = accepted * MEETING_SHARE;
        const { rowCount } = this;
        const side = Math.max(width, rowCount);
        const withinBounds = (values: ArrayLike<number>): Float64Array => Float64Array.from({ length: width }, (_, at) => Math.min(high[at]!, Math.max(low[at]!, values[at]!)));
        this.values = withinBounds(start);
        this.near = withinBounds(near);
        this.errors = new Float64Array(rowCount);
        this.settled = new Float64Array(rowCount);
        this.slopes = new Float64Array(rowCount * width);
        this.free = new Float64Array(rowCount * width);
        this.misses = new Float64Array(rowCount);
        this.matrix = new Float64Array(side * side);
        this.right = new Float64Array(side);
        this.held = new HeldMoves(width, this.wanted, limits);
        this.bent = new BentPull(width, this.held);
        this.room = roomFor(width, limits);
        this.stillRoom = roomFor(width, limits);
    }

    run(mostPasses: number): ClosestValues {
        let passes = 0;
        this.measure();
        this.comeWithinLimits();
        let from = 0;
        let areMet = Math.sqrt(this.crossedLimits()) <= this.accepted;
        for (const to of this.problem.levels) {
            if (!areMet) {
                passes += this.approachWithout(this.valuesBehind({ from: 0, to: from }), { from: 0, to: from }, { from, to }, mostPasses);
            }
            passes += this.approach({ from: 0, to: from }, { from, to }, mostPasses);
            const isMet = Math.sqrt(this.missOf(rowsIn({ from, to }))) <= this.accepted;
            if (!isMet) {
                this.comeBackUnfelt({ from: 0, to: from }, rowsIn({ from, to }));
            }
            for (let row = from; row < to; row++) {
                this.settled[row] = isMet ? 0 : this.errors[row]!;
            }
            areMet &&= isMet;
            from = to;
        }
        if (areMet) {
            this.comeBack();
        }
        return this.found(passes);
    }

    private found(passes: number): ClosestValues {
        const { errors, values, isCutShort, problem: { levels } } = this;
        this.settled.fill(0);
        const crossed = Math.sqrt(this.crossedLimits());
        const levelMisses = levels.map((to, level) => Math.sqrt(this.missOf(rowsIn({ from: levels[level - 1] ?? 0, to }))));
        const areLevelsMet = levelMisses.map(miss => miss <= this.accepted);
        const isWithinLimits = crossed <= this.accepted;
        return { values, errors, passes, areLevelsMet, isWithinLimits, isCutShort, isMet: isWithinLimits && areLevelsMet.every(isMet => isMet), misses: [crossed, ...levelMisses] };
    }

    private comeWithinLimits(): void {
        if (this.problem.limits === 0) {
            return;
        }
        const kept = this.restore([], MOST_PASSES);
        this.isCutShort = (kept.isMet ? kept : this.restore([], MOST_PASSES, rowsIn({ from: this.wanted, to: this.rowCount }))).isCutShort;
        const isWithin = Math.sqrt(this.crossedLimits()) <= this.accepted;
        for (let row = this.wanted; row < this.rowCount; row++) {
            this.settled[row] = isWithin ? 0 : Math.min(0, this.errors[row]!);
        }
    }

    private valuesBehind(kept: RowRange): boolean[] {
        const { width, slopes } = this;
        this.readSlopes();
        return Array.from({ length: width }, (_, at) => rowsIn(kept).some(row => slopes[row * width + at] !== 0));
    }

    private approachWithout(leftOut: readonly boolean[], kept: RowRange, wanted: RowRange, mostPasses: number): number {
        if (!leftOut.includes(false)) {
            return 0;
        }
        this.leftOut = leftOut;
        const passes = this.approach(kept, wanted, mostPasses);
        this.leftOut = undefined;
        return passes;
    }

    private approach(kept: RowRange, wanted: RowRange, mostPasses: number): number {
        const rows = rowsIn(wanted);
        const hasMoreToKeep = kept.to > kept.from || this.problem.limits > 0;
        const here: SolveState = { values: new Float64Array(this.width), errors: new Float64Array(this.rowCount), slopes: new Float64Array(this.slopes.length) };
        let miss = this.missOf(rows);
        let slowPasses = 0;
        let shortSteps = 0;
        this.damping = FIRST_DAMPING;
        this.bend = 0;
        this.lastHeld = undefined;
        this.bent.forget();
        this.longest = LONGEST_MOVE;
        let pass = 0;
        for (; pass < mostPasses && miss > this.tolerance * this.tolerance; pass++) {
            this.readSlopes();
            here.values.set(this.values);
            here.errors.set(this.errors);
            here.slopes.set(this.slopes);
            const isStill = this.stillPull(kept, rows) <= STILL_PULL;
            const curved = isStill || slowPasses >= PATIENCE ? this.curvedAim(kept, rows, here, isStill) : undefined;
            const aims = [curved, isStill ? undefined : this.straightAim(kept, rows, miss)].filter(aim => aim !== undefined);
            const found = this.closerBy(aims, here, miss, kept, rows, hasMoreToKeep);
            if (found === undefined) {
                return pass;
            }
            slowPasses = found.isShort || found.miss <= SLOW_SHARE * miss ? 0 : found.longest < LONGEST_MOVE || slowPasses >= PATIENCE ? slowPasses + 1 : slowPasses;
            miss = found.miss;
            shortSteps = found.isShort ? shortSteps + 1 : 0;
            if (found.isSettled && (!found.isShort || shortSteps === MOST_SHORT_STEPS)) {
                return pass + 1;
            }
        }
        this.isCutShort ||= miss > this.accepted * this.accepted;
        return pass;
    }

    private closerBy(aims: readonly Aim[], here: SolveState, miss: number, kept: RowRange, rows: readonly number[], hasMoreToKeep: boolean): Closer | undefined {
        const least = LEAST_GAIN * Math.max(miss, Math.sqrt(miss));
        let isAsNearAsItGoes = false;
        for (const aim of aims) {
            for (let attempt = 0; attempt < MOST_TRIES; attempt++) {
                this.goBack(here);
                aim.direct();
                const isWorthwhile = aim.gain() > least;
                const heldNow = this.held.heldNow();
                const longest = this.take(here.values, this.longest);
                const promised = longest < this.longest * (1 - BOUND_SLACK) ? miss : this.promisedMiss(here, rows);
                this.measure();
                const pressed = longest < this.longest * (1 - BOUND_SLACK) ? this.pressedRows(heldNow) : [];
                const isKept = !hasMoreToKeep || this.restore([...rowsIn(kept), ...pressed], MOST_RESTORING_PASSES).isMet;
                const now = this.missOf(rows);
                const isSettled = longest < SETTLED_MOVE ? aim.isExact : !isWorthwhile;
                if (isKept && (now < miss - (isAsNearAsItGoes ? least : 0) || (isSettled && now <= miss * (1 + ROUNDING)))) {
                    this.longest = now < promised + TRUSTED * (miss - promised) ? this.longest * WIDENED : LONGEST_MOVE;
                    this.lastHeld = heldNow;
                    aim.ease();
                    return { miss: now, longest, isSettled, isShort: isSettled && isWorthwhile };
                }
                if (isSettled) {
                    isAsNearAsItGoes ||= isKept && aim.isExact;
                    break;
                }
                this.longest = LONGEST_MOVE;
                aim.tighten();
            }
        }
        this.goBack(here);
        this.measure();
        return undefined;
    }

    private promisedMiss({ values, errors, slopes }: SolveState, rows: readonly number[]): number {
        const { problem, width } = this;
        const moved = this.values.map((value, at) => (value - values[at]!) / problem.pace[at]!);
        return rows.reduce((sum, row) => sum + (errors[row]! - this.settled[row]! - rowsProduct(slopes, row, moved, 0, width)) ** 2, 0);
    }

    private goBack(here: SolveState): void {
        this.values.set(here.values);
        this.errors.set(here.errors);
        this.slopes.set(here.slopes);
    }

    private straightAim(kept: RowRange, rows: readonly number[], miss: number): Aim {
        return {
            isExact: false,
            direct: () => {
                this.direct(kept, rows, this.damping * Math.min(1, miss) + DAMPING_FLOOR, this.lastHeld);
            },
            gain: () => miss,
            ease: () => {
                this.damping = Math.max(this.damping * EASED, LEAST_DAMPING);
            },
            tighten: () => {
                this.damping = Math.max(this.damping, LEAST_RETRY_DAMPING) * TIGHTENED;
            },
        };
    }

    private curvedAim(kept: RowRange, rows: readonly number[], here: SolveState, isStill: boolean): Aim | undefined {
        const { held, bent, slopes, room, stillRoom } = this;
        const guess = this.lastHeld ?? held.heldNow();
        const stillHeld = held.heldNow();
        held.holdOnly(guess, slopes, kept, room);
        this.readCurves(rows, here, held.sharesOf(this.pullBy(rows, undefined)));
        if (!bent.isBent) {
            return undefined;
        }
        if (isStill) {
            bent.pushOffSaddle(held.holdOnly(stillHeld, slopes, kept, stillRoom));
        }
        return {
            isExact: true,
            direct: () => {
                this.readRoom([]);
                bent.bringOn(this.bend, () => held.nearest(slopes, kept, room, bent, guess));
            },
            gain: () => bent.gain(),
            ease: () => {
                this.bend *= EASED;
            },
            tighten: () => {
                this.bend = Math.max(this.bend, LEAST_BEND) * TIGHTENED;
            },
        };
    }

    private restore(keptRows: readonly number[], mostPasses: number, crossable: readonly number[] = []): Restored {
        const rowsToMeet = (): number[] => [...new Set([...keptRows, ...this.crossedRows()])];
        const before = new Float64Array(this.width);
        let miss = this.missOf(rowsToMeet());
        let damping = FIRST_DAMPING;
        let isCloser = true;
        for (let pass = 0; pass < mostPasses && isCloser && miss > this.tolerance * this.tolerance; pass++) {
            this.readSlopes();
            before.set(this.values);
            isCloser = false;
            for (let attempt = 0; attempt < MOST_TRIES && !isCloser; attempt++) {
                const rows = rowsToMeet();
                const aim = this.nearTo(rows, damping * Math.min(1, miss) + DAMPING_FLOOR);
                this.readRoom([...rows, ...crossable]);
                if (attempt > 0 || !this.held.quick(this.slopes, NOTHING, this.room, aim)) {
                    this.held.nearest(this.slopes, NOTHING, this.room, aim);
                }
                this.take(before, LONGEST_MOVE);
                this.measure();
                const now = this.missOf(rowsToMeet());
                isCloser = now < miss;
                if (isCloser) {
                    miss = now;
                    damping = Math.max(damping * EASED, LEAST_DAMPING);
                } else {
                    damping = Math.max(damping, LEAST_RETRY_DAMPING) * TIGHTENED;
                    this.values.set(before);
                    this.measure();
                }
            }
        }
        const isMet = miss <= this.tolerance * this.tolerance;
        return { isMet, isCutShort: isCloser && !isMet };
    }

    private comeBackUnfelt(kept: RowRange, rows: readonly number[]): void {
        const { bent, held, lastHeld, near, values, problem } = this;
        if (lastHeld === undefined || !bent.isBent) {
            return;
        }
        const before = values.slice();
        const miss = this.missOf(rows);
        this.readSlopes();
        this.readRoom([]);
        bent.goBackBy(near.map((value, at) => (value - values[at]!) / problem.pace[at]!));
        const isFound = held.nearest(this.slopes, kept, this.room, bent, lastHeld);
        bent.goBackBy(held.move);
        if (isFound && held.nearest(this.slopes, kept, this.room, bent, lastHeld)) {
            this.take(before, Infinity);
            this.measure();
            if (this.restore(rowsIn(kept), MOST_RESTORING_PASSES).isMet && this.missOf(rows) <= miss * (1 + UNFELT)) {
                return;
            }
        }
        values.set(before);
        this.measure();
    }

    private comeBack(): void {
        const { width, values, near, problem, held } = this;
        const kept: RowRange = { from: 0, to: this.wanted };
        const before = new Float64Array(width);
        const awayNow = (): Float64Array => near.map((value, at) => (value - values[at]!) / problem.pace[at]!);
        const lengthOf = (row: Float64Array): number => rowsProduct(row, 0, row, 0, width);
        for (let round = 0; round < MOST_RETURNS; round++) {
            const away = awayNow();
            const far = lengthOf(away);
            if (far <= SETTLED_MOVE * SETTLED_MOVE) {
                return;
            }
            this.readSlopes();
            if (this.wanted >= width && new RowSpan(this.slopes.subarray(0, this.wanted * width), this.wanted, width).independent.length === width) {
                return;
            }
            this.readRoom([]);
            held.nearest(this.slopes, kept, this.room, this.towards(away));
            const gain = far - lengthOf(away.map((part, at) => part - held.move[at]!));
            if (gain <= LEAST_RETURN * far) {
                return;
            }
            before.set(values);
            const wished = held.move.slice();
            const longest = longestOf(wished);
            const isBack = Array.from({ length: RETURN_TRIES }, (_, attempt) => Math.min(1, LONGEST_MOVE / longest) * HALVED ** attempt).some(share => {
                held.move.set(wished);
                this.take(before, longest * share);
                this.measure();
                return this.restore(rowsIn(kept), MOST_RESTORING_PASSES).isMet && lengthOf(awayNow()) < far - TRUSTED * share * gain;
            });
            if (!isBack) {
                values.set(before);
                this.measure();
                return;
            }
        }
    }

    private stillPull(kept: RowRange, rows: readonly number[]): number {
        const { width, held } = this;
        this.readRoom([]);
        this.held.nearest(this.slopes, kept, this.stillRoom, this.towards(this.pullBy(rows, undefined)));
        const count = held.holdOnly(held.heldNow(), this.slopes, kept, this.stillRoom);
        const { pull, lengths, missed } = this.pullOfFree(rows, count);
        const size = Math.sqrt(rowsProduct(pull, 0, pull, 0, width));
        return size === 0 ? 0 : size / Math.sqrt(lengths * missed);
    }

    private readRoom(crossed: readonly number[]): void {
        const { problem, values, room, stillRoom, errors, settled, wanted, width } = this;
        for (let at = 0; at < width; at++) {
            const pace = problem.pace[at]!;
            room.low[at] = Math.min(0, (problem.low[at]! - values[at]!) / pace);
            room.high[at] = Math.max(0, (problem.high[at]! - values[at]!) / pace);
            stillRoom.low[at] = room.low[at]! >= -BOUND_SLACK ? 0 : -Infinity;
            stillRoom.high[at] = room.high[at]! <= BOUND_SLACK ? 0 : Infinity;
        }
        for (let limit = 0; limit < problem.limits; limit++) {
            const row = wanted + limit;
            const left = Math.max(0, errors[row]! - settled[row]!);
            room.limits[limit] = crossed.includes(row) ? Infinity : left;
            stillRoom.limits[limit] = left <= this.accepted ? 0 : Infinity;
        }
    }

    private towards(goal: Float64Array): MoveAim {
        const { held: { move, basis, stops }, width } = this;
        return {
            moveOn: count => {
                const free = goal.map((part, at) => (stops[at] === 0 ? part : 0));
                for (let row = 0; row < count; row++) {
                    addRow(free, 0, basis, row, -rowsProduct(free, 0, basis, row, width), width);
                }
                addRow(move, 0, free, 0, 1, width);
                return true;
            },
            slopeAt: slope => {
                slope.set(move);
                addRow(slope, 0, goal, 0, -1, width);
                return Math.sqrt(rowsProduct(goal, 0, goal, 0, width));
            },
        };
    }

    private nearTo(rows: readonly number[], damping: number): MoveAim {
        const { held: { move }, slopes, errors, settled, width } = this;
        return {
            moveOn: count => {
                this.readFree(rows, count);
                addDampedStep(this.free, rows.length, width, this.misses, damping, this.matrix, this.right, move);
                return true;
            },
            slopeAt: slope => {
                slope.fill(0);
                addRow(slope, 0, move, 0, damping, width);
                let [lengths, missed] = [0, 0];
                for (const row of rows) {
                    const miss = errors[row]! - settled[row]!;
                    addRow(slope, 0, slopes, row, rowsProduct(slopes, row, move, 0, width) - miss, width);
                    lengths += rowsProduct(slopes, row, slopes, row, width);
                    missed += miss * miss;
                }
                return Math.sqrt(lengths * missed);
            },
        };
    }

    private direct(kept: RowRange, rows: readonly number[], damping: number, guess?: HeldSet): void {
        this.readRoom(rows);
        this.held.nearest(this.slopes, kept, this.room, this.nearTo(rows, damping), guess);
    }

    private readFree(rows: readonly number[], count: number): void {
        const { width, free, misses, slopes, held: { move, basis, stops } } = this;
        rows.forEach((row, at) => {
            misses[at] = this.errors[row]! - this.settled[row]! - rowsProduct(slopes, row, move, 0, width);
            for (let column = 0; column < width; column++) {
                free[at * width + column] = stops[column] === 0 ? slopes[row * width + column]! : 0;
            }
            for (let held = 0; held < count; held++) {
                addRow(free, at, basis, held, -rowsProduct(free, at, basis, held, width), width);
            }
        });
    }

    private pullOfFree(rows: readonly number[], count: number): FreePull {
        const { width, free, misses } = this;
        const pull = new Float64Array(width);
        let [lengths, missed] = [0, 0];
        this.readFree(rows, count);
        rows.forEach((_, at) => {
            addRow(pull, 0, free, at, misses[at]!, width);
            lengths += rowsProduct(free, at, free, at, width);
            missed += misses[at]! * misses[at]!;
        });
        return { pull, lengths, missed };
    }

    private readCurves(rows: readonly number[], here: SolveState, shares: Float64Array): void {
        const { width, problem, bent: { curves, goal }, bent } = this;
        const pullHere = this.pullBy(rows, shares);
        const steepness = Math.sqrt(rows.reduce((sum, row) => sum + rowsProduct(this.slopes, row, this.slopes, row, width), 0));
        const pullSize = steepness * Math.sqrt(this.missOf(rows));
        goal.set(this.pullBy(rows, undefined));
        curves.fill(0);
        if (problem.bends !== undefined) {
            this.readBends(problem.bends, rows, shares);
            bent.begin(pullSize);
            return;
        }
        for (let at = 0; at < width; at++) {
            const hair = this.leftOut?.[at] === true ? 0 : this.hairWithinBounds(at, here.values[at]!);
            if (hair === 0) {
                continue;
            }
            this.values.set(here.values);
            this.values[at] = here.values[at]! + hair * problem.pace[at]!;
            this.measure();
            this.readSlopes();
            const pull = this.pullBy(rows, shares);
            for (let other = 0; other < width; other++) {
                const change = (pullHere[other]! - pull[other]!) / (2 * hair);
                curves[at * width + other] = curves[at * width + other]! + change;
                curves[other * width + at] = curves[other * width + at]! + change;
            }
        }
        bent.begin(pullSize);
        this.goBack(here);
    }

    private readBends(bends: NonNullable<ValueProblem["bends"]>, rows: readonly number[], shares: Float64Array): void {
        const { width, problem: { pace }, slopes, errors, settled, leftOut, bent: { curves } } = this;
        const pulls = shares.map((share, row) => (rows.includes(row) ? share - errors[row]! + settled[row]! : share));
        bends(pulls, curves);
        for (let at = 0; at < width; at++) {
            for (let other = 0; other < width; other++) {
                const isLeftOut = leftOut?.[at] === true || leftOut?.[other] === true;
                curves[at * width + other] = isLeftOut ? 0 : curves[at * width + other]! * pace[at]! * pace[other]!;
            }
        }
        const filled = new Int32Array(width);
        for (const row of rows) {
            const count = filledColumns(slopes, row, width, filled);
            for (let at = 0; at < count; at++) {
                for (let other = 0; other < count; other++) {
                    const place = filled[at]! * width + filled[other]!;
                    curves[place] = curves[place]! + slopes[row * width + filled[at]!]! * slopes[row * width + filled[other]!]!;
                }
            }
        }
    }

    private hairWithinBounds(at: number, value: number): number {
        const { low, high, pace } = this.problem;
        const hair = HAIR * pace[at]!;
        return value + hair <= high[at]! ? HAIR : value - hair >= low[at]! ? -HAIR : 0;
    }

    private pullBy(rows: readonly number[], shares: Float64Array | undefined): Float64Array {
        const { width, slopes, errors, settled } = this;
        const pull = new Float64Array(width);
        for (const row of rows) {
            addRow(pull, 0, slopes, row, errors[row]! - settled[row]!, width);
        }
        shares?.forEach((share, row) => {
            if (share !== 0) {
                addRow(pull, 0, slopes, row, -share, width);
            }
        });
        return pull;
    }

    private take(before: Float64Array, most: number): number {
        const { problem, width, held: { move } } = this;
        const longest = longestOf(move);
        const share = longest > most ? most / longest : 1;
        for (let at = 0; at < width; at++) {
            this.values[at] = Math.min(problem.high[at]!, Math.max(problem.low[at]!, before[at]! + share * move[at]! * problem.pace[at]!));
        }
        return share * longest;
    }

    private measure(): void {
        this.problem.measure(this.values, this.errors);
    }

    private readSlopes(): void {
        const { width, rowCount, problem, problem: { pace }, slopes, leftOut } = this;
        problem.slopes(slopes);
        for (let row = 0; row < rowCount; row++) {
            for (let column = 0; column < width; column++) {
                slopes[row * width + column] = leftOut?.[column] === true ? 0 : slopes[row * width + column]! * pace[column]!;
            }
        }
        const unfelt = UNFELT_SLOPE * longestOf(slopes);
        for (let at = 0; at < slopes.length; at++) {
            if (Math.abs(slopes[at]!) < unfelt) {
                slopes[at] = 0;
            }
        }
    }

    private missOf(rows: readonly number[]): number {
        return rows.reduce((sum, row) => sum + (this.errors[row]! - this.settled[row]!) ** 2, 0);
    }

    private crossedRows(): number[] {
        return rowsIn({ from: this.wanted, to: this.rowCount }).filter(row => this.errors[row]! < this.settled[row]!);
    }

    private pressedRows({ isPressed }: HeldSet): number[] {
        return rowsIn({ from: this.wanted, to: this.rowCount }).filter(row => isPressed[row - this.wanted] === 1);
    }

    private crossedLimits(): number {
        return this.missOf(this.crossedRows());
    }
}

export const closestValues = (problem: ValueProblem, start: ArrayLike<number>, settings: SolveSettings = {}): ClosestValues =>
    new ClosestValuesSearch(problem, start, settings.near ?? start, settings.tolerance ?? ACCEPTED_MISS).run(settings.passes ?? MOST_PASSES);
