import { callApp } from "./scene-app-call";
import type { SceneValue, SceneValueChange, SceneValueChanges, SceneValueInfo, SceneValueInfos, SceneValuesPort } from "./scene-values-types";

/**
 * Keeps the values of a configurator for an application that has no state of its own for them. The
 * same store can feed the scene controls and the inputs of a page, so both always show one value.
 * @beta Methods may be added.
 */
export class SceneValues implements SceneValuesPort {
    private readonly infos: Map<string, SceneValueInfo>;
    private readonly listeners = new Set<() => void>();

    /**
     * Makes a store.
     * @param values - The values to start with, each with its limits, by name
     * @param onChange - Called after every change, whoever made it. Return a promise that settles once the model shows the value, and the same control sends no newer value before that; only the final one goes out after five seconds at the latest
     */
    constructor(values: SceneValueInfos, private readonly onChange?: (change: SceneValueChange) => void | Promise<void>) {
        this.infos = new Map(Object.entries(values));
    }

    /**
     * Gives every value.
     * @returns The values by name
     */
    all(): Record<string, SceneValue> {
        return Object.fromEntries([...this.infos].map(([key, info]) => [key, info.value]));
    }

    /**
     * Gives one value.
     * @param key - The name of the value
     * @returns The value, or undefined when there is none of that name
     */
    get(key: string): SceneValue | undefined {
        return this.infos.get(key)?.value;
    }

    /**
     * Changes one value, as an input of the page does.
     * @param key - The name of the value
     * @param value - The new value
     * @param final - Whether the change has ended, true when left out
     */
    set(key: string, value: SceneValue, final: boolean = true): void {
        void this.change({ [key]: value }, final);
    }

    /**
     * Changes the limits, the name or the lock of a value without telling the change function.
     * @param key - The name of the value
     * @param change - What to change
     */
    limit(key: string, change: Partial<SceneValueInfo>): void {
        this.infos.set(key, { ...this.known(key), ...change });
        this.tell();
    }

    /**
     * Gives a value with its limits, for the controls.
     * @param key - The name of the value
     * @returns The value with its limits, or undefined when there is none of that name
     */
    describe(key: string): SceneValueInfo | undefined {
        return this.infos.get(key);
    }

    /**
     * Takes values that are still being changed, from the controls.
     * @param changes - The values so far, by name
     * @returns What the change function given to the store returned
     */
    preview(changes: SceneValueChanges): void | Promise<void> {
        return this.change(changes, false);
    }

    /**
     * Takes the values a change ended on, from the controls.
     * @param changes - The final values, by name
     * @returns What the change function given to the store returned
     */
    commit(changes: SceneValueChanges): void | Promise<void> {
        return this.change(changes, true);
    }

    /**
     * Takes back a change that was given up, from the controls.
     * @param changes - The values from before the change, by name
     * @returns What the change function given to the store returned
     */
    cancel(changes: SceneValueChanges): void | Promise<void> {
        return this.change(changes, true);
    }

    /**
     * Asks to be told after every change of a value or its limits.
     * @param changed - Called after a change
     * @returns A function that ends the telling
     */
    subscribe(changed: () => void): () => void {
        this.listeners.add(changed);
        return () => { this.listeners.delete(changed); };
    }

    private change(changes: SceneValueChanges, final: boolean): void | Promise<void> {
        const infos = Object.entries(changes).map(([key, value]): [string, SceneValueInfo] => [key, { ...this.known(key), value }]);
        infos.forEach(([key, info]) => { this.infos.set(key, info); });
        this.tell();
        return this.onChange?.({ changes, final, values: this.all() });
    }

    private known(key: string): SceneValueInfo {
        const info = this.infos.get(key);
        if (!info) {
            throw new Error(`There is no value called "${key}". The values are ${[...this.infos.keys()].join(", ")}.`);
        }
        return info;
    }

    private tell(): void {
        for (const listener of [...this.listeners]) {
            callApp(listener);
        }
    }
}
