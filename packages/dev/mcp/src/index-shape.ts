import type { ApiIndex, IndexMember } from "./index-types.js";

type Unchecked<T> = { readonly [Key in keyof T]?: unknown };

function isMemberLike(value: unknown): boolean {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const candidate = value as Unchecked<IndexMember>;
    return typeof candidate.path === "string" && typeof candidate.name === "string" && Array.isArray(candidate.engines) && Array.isArray(candidate.examples);
}

export function isApiIndex(value: unknown, version: string): value is ApiIndex {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const candidate = value as Unchecked<ApiIndex>;
    return candidate.version === version
        && Array.isArray(candidate.members)
        && candidate.members.every(isMemberLike)
        && typeof candidate.examples === "object"
        && candidate.examples !== null;
}
