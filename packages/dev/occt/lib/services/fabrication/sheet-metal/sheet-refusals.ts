import { bindingsOfFamily, inPathWords, refusalNamingWithRange } from "../../base/kernel-refusals";

const SHEET_BINDINGS = bindingsOfFamily("Sheet");

export function inMethodWords(message: string, method: string): string | undefined {
    return inPathWords(message, SHEET_BINDINGS, `fabrication.sheetMetal.${method}`);
}

export function refusalNaming(method: string, inputs: unknown): (message: string) => Error | undefined {
    return refusalNamingWithRange(SHEET_BINDINGS, `fabrication.sheetMetal.${method}`, inputs);
}
