import type { UnitOfLength } from "../services/helpers/helper-types";
import { isUnitOfLength, snappedLength } from "../services/helpers/geometry/lengths";
import type { DtoClass, DtoLength, DtoLengths, LengthsDeclaration, ResolvedCall } from "./dto-lengths-types";
import { isFiniteNumber } from "./unknown-values";

const LENGTHS = Symbol.for("bitbybit.dtoLengths");

function convertedNamed(lengths: DtoLengths, values: Readonly<Record<string, unknown>>, unitOf: (length: DtoLength) => readonly [unknown, unknown]): Record<string, number> {
    const converted: Record<string, number> = {};
    for (const [name, length] of Object.entries(lengths)) {
        const value = values[name];
        const [from, to] = unitOf(length);
        if (isFiniteNumber(value) && isUnitOfLength(from) && isUnitOfLength(to)) {
            converted[name] = snappedLength(value, from, to);
        }
    }
    return converted;
}

/**
 * The lengths a DTO class declares, with those of the classes it extends.
 * @param Dto - The DTO class
 * @returns Its lengths by property name, or undefined for a class without any
 */
export function lengthsOf(Dto: DtoClass): DtoLengths | undefined {
    return Reflect.get(Dto, LENGTHS) as DtoLengths | undefined;
}

/**
 * Declares which properties of a DTO class are lengths in the unit another of its properties names,
 * as the assembled inputs do from the `lengthIn` tags. `resolveDto` then converts a default the
 * caller left out into the unit the caller chose.
 * @param Dto - The DTO class
 * @param declaration - The unit's property, the lengths in it and their usual sizes
 */
export function declareLengths(Dto: DtoClass, { unit, lengths, usual = {}, usualUnit }: LengthsDeclaration): void {
    const own = lengths.map((name): [string, DtoLength] => {
        const value = usual[name];
        return [name, value === undefined || usualUnit === undefined ? { unit } : { unit, usual: { value, unit: usualUnit } }];
    });
    Object.defineProperty(Dto, LENGTHS, { value: { ...lengthsOf(Dto), ...Object.fromEntries(own) }, configurable: true });
}

/**
 * The defaults of a DTO's lengths a caller left out, in the unit the caller chose: a default is a
 * number in the unit the DTO starts with, so a length nobody gave keeps its size when only the unit
 * changes.
 * @param Dto - The DTO class
 * @param call - What a new `Dto` holds, the inputs laid over that, and which properties the caller left out
 * @returns The converted defaults by property name
 */
export function lengthsLeftOut(Dto: DtoClass, { defaults, resolved, isLeftOut }: ResolvedCall): Readonly<Record<string, number>> {
    const lengths = lengthsOf(Dto);
    if (lengths === undefined) {
        return {};
    }
    const moved = Object.entries(lengths).filter(([name, { unit }]) => defaults[unit] !== resolved[unit] && isLeftOut(name));
    return convertedNamed(Object.fromEntries(moved), defaults, ({ unit }) => [defaults[unit], resolved[unit]]);
}

/**
 * The sizes of a DTO in another unit: every length it declares is converted out of the unit it
 * names, and that property then names the new one. Sizes that name no unit are returned as they are.
 * @param Dto - The DTO class whose lengths these are
 * @param sizes - The sizes, as resolved over the defaults of `Dto`
 * @param unit - The unit to give them in
 * @returns The sizes in `unit`
 */
export function sizesInUnit<T extends object>(Dto: DtoClass, sizes: T, unit: UnitOfLength | undefined): T {
    const lengths = lengthsOf(Dto);
    if (lengths === undefined || unit === undefined) {
        return sizes;
    }
    const values = sizes as Readonly<Record<string, unknown>>;
    const units = [...new Set(Object.values(lengths).map(length => length.unit))].filter(name => isUnitOfLength(values[name]));
    return { ...sizes, ...convertedNamed(lengths, values, length => [values[length.unit], unit]), ...Object.fromEntries(units.map(name => [name, unit])) };
}
