import { interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { callApp } from "./scene-app-call";
import type { SceneControlUpdate } from "./scene-controls-types";
import type { SceneValue, SceneValueChanges, SceneValuesPort } from "./scene-values-types";
import type { GateSend } from "./scene-update-gate-types";
import {
    HOLD_MILLISECONDS, LATE_MILLISECONDS, LIVE_MOST_MILLISECONDS, LONGEST_WAIT_MILLISECONDS, MEASURE_SHARE, PAUSE_MILLISECONDS, PAUSE_MOST_MILLISECONDS,
} from "./scene-update-gate.constants";

const isList = (value: SceneValue | undefined): value is readonly number[] => Array.isArray(value);

const areSame = (first: SceneValue | undefined, second: SceneValue): boolean =>
    isList(first) && isList(second) ? first.length === second.length && first.every((number, index) => number === second[index]) : first === second;

const canBeAwaited = (answer: unknown): answer is PromiseLike<unknown> => typeof answer === "object" && answer !== null && "then" in answer;

export class SceneUpdateGate {
    private sends = 0;
    private running = false;
    private startedAt = 0;
    private measured: number | undefined;
    private asked: SceneValueChanges | undefined;
    private last: [send: GateSend, changes: SceneValueChanges] | undefined;
    private going: SceneValueChanges | undefined;
    private pausing: ReturnType<typeof setTimeout> | undefined;
    private holding: ReturnType<typeof setTimeout> | undefined;
    private waiting: ReturnType<typeof setTimeout> | undefined;
    private kept: SceneValueChanges | undefined;
    private previewed = false;
    private rested = false;
    private disposed = false;

    constructor(private readonly port: SceneValuesPort, private readonly asks: SceneControlUpdate, private readonly changed: () => void) { }

    get mode(): Exclude<SceneControlUpdate, "auto"> {
        if (this.asks !== "auto") {
            return this.asks;
        }
        const time = this.measured ?? 0;
        if (time <= LIVE_MOST_MILLISECONDS) {
            return "live";
        }
        return time <= PAUSE_MOST_MILLISECONDS ? "pause" : "release";
    }

    get waits(): boolean {
        return this.mode !== "live" || (this.running && performance.now() - this.startedAt > LATE_MILLISECONDS);
    }

    held(key: string): SceneValue | undefined { return this.kept?.[key]; }

    move(changes: SceneValueChanges): void {
        this.stopTimers();
        this.asked = changes;
        this.rested = false;
        this.follow();
    }

    commit(changes: SceneValueChanges): void {
        this.end("commit", changes);
    }

    cancel(changes: SceneValueChanges): void {
        this.asked = undefined;
        this.stopTimers();
        if (this.last) {
            this.kept = { ...this.going, ...this.last[1] };
        } else if (this.previewed) {
            this.end("cancel", changes);
        } else {
            this.kept = this.going;
        }
    }

    portChanged(): void {
        if (!this.running && !this.last) {
            this.release();
        }
    }

    dispose(): void {
        this.stopTimers();
        this.asked = undefined;
        this.disposed = true;
    }

    private end(send: GateSend, changes: SceneValueChanges): void {
        const { kept, last } = this;
        this.asked = undefined;
        this.stopTimers();
        this.kept = { ...kept, ...changes };
        this.last = [send, { ...last?.[1], ...changes }];
        if (this.running) {
            clearTimeout(this.waiting);
            this.waiting = setTimeout(() => { this.giveUpWaiting(); }, Math.max(0, this.startedAt + LONGEST_WAIT_MILLISECONDS - performance.now()));
        }
        this.advance();
    }

    private giveUpWaiting(): void {
        this.sends++;
        this.running = false;
        this.measured = LONGEST_WAIT_MILLISECONDS;
        this.advance();
    }

    private follow(): void {
        if (this.mode === "live" || (this.mode === "pause" && this.rested)) {
            this.sendAsked();
        } else if (this.mode === "pause" && this.pausing === undefined) {
            this.pausing = setTimeout(() => {
                this.pausing = undefined;
                this.rested = true;
                this.sendAsked();
            }, PAUSE_MILLISECONDS);
        }
    }

    private advance(): void {
        if (this.running) {
            return;
        }
        if (this.last) {
            const [send, changes] = this.last;
            this.last = undefined;
            this.previewed = false;
            this.send(send, changes);
        } else if (this.asked !== undefined) {
            this.follow();
        }
    }

    private sendAsked(): void {
        if (this.running || this.asked === undefined) {
            return;
        }
        const changes = this.asked;
        this.asked = undefined;
        this.previewed = true;
        this.send("preview", changes);
    }

    private send(send: GateSend, changes: SceneValueChanges): void {
        this.startedAt = performance.now();
        this.going = send === "preview" ? undefined : changes;
        const answer = callApp(() => this.port[send](changes));
        if (!canBeAwaited(answer)) {
            this.finished(send);
            return;
        }
        this.running = true;
        const sent = ++this.sends;
        void Promise.resolve(answer).finally(() => {
            if (sent !== this.sends) {
                return;
            }
            this.running = false;
            clearTimeout(this.waiting);
            this.finished(send);
            this.advance();
        });
    }

    private finished(send: GateSend): void {
        this.going = undefined;
        if (this.disposed) {
            return;
        }
        const time = performance.now() - this.startedAt;
        this.measured = this.measured === undefined ? time : interpolated(this.measured, time, MEASURE_SHARE);
        if (send !== "preview" && this.kept && !this.last) {
            this.holdUntilShown(this.kept);
        }
        this.changed();
    }

    private holdUntilShown(changes: SceneValueChanges): void {
        if (Object.entries(changes).every(([key, value]) => areSame(callApp(() => this.port.describe(key))?.value, value))) {
            this.release();
        } else {
            this.holding = setTimeout(() => {
                this.release();
                this.changed();
            }, HOLD_MILLISECONDS);
        }
    }

    private release(): void {
        clearTimeout(this.holding);
        this.kept = undefined;
    }

    private stopTimers(): void {
        clearTimeout(this.pausing);
        this.pausing = undefined;
        this.release();
    }
}
