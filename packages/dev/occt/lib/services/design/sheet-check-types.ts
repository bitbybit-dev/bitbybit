import type { Check } from "./document-check-types";

/** A check of a value that is one word of a list, which needs no account of the document. */
export type WordCheck = (value: unknown, path: string) => void;

/** What `from` names on a role of a sheet feature: a region's or a bend's name, a sketch command, or nothing. */
export type SheetFromKind = "record" | "command" | "none";

/** The checks of the document's own features that the sheet features' checks are built from. */
export interface SheetCheckPrimitives {
    readonly number: Check;
    readonly point: Check;
    readonly boolean: WordCheck;
    readonly text: Check;
    readonly profile: Check;
    readonly faces: Check;
    readonly edges: Check;
    readonly oneOf: (values: readonly string[], optionalValue: boolean) => WordCheck;
    readonly optional: (check: Check) => Check;
}
