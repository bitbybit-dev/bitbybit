import type { Recipe } from "@bitbybit-dev/base";
import type { LiveFollower } from "./live-follower";

/**
 * Something that moves on with time and holds a state of its own, such as a clock or a world of
 * falling bodies. How many steps it makes of the time it is given is its own affair.
 * @beta Members may be added.
 */
export interface Playable {
    /**
     * Whether it runs.
     */
    readonly isPlaying: boolean;
    /**
     * Moves it on.
     * @param milliseconds - The time since the frame before
     */
    advance(milliseconds: number): void;
    /**
     * Asks to be told when it starts, among other changes.
     * @param changed - Called after a change
     * @returns A function that ends the telling
     */
    subscribe(changed: () => void): () => void;
}

/**
 * What work that is followed asks of its scene.
 */
export interface FollowerAsks {
    /** To be done again in the next frame */
    again(follower: LiveFollower): void;
    /** To be forgotten */
    ended(follower: LiveFollower): void;
}

/**
 * Work that is done again whenever a live value it read has changed.
 * @beta Members may be added.
 */
export interface Following {
    /**
     * Waits for the first time the work is done, or until that is ended. It fails when the work
     * does and an error ends it.
     */
    firstDone(): Promise<void>;
    /**
     * Whether it was ended: by `end`, by an error of its first time, or with everything else in the scene.
     */
    readonly isEnded: boolean;
    /**
     * Ends it.
     */
    end(): void;
}

/**
 * Something that lets go of what it holds when it is told to.
 * @beta Members may be added.
 */
export interface CanBeDisposed {
    /** Lets go of what it holds */
    dispose(): void;
}

/**
 * What some work gave, and what ends all that it started in the scene.
 * @beta Members may be added.
 */
export interface Gathered<T> {
    /** What the work gave */
    readonly made: T;
    /** Whether it started any */
    readonly hasStarted: boolean;
    /** Ends what it started */
    readonly end: () => void;
}

/**
 * A recipe, and what holds what a kernel made for its answers.
 */
export interface HoldingRecipe<T> {
    /** Works the value out */
    readonly recipe: Recipe<T>;
    /** Called with every new answer; what it returns lets go of it */
    readonly hold: (answer: T) => () => void;
}
