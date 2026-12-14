import type * as Inputs from "../../../api/inputs";
import type { RecordLink, RecordNamed } from "./sheet-record-types";
import type { SheetRecord, SheetRecordRegion } from "../../../api/models/sheet-metal/sheet-record";

export const DEFAULT_NAME_WORDS = ["plate", "contour", "loft", "sweep", "flange", "hem", "fold", "jog", "lance", "join", "closure", "rip", "pocket", "dimple", "louver", "bridge", "extrudedHole", "emboss", "bead", "gusset"] as const;

export type DefaultNameWord = typeof DEFAULT_NAME_WORDS[number];

const DEFAULT_NAME = new RegExp(`^(${DEFAULT_NAME_WORDS.join("|")})([1-9][0-9]*)$`);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isNamedList = (value: unknown): boolean => Array.isArray(value) && value.every(item => isObject(item) && typeof item["id"] === "string" && typeof item["feature"] === "string");

const isRecordData = (value: unknown): value is SheetRecord => isObject(value)
    && isObject(value["settings"])
    && ["regions", "bends", "seams", "forms"].every(list => isNamedList(value[list]))
    && (value["formed"] === undefined || isNamedList(value["formed"]));

export function parsedRecord(text: string): SheetRecord | undefined {
    try {
        const value: unknown = JSON.parse(text);
        return isRecordData(value) ? value : undefined;
    } catch {
        return undefined;
    }
}

const itemsOf = (record: SheetRecord): RecordNamed[] => [...record.regions, ...record.bends, ...record.seams, ...record.forms, ...(record.formed ?? [])];

export function namesIn(record: SheetRecord | undefined): string[] {
    return record === undefined ? [] : itemsOf(record).map(item => item.id);
}

const isTaken = (name: string, names: readonly string[]): boolean => names.some(id => id === name || id.startsWith(`${name}.`));

export function freeName(word: string, names: readonly string[]): string {
    let number = 1;
    while (isTaken(`${word}${number}`, names)) {
        number += 1;
    }
    return `${word}${number}`;
}

export function featureName(given: string | undefined, word: DefaultNameWord, records: readonly (SheetRecord | undefined)[]): string {
    return given === undefined || given === null || given === "" ? freeName(word, records.flatMap(namesIn)) : given;
}

export function framesOf(record: SheetRecord | undefined): Record<string, Inputs.Base.Frame> {
    return Object.fromEntries((record?.regions ?? []).map((region: SheetRecordRegion) => [region.id, region.frame]));
}

function renamedItem<T extends RecordNamed>(item: T, renames: ReadonlyMap<string, string>): T {
    const renamed = renames.get(item.feature);
    if (renamed === undefined) {
        return item;
    }
    const id = item.id === item.feature || item.id.startsWith(`${item.feature}.`) ? `${renamed}${item.id.slice(item.feature.length)}` : item.id;
    return { ...item, id, feature: renamed };
}

function renamedRecord(record: SheetRecord, renames: ReadonlyMap<string, string>): SheetRecord {
    const named = new Map<string, string>();
    const keepName = <T extends RecordNamed>(item: T): T => {
        const renamed = renamedItem(item, renames);
        named.set(item.id, renamed.id);
        return renamed;
    };
    const regions = record.regions.map(keepName);
    const formed = record.formed?.map(keepName);
    const relinked = <L extends RecordLink>(link: L): L => {
        const renamed = renamedItem(link, renames);
        return { ...renamed, regions: [named.get(link.regions[0]) ?? link.regions[0], named.get(link.regions[1]) ?? link.regions[1]] };
    };
    return {
        ...record,
        regions,
        bends: record.bends.map(relinked),
        seams: record.seams.map(relinked),
        forms: record.forms.map(form => renamedItem(form, renames)),
        ...(formed === undefined ? {} : { formed }),
    };
}

/**
 * The second record of a join with every feature of a default name that the first record also uses
 * renamed to the lowest number neither uses, so two parts made with default names join.
 */
export function recordApartFrom(first: SheetRecord | undefined, secondText: string): string {
    const second = parsedRecord(secondText);
    if (first === undefined || second === undefined) {
        return secondText;
    }
    const firstNames = namesIn(first);
    const reserved = [...firstNames, ...namesIn(second)];
    const renames = new Map<string, string>();
    new Set(itemsOf(second).map(item => item.feature)).forEach(feature => {
        const word = DEFAULT_NAME.exec(feature)?.[1];
        if (word !== undefined && isTaken(feature, firstNames)) {
            const renamed = freeName(word, reserved);
            renames.set(feature, renamed);
            reserved.push(renamed);
        }
    });
    return renames.size === 0 ? secondText : JSON.stringify(renamedRecord(second, renames));
}
