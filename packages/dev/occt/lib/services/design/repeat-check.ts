import { englishList } from "@bitbybit-dev/base";
import { pointer, DesignProblem } from "./problems";
import type { KnownChange } from "./document-check-types";
import type { MovingFields } from "./repeats-types";
import { MAX_PATTERN_COUNT } from "./values";

const CHANGING_JOINS = ["add", "cut"];
const REPEATABLE_TYPES = new Set(["extrude", "revolve", "sweep", "loft", "boss", "pocket", "hole"]);
const REPEATING_TYPES = new Set(["linearPattern", "polarPattern", "mirror"]);

function refusalOf(feature: Readonly<Record<string, unknown>>, type: string): string | undefined {
    if (REPEATING_TYPES.has(type)) {
        return feature["features"] === undefined ? "it repeats a whole body: name the features themselves" : undefined;
    }
    if (!REPEATABLE_TYPES.has(type)) {
        return `it is of type ${type}, and only a feature that adds to the body or cuts it is repeated by itself: ${englishList([...REPEATABLE_TYPES], "or")}`;
    }
    if (feature["until"] !== undefined || feature["untilNext"] !== undefined) {
        return "it ends at a face, which its copies do not have: give it a distance";
    }
    return feature["body"] === undefined || feature["join"] === undefined || CHANGING_JOINS.includes(feature["join"] as string) ? undefined : "it intersects the body, which cannot be done again elsewhere";
}

export function movesBody(feature: Readonly<MovingFields>): boolean {
    return feature.type === "transform" || (feature.type === "mirror" && feature.keepOriginal === false);
}

export function movedAfterProblem(id: string, mover: string): string {
    return cannotRepeat(id, `"${mover}" moved the body after it: repeat it before the body moves`);
}

function cannotRepeat(id: string, refusal: string): string {
    return `"${id}" cannot be repeated: ${refusal}`;
}

function originalsIn(features: readonly unknown[], changes: ReadonlyMap<unknown, KnownChange>): number {
    return features.reduce<number>((sum, id) => sum + (changes.get(id)?.originals ?? 0), 0);
}

function originalsOf({ features, suppressed }: Readonly<Record<string, unknown>>, changes: ReadonlyMap<string, KnownChange>): number {
    if (suppressed === true) {
        return 0;
    }
    return Array.isArray(features) ? originalsIn(features, changes) : 1;
}

export function noteChange(feature: Readonly<Record<string, unknown>>, id: string, type: string, changes: Map<string, KnownChange>): void {
    if (movesBody(feature) && (feature["suppressed"] ?? false) === false) {
        changes.forEach(change => {
            if (change.body === feature["body"]) {
                change.movedBy ??= id;
            }
        });
    }
    const refusal = refusalOf(feature, type);
    changes.set(id, { body: typeof feature["body"] === "string" ? feature["body"] : id, originals: originalsOf(feature, changes), ...refusal === undefined ? {} : { refusal } });
}

export function checkRepeated(feature: Readonly<Record<string, unknown>>, path: string, changes: ReadonlyMap<string, KnownChange>): void {
    const { features, body } = feature;
    if (features === undefined) {
        return;
    }
    const at = pointer(path, "features");
    if (!Array.isArray(features) || features.length === 0) {
        throw new DesignProblem(at, "features is a list of the features to repeat; leave it out to repeat the whole body");
    }
    if (feature["keepOriginal"] === false) {
        throw new DesignProblem(pointer(path, "keepOriginal"), "a mirror of features leaves the originals where they are");
    }
    features.forEach((id: unknown, index) => {
        const place = pointer(at, index);
        const change = typeof id === "string" ? changes.get(id) : undefined;
        if (change === undefined) {
            throw new DesignProblem(place, `${JSON.stringify(id)} is not an earlier feature that changes a body`);
        }
        if (features.indexOf(id) !== index) {
            throw new DesignProblem(place, `"${String(id)}" is listed twice`);
        }
        if (change.refusal !== undefined) {
            throw new DesignProblem(place, cannotRepeat(String(id), change.refusal));
        }
        if (change.body !== body) {
            throw new DesignProblem(place, `"${String(id)}" changes the body "${change.body}", not "${String(body)}"`);
        }
        if (change.movedBy !== undefined) {
            throw new DesignProblem(place, movedAfterProblem(String(id), change.movedBy));
        }
    });
    if (originalsIn(features, changes) > MAX_PATTERN_COUNT) {
        throw new DesignProblem(at, `it would repeat more than ${MAX_PATTERN_COUNT} features, those its patterns repeat counted too, and at most ${MAX_PATTERN_COUNT} are repeated`);
    }
}
