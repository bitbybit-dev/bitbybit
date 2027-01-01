import { readBy } from "./reading";

/**
 * A value that changes while people watch, such as a time, the setting of a slider, or anything
 * worked out from those. Read `value` for what it is now. Drawn, it keeps its drawing up to date.
 * @beta Members may be added.
 */
export abstract class LiveValue<T> {
    /**
     * Does something without the recipe that is running following what is read there. For whatever
     * has a state of its own and may be made inside a recipe, such as a clock: otherwise the recipe
     * would make a new one after every change of it.
     * @param work - What to do
     * @returns What it gives
     */
    static withoutFollowing<R>(work: () => R): R {
        return readBy(undefined, work);
    }

    /**
     * What it is now.
     */
    abstract readonly value: T;

    /**
     * Whether there is a value to read. Only one that is worked out in the background, such as a
     * kernel shape, takes a while until its first answer.
     */
    get ready(): boolean {
        return true;
    }

    /**
     * Asks to be told when it may have changed. Read `value` when told: until somebody has, there
     * is nothing new to tell.
     * @param changed - Called after a change
     * @returns A function that ends the telling
     */
    abstract subscribe(changed: () => void): () => void;

    /**
     * What it is now, so that JSON written of something live holds the value itself.
     */
    toJSON(): unknown {
        return this.ready ? this.value : undefined;
    }
}
