import type { Simulation } from "../api/inputs/simulation-inputs";
import { valuesAt } from "../motion/motion-at";
import { Drive } from "./drive";
import { EngineRun } from "./engine-run";
import { objectsInside } from "./inside-at-start";
import type { BuiltScene, EngineModule, PhysicsSetup, PlayedRow, TimedPush } from "./physics-types";
import { STEP, STEPS_IN_A_ROW, STEPS_IN_A_STATE } from "./physics.constants";
import { Remembered } from "./remembered";
import { pushesAt, timedPush } from "./pushes";

export class PhysicsPlay {
    private readonly run: EngineRun;
    private readonly drive: Drive;
    private readonly givenPushes: readonly TimedPush[];
    private pushes: readonly TimedPush[];
    private remembered = new Remembered();
    private step = 0;
    private edge: readonly PlayedRow[] = [];
    private brokeAt: number | undefined;

    constructor(engine: EngineModule, private readonly built: BuiltScene, { start, motion, pushes }: PhysicsSetup) {
        const { started, model } = built;
        this.givenPushes = pushes.map(push => timedPush(started.scene, push));
        this.pushes = this.givenPushes;
        this.drive = new Drive(started, start, motion);
        this.run = new EngineRun(engine, started, model);
        try {
            this.begin();
        } catch (thrown) {
            this.run.dispose();
            throw thrown;
        }
    }

    get time(): number {
        return this.step * STEP;
    }

    get broke(): number | undefined {
        return this.brokeAt;
    }

    get inside(): readonly string[] {
        return objectsInside(this.built.started.scene, this.run.inside);
    }

    get earliest(): number {
        return this.remembered.earliest;
    }

    reach(time: number, milliseconds = Infinity): boolean {
        const last = Math.ceil(time / STEP - STEP);
        const ends = performance.now() + milliseconds;
        while (this.step < last && this.brokeAt === undefined) {
            if (performance.now() > ends) {
                break;
            }
            this.advance(this.step >= last - 2);
        }
        if (this.edge.at(-1)!.time !== this.time) {
            this.edge = [this.row()];
        }
        return this.step >= last;
    }

    rowAt(time: number): number[] {
        const [before, after] = this.remembered.around(time, this.edge);
        if (before === after || after.time <= before.time) {
            return [...before.values];
        }
        const { pieces } = this.built.started.scene;
        let next = 0;
        return [...pieces.values()].flatMap(({ own: { values } }) => {
            const rows = [before, after].map(row => [...row.values.subarray(next, next + values.length)]);
            next += values.length;
            return valuesAt(values, { times: [before.time, after.time], values: rows }, time);
        });
    }

    forcesAt(time: number): readonly number[] {
        return this.remembered.around(time, this.edge)[1].forces;
    }

    push(push: Simulation.PhysicsPush, now: number): void {
        const added = timedPush(this.built.started.scene, { ...push, time: push.time ?? now });
        this.pushes = [...this.pushes.filter(({ ends }) => ends > this.earliest), added];
        if (added.begins < this.time) {
            this.goBackTo(added.begins);
        }
    }

    restart(): void {
        this.pushes = this.givenPushes;
        this.remembered = new Remembered();
        this.run.restart();
        this.begin();
    }

    dispose(): void {
        this.run.dispose();
    }

    private begin(): void {
        this.step = 0;
        this.brokeAt = undefined;
        this.edge = [this.row()];
        this.remembered.addRow(this.edge[0]!);
        this.remembered.addState({ time: 0, state: this.run.state() });
    }

    private advance(isNearEdge: boolean): void {
        const { time } = this;
        this.run.step(this.drive.at(this.step), pushesAt(this.pushes, time));
        if (!this.run.isSound) {
            this.stopAt(time);
            return;
        }
        this.step += 1;
        const isKept = this.step % STEPS_IN_A_ROW === 0;
        if (isKept || isNearEdge) {
            const row = this.row();
            this.edge = isNearEdge ? [...this.edge.slice(-1), row] : [row];
            if (isKept) {
                this.remembered.addRow(row);
            }
        }
        if (this.step % STEPS_IN_A_STATE === 0) {
            this.remembered.addState({ time: this.time, state: this.run.state() });
        }
    }

    private stopAt(time: number): void {
        const { latest } = this.remembered;
        this.brokeAt = time;
        this.step = Math.round(latest.time / STEP);
        this.edge = [latest];
    }

    private goBackTo(time: number): void {
        const { time: from, state } = this.remembered.stateBefore(time)!;
        this.run.restore(state);
        this.step = Math.round(from / STEP);
        this.brokeAt = undefined;
        this.edge = [this.row()];
        this.remembered.goBackTo(this.edge[0]!);
    }

    private row(): PlayedRow {
        return { time: this.time, values: Float64Array.from([...this.run.values().values()].flat()), forces: this.run.forces };
    }
}
