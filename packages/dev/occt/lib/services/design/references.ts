import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { callByPath, messageOf } from "@bitbybit-dev/base";
import type { FaceNames } from "./names";
import { facesCopied, nameOf } from "./names";
import type { OCCTService } from "../../occ-service";
import type { BaseBitByBit } from "@bitbybit-dev/base";
import type { Rebinding } from "./hints";
import { candidatesOf, rebindOf, recordHint, referenceHintOf } from "./hints";
import { DesignProblem, isKernelTrap, pointer } from "./problems";
import { readKernelException } from "../../kernel-exception";
import { occtDtoRegistry } from "../../api/dto-registry";
import type { DesignValues } from "./values";
import { hasOnlyKey, numberOf, valueOf } from "./values";
import { FILTER_POINT_KINDS } from "./constants";
import type { BodyAnswers } from "./cache";
import type { ReferencePick } from "./reference-types";

/**
 * What a reference is resolved against: a body's shape and its face names, the package to filter
 * with, the features that were suppressed, how references with hints are treated, and what was asked
 * of the body before.
 */
export interface ResolveContext {
    shape: TopoDS_Shape;
    names: FaceNames;
    occt: OCCTService;
    occ: BitbybitOcctModule;
    base: BaseBitByBit;
    suppressed: ReadonlySet<string>;
    rebinding?: Rebinding | undefined;
    parameters?: DesignValues | undefined;
    answers?: BodyAnswers | undefined;
}

function filterValue(value: unknown, kind: string | undefined, parameters: DesignValues, path: string): unknown {
    if (hasOnlyKey(value, "expr")) {
        return valueOf(value["expr"], parameters, pointer(path, "expr"));
    }
    if (kind === "number" && typeof value === "string") {
        return numberOf(value, parameters, path);
    }
    if (kind !== undefined && FILTER_POINT_KINDS.has(kind) && Array.isArray(value)) {
        return value.map((item: unknown, index) => typeof item === "string" || hasOnlyKey(item, "expr") ? filterValue(item, "number", parameters, pointer(path, index)) : item);
    }
    return value;
}

function filterInputs(kind: "faces" | "edges", select: string, inputs: Record<string, unknown>, context: ResolveContext, path: string): Record<string, unknown> {
    const parameters = context.parameters;
    if (parameters === undefined) {
        return inputs;
    }
    const constraints = occtDtoRegistry[`select.${kind}.${select}`]?.constraints ?? {};
    return Object.fromEntries(Object.entries(inputs).map(([key, value]) => [key, filterValue(value, constraints[key]?.kind, parameters, pointer(path, "filter", key))]));
}

function filtered(kind: "faces" | "edges", found: number[], filter: Models.OCCT.DesignFilter | undefined, context: ResolveContext, path: string): number[] {
    if (filter === undefined || found.length === 0) {
        return found;
    }
    const { select, ...given } = filter;
    const inputs = filterInputs(kind, select, given, context, path);
    try {
        const chosen = (): number[] => callByPath(context.occt, `select.${kind}.${select}`, { ...inputs, shape: context.shape, indexes: found }) as number[];
        return context.answers === undefined ? chosen() : context.answers(["select", kind, select, inputs, found], chosen);
    } catch (error) {
        if (isKernelTrap(error)) {
            throw error;
        }
        throw new DesignProblem(pointer(path, "filter"), `the filter failed: ${messageOf(readKernelException(context.occ, error))}`);
    }
}

/** What is wrong with what a reference found, when its count or an empty result is wrong. */
export function countProblem(found: number[], count: number | undefined, kind: "face" | "edge"): string | undefined {
    const what = found.length === 1 ? kind : `${kind}s`;
    if (count !== undefined && found.length !== count) {
        return `the reference expects ${count} ${what} and finds ${found.length}${found.length > 0 ? ` (${found.join(", ")})` : ""}`;
    }
    return found.length === 0 ? `the reference finds no ${what}` : undefined;
}

function checkedCount(found: number[], count: number | undefined, kind: "face" | "edge", path: string): number[] {
    const problem = countProblem(found, count, kind);
    if (problem !== undefined) {
        throw new DesignProblem(path, problem);
    }
    return found;
}

/** The copy levels a face reference lists: none, one, or one per level. */
export function copyLevels(reference: Models.OCCT.DesignFaceReference): Models.OCCT.DesignCopy[] {
    return reference.copy === undefined ? [] : Array.isArray(reference.copy) ? reference.copy : [reference.copy];
}

/** The faces a face reference finds before its count is checked: those holding its name, then its filter. */
export function facesFound(reference: Models.OCCT.DesignFaceReference, context: ResolveContext, path: string): number[] {
    if (context.suppressed.has(reference.of)) {
        throw new DesignProblem(path, `"${reference.of}" is suppressed, so it made no faces`);
    }
    return filtered("faces", facesCopied(context.names, nameOf(reference.of, reference.role, reference.from), copyLevels(reference)), reference.filter, context, path);
}

/**
 * The faces a face reference names: those holding its name, then its filter, then its count. When
 * they are lost and the reference has a hint, the faces most like it are scored: a run that rebinds
 * takes them when they stand clear, and either way the run records them. A run that writes hints
 * records one for each reference it resolves.
 */
export function resolveFaces(reference: Models.OCCT.DesignFaceReference, context: ResolveContext, path: string): number[] {
    const found = facesFound(reference, context, path);
    const problem = countProblem(found, reference.count, "face");
    const rebinding = context.rebinding;
    if (problem === undefined) {
        if (rebinding?.hints !== undefined) {
            recordHint(rebinding.hints, path, referenceHintOf(found, context.shape, context.names, context));
        }
        return found;
    }
    if (rebinding !== undefined && reference.hint !== undefined) {
        const candidates = candidatesOf(reference.hint, context.shape, context.names, context);
        const needed = reference.count ?? reference.hint.faces.length;
        const rebound = rebindOf(candidates, needed);
        if (rebound !== undefined && rebinding.mode === "report") {
            rebinding.entries.push({ path, kind: "rebound", faces: rebound.faces, score: rebound.score });
            return rebound.faces;
        }
        const offered = rebound ?? { faces: candidates.slice(0, needed).map(candidate => candidate.face).sort((a, b) => a - b), score: candidates[needed - 1]?.score ?? 0 };
        rebinding.entries.push({ path, kind: "repair", faces: offered.faces, score: offered.score, clear: rebound !== undefined });
    }
    throw new DesignProblem(path, problem);
}

/** The edges between two sets of faces an edge reference found, then its filter, before its count is checked. */
export function edgesBetween(reference: Models.OCCT.DesignEdgeReference, first: number[], second: number[], context: ResolveContext, path: string): number[] {
    const between = callByPath(context.occt, "select.edges.between", { shape: context.shape, indexes: first, otherIndexes: second }) as number[];
    return filtered("edges", between, reference.filter, context, path);
}

/** The edges an edge reference names, with the two sets of faces it found them between. */
export interface EdgesBetweenFaces {
    edges: number[];
    first: number[];
    second: number[];
}

/** The edges an edge reference names, as `resolveEdges` finds them, with the two sets of faces they lie between. */
export function resolveEdgesWithFaces(reference: Models.OCCT.DesignEdgeReference, context: ResolveContext, path: string): EdgesBetweenFaces {
    const first = resolveFaces(reference.between[0], context, pointer(path, "between", 0));
    const second = resolveFaces(reference.between[1], context, pointer(path, "between", 1));
    return { edges: checkedCount(edgesBetween(reference, first, second, context, path), reference.count, "edge", path), first, second };
}

export function referencePicks<T extends object>(references: T | T[], path: string): ReferencePick<T>[] {
    return Array.isArray(references) ? references.map((reference, index) => ({ reference, path: pointer(path, index) })) : [{ reference: references, path }];
}

export function resolveEdgePicks(edges: Models.OCCT.DesignEdgeReference | Models.OCCT.DesignEdgeReference[], context: ResolveContext, path: string): number[] {
    return [...new Set(referencePicks(edges, path).flatMap(pick => resolveEdges(pick.reference, context, pick.path)))];
}

export function resolveFacePicks(faces: Models.OCCT.DesignFaceReference | Models.OCCT.DesignFaceReference[], context: ResolveContext, path: string): number[] {
    return [...new Set(referencePicks(faces, path).flatMap(pick => resolveFaces(pick.reference, context, pick.path)))];
}

/** The edges an edge reference names: those between its two sets of faces, then its filter, then its count. */
export function resolveEdges(reference: Models.OCCT.DesignEdgeReference, context: ResolveContext, path: string): number[] {
    return resolveEdgesWithFaces(reference, context, path).edges;
}
