import { isRecord } from "@bitbybit-dev/base";
import { checkedCage } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage";
import { infoOf } from "@bitbybit-dev/base/lib/api/services/helpers/subd/info";
import { coarseQuadIdsOf, quadLevelOf } from "@bitbybit-dev/base/lib/api/services/helpers/subd/patch-grids";
import { checkedPatchLevels } from "@bitbybit-dev/base/lib/api/services/helpers/subd/patches";
import type { CheckedCage, CoarseQuadIds } from "@bitbybit-dev/base/lib/api/services/helpers/subd/subd-types";
import { SUBD_BORDER_REFUSAL, SUBD_SURFACE_ROLE } from "./constants";
import type { Check, Known, SubdCageNames } from "./document-check-types";
import { DesignProblem, pointer, problemsAt } from "./problems";
import { checkObject } from "./structure";
import { NAME_ID } from "./value-checks";

/** The properties of a subd feature's cage and of the objects inside it. */
export const SUBD_KEYS = {
    cage: ["points", "faces", "pointIds", "faceIds", "creases", "corners", "tags", "symmetry"],
    crease: ["a", "b", "sharpness"],
    symmetry: ["origin", "normal"],
} as const;

const FACE_ID = /^[A-Za-z0-9_][A-Za-z0-9_.#-]*$/;
const STAND_IN_POINT = [0, 0, 0];
const STAND_IN_NORMAL = [0, 0, 1];

const literalOr = (value: unknown, standIn: unknown): unknown => typeof value === "string" ? standIn : value;

const literalPointOr = (value: unknown, standIn: readonly number[]): unknown => Array.isArray(value) && value.some(each => typeof each === "string") ? standIn : value;

/** By the id of each face a tag holds, the tags holding it, in the order the cage lists its tags. */
export function rolesByFace(tags: Readonly<Record<string, readonly string[]>>): Map<string, string[]> {
    const roles = new Map<string, string[]>();
    Object.entries(tags).forEach(([tag, faces]) => faces.forEach(face => roles.set(face, [...(roles.get(face) ?? []), tag])));
    return roles;
}

function checkValues(cage: Record<string, unknown>, path: string, known: Known, point: Check, number: Check): void {
    if (Array.isArray(cage["points"])) {
        cage["points"].forEach((each, index) => point(each, pointer(path, "points", index), known));
    }
    if (Array.isArray(cage["creases"])) {
        cage["creases"].forEach((crease, index) => {
            const at = pointer(path, "creases", index);
            number(checkObject(crease, SUBD_KEYS.crease, at, false, "a crease { a, b, sharpness }")["sharpness"], pointer(at, "sharpness"), known);
        });
    }
    if (cage["symmetry"] !== undefined) {
        const symmetry = checkObject(cage["symmetry"], SUBD_KEYS.symmetry, pointer(path, "symmetry"), false, "symmetry { origin, normal }");
        SUBD_KEYS.symmetry.forEach(key => point(symmetry[key], pointer(path, "symmetry", key), known));
    }
    const tags = isRecord(cage["tags"]) ? Object.keys(cage["tags"]) : [];
    const misnamed = tags.find(tag => !NAME_ID.test(tag));
    if (misnamed !== undefined) {
        throw new DesignProblem(pointer(path, "tags", misnamed), "a tag is named as a role is: a letter or _, then letters, digits, _ or -");
    }
    if (tags.includes(SUBD_SURFACE_ROLE)) {
        throw new DesignProblem(pointer(path, "tags", SUBD_SURFACE_ROLE), `${SUBD_SURFACE_ROLE} names the faces no tag holds, so a tag takes another name`);
    }
}

function structureOf(cage: Record<string, unknown>): Record<string, unknown> {
    const creases = cage["creases"];
    const symmetry = cage["symmetry"];
    return {
        ...cage,
        points: Array.isArray(cage["points"]) ? cage["points"].map(() => STAND_IN_POINT) : cage["points"],
        ...(Array.isArray(creases) ? { creases: creases.map(crease => isRecord(crease) ? { ...crease, sharpness: literalOr(crease["sharpness"], 0) } : crease) } : {}),
        ...(isRecord(symmetry) ? { symmetry: { origin: literalPointOr(symmetry["origin"], STAND_IN_POINT), normal: literalPointOr(symmetry["normal"], STAND_IN_NORMAL) } } : {}),
    };
}

function checkFaceIds(checked: CheckedCage, coarse: CoarseQuadIds, path: string): void {
    const misnamed = checked.faceIds.findIndex(id => !FACE_ID.test(id));
    if (misnamed >= 0) {
        throw new DesignProblem(pointer(path, "faceIds", misnamed), "a face id holds letters, digits, _, -, . and #, and starts with a letter, a digit or _");
    }
    const faceIds = new Set(checked.faceIds);
    const clash = coarse.quadIds.findIndex((id, index) => id !== coarse.faceIds[index] && faceIds.has(id));
    if (clash >= 0) {
        const id = coarse.quadIds[clash]!;
        throw new DesignProblem(pointer(path, "faceIds", checked.faceIds.indexOf(id)), `"${id}" is the id of a face and of a corner quad of face "${coarse.faceIds[clash]!}", and references would name both: give the face another id`);
    }
}

function namesOf(coarse: CoarseQuadIds, tags: Readonly<Record<string, readonly string[]>>): SubdCageNames {
    const roles = rolesByFace(tags);
    const froms = new Map<string, Set<string>>();
    coarse.faceIds.forEach((faceId, index) => (roles.get(faceId) ?? [SUBD_SURFACE_ROLE]).forEach(role => {
        froms.set(role, (froms.get(role) ?? new Set<string>()).add(faceId).add(coarse.quadIds[index]!));
    }));
    return { froms, quads: coarse.quadIds.some((id, index) => id !== coarse.faceIds[index]) };
}

/**
 * Checks a subd feature: its cage's coordinates by `point` and crease sharpness by `number`, its
 * faces, ids, creases, corners and tags as any cage's are checked, a closed cage where it joins a
 * body, and the levels its continuity and literal creases need. Remembers the ids that references
 * to its faces may name, by role.
 */
export function checkSubdFeature(feature: Record<string, unknown>, path: string, known: Known, point: Check, number: Check): void {
    const at = pointer(path, "cage");
    const cage = checkObject(feature["cage"], SUBD_KEYS.cage, at, false, "a cage { points, faces, pointIds?, faceIds?, creases?, corners?, tags?, symmetry? }");
    checkValues(cage, at, known, point, number);
    const checked = problemsAt(at, () => checkedCage(structureOf(cage), ""));
    const { topology } = checked.level;
    const coarse = coarseQuadIdsOf(topology, checked.faceIds);
    checkFaceIds(checked, coarse, at);
    if (feature["body"] !== undefined && !infoOf(checked).closed) {
        throw new DesignProblem(at, SUBD_BORDER_REFUSAL);
    }
    const levels = typeof feature["levels"] === "number" ? feature["levels"] : undefined;
    problemsAt(path, () => checkedPatchLevels(checked.level, quadLevelOf(topology), feature["continuity"] === "position" ? "position" : "tangent", levels));
    known.subdCages.set(feature["id"] as string, namesOf(coarse, (cage["tags"] ?? {}) as Record<string, string[]>));
}

/** Checks the role and the `from` of a reference to faces a subd feature made. */
export function checkSubdReference(of: string, role: string, from: unknown, path: string, known: Known): void {
    const names = known.subdCages.get(of);
    if (names === undefined) {
        return;
    }
    const froms = names.froms.get(role);
    if (froms === undefined) {
        throw new DesignProblem(pointer(path, "role"), `"${of}" names its faces by the tags of its cage, and ${SUBD_SURFACE_ROLE} where no tag holds a face: ${[...names.froms.keys()].sort().join(", ")}`);
    }
    if (from !== undefined && (typeof from !== "string" || !froms.has(from))) {
        throw new DesignProblem(pointer(path, "from"), `${JSON.stringify(from)} is not the id of a face of the cage of "${of}" that ${role} names${names.quads ? ", or of one of its corner quads such as \"f0.0\"" : ""}`);
    }
}

/** Refuses a reference to the faces of a subd feature where a feature would reshape them, since they follow its cage. */
export function refuseCageFaces(of: unknown, path: string, known: Known): void {
    if (typeof of === "string" && known.features.get(of) === "subd") {
        throw new DesignProblem(path, `the faces of "${of}" follow its cage: move the cage's points to shape them, rather than a freeform face`);
    }
}
