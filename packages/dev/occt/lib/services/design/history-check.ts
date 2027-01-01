import { InputError, isRecord } from "@bitbybit-dev/base";
import type * as Models from "../../api/models";
import { NAME_ID } from "./constants";

type Step = Models.OCCT.DesignStructureStep;

export function isShapeFile(shape: unknown): boolean {
    return typeof shape === "string" || shape instanceof Uint8Array || shape instanceof ArrayBuffer;
}

function refused(message: string): InputError {
    return new InputError(message, "parts");
}

function isListOf(value: unknown, isEntry: (entry: unknown) => boolean): boolean {
    return Array.isArray(value) && Array.from(value).every(isEntry);
}

function isListOfObjects(value: unknown): boolean {
    return isListOf(value, isRecord);
}

function isCount(value: unknown): value is number {
    return Number.isInteger(value) && (value as number) >= 0;
}

function checkedPicks(step: Step, position: number, at: string): void {
    if (step.picks !== undefined && !isListOfObjects(step.picks)) {
        throw refused(`The picks of ${at} are a list, each entry with the feature that takes them.`);
    }
    const features = new Set(step.features?.map(({ id }) => id));
    const taken = new Set<string>();
    step.picks?.forEach(({ feature, edges = [], faces = [], offset, step: counted }) => {
        if (!features.has(feature) || taken.has(feature)) {
            throw refused(taken.has(feature) ? `${at} has two picks for "${feature}"; give its faces and edges in one.` : `A pick of ${at} names "${String(feature)}", which is no feature of the step.`);
        }
        taken.add(feature);
        if (![edges, faces].every(list => isListOf(list, isCount))) {
            throw refused(`The picks of ${at} count faces and edges in whole numbers from 0.`);
        }
        if (offset !== undefined && typeof offset !== "string" && !Number.isFinite(offset)) {
            throw refused(`The offset a pick of ${at} gives is a number or an expression.`);
        }
        if (offset !== undefined && !step.features?.some(({ id, type }) => id === feature && type === "sketch")) {
            throw refused(`Only a sketch stands off its face: the pick of ${at} for "${feature}" gives an offset.`);
        }
        if (counted !== undefined && !(isCount(counted) && counted < position)) {
            throw refused(`A pick of ${at} counts the shape of an earlier step, not of ${String(counted)}.`);
        }
    });
}

export function checkedHistory(history: Models.OCCT.DesignStructureHistory, part: string): void {
    if (!isRecord(history) || typeof history.body !== "string" || !NAME_ID.test(history.body)) {
        throw refused(`The history of "${part}" names its \`body\`, which starts with a letter or _ and holds letters, digits, _ and -.`);
    }
    if (!isListOfObjects(history.steps) || history.steps.length === 0) {
        throw refused(`The history of "${part}" is a list of \`steps\`, at least one.`);
    }
    history.steps.forEach((step, position) => {
        const at = `step ${position} of "${part}"`;
        if (step.body !== undefined && !(typeof step.body === "string" && NAME_ID.test(step.body))) {
            throw refused(`The body of ${at} starts with a letter or _ and holds letters, digits, _ and -.`);
        }
        if (step.features !== undefined && !isListOfObjects(step.features)) {
            throw refused(`The features of ${at} are a list of a design document's features.`);
        }
        if (step.shape !== undefined && !isShapeFile(step.shape)) {
            throw refused(`The shape of ${at} is a BREP file, as text or bytes.`);
        }
        if ([step.name, step.reason].some(text => text !== undefined && typeof text !== "string")) {
            throw refused(`The name and the reason of ${at} are texts.`);
        }
        checkedPicks(step, position, at);
    });
    const { body = history.body } = history.steps.at(-1)!;
    if (body !== history.body) {
        throw refused(`The last step of "${part}" changes its body "${history.body}", not "${body}".`);
    }
}
