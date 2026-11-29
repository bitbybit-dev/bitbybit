import { markedReadFromKernel } from "../../../kernel-exception-reads";

const BINDING_PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]*: )?Voronoi[A-Z][A-Za-z0-9]*: /;

export function inVoronoiWords(message: string, method: string): string | undefined {
    const renamed = message.replace(BINDING_PREFIX, `patterns.voronoi.${method}: `);
    return renamed === message ? undefined : renamed;
}

export function voronoiRefusalNaming(method: string): (message: string) => Error | undefined {
    return message => {
        const renamed = inVoronoiWords(message, method);
        return renamed === undefined ? undefined : markedReadFromKernel(new Error(renamed));
    };
}
