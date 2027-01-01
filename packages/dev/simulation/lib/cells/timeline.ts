import type { Simulation } from "../api/inputs/simulation-inputs";
import { FORMAT_VERSION } from "../mechanisms/mechanisms.constants";
import type { CellMoment, CellPlace, Stands, TimedValues, ValuesNow } from "./cell-types";

export class Timeline implements CellMoment {
    seconds = 0;
    private readonly standing: Map<string, CellPlace>;
    private readonly now: Map<string, readonly number[]>;
    private readonly rows = new Map<string, TimedValues>();
    private readonly handovers: Simulation.CellHandover[] = [];

    constructor(private readonly start: CellMoment, first: ValuesNow) {
        this.standing = new Map(start.stands);
        this.now = new Map([...start.values, ...first]);
        first.forEach((values, name) => { this.rows.set(name, { times: [0], values: [values] }); });
    }

    get stands(): Stands {
        return this.standing;
    }

    get values(): ValuesNow {
        return this.now;
    }

    wait(seconds: number): void {
        this.seconds += seconds;
    }

    go(moved: ValuesNow, seconds: number): void {
        const before = this.seconds;
        this.seconds += seconds;
        moved.forEach((values, name) => {
            const rows = this.rows.get(name) ?? { times: [0], values: [this.now.get(name)!] };
            this.rows.set(name, rows);
            if (rows.times.at(-1)! < before) {
                rows.times.push(before);
                rows.values.push(this.now.get(name)!);
            }
            rows.times.push(this.seconds);
            rows.values.push(values);
            this.now.set(name, values);
        });
    }

    handOver(object: string, to: CellPlace, begins: number, goOut: () => void): void {
        const time = this.seconds;
        this.standing.set(object, to);
        const handover: Simulation.CellHandover = { time, object, ...to, begins };
        this.handovers.push(handover);
        goOut();
        handover.ends = this.seconds;
    }

    motion(): Simulation.CellMotion {
        const changed = [...this.rows].filter(([name, { values }]) => values.some(row => row.some((value, at) => value !== this.start.values.get(name)![at])));
        return {
            schemaVersion: FORMAT_VERSION,
            seconds: this.seconds,
            moves: changed.map(([object, { times, values }]) => {
                const isStill = times.length === 1;
                return { object, motion: { schemaVersion: FORMAT_VERSION, times: isStill ? [...times, this.seconds] : times, values: (isStill ? [...values, ...values] : values).map(row => [...row]) } };
            }),
            handovers: this.handovers,
        };
    }
}
