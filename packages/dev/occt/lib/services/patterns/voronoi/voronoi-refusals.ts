import { bindingsOfFamily, inPathWords, refusalNamingWithRange } from "../../base/kernel-refusals";

const VORONOI_BINDINGS = bindingsOfFamily("Voronoi");

export function inVoronoiWords(message: string, method: string): string | undefined {
    return inPathWords(message, VORONOI_BINDINGS, `patterns.voronoi.${method}`);
}

export function voronoiRefusalNaming(method: string, inputs: unknown): (message: string) => Error | undefined {
    return refusalNamingWithRange(VORONOI_BINDINGS, `patterns.voronoi.${method}`, inputs);
}
