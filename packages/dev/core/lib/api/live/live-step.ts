import type { ItemLists, LiveStep, StepWork } from "./live-lists-types";
import { LiveItems, isAnyInputLive, isAnyLive } from "./live-items";

/**
 * Does one step of a script, and keeps on doing it while something it was given
 * changes, whether or not a later step looks at its results.
 *
 * While a list that changes has nothing in it, there is nothing to work on, so the step gives nothing.
 * @param lists - The items, by the names of the inputs
 * @param step - The scene, and how the step goes on in it
 * @param work - Works the results out, with what frees one of them
 * @returns What the work gives, or a `LiveItems` when it is to be done again
 * @beta
 */
export const liveStep = (lists: ItemLists, step: LiveStep, work: StepWork): unknown => {
    const { scene, follows, disposes = false } = step;
    const changing = Object.entries(lists).filter(([name, items]) => follows?.includes(name) !== true && isAnyLive(items)).map(([name]) => name);
    const free = (made: unknown): void => { scene.release(made, disposes); };
    const made = scene.overLists({ lists, follows, free, work: now => changing.some(name => now[name]!.length === 0) ? [] : work(now, isAnyInputLive(lists, follows) ? free : undefined) });
    if (made instanceof LiveItems) {
        scene.follow(() => { void made.value; });
    }
    return made;
};
