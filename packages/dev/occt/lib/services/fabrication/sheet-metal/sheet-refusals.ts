import { markedReadFromKernel } from "../../../kernel-exception-reads";

const BINDING_PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]*: )?Sheet[A-Z][A-Za-z]*: /;

export function inMethodWords(message: string, method: string): string | undefined {
    const renamed = message.replace(BINDING_PREFIX, `fabrication.sheetMetal.${method}: `);
    return renamed === message ? undefined : renamed;
}

export function refusalNaming(method: string): (message: string) => Error | undefined {
    return message => {
        const renamed = inMethodWords(message, method);
        return renamed === undefined ? undefined : markedReadFromKernel(new Error(renamed));
    };
}
