import type { DtoConstraints } from "./constraints";
import { lengthsLeftOut } from "./dto-lengths";
import { isRecord } from "./unknown-values";
import { layUpAxisFlags } from "./up-axis-aliases";

/**
 * A DTO class that can be constructed with no arguments, which gives every defaulted property its
 * default.
 */
export type DtoConstructor<T extends object = object> = new () => T;

/**
 * What an operation takes: its inputs DTO, the properties of that DTO that hold another DTO
 * whose defaults apply too, and what each property accepts. An operation that takes no DTO has none
 * of them.
 */
export type DtoEntry = {
    readonly dto?: DtoConstructor;
    readonly nested?: Readonly<Record<string, DtoConstructor>>;
    readonly constraints?: DtoConstraints;
};

/**
 * Every public operation of a kernel by its dotted path, and what it takes.
 */
export type DtoRegistry = Readonly<Record<string, DtoEntry>>;

/**
 * A DTO as its defaults leave it: the defaulted keys `K` are present and never undefined, and every
 * other property keeps its declared type.
 */
export type WithDefaults<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: Exclude<T[P], undefined> };

const hasDefault = (key: string, defaults: Readonly<Record<string, unknown>>): boolean => Object.prototype.hasOwnProperty.call(defaults, key) && defaults[key] !== undefined;

const isUnset = (value: unknown, key: string, defaults: Readonly<Record<string, unknown>>): boolean =>
    value === undefined || (value === null && hasDefault(key, defaults)) || (value === "" && !hasDefault(key, defaults));

/**
 * Builds the DTO a service reads from what a caller passed: the defaults a new `Dto` holds, with the
 * caller's properties laid over them. A property the caller set to undefined keeps its default, and
 * so does one the caller set to null when the DTO has a default for it - a form or a JSON
 * payload spells "not set" as null - while null on a property with no default stays null. An empty
 * text on a property with no default is left out, since an empty text there means "not set", while an empty
 * text in place of a default stays, since the caller chose it over the default. A caller
 * that passed nothing gets the defaults alone. The result is a new plain object - a DTO carries data
 * and no behaviour, and a plain object is what crosses a worker boundary and what a walk over the
 * inputs treats as data - and the caller's object is never changed. Properties named in `nested`
 * hold a DTO of their own and get its defaults the same way. On a DTO with an `upAxis` default, the
 * deprecated `adjustZtoY` and `adjustYtoZ` flags a caller gives are laid onto `upAxis` and dropped. A
 * length the caller left out while choosing another unit is its default converted into that unit; a
 * number the caller gave is never converted.
 * @param Dto - The DTO class whose initializers are the defaults
 * @param inputs - What the caller passed, usually an object literal
 * @param nested - The properties that hold a DTO, and its class
 * @returns A new plain object holding every default the caller did not override
 * @throws InputError when a deprecated up-axis flag asks for another turn than `upAxis` or the other flag
 */
export function resolveDto<T extends object>(Dto: DtoConstructor<T>, inputs: unknown, nested?: Readonly<Record<string, DtoConstructor>>): T {
    const defaults = new Dto() as Record<string, unknown>;
    const resolved: Record<string, unknown> = { ...defaults };
    if (isRecord(inputs)) {
        for (const key of Object.keys(inputs)) {
            const value = inputs[key];
            if (!isUnset(value, key, defaults)) {
                resolved[key] = value;
            }
        }
        layUpAxisFlags(resolved, inputs, defaults);
        Object.assign(resolved, lengthsLeftOut(Dto, { defaults, resolved, isLeftOut: name => isUnset(inputs[name], name, defaults) }));
    }
    if (nested) {
        for (const [key, NestedDto] of Object.entries(nested)) {
            const value = resolved[key];
            if (isRecord(value)) {
                resolved[key] = resolveDto(NestedDto, value);
            }
        }
    }
    return resolved as T;
}

/**
 * Whether `path` names an operation the registry lists.
 * @param registry - A kernel's operations by dotted path
 * @param path - The dotted path to look up
 * @returns True when the registry lists the path
 */
export function isRegisteredOperation(registry: DtoRegistry, path: string): boolean {
    return Object.prototype.hasOwnProperty.call(registry, path);
}

/**
 * The inputs an operation should receive: `inputs` over the defaults of the DTO the registry names
 * for `path`. Inputs to an operation the registry does not list, or that takes no DTO, are returned
 * as they are.
 * @param registry - A kernel's operations by dotted path
 * @param path - The dotted path of the operation
 * @param inputs - What the caller passed
 * @returns The inputs with the DTO's defaults applied
 */
export function resolveInputs(registry: DtoRegistry, path: string, inputs: unknown): unknown {
    if (!isRegisteredOperation(registry, path)) {
        return inputs;
    }
    const entry = registry[path]!;
    return entry.dto ? resolveDto(entry.dto, inputs, entry.nested) : inputs;
}
