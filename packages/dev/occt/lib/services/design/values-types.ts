import type { DocumentFunctions, ExpressionNode, ExpressionValue } from "./expressions-types";

/** The value of every parameter, and of `configuration`, as expressions read them, with the document's functions their calls reach. */
export interface DesignValues extends ReadonlyMap<string, ExpressionValue> {
    readonly functions?: DocumentFunctions | undefined;
}

/** The values `parameterValues` gives: a map of every parameter's value that also carries the document's functions. */
export type DesignValueMap = Map<string, ExpressionValue> & { readonly functions: DocumentFunctions };

/** What `parameterValues` reads of a document. */
export interface ValuedDocument {
    parameters?: unknown;
    configurations?: unknown;
    functions?: unknown;
}

export type ParameterType = "number" | "boolean" | "choice" | "text";

export interface ParameterSpec {
    type: ParameterType | undefined;
    value: unknown;
    path: string;
    min?: number;
    max?: number;
    options?: string[];
}

/** Which configuration a build uses and the values that replace the parameters' own. */
export interface ParameterChoice {
    configuration?: string | undefined;
    overrides?: Readonly<Record<string, unknown>> | undefined;
}

export interface ConfigurationValues {
    values: Record<string, unknown>;
    path: string;
}

export interface ParsedExpression {
    tree: ExpressionNode;
    path: string;
}

/** One piece of a property template: plain text, or the expression inside `{ }`. */
export type TemplatePiece = TextPiece | ExpressionPiece;

export interface TextPiece {
    text: string;
}

export interface ExpressionPiece {
    expression: string;
}

export type ReadMode = "expression" | "template" | "literal";
