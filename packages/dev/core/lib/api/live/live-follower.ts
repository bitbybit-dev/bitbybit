import { EndedError, LiveResult, LiveValue, NotReadyError, isPromise } from "@bitbybit-dev/base";
import type { FollowerAsks, Following } from "./live-scene-types";
import { UncaughtErrors } from "./uncaught-errors";

export class LiveFollower implements Following {
    private readonly done: LiveResult<void>;
    private leave = (): void => undefined;
    private readonly errors = new UncaughtErrors();
    private wasDone = false;
    private isOver = false;

    constructor(work: () => void | Promise<void>, private readonly isEndedByFirstError: boolean, private readonly asks: FollowerAsks) {
        this.done = new LiveResult(() => {
            const made = work();
            return isPromise(made) ? made.then(this.succeeded) : this.succeeded();
        });
    }

    get isEnded(): boolean {
        return this.isOver;
    }

    begin(): void {
        this.leave = this.done.subscribe(() => { this.asks.again(this); });
        this.attempt(error => {
            if (!this.isEndedByFirstError) {
                this.errors.report(error);
                return;
            }
            this.end();
            throw error;
        });
    }

    async firstDone(): Promise<void> {
        if (this.wasDone) {
            return;
        }
        try {
            await LiveValue.withoutFollowing(async () => { await this.done.firstAnswer(); });
        } catch (error) {
            if (this.isEndedByFirstError && !(error instanceof NotReadyError)) {
                this.end();
                throw error;
            }
        }
    }

    doAgain(): void {
        this.attempt(error => { this.errors.report(error); });
    }

    end(): void {
        if (this.isOver) {
            return;
        }
        this.isOver = true;
        this.leave();
        this.done.end();
        this.asks.ended(this);
    }

    private readonly succeeded = (): void => {
        this.wasDone = true;
        this.errors.report(undefined);
    };

    private attempt(failed: (error: unknown) => void): void {
        try {
            void this.done.value;
        } catch (error) {
            if (error instanceof EndedError) {
                this.end();
            } else if (!(error instanceof NotReadyError)) {
                failed(error);
            }
        }
    }

}
