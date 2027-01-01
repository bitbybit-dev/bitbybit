import { LiveResult, LiveValue } from "@bitbybit-dev/base";
import type { Recipe } from "@bitbybit-dev/base";
import type { ItemLists } from "./live-lists-types";

const LIST_THAT_CHANGES = "a list that changes";

const itemsIn = (value: unknown): unknown[] => value instanceof LiveItems
    ? value.value.flatMap(itemsIn)
    : value instanceof LiveValue ? itemsIn(value.value) : [value];

/**
 * A list that changes, as one step of a script gives for inputs that change. It stands for
 * its items: a step after it works on what the items are now, and drawn, each is drawn by itself.
 * @beta Members may be added.
 */
export class LiveItems extends LiveResult<readonly unknown[]> {
    /**
     * Makes a list that changes. Nothing runs until somebody reads or follows it.
     * @param recipe - Works the items out, reading the live values they depend on
     * @param hold - Called with every new list; what it returns is called once a newer one has replaced that list and nobody works with it any more
     * @param ended - Called when it is ended
     */
    constructor(recipe: Recipe<readonly unknown[]>, hold?: (items: readonly unknown[]) => () => void, private readonly ended?: (items: LiveItems) => void) {
        super(recipe, hold);
    }

    /**
     * Ends it: what its items hold is let go of, and it is worked out no more.
     */
    override end(): void {
        super.end();
        this.ended?.(this);
    }

    /**
     * What JSON written of it holds: that it is a list that changes, and none of its items, which
     * may not be there yet.
     */
    override toJSON(): unknown {
        return LIST_THAT_CHANGES;
    }
}

/**
 * What the items of a list are now, with the items of a list that changes in its place.
 * @param items - The items, live or not
 * @beta
 */
export const itemsNow = (items: readonly unknown[]): unknown[] => items.flatMap(itemsIn);

/**
 * What a value is now: the first item of a list that changes, and what any other live value stands for.
 * @param value - The value, live or not
 * @beta
 */
export const valueNow = (value: unknown): unknown => value instanceof LiveValue ? itemsIn(value)[0] : value;

/**
 * Whether any item of a list changes.
 * @param items - The items
 * @beta
 */
export const isAnyLive = (items: readonly unknown[]): boolean => items.some(item => item instanceof LiveValue);

/**
 * Whether something changes in what a step of a script was given.
 * @param lists - The items, by the names of the inputs
 * @param follows - The inputs its method follows by itself, which do not count
 * @beta
 */
export const isAnyInputLive = (lists: ItemLists, follows: readonly string[] = []): boolean => Object.entries(lists)
    .some(([name, items]) => !follows.includes(name) && isAnyLive(items));

/**
 * A list as it is, or a list that follows it when something in it changes.
 * @param items - The list. Anything else is given back as it is
 * @beta
 */
export const followedList = (items: unknown): unknown => Array.isArray(items) && isAnyLive(items) ? new LiveItems(() => itemsNow(items)) : items;

/**
 * The items of a list with the lists among them taken apart, one level deep; for a list in which
 * something changes, a list that follows it.
 * @param items - The list. Anything else is given back as it is
 * @beta
 */
export const flatItems = (items: unknown): unknown => {
    const list = followedList(items);
    if (list instanceof LiveItems) {
        return new LiveItems(() => itemsNow([list]).flat());
    }
    return Array.isArray(list) ? list.flat() : list;
};
