import { hashOfBytes, hashOfText } from "@bitbybit-dev/base";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { RebindEntry } from "./hints";
import type { FaceNames } from "./names";
import type { SheetState, UvPatches } from "./state";
import { release } from "../base/release";
import { KEPT_ANSWERS } from "./constants";
import { recentlyUsed } from "./recent";

/** Answers a question about one body, as numbers, from what was answered before when the same was asked of the same body, and always as a list of the caller's own. */
export type BodyAnswers = (question: readonly unknown[], answer: () => readonly number[]) => number[];

/** What one feature made: a body with its face names, for a sheet body its record, for a freeform face the net it moved and for a feature that makes a cage the cage it read and, when the cage has texture coordinates, their patch for each of its quads; a sketch with the command each edge was drawn by, the way it faces and the frame it was drawn in; or for a construction the cage alone. */
export type DesignOutcome = (
    | { kind: "body"; shape: TopoDS_Shape; names: FaceNames; sheet?: SheetState | undefined; net?: Models.OCCT.DesignBuiltNet | undefined; cage?: Models.OCCT.DesignBuiltCage | undefined; uvPatches?: UvPatches | undefined }
    | { kind: "sketch"; shape: TopoDS_Shape; commands: (string | undefined)[]; normal: [number, number, number]; frame: Inputs.Base.Frame }
    | { kind: "cage"; cage: Models.OCCT.DesignBuiltCage }
) & { rebinds?: readonly RebindEntry[]; notes?: readonly string[] };

function releaseOutcome(outcome: DesignOutcome): void {
    if (outcome.kind !== "cage") {
        release(outcome.shape);
    }
}

/**
 * What features made, by the hash of what they were made from, so a build that meets the same
 * feature with the same inputs again reuses the shape. It owns every shape it holds and frees the
 * least recently used beyond `capacity` when a build ends, never one that build used.
 */
export class DesignCache {
    private readonly entries = new Map<string, DesignOutcome>();
    private readonly answers = new Map<string, readonly number[]>();

    constructor(readonly capacity: number) {}

    /** How many outcomes it holds. */
    get size(): number {
        return this.entries.size;
    }

    /** Whether an outcome is kept under `hash`, without touching how recently it was used. */
    has(hash: string): boolean {
        return this.entries.has(hash);
    }

    /** The outcome made under `hash`, now the most recently used, or undefined. */
    take(hash: string): DesignOutcome | undefined {
        return recentlyUsed(this.entries, hash);
    }

    /** Keeps `outcome` under `hash`; the cache owns its shape from now on. */
    keep(hash: string, outcome: DesignOutcome): void {
        this.entries.set(hash, outcome);
    }

    /**
     * What was asked of the body made under `hash`, such as the faces a filter keeps, so a build that
     * changes only looks measures nothing again. The hash stands for the body's geometry, so an answer
     * outlives the shape it was read from.
     */
    answersOf(hash: string): BodyAnswers {
        return (question, answer) => {
            const key = `${hash}\n${hashText(stableJson(question))}`;
            const known = recentlyUsed(this.answers, key);
            if (known !== undefined) {
                return [...known];
            }
            const found = answer();
            this.answers.set(key, found);
            if (this.answers.size > KEPT_ANSWERS) {
                this.answers.delete(this.answers.keys().next().value!);
            }
            return [...found];
        };
    }

    /** Frees the least recently used outcomes until at most `capacity` remain, keeping those in `inUse`. */
    trim(inUse: ReadonlySet<string>): void {
        for (const [hash, outcome] of this.entries) {
            if (this.entries.size <= this.capacity) {
                return;
            }
            if (!inUse.has(hash)) {
                this.entries.delete(hash);
                releaseOutcome(outcome);
            }
        }
    }

    /** Drops every outcome without freeing it, for a kernel that trapped and can no longer be asked to free anything. */
    forget(): void {
        this.entries.clear();
        this.answers.clear();
    }

    /** Frees every outcome. */
    clear(): void {
        this.entries.forEach(releaseOutcome);
        this.entries.clear();
        this.answers.clear();
    }
}

/** JSON with every object's keys in order, so equal values always read the same. */
export function stableJson(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map(stableJson).join(",")}]`;
    }
    if (typeof value === "object" && value !== null) {
        const record = value as Record<string, unknown>;
        return `{${Object.keys(record).sort().filter(key => record[key] !== undefined).map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
    }
    return JSON.stringify(value) ?? "null";
}

const KEY_RADIX = 36;

/** A 53-bit cyrb53 hash of `bytes`, in base 36, as `hashText` hashes text. */
export function hashBytes(bytes: Uint8Array): string {
    return hashOfBytes(bytes).toString(KEY_RADIX);
}

/** A 53-bit cyrb53 hash of `text`, in base 36. */
export function hashText(text: string): string {
    return hashOfText(text).toString(KEY_RADIX);
}
