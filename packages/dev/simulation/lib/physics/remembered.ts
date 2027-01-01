import type { PlayedRow, PlayedState } from "./physics-types";
import { KEPT_NUMBERS } from "./physics.constants";

const HALF = 0.5;

const lastBefore = <T>(items: readonly T[], isBefore: (item: T) => boolean): number => {
    let [low, high] = [-1, items.length - 1];
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        [low, high] = isBefore(items[middle]!) ? [middle, high] : [low, middle - 1];
    }
    return low;
};

export class Remembered {
    private rows: PlayedRow[] = [];
    private states: PlayedState[] = [];

    addRow(row: PlayedRow): void {
        this.rows.push({ time: row.time, values: Float32Array.from(row.values) });
        const numbers = this.rows.length * row.values.length;
        if (numbers > KEPT_NUMBERS) {
            this.rows.splice(0, Math.ceil(this.rows.length * HALF));
            const earliest = this.rows[0]!.time;
            const from = lastBefore(this.states, ({ time }) => time <= earliest);
            this.states.splice(0, Math.max(0, from));
        }
    }

    addState(state: PlayedState): void {
        this.states.push(state);
    }

    get earliest(): number {
        return this.rows[0]?.time ?? 0;
    }

    get latest(): PlayedRow {
        return this.rows.at(-1)!;
    }

    around(time: number, later: readonly PlayedRow[]): readonly [PlayedRow, PlayedRow] {
        const known = [...later].reverse().find(row => row.time <= time);
        if (known !== undefined) {
            return [known, later.find(row => row.time > time) ?? known];
        }
        const at = Math.max(0, lastBefore(this.rows, row => row.time <= time));
        const row = this.rows[at] ?? later[0]!;
        return [row, this.rows[at + 1] ?? later[0]!];
    }

    stateBefore(time: number): PlayedState | undefined {
        return this.states[Math.max(0, lastBefore(this.states, state => state.time <= time))];
    }

    goBackTo(row: PlayedRow): void {
        this.rows = this.rows.filter(({ time }) => time <= row.time);
        this.states = this.states.filter(({ time }) => time <= row.time);
        if (this.rows.length === 0) {
            this.addRow(row);
        }
    }
}
