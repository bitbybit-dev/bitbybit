import { reportUncaught } from "../kernel-calls/report-uncaught";
import type { HeldAnswer } from "./live-types";

export class Answer<T> implements HeldAnswer {
    private users = 0;
    private isReplaced = false;

    constructor(readonly value: T, private readonly madeOf: readonly HeldAnswer[], private readonly free: (() => void) | undefined) { }

    hold(): void {
        this.users += 1;
    }

    letGo(): void {
        this.users -= 1;
        this.freeWhenUnused();
    }

    replace(): void {
        this.isReplaced = true;
        this.freeWhenUnused();
    }

    private freeWhenUnused(): void {
        if (this.isReplaced && this.users === 0) {
            try {
                this.free?.();
            } catch (error) {
                reportUncaught(error);
            }
            this.madeOf.forEach(answer => { answer.letGo(); });
        }
    }
}
