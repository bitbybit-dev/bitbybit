import type { KernelObjectReference } from "./answered-objects-types";
import { isRecord } from "./unknown-values";

const isReferenceTo = (type: string, value: object): value is KernelObjectReference =>
    "type" in value && value.type === type && "hash" in value && (typeof value.hash === "string" || typeof value.hash === "number");

const isBinary = (value: object): boolean => ArrayBuffer.isView(value) || value instanceof ArrayBuffer;

/**
 * The references to kernel objects of one kind inside a value, at any depth of lists and records. A
 * list of lists is judged by the first of them, so points and other long lists cost next to nothing.
 * @param value - The value to look through
 * @param type - What kind of object the references name
 * @returns The references, as the very objects the value holds
 * @beta
 */
export function referencesIn(value: unknown, type: string): KernelObjectReference[] {
    if (Array.isArray(value)) {
        return holdsRecords(value) ? value.flatMap(item => referencesIn(item, type)) : [];
    }
    if (!isRecord(value) || isBinary(value)) {
        return [];
    }
    return isReferenceTo(type, value) ? [value] : Object.values(value).flatMap(item => referencesIn(item, type));
}

function holdsRecords(list: readonly unknown[]): boolean {
    const firstList: unknown = list.find(item => Array.isArray(item) && item.length > 0);
    return list.some(isRecord) || (Array.isArray(firstList) && holdsRecords(firstList));
}
