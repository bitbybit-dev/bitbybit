import { THICKENED_ROLES } from "./constants";
import type { Tagged, ThickenRoles } from "./subd-types";

/** By the id of each face a tag holds, the tags holding it, in the order the cage lists its tags. */
export function rolesByFace(tags: Readonly<Record<string, readonly string[]>>): Map<string, string[]> {
    const roles = new Map<string, string[]>();
    Object.entries(tags).forEach(([tag, faces]) => faces.forEach(face => roles.set(face, [...(roles.get(face) ?? []), tag])));
    return roles;
}

/** The roles of a thickened cage's two skins: the faces kept from the source are the inner skin when the new one grows on the side they face, and the outer skin otherwise. */
export function thickenRolesOf(side: unknown): ThickenRoles {
    return side === "outside" ? { kept: THICKENED_ROLES.inner, added: THICKENED_ROLES.outer } : { kept: THICKENED_ROLES.outer, added: THICKENED_ROLES.inner };
}

/** `cage` with every face it has joining the tag `role`, beside the tags it holds already. */
export function withEveryFaceAs<T extends Tagged>(cage: T, faceIds: readonly string[], role: string): T {
    const tags = (cage.tags ?? {}) as Readonly<Record<string, readonly string[]>>;
    return { ...cage, tags: { ...tags, [role]: [...faceIds] } };
}
