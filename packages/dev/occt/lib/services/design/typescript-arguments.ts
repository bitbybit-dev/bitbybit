import { isRecord } from "@bitbybit-dev/base";
import type * as Models from "../../api/models";
import { callsIn, parseExpression } from "./expressions";
import type { DocumentFunction, ExpressionNode } from "./expressions-types";
import { textArguments } from "./typescript-expressions";
import { templatePieces } from "./values";

function treesInText(text: string): ExpressionNode[] {
    const trees: ExpressionNode[] = [];
    try {
        trees.push(parseExpression(text));
    } catch {
        try {
            trees.push(...templatePieces(text, "").flatMap(piece => "expression" in piece ? [parseExpression(piece.expression)] : []));
        } catch {
            return trees;
        }
    }
    return trees;
}

function documentTrees(document: Models.OCCT.DesignPartDocument): ExpressionNode[] {
    const trees: ExpressionNode[] = [];
    const pending: unknown[] = [document.parameters, document.configurations, document.features, document.parts];
    while (pending.length > 0) {
        const value = pending.pop();
        if (typeof value === "string") {
            trees.push(...treesInText(value));
        } else if (Array.isArray(value)) {
            pending.push(...value);
        } else if (isRecord(value)) {
            pending.push(...Object.values(value));
        }
    }
    return trees;
}

function textParameters(document: Models.OCCT.DesignPartDocument): Set<string> {
    return new Set(["configuration", ...Object.entries(document.parameters ?? {}).filter(([, value]) => isRecord(value) && (value["type"] === "text" || value["type"] === "choice")).map(([name]) => name)]);
}

function givesText(node: ExpressionNode, readsText: (name: string) => boolean, returnsText: ReadonlySet<string>): boolean {
    switch (node.kind) {
        case "text":
            return true;
        case "name":
            return readsText(node.name);
        case "call": {
            if (node.name === "if") {
                return givesText(node.args[1]!, readsText, returnsText) || givesText(node.args[2]!, readsText, returnsText);
            }
            const values = node.args[2];
            if (node.name === "lookup") {
                return values?.kind === "list" && values.items.some(item => givesText(item, readsText, returnsText));
            }
            return node.name === "fraction" || returnsText.has(node.name);
        }
        default:
            return false;
    }
}

/**
 * The arguments of each of a document's functions that carry text, which its TypeScript declares as
 * strings: those its own expression compares with text or looks up among text keys, those a call
 * gives text, from a function or from the document's own expressions reading its text and choice
 * parameters, and those a function passes on to an argument that carries text.
 */
export function textArgumentsOf(functions: ReadonlyMap<string, DocumentFunction>, document: Models.OCCT.DesignPartDocument): Map<string, Set<string>> {
    const callers = functions.size === 0 ? [] : documentTrees(document);
    const textNames = textParameters(document);
    const text = new Map([...functions].map(([name, own]) => [name, textArguments(own.tree, own.args)]));
    const returnsText = new Set<string>();
    const sites = [
        ...[...functions].map(([name, own]) => ({ tree: own.tree, owner: name, readsText: (arg: string): boolean => text.get(name)!.has(arg) })),
        ...callers.map(tree => ({ tree, owner: undefined, readsText: (name: string): boolean => textNames.has(name) })),
    ];
    let changed = true;
    const mark = (found: Set<string>, name: string): void => {
        if (!found.has(name)) {
            found.add(name);
            changed = true;
        }
    };
    while (changed) {
        changed = false;
        functions.forEach((own, name) => {
            if (!returnsText.has(name) && givesText(own.tree, arg => text.get(name)!.has(arg), returnsText)) {
                returnsText.add(name);
                changed = true;
            }
        });
        sites.forEach(({ tree, owner, readsText }) => callsIn(tree).forEach(call => {
            const callee = functions.get(call.name);
            call.args.forEach((arg, index) => {
                const parameter = callee?.args[index];
                if (parameter === undefined) {
                    return;
                }
                if (givesText(arg, readsText, returnsText)) {
                    mark(text.get(call.name)!, parameter);
                }
                if (owner !== undefined && arg.kind === "name" && text.get(call.name)!.has(parameter)) {
                    mark(text.get(owner)!, arg.name);
                }
            });
        }));
    }
    return text;
}
