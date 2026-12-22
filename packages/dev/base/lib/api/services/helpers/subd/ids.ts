import { InputError } from "../../../kernel-calls";
import { counted } from "../text/wording";
import { CORNER_QUAD_SEPARATOR, DERIVED_ID_SEPARATOR, EDGE_POINT_SEPARATOR, ID_SUFFIX_SEPARATOR, NO_EDGE } from "./subd.constants";
import { edgeBetween } from "./topology";
import type { OrientedEdge, SubdTopology } from "./subd-types";

export const generatedIds = (prefix: string, count: number): string[] => Array.from({ length: count }, (_, at) => `${prefix}${at}`);

const isId = (value: unknown): value is string => typeof value === "string" && value !== "";

export const shownId = (id: unknown): string => (typeof id === "string" ? `"${id}"` : String(id));

export const tagIdsOf = (tags: Readonly<Record<string, string[]>> | undefined, name: string): string[] | undefined => (tags !== undefined && Object.prototype.hasOwnProperty.call(tags, name) ? tags[name] : undefined);

export const indexOfIds = (ids: readonly string[]): Map<string, number> => new Map(ids.map((id, at) => [id, at]));

export const checkedIds = (ids: unknown, count: number, prefix: string, name: string, property: string): string[] => {
    if (ids === undefined) {
        return generatedIds(prefix, count);
    }
    if (!Array.isArray(ids) || ids.length !== count) {
        const held = Array.isArray(ids) ? ids.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "id")} for ${count}; it needs one id each.`, property);
    }
    const first = new Map<string, number>();
    ids.forEach((id: unknown, at) => {
        if (!isId(id)) {
            throw new InputError(`\`${name}[${at}]\` is not a text with at least one character.`, property);
        }
        const earlier = first.get(id);
        if (earlier !== undefined) {
            throw new InputError(`\`${name}[${at}]\` is "${id}", as \`${name}[${earlier}]\` is; each id is used once.`, property);
        }
        first.set(id, at);
    });
    return [...(ids as string[])];
};

export const checkedIdOf = (id: unknown, index: ReadonlyMap<string, number>, kind: string, name: string, property: string): number => {
    const found = typeof id === "string" ? index.get(id) : undefined;
    if (found === undefined) {
        throw new InputError(`\`${name}\` is ${shownId(id)}, which names no ${kind} of the cage.`, property);
    }
    return found;
};

export const checkedEnds = (ends: Readonly<Record<string, unknown>>, pointIndex: ReadonlyMap<string, number>, topology: SubdTopology, name: string, property: string): OrientedEdge => {
    const a = checkedIdOf(ends["a"], pointIndex, "point", `${name}.a`, property);
    const b = checkedIdOf(ends["b"], pointIndex, "point", `${name}.b`, property);
    const edge = edgeBetween(topology, a, b);
    if (edge === NO_EDGE) {
        throw new InputError(`\`${name}\` joins ${shownId(ends["a"])} and ${shownId(ends["b"])}, which share no edge.`, property);
    }
    return { a, b, edge };
};

export const checkedIdList = (ids: unknown, index: ReadonlyMap<string, number>, kind: string, name: string, property: string): number[] => {
    if (!Array.isArray(ids)) {
        throw new InputError(`\`${name}\` is not a list of ${kind} ids.`, property);
    }
    const seen = new Set<string>();
    return ids.map((id: unknown, at) => {
        const found = checkedIdOf(id, index, kind, `${name}[${at}]`, property);
        if (seen.has(id as string)) {
            throw new InputError(`\`${name}[${at}]\` names "${String(id)}" a second time; each id is listed once.`, property);
        }
        seen.add(id as string);
        return found;
    });
};

export const checkedTags = (tags: unknown, faceIndex: ReadonlyMap<string, number>, name: string, property: string): Record<string, string[]> | undefined => {
    if (tags === undefined) {
        return undefined;
    }
    if (tags === null || typeof tags !== "object" || Array.isArray(tags)) {
        throw new InputError(`\`${name}\` is not an object of tag names, each with a list of face ids.`, property);
    }
    const copied: Record<string, string[]> = {};
    Object.entries(tags).forEach(([tag, ids]) => {
        if (tag === "") {
            throw new InputError(`\`${name}\` has a tag with an empty name; a tag is named by a text with at least one character.`, property);
        }
        checkedIdList(ids, faceIndex, "face", `${name}.${tag}`, property);
        copied[tag] = [...(ids as string[])];
    });
    return copied;
};

export const cornerQuadId = (faceId: string, corner: number): string => `${faceId}${CORNER_QUAD_SEPARATOR}${corner}`;

export const cornerQuadOf = (id: string, faceIndex: ReadonlyMap<string, number>, cornerCountOf: (face: number) => number): [number, number] | undefined => {
    const split = id.lastIndexOf(CORNER_QUAD_SEPARATOR);
    const face = split > 0 ? faceIndex.get(id.slice(0, split)) : undefined;
    const written = id.slice(split + 1);
    const corner = Number(written);
    if (face === undefined || written === "" || !Number.isInteger(corner) || corner < 0 || corner >= cornerCountOf(face) || cornerQuadId(id.slice(0, split), corner) !== id) {
        return undefined;
    }
    return [face, corner];
};

export const derivedId = (parent: string, mark: string): string => `${parent}${DERIVED_ID_SEPARATOR}${mark}`;

export const edgePointId = (a: string, b: string): string => (a < b ? `${a}${EDGE_POINT_SEPARATOR}${b}` : `${b}${EDGE_POINT_SEPARATOR}${a}`);

export const idAllocator = (kept: Iterable<string>): ((wanted: string) => string) => {
    const taken = new Set(kept);
    return (wanted: string): string => {
        let id = wanted;
        for (let suffix = 1; taken.has(id); suffix++) {
            id = `${wanted}${ID_SUFFIX_SEPARATOR}${suffix}`;
        }
        taken.add(id);
        return id;
    };
};
