/**
 * What a value of a configurator can be: a size or an angle, the name of a choice, a switch, or a
 * list of sizes such as the places of shelves.
 * @beta More may be added.
 */
export type SceneValue = number | string | boolean | readonly number[];

/**
 * One of the things a value can be chosen from.
 * @beta Fields may be added.
 */
export interface SceneValueOption {
    /** The value it stands for. */
    value: number | string | boolean;
    /** What people call it. */
    title: string;
    /** A short line under the title, such as a change in price. */
    note?: string | undefined;
    /** The address of a picture of it, for cards. A picture from another site needs that site's permission to be read (CORS). */
    image?: string | undefined;
    /** Its color as a hex text, for swatches. */
    color?: string | undefined;
    /** The name of the matching set it belongs to; the scene lights up once a set is complete. */
    set?: string | undefined;
    /** Whether it is locked: it stays in sight and cannot be chosen. */
    disabled?: boolean | undefined;
    /** Why it is locked, shown when someone tries to choose it. */
    hint?: string | undefined;
}

/**
 * A value and the limits it is kept in, as a control reads them before it shows itself.
 * @beta Fields may be added.
 */
export interface SceneValueInfo {
    /** The value now. */
    value: SceneValue;
    /** What people call it, such as `Width`; read out by screen readers when it is typed. */
    name?: string | undefined;
    /** The lowest number allowed, a finite one; 0 when left out. */
    min?: number | undefined;
    /** The highest number allowed, a finite one. When left out it is 100, and the whole length for a rail along points. */
    max?: number | undefined;
    /** The distance between two allowed numbers, counted from `min`; 1 when left out. */
    step?: number | undefined;
    /** The step for a number that is typed instead of dragged: 0 takes any number between the limits, and `step` holds when left out. Arrows and dividers keep to `step`. */
    typedStep?: number | undefined;
    /** The unit shown after the number, such as `cm` or `°`. Typed lengths are converted from `mm`, `cm`, `dm`, `m`, `km`, `in`, `ft` and `yd`, and words like `meters`. */
    unit?: string | undefined;
    /** For dividers: the least distance between two of them and from both ends; one step when left out. */
    gap?: number | undefined;
    /** For dividers: how many there can be; as many as fit when left out. */
    most?: number | undefined;
    /** What the value can be chosen from; any value within the limits when left out. */
    options?: readonly SceneValueOption[] | undefined;
    /** Whether the value is locked: its control stays in sight and cannot be moved. */
    disabled?: boolean | undefined;
    /** Why the value is locked, shown when someone tries to change it. */
    hint?: string | undefined;
}

/**
 * New values by their names. A control that moves several at once sends them together.
 * @beta More may be added.
 */
export type SceneValueChanges = Readonly<Record<string, SceneValue>>;

/**
 * Where the controls read values and send changes. The controls never keep a value of their own, so
 * whatever answers here stays in charge: an application's state, a form, or `SceneValues`. It may
 * settle on other values than it was asked for, and change further ones; the controls show what
 * `describe` gives afterwards.
 * @beta Its methods may still change.
 */
export interface SceneValuesPort {
    /**
     * Gives a value with its limits.
     * @param key - The name of the value
     * @returns The value as it is now, or undefined to hide every control of it
     */
    describe(key: string): SceneValueInfo | undefined;
    /**
     * Takes values that are passing by while they are still being changed.
     * @param changes - The values so far, by name
     * @returns Nothing, or a promise that settles once the model shows them; until then the same control sends no newer ones
     */
    preview(changes: SceneValueChanges): void | Promise<void>;
    /**
     * Takes the values a change ended on.
     * @param changes - The final values, by name
     * @returns Nothing, or a promise that settles once the model shows them
     */
    commit(changes: SceneValueChanges): void | Promise<void>;
    /**
     * Takes back a change that was given up, after at least one preview was sent.
     * @param changes - The values from before the change, by name
     * @returns Nothing, or a promise that settles once the model shows them
     */
    cancel(changes: SceneValueChanges): void | Promise<void>;
    /**
     * Asks to be told whenever a value or its limits may have changed.
     * @param changed - Called after a change
     * @returns A function that ends the telling
     */
    subscribe(changed: () => void): () => void;
}

/**
 * A change of the values `SceneValues` keeps.
 * @beta Fields may be added.
 */
export interface SceneValueChange {
    /** The values that changed, by name. */
    changes: SceneValueChanges;
    /** Whether the change has ended. False while a control is still being dragged. */
    final: boolean;
    /** Every value by its name, the new ones included. */
    values: Readonly<Record<string, SceneValue>>;
}

/**
 * The values `SceneValues` starts with, each with its limits, by name.
 * @beta More may be added.
 */
export type SceneValueInfos = Readonly<Record<string, SceneValueInfo>>;
