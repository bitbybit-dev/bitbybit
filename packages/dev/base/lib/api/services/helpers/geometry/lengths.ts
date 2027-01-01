import { checkedChoice } from "./input-checks";
import type { UnitOfLength } from "../helper-types";
import { roundedTo } from "./scalars";
import { CONVERTED_PLACES, MILLIMETRES_PER_UNIT, TABLE_PLACES } from "./lengths.constants";

const UNITS: readonly string[] = Object.keys(MILLIMETRES_PER_UNIT);

export const isUnitOfLength = (unit: unknown): unit is UnitOfLength => UNITS.includes(unit as string);

export const checkedUnitOfLength = (unit: unknown, property: string): UnitOfLength => checkedChoice(unit, UNITS, property) as UnitOfLength;

export const millimetresPerUnitOf = (unit: UnitOfLength): number => MILLIMETRES_PER_UNIT[unit];

export const lengthConverted = (value: number, from: UnitOfLength, to: UnitOfLength): number => from === to ? value : value * MILLIMETRES_PER_UNIT[from] / MILLIMETRES_PER_UNIT[to];

export const snappedLengthTo = (value: number, from: UnitOfLength, millimetresPerTarget: number): number =>
    MILLIMETRES_PER_UNIT[from] === millimetresPerTarget ? value : roundedTo(value * MILLIMETRES_PER_UNIT[from] / millimetresPerTarget, CONVERTED_PLACES);

export const snappedLength = (value: number, from: UnitOfLength, to: UnitOfLength): number => snappedLengthTo(value, from, MILLIMETRES_PER_UNIT[to]);

export const tableLength = (value: number, from: UnitOfLength, table: UnitOfLength): number => from === table ? value : roundedTo(lengthConverted(value, from, table), TABLE_PLACES[table]);

export function lengthsConverted<T extends Readonly<Record<K, number>>, K extends keyof T>(record: T, fields: readonly K[], from: UnitOfLength, to: UnitOfLength): T {
    const converted: Partial<Record<K, number>> = {};
    fields.forEach(field => { converted[field] = snappedLength(record[field], from, to); });
    return { ...record, ...converted };
}
