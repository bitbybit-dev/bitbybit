import { messageOf } from "@bitbybit-dev/base";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { HALF } from "./constants";
import { nameParts } from "./names";
import { isNumberedRim } from "./sheet-names";
import { nothing, unlessTrapped } from "./problems";
import { release } from "../base/release";
import type { ResolveContext } from "./references";
import { edgesBetween, facesFound } from "./references";
import type { KernelExceptionReader } from "../../kernel-exception";

type FaceReference = Models.OCCT.DesignFaceReference;

type EdgeReference = Models.OCCT.DesignEdgeReference;

/** A reference that names exactly the picked elements, or why none does. */
export type Synthesized<T> = { reference: T } | { refused: string };

interface Candidate {
    name: string;
    reference: FaceReference;
    faces: number[];
    specificity: number;
    order: number;
}

interface CandidatePair {
    between: [FaceReference, FaceReference];
    specificity: number;
    order: number;
    name: string;
}

interface EdgeGroup {
    reference: EdgeReference;
    found: number[];
}

interface LengthRange {
    min: number;
    max: number;
}

interface AxisFilter {
    select: string;
    direction: Inputs.Base.Vector3;
}

const AXES: readonly Inputs.Base.Vector3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];

const FACE_FILTERS: readonly AxisFilter[] = [...AXES.map(direction => ({ select: "facing", direction })), ...AXES.map(direction => ({ select: "extreme", direction }))];

const POSITIVE_AXES = 3;

const EDGE_FILTERS: readonly AxisFilter[] = [...AXES.slice(0, POSITIVE_AXES).map(direction => ({ select: "along", direction })), ...AXES.map(direction => ({ select: "extreme", direction }))];

const SIGNS = [1, -1] as const;

const EDGE_DIAGONALS: readonly Inputs.Base.Vector3[] = SIGNS.flatMap(first => SIGNS.flatMap((second): Inputs.Base.Vector3[] => [[first, second, 0], [first, 0, second], [0, first, second]]));

const CORNER_DIAGONALS: readonly Inputs.Base.Vector3[] = SIGNS.flatMap(first => SIGNS.flatMap(second => SIGNS.map((third): Inputs.Base.Vector3 => [first, second, third])));

const CORNER_FILTERS: readonly AxisFilter[] = [...EDGE_DIAGONALS, ...CORNER_DIAGONALS].map(direction => ({ select: "extreme", direction }));

const SUPERSETS = 3;

const UNKNOWN_ORDER = Number.MAX_SAFE_INTEGER;

const COUNTED_ROLE = 2;

const LENGTH_PLACES = 2;

const OPEN_ABOVE = 2;

/** The reference a face name stands for: its feature, role and source, and the copies it is of. */
export function referenceOfName(name: string): FaceReference {
    const { base, copies } = nameParts(name);
    const [of = "", role = "", ...rest] = base.split(":");
    const levels = [...copies].map(([copier, index]): Models.OCCT.DesignCopy => ({ of: copier, index }));
    const [single] = levels;
    return {
        of,
        role,
        ...(rest.length > 0 ? { from: rest.join(":") } : {}),
        ...(single === undefined ? {} : { copy: levels.length === 1 ? single : levels }),
    };
}

function quietly(occ: KernelExceptionReader, read: () => number[]): number[] | undefined {
    return unlessTrapped<number[] | undefined>(occ, read, nothing);
}

function sameSet(found: readonly number[], wanted: readonly number[]): boolean {
    const set = new Set(found);
    return set.size === new Set(wanted).size && wanted.every(item => set.has(item));
}

function covers(found: readonly number[], wanted: readonly number[]): boolean {
    const set = new Set(found);
    return wanted.every(item => set.has(item));
}

function byPreference(first: Pick<Candidate, "specificity" | "order" | "name">, second: Pick<Candidate, "specificity" | "order" | "name">): number {
    return first.specificity - second.specificity || first.order - second.order || first.name.localeCompare(second.name);
}

function candidatesOf(names: readonly string[], context: ResolveContext, order: ReadonlyMap<string, number>): Candidate[] {
    return names.flatMap(name => {
        const reference = referenceOfName(name);
        const faces = quietly(context.occ, () => facesFound(reference, context, ""));
        if (faces === undefined) {
            return [];
        }
        const specificity = (reference.from === undefined ? 0 : 1) + (isNumberedRim(reference.role) ? COUNTED_ROLE : 0) + nameParts(name).copies.size;
        return [{ name, reference, faces, specificity, order: order.get(reference.of) ?? UNKNOWN_ORDER }];
    }).sort(byPreference);
}

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function narrowed<R extends FaceReference | EdgeReference>(supersets: readonly R[], filters: readonly AxisFilter[], findsExactly: (reference: R) => boolean): R | undefined {
    for (const superset of supersets) {
        for (const { select, direction } of filters) {
            const reference: R = { ...superset, filter: { select, direction: [...direction] } };
            if (findsExactly(reference)) {
                return reference;
            }
        }
    }
    return undefined;
}

/**
 * A face reference that finds exactly `faces` of the body `context` holds: the least specific name
 * all of them hold and no other face does, preferring the earliest feature, else one of the names
 * that hold them among others, narrowed by a `facing` or `extreme` filter along an axis, or by an
 * `extreme` filter toward a corner, which tells the alike rounds of a plate apart.
 */
export function faceReferenceFor(faces: readonly number[], context: ResolveContext, order: ReadonlyMap<string, number>): Synthesized<FaceReference> {
    const held = faces.map(face => new Set(context.names[face] ?? []));
    const shared = [...held[0] ?? []].filter(name => held.every(names => names.has(name)));
    const candidates = candidatesOf(shared, context, order);
    const exact = candidates.find(candidate => sameSet(candidate.faces, faces));
    if (exact !== undefined) {
        return { reference: { ...exact.reference, count: faces.length } };
    }
    const supersets = candidates.filter(candidate => candidate.faces.length > faces.length && covers(candidate.faces, faces))
        .sort((first, second) => first.faces.length - second.faces.length || byPreference(first, second))
        .slice(0, SUPERSETS).map(({ reference }) => reference);
    const findsExactly = (reference: FaceReference): boolean => {
        const found = quietly(context.occ, () => facesFound(reference, context, ""));
        return found !== undefined && sameSet(found, faces);
    };
    const filtered = narrowed(supersets, FACE_FILTERS, findsExactly) ?? narrowed(supersets, CORNER_FILTERS, findsExactly);
    return filtered !== undefined ? { reference: { ...filtered, count: faces.length } } : { refused: `no name covers exactly the ${plural(faces.length, "picked face")}; pick faces one feature made` };
}

function edgesOf(reference: EdgeReference, context: ResolveContext): number[] | undefined {
    const first = quietly(context.occ, () => facesFound(reference.between[0], context, ""));
    const second = quietly(context.occ, () => facesFound(reference.between[1], context, ""));
    return first === undefined || second === undefined ? undefined : quietly(context.occ, () => edgesBetween(reference, first, second, context, ""));
}

function lengthsOf(edges: readonly number[], context: ResolveContext): number[] | undefined {
    return unlessTrapped<number[] | undefined>(context.occ, () => edges.map(index => {
        const edge = context.occt.shapes.edge.getEdge({ shape: context.shape, index });
        try {
            return context.occt.shapes.edge.getEdgeLength({ shape: edge });
        } finally {
            release(edge);
        }
    }), nothing);
}

function lengthRange(found: readonly number[], edges: readonly number[], context: ResolveContext): LengthRange | undefined {
    const picked = lengthsOf(edges, context);
    const others = lengthsOf(found.filter(edge => !edges.includes(edge)), context);
    if (picked === undefined || others === undefined || picked.length === 0) {
        return undefined;
    }
    const shortest = Math.min(...picked);
    const longest = Math.max(...picked);
    const below = others.filter(length => length < shortest);
    const above = others.filter(length => length > longest);
    if (below.length + above.length !== others.length) {
        return undefined;
    }
    const round = (value: number): number => context.base.math.roundToDecimals({ number: value, decimalPlaces: LENGTH_PLACES });
    const min = below.length === 0 ? 0 : round(HALF * (Math.max(...below) + shortest));
    const max = above.length === 0 ? round(OPEN_ABOVE * longest) : round(HALF * (longest + Math.min(...above)));
    return { min, max };
}

function edgePairs(edges: readonly number[], reach: "each" | "some", context: ResolveContext, order: ReadonlyMap<string, number>): CandidatePair[] | string {
    const beside = unlessTrapped<number[][] | string>(context.occ, () => edges.map(edge => context.occt.select.faces.ofEdges({ shape: context.shape, indexes: [edge] })), messageOf);
    if (typeof beside === "string") {
        return `the faces along the picked edges could not be read: ${beside}`;
    }
    const names = [...new Set(beside.flat().flatMap(face => context.names[face] ?? []))];
    const candidates = candidatesOf(names, context, order).map(candidate => {
        const faces = new Set(candidate.faces);
        return { ...candidate, touches: beside.map(sides => sides.some(face => faces.has(face))) };
    });
    return candidates.flatMap((first, index) => candidates.slice(index).flatMap((second): CandidatePair[] => {
        const runsAlong = (touched: boolean, edge: number): boolean => touched && second.touches[edge]!;
        return (reach === "each" ? first.touches.every(runsAlong) : first.touches.some(runsAlong)) ? [{
            between: [first.reference, second.reference],
            specificity: first.specificity + second.specificity,
            order: Math.max(first.order, second.order),
            name: `${first.name}|${second.name}`,
        }] : [];
    })).sort(byPreference);
}

/**
 * An edge reference that finds exactly `edges` of the body `context` holds: the edges between two
 * names held by the faces along them, the least specific pair first, else such a pair whose edges
 * hold them among others, narrowed by an `along` or `extreme` filter along an axis, else by a
 * `byLength` range that holds the picked edges and none of the others, else by an `extreme` filter
 * toward a corner, which tells the alike edges at the corners of a plate apart.
 */
export function edgeReferenceFor(edges: readonly number[], context: ResolveContext, order: ReadonlyMap<string, number>): Synthesized<EdgeReference> {
    const pairs = edgePairs(edges, "each", context, order);
    if (typeof pairs === "string") {
        return { refused: pairs };
    }
    const supersets: EdgeReference[] = [];
    const findsExactly = (reference: EdgeReference): boolean => {
        const found = edgesOf(reference, context);
        return found !== undefined && sameSet(found, edges);
    };
    for (const pair of pairs) {
        const reference: EdgeReference = { between: pair.between, count: edges.length };
        const found = edgesOf(reference, context);
        if (found !== undefined && sameSet(found, edges)) {
            return { reference };
        }
        if (found !== undefined && found.length > edges.length && covers(found, edges) && supersets.length < SUPERSETS) {
            supersets.push(reference);
        }
    }
    const alongAxis = narrowed(supersets, EDGE_FILTERS, findsExactly);
    if (alongAxis !== undefined) {
        return { reference: alongAxis };
    }
    for (const superset of supersets) {
        const range = lengthRange(edgesOf(superset, context) ?? [], edges, context);
        const reference: EdgeReference | undefined = range === undefined ? undefined : { ...superset, filter: { select: "byLength", ...range } };
        if (reference !== undefined && findsExactly(reference)) {
            return { reference };
        }
    }
    const towardCorner = narrowed(supersets, CORNER_FILTERS, findsExactly);
    return towardCorner !== undefined ? { reference: towardCorner } : { refused: `no two named sets of faces have exactly the ${plural(edges.length, "picked edge")} between them; pick edges along the same faces` };
}

export function edgeReferencesFor(edges: readonly number[], context: ResolveContext, order: ReadonlyMap<string, number>): Synthesized<EdgeReference[]> {
    const pairs = edgePairs(edges, "some", context, order);
    if (typeof pairs === "string") {
        return { refused: pairs };
    }
    const references: EdgeReference[] = [];
    let left = [...edges];
    const take = (reference: EdgeReference, found: readonly number[]): void => {
        references.push(reference);
        left = left.filter(edge => !found.includes(edge));
    };
    const groups = pairs.flatMap(({ between }): EdgeGroup[] => {
        const found = edgesOf({ between, count: 1 }, context) ?? [];
        return found.length > 1 && covers(edges, found) ? [{ reference: { between, count: found.length }, found }] : [];
    });
    for (;;) {
        const largest = groups.filter(group => covers(left, group.found)).reduce<EdgeGroup | undefined>((best, group) => best !== undefined && best.found.length >= group.found.length ? best : group, undefined);
        if (largest === undefined) {
            break;
        }
        take(largest.reference, largest.found);
    }
    for (const edge of [...left]) {
        const alone = edgeReferenceFor([edge], context, order);
        if ("refused" in alone) {
            return alone;
        }
        take(alone.reference, [edge]);
    }
    return { reference: references };
}
