import type { LiveScene } from "./live-scene";

/**
 * The items one step of a script was given, by the names of its inputs.
 * @beta
 */
export type ItemLists = Record<string, readonly unknown[]>;

/**
 * What one step of a script does with the items it was given.
 * @beta Fields may be added.
 */
export interface ListWork {
    /** The items, live or not. */
    readonly lists: ItemLists;
    /** The inputs whose live values are handed on as they are, to a method that follows them itself. */
    readonly follows?: readonly string[] | undefined;
    /** Works the results out, at once or in the end. It is given lists of its own, and anything it gives but a list stands for no results. */
    readonly work: (lists: Record<string, unknown[]>) => unknown;
    /** Frees a result that no later result is, once nobody works with it any more. */
    readonly free?: ((result: unknown) => void) | undefined;
    /** Told why the work failed, and nothing once it succeeds again. Left out, an error is reported as an uncaught one. */
    readonly tell?: ((error: unknown) => void) | undefined;
}

/**
 * How one step of a script goes on by itself.
 * @beta Fields may be added.
 */
export interface LiveStep {
    /** The scene that follows the changes. */
    readonly scene: LiveScene;
    /** The inputs whose live values its method follows by itself. */
    readonly follows?: readonly string[] | undefined;
    /** Whether its results are objects of the scene that newer ones replace; false when left out. */
    readonly disposes?: boolean | undefined;
}

/**
 * Works out the results of one step of a script.
 * @param lists - The items now, in lists of its own
 * @param free - Frees a result that is not handed on, for a step that is done again
 * @beta
 */
export type StepWork = (lists: Record<string, unknown[]>, free: ((made: unknown) => void) | undefined) => unknown;
