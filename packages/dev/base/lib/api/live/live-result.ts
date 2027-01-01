import { InputError } from "../kernel-calls/errors";
import { isPromise } from "../kernel-calls/unknown-values";
import { Answer } from "./answer";
import { Changes } from "./changes";
import type { HeldAnswer, LiveReader, ReadLive, ReadSource, Recipe, RecipeFailure, Telling } from "./live-types";
import { LiveValue } from "./live-value";
import { EndedError, NotReadyError } from "./not-ready-error";
import { currentReader, readBy } from "./reading";

const madeOfItself = (): InputError => new InputError("A live value cannot be worked out from itself.");

/**
 * A live value worked out by a recipe from other live values. The recipe runs again only when one
 * of the live values it read has changed and somebody reads the answer.
 *
 * A recipe that returns a promise is worked out in the background, one run at a time: until a new
 * answer is there the last one stays, and changes made meanwhile are taken up by one more run. Live
 * values are followed when they are read before the first `await`, or with the `read` it is given.
 *
 * A recipe that changes what it has read is worked out once more too, with the new values.
 * @beta Members may be added.
 */
export class LiveResult<T> extends LiveValue<T> implements LiveReader {
    private readonly changes = new Changes();
    private readonly sources = new Set<ReadSource>();
    private held: HeldAnswer[] = [];
    private answer: Answer<T> | undefined;
    private failure: RecipeFailure | undefined;
    private isOutdated = true;
    private isRunning = false;
    private isReading = false;
    private isEnded = false;
    private awaited: LiveReader | undefined;

    /**
     * Makes a live value of a recipe. Nothing runs until somebody reads or follows it.
     * @param recipe - Works the value out, reading the live values it depends on
     * @param hold - Called with every new answer; what it returns is called once a newer one has replaced that answer and nobody works with it any more; where that fails, it is reported as an uncaught error
     */
    constructor(private readonly recipe: Recipe<T>, private readonly hold?: (answer: T) => () => void) {
        super();
    }

    /**
     * What it is now. Fails with the error of its recipe when that failed, and while a first answer
     * is still being worked out; a recipe that reads it then waits for it.
     */
    override get value(): T {
        this.bringUpToDate();
        if (this.failure !== undefined) {
            throw this.failure.error;
        }
        if (this.answer === undefined) {
            throw this.missing();
        }
        currentReader()?.holds(this.answer);
        return this.answer.value;
    }

    /**
     * Whether there is an answer to read. False while the first one is being worked out, and after
     * the recipe failed.
     */
    override get ready(): boolean {
        this.bringUpToDate();
        return this.failure === undefined && this.answer !== undefined;
    }

    /**
     * Waits until there is an answer. It fails when the recipe does before that, and when it is ended.
     * @returns The answer
     */
    async firstAnswer(): Promise<T> {
        while (!this.ready) {
            if (this.failure !== undefined) {
                throw this.failure.error;
            }
            if (this.isEnded) {
                throw new EndedError();
            }
            await this.nextChange();
        }
        return this.value;
    }

    override subscribe(changed: () => void): () => void {
        const leave = this.changes.subscribe(changed);
        this.refresh();
        return leave;
    }

    /**
     * Ends it: its answer is let go of and it is worked out no more. Reading it fails from then on.
     */
    end(): void {
        this.isEnded = true;
        this.leaveSources();
        this.answer?.replace();
        this.answer = undefined;
        this.failure = undefined;
        this.changes.tell();
    }

    /**
     * @ignore true
     */
    reads(source: ReadSource): void {
        this.sources.add(source);
    }

    /**
     * @ignore true
     */
    holds(answer: HeldAnswer): void {
        answer.hold();
        this.held.push(answer);
    }

    /**
     * @ignore true
     */
    outdate(): Telling[] {
        this.leaveSources();
        this.isOutdated = true;
        return this.isRunning ? [] : [() => { this.changes.tellListeners(); }, ...this.changes.outdateReaders()];
    }

    /**
     * @ignore true
     */
    waitsFor(other: LiveReader): void {
        this.awaited = other;
    }

    /**
     * @ignore true
     */
    isWaitingFor(reader: LiveReader): boolean {
        return this.awaited !== undefined && (this.awaited === reader || this.awaited.isWaitingFor(reader));
    }

    private readonly read: ReadLive = live => readBy(this, () => live.value);

    private missing(): Error {
        if (this.isEnded) {
            return new EndedError();
        }
        const reader = currentReader();
        if (reader !== undefined && this.isWaitingFor(reader)) {
            this.changes.leave(reader);
            return madeOfItself();
        }
        reader?.waitsFor(this);
        return new NotReadyError();
    }

    private leaveSources(): void {
        this.sources.forEach(source => { source.leave(this); });
        this.sources.clear();
    }

    private async nextChange(): Promise<void> {
        await new Promise<void>(resolve => {
            const leave = this.changes.subscribe(() => {
                leave();
                resolve();
            });
        });
    }

    private bringUpToDate(): void {
        this.refuseItself();
        this.changes.read();
        this.refresh();
    }

    private refuseItself(): void {
        if (this.isReading) {
            throw madeOfItself();
        }
    }

    private refresh(): void {
        this.refuseItself();
        if (!this.isOutdated || this.isRunning || this.isEnded) {
            return;
        }
        this.run();
        if (this.isOutdated && !this.isRunning) {
            this.changes.tell();
        }
    }

    private run(): void {
        this.isOutdated = false;
        this.isRunning = true;
        this.failure = undefined;
        this.awaited = undefined;
        let made: T | Promise<T>;
        try {
            this.isReading = true;
            made = readBy(this, () => this.recipe(this.read));
        } catch (error) {
            this.fail(error);
            return;
        } finally {
            this.isReading = false;
        }
        if (isPromise(made)) {
            made.then(value => { this.finish(value); }, (error: unknown) => { this.fail(error); }).finally(() => { this.changes.tell(); });
        } else {
            this.finish(made);
        }
    }

    private finish(value: T): void {
        const before = this.answer;
        let replaced: (() => void) | undefined;
        try {
            replaced = this.hold?.(value);
        } catch (error) {
            this.fail(error, false);
            return;
        }
        this.answer = new Answer(value, this.takeHeld(), replaced);
        this.isRunning = false;
        before?.replace();
        if (this.isEnded) {
            this.end();
        }
    }

    private fail(error: unknown, isWaiting = error instanceof NotReadyError && !(error instanceof EndedError)): void {
        this.takeHeld().forEach(answer => { answer.letGo(); });
        this.isRunning = false;
        if (this.isEnded) {
            this.end();
        } else if (!isWaiting) {
            this.failure = { error };
        }
    }

    private takeHeld(): HeldAnswer[] {
        const { held } = this;
        this.held = [];
        return held;
    }
}
