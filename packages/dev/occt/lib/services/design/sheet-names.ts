import type * as Models from "../../api/models";
import { parsedRecord } from "../fabrication/sheet-metal/sheet-records";
import type { SheetRecordData } from "../fabrication/sheet-metal/sheet-record-types";
import type { FaceNames, NamedSource } from "./names";
import { carryNames, give, giveByCommand, nameOf, nameParts } from "./names";

/** The roles a sheet body's record names its faces by, given again from the record after every sheet feature. */
export const RECORD_ROLES: readonly string[] = ["inside", "outside", "bend", "bend.inner", "bend.outer", "bend.ends"];

/** The role every rim face of a flange drawn by an outline carries, alone and with the sketch command that drew its edge. */
export const OUTLINE_RIM_ROLE = "rim";

const NUMBERED_RIM = /^rim\.[1-9][0-9]*$/;
const ROLE_IN_NAME = 1;
const FIRST_RIM = 1;

/** Whether `role` is a rim the API numbers, `rim.1` and on: a count of edges, which shifts when an edge is added before it. */
export function isNumberedRim(role: string): boolean {
    return NUMBERED_RIM.test(role);
}

interface RecordFace {
    readonly face: number;
    readonly feature: string;
    readonly item: string;
    readonly role: string;
}

function roleOf(name: string): string | undefined {
    return nameParts(name).base.split(":")[ROLE_IN_NAME];
}

function isRecordName(name: string): boolean {
    return RECORD_ROLES.includes(roleOf(name) ?? "");
}

function recordFaces(record: SheetRecordData): RecordFace[] {
    const faces: RecordFace[] = [];
    const add = (indexes: readonly number[], feature: string, item: string, role: string): void => {
        indexes.forEach(face => faces.push({ face, feature, item, role }));
    };
    [...record.regions, ...(record.formed ?? [])].forEach(region => {
        add(region.faces.inside, region.feature, region.id, "inside");
        add(region.faces.outside, region.feature, region.id, "outside");
    });
    record.bends.forEach(bend => {
        add([...bend.faces.inner, ...bend.faces.outer, ...bend.faces.ends], bend.feature, bend.id, "bend");
        add(bend.faces.inner, bend.feature, bend.id, "bend.inner");
        add(bend.faces.outer, bend.feature, bend.id, "bend.outer");
        add(bend.faces.ends, bend.feature, bend.id, "bend.ends");
    });
    return faces;
}

function copyMarksOf(carried: readonly string[], base: string): string {
    const kept = carried.find(name => nameParts(name).base === base);
    return kept === undefined ? "" : kept.slice(base.length);
}

/**
 * The names of a sheet feature's result: every name its inputs' faces carried through `sources`,
 * the roles the API gave the faces it made under `feature`, and what `given` adds; then the record's
 * own roles, given again from the record, so a region's `inside` is the faces its record holds even
 * where a fold carried the face's earlier name onto the side that moved. A record item made by an
 * earlier feature keeps the copy marks its faces carried, such as a mirror's.
 */
export function sheetFaceNames(feature: string, faceCount: number, record: string, roles: Readonly<Record<string, readonly number[]>>, sources: NamedSource[], given: ReadonlyMap<number, string[]>): FaceNames {
    const made = new Map(given);
    Object.entries(roles).forEach(([role, faces]) => give(made, faces, nameOf(feature, role)));
    const carried = carryNames(faceCount, sources, made);
    const names = carried.map(list => list.filter(name => !isRecordName(name)));
    const parsed = parsedRecord(record);
    (parsed === undefined ? [] : recordFaces(parsed)).forEach(entry => {
        const specific = nameOf(entry.feature, entry.role, entry.item);
        const marks = entry.feature === feature ? "" : copyMarksOf(carried[entry.face] ?? [], specific);
        names[entry.face]?.push(`${nameOf(entry.feature, entry.role)}${marks}`, `${specific}${marks}`);
    });
    return names.map(list => [...new Set(list)].sort());
}

/** The names of the walls a plate grows from its face's edges, each by the sketch command that drew its edge. */
export function wallsByCommand(feature: string, history: Models.OCCT.ShapeHistory | undefined, commands: readonly (string | undefined)[]): Map<number, string[]> {
    const given = new Map<number, string[]>();
    history?.facesFromEdges.forEach((faces, edge) => {
        const command = commands[edge];
        if (command !== undefined) {
            give(given, faces, nameOf(feature, "walls", command));
        }
    });
    return given;
}

/**
 * The names of the rim faces a flange drawn by an outline makes: every face of the API's `rim.<k>` is a
 * `rim`, and also a `rim` from the sketch command that drew the outline's `k`-th edge along its wire.
 */
export function rimsByCommand(feature: string, roles: Readonly<Record<string, readonly number[]>>, commands: readonly (string | undefined)[]): Map<number, string[]> {
    const given = new Map<number, string[]>();
    commands.forEach((command, index) => {
        giveByCommand(given, roles[`${OUTLINE_RIM_ROLE}.${index + FIRST_RIM}`] ?? [], feature, OUTLINE_RIM_ROLE, command);
    });
    return given;
}
