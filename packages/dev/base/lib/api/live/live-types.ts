import type { LiveValue } from "./live-value";

/**
 * What is called after a change.
 * @beta
 */
export type Told<T extends readonly unknown[] = []> = (...what: T) => void;

/**
 * Tells the listeners of one value that it may have changed.
 * @beta
 */
export type Telling = () => void;

/**
 * Something that is read while a recipe runs, and that the reader can stop waiting on.
 * @beta
 */
export interface ReadSource {
    leave(reader: LiveReader): void;
}

/**
 * A finished answer that stays usable for as long as somebody works with it.
 * @beta
 */
export interface HeldAnswer {
    hold(): void;
    letGo(): void;
}

/** Why a recipe gave no answer. */
export interface RecipeFailure {
    readonly error: unknown;
}

/** The recipe that is running now, when one is. */
export interface ReadingNow {
    reader: LiveReader | undefined;
}

/**
 * A recipe that is running: it notes what it reads, and is told once that something of it changed.
 * @beta
 */
export interface LiveReader {
    reads(source: ReadSource): void;
    holds(answer: HeldAnswer): void;
    outdate(): Telling[];
    waitsFor(other: LiveReader): void;
    isWaitingFor(reader: LiveReader): boolean;
}

/**
 * Gives what a live value is now, and has the recipe it was given to follow that value, also after
 * an `await`.
 * @beta
 */
export type ReadLive = <T>(live: LiveValue<T>) => T;

/**
 * Works a value out from live values. Before its first `await` it may read their `value`; after
 * that, only what it reads with `read` is followed.
 * @beta
 */
export type Recipe<T> = (read: ReadLive) => T | Promise<T>;

/**
 * How a clock starts out.
 * @beta Fields may be added.
 */
export interface ClockOptions {
    /** When it ends, in seconds. Left out, it runs on. */
    seconds?: number | undefined;
    /** Whether it starts over at its end instead of stopping there; false when left out. */
    loops?: boolean | undefined;
    /** How fast it runs: 1, when left out, is real time, 2 twice as fast, and a negative speed runs back. */
    speed?: number | undefined;
    /** Whether it runs from the start; false when left out. */
    playing?: boolean | undefined;
}
