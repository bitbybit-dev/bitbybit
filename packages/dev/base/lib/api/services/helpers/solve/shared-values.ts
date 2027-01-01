import type { KnownDifferences, ValueLink } from "./solve-types";

export class SharedValues implements KnownDifferences {
    readonly ground: number;
    private readonly over: Int32Array;
    private readonly shifts: Float64Array;

    constructor(count: number) {
        this.ground = count;
        this.over = Int32Array.from({ length: count + 1 }, (_, value) => value);
        this.shifts = new Float64Array(count + 1);
    }

    forget(values: readonly number[]): void {
        for (const value of values) {
            this.over[value] = value;
            this.shifts[value] = 0;
        }
    }

    rootOf(value: number): number {
        let root = value;
        while (this.over[root] !== root) {
            root = this.over[root]!;
        }
        this.shorten(value, root);
        return root;
    }

    shiftOf(value: number): number {
        return this.rootOf(value) === value ? 0 : this.shifts[value]!;
    }

    between(first: number, second: number): number | undefined {
        return this.rootOf(first) === this.rootOf(second) ? this.shiftOf(first) - this.shiftOf(second) : undefined;
    }

    numberOf(value: number): number | undefined {
        return this.between(value, this.ground);
    }

    link({ first, second, shift }: ValueLink): number | undefined {
        const known = this.between(first, second);
        if (known !== undefined) {
            return shift - known;
        }
        const [from, to] = [this.rootOf(first), this.rootOf(second)];
        const gap = shift + this.shiftOf(second) - this.shiftOf(first);
        if (from === this.ground) {
            this.over[to] = from;
            this.shifts[to] = -gap;
        } else {
            this.over[from] = to;
            this.shifts[from] = gap;
        }
        return undefined;
    }

    private shorten(value: number, root: number): void {
        const passed: number[] = [];
        for (let at = value; at !== root; at = this.over[at]!) {
            passed.push(at);
        }
        let shift = 0;
        for (const at of passed.reverse()) {
            shift += this.shifts[at]!;
            this.over[at] = root;
            this.shifts[at] = shift;
        }
    }
}
