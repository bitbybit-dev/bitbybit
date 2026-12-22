import { isRecord } from "@bitbybit-dev/base";
import { checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedCage } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage";
import { infoOf } from "@bitbybit-dev/base/lib/api/services/helpers/subd/info";
import { coarseQuadIdsOf, quadLevelOf } from "@bitbybit-dev/base/lib/api/services/helpers/subd/patch-grids";
import { checkedPatchLevels } from "@bitbybit-dev/base/lib/api/services/helpers/subd/patches";
import type { CheckedCage, CoarseQuadIds } from "@bitbybit-dev/base/lib/api/services/helpers/subd/subd-types";
import { subdThickenedStructure } from "@bitbybit-dev/base/lib/api/services/helpers/subd/thicken";
import { CAGE_FEATURE_TYPES, CONSTRUCTION_JOIN_REFUSAL, MOST_THICKENED_FACES, SUBD_BORDER_REFUSAL, SUBD_SURFACE_ROLE, THICKENED_ROLES, THICKEN_RIM_SHARPNESS } from "./constants";
import type { Check, Known, SubdCageNames } from "./document-check-types";
import { DesignProblem, pointer, problemsAt, problemsRenamedAt } from "./problems";
import { rolesByFace, thickenRolesOf, withEveryFaceAs } from "./subd-roles";
import { checkObject } from "./structure";
import { evenSkinRefusal } from "./subd-thicken-even";
import { NAME_ID } from "./value-checks";

/** The properties of a subd feature's cage and of the objects inside it. */
export const SUBD_KEYS = {
    cage: ["points", "faces", "pointIds", "faceIds", "creases", "corners", "tags", "symmetry", "uvs"],
    crease: ["a", "b", "sharpness"],
    symmetry: ["origin", "normal"],
    uvs: ["coordinates", "faces"],
} as const;

const FACE_ID = /^[A-Za-z0-9_][A-Za-z0-9_.#-]*$/;
const STAND_IN_POINT = [0, 0, 0];
const STAND_IN_NORMAL = [0, 0, 1];
const STAND_IN_DISTANCE = 1;

const literalOr = (value: unknown, standIn: unknown): unknown => typeof value === "string" ? standIn : value;

const literalPointOr = (value: unknown, standIn: readonly number[]): unknown => Array.isArray(value) && value.some(each => typeof each === "string") ? standIn : value;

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
    if (cage["uvs"] !== undefined) {
        checkObject(cage["uvs"], SUBD_KEYS.uvs, pointer(path, "uvs"), false, "texture coordinates { coordinates, faces? }");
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

function tagsOf(cage: Readonly<Record<string, unknown>>): Record<string, string[]> {
    return (cage["tags"] ?? {}) as Record<string, string[]>;
}

function refuseConstructionBody(feature: Record<string, unknown>, path: string): void {
    if (feature["construction"] === true && feature["body"] !== undefined) {
        throw new DesignProblem(pointer(path, "body"), CONSTRUCTION_JOIN_REFUSAL);
    }
}

function checkLevels(checked: CheckedCage, feature: Record<string, unknown>, path: string, cageAt: string): void {
    if (feature["construction"] === true) {
        return;
    }
    const levels = typeof feature["levels"] === "number" ? feature["levels"] : undefined;
    problemsRenamedAt(path, { cage: cageAt }, () => checkedPatchLevels(checked.level, quadLevelOf(checked.level.topology), feature["continuity"] === "position" ? "position" : "tangent", levels));
}

function remember(feature: Record<string, unknown>, checked: CheckedCage, coarse: CoarseQuadIds, structure: Readonly<Record<string, unknown>>, edited: string, known: Known): void {
    const id = feature["id"] as string;
    known.subdCages.set(id, {
        ...namesOf(coarse, tagsOf(structure)),
        closed: infoOf(checked).closed,
        construction: feature["construction"] === true,
        edited,
        structure,
        faceIds: checked.faceIds,
    });
}

/**
 * Checks a subd feature: its cage's coordinates by `point` and crease sharpness by `number`, its
 * faces, ids, creases, corners and tags as any cage's are checked, a closed cage where it joins a
 * body, no body for a construction, and the levels its continuity and literal creases need.
 * Remembers the ids that references to its faces may name, by role, and its cage for the features
 * that take it as their source.
 */
export function checkSubdFeature(feature: Record<string, unknown>, path: string, known: Known, point: Check, number: Check): void {
    refuseConstructionBody(feature, path);
    const at = pointer(path, "cage");
    const cage = checkObject(feature["cage"], SUBD_KEYS.cage, at, false, "a cage { points, faces, pointIds?, faceIds?, creases?, corners?, tags?, symmetry?, uvs? }");
    checkValues(cage, at, known, point, number);
    const structure = structureOf(cage);
    const checked = problemsAt(at, () => checkedCage(structure, ""));
    const coarse = coarseQuadIdsOf(checked.level.topology, checked.faceIds);
    checkFaceIds(checked, coarse, at);
    if (feature["body"] !== undefined && !infoOf(checked).closed) {
        throw new DesignProblem(at, SUBD_BORDER_REFUSAL);
    }
    checkLevels(checked, feature, path, "cage");
    remember(feature, checked, coarse, structure, feature["id"] as string, known);
}

/** Checks the `source` of a feature that takes another feature's cage: an earlier feature that makes one. */
export const checkCageSource: Check = (value, path, known) => {
    const type = typeof value === "string" ? known.features.get(value) : undefined;
    if (type === undefined) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not an earlier feature: name the subd feature whose cage this one takes`);
    }
    if (!CAGE_FEATURE_TYPES.has(type)) {
        throw new DesignProblem(path, `"${String(value)}" is a ${type} feature, which makes no cage: name a subd feature`);
    }
};

/**
 * Checks a subdThicken feature after its fields: a source cage with a border and no tag named as a
 * role its faces take, a thickness above 0, a rim loop above 0, and the ids, faces, creases, corners
 * and tags of the thickened cage, its rim loop run, as any cage's are checked, with the levels its continuity and literal creases need,
 * and with `evenThickness` a thickened cage small enough to fit. Remembers the names of its faces and
 * its cage, as for a subd feature.
 */
export function checkThickenFeature(feature: Record<string, unknown>, path: string, known: Known): void {
    const source = feature["source"] as string;
    const at = pointer(path, "source");
    const given = known.subdCages.get(source);
    if (given === undefined) {
        return;
    }
    if (given.closed) {
        throw new DesignProblem(at, `the cage of "${source}" is closed, so it has no border for a rim to close: thicken a cage with a border, or hollow a closed body with a shell feature`);
    }
    known.thickenedFaces += given.faceIds.length;
    if (known.thickenedFaces > MOST_THICKENED_FACES) {
        throw new DesignProblem(at, `the document thickens cages of more than ${MOST_THICKENED_FACES} faces in all: thicken fewer cages, or coarser ones`);
    }
    const clash = Object.values(THICKENED_ROLES).find(role => Object.keys(tagsOf(given.structure)).includes(role));
    if (clash !== undefined) {
        throw new DesignProblem(at, `the cage of "${source}" has a tag named ${clash}, a role the faces of a thickened cage take: give the tag another name`);
    }
    if (typeof feature["thickness"] === "number") {
        problemsAt(path, () => checkedWithin(feature["thickness"], "thickness", { above: 0 }));
    }
    const roles = thickenRolesOf(feature["side"]);
    const kept = withEveryFaceAs(given.structure, given.faceIds, roles.kept);
    const rimLoop = literalOr(feature["rimLoop"], STAND_IN_DISTANCE);
    const thickened = (rimSharpness: unknown): Readonly<Record<string, unknown>> => ({
        ...problemsRenamedAt(path, { cage: "source" }, () => subdThickenedStructure(kept, feature["side"] ?? "inside", rimSharpness, roles.added, THICKENED_ROLES.rim, rimLoop)),
    });
    const unrimmed = thickened(0);
    const checked = problemsAt(at, () => checkedCage(unrimmed, ""));
    const coarse = coarseQuadIdsOf(checked.level.topology, checked.faceIds);
    checkFaceIds(checked, coarse, at);
    checkLevels(checked, feature, path, "source");
    const refusal = feature["evenThickness"] === true ? evenSkinRefusal(checked.level.topology) : undefined;
    if (refusal !== undefined) {
        throw new DesignProblem(pointer(path, "evenThickness"), refusal);
    }
    const rimSharpness = literalOr(feature["rimSharpness"] ?? THICKEN_RIM_SHARPNESS, 0);
    if (rimSharpness !== 0) {
        const rimmed = thickened(rimSharpness);
        checkLevels(problemsAt(at, () => checkedCage(rimmed, "")), feature, path, "rimSharpness");
    }
    remember(feature, checked, coarse, unrimmed, given.edited, known);
}

/** Checks the role and the `from` of a reference to faces a feature that makes a cage made. */
export function checkSubdReference(of: string, role: string, from: unknown, path: string, known: Known): void {
    const names = known.subdCages.get(of);
    if (names === undefined) {
        return;
    }
    if (names.construction) {
        throw new DesignProblem(pointer(path, "of"), `"${of}" is a construction, which makes a cage and no faces: refer to the faces of a feature that takes its cage`);
    }
    const froms = names.froms.get(role);
    if (froms === undefined) {
        throw new DesignProblem(pointer(path, "role"), `"${of}" names its faces by the tags of its cage, and ${SUBD_SURFACE_ROLE} where no tag holds a face: ${[...names.froms.keys()].sort().join(", ")}`);
    }
    if (from !== undefined && (typeof from !== "string" || !froms.has(from))) {
        throw new DesignProblem(pointer(path, "from"), `${JSON.stringify(from)} is not the id of a face of the cage of "${of}" that ${role} names${names.quads ? ", or of one of its corner quads such as \"f0.0\"" : ""}`);
    }
}

/** Refuses a reference to the faces of a feature that makes a cage where a feature would reshape them, since they follow a cage. */
export function refuseCageFaces(of: unknown, path: string, known: Known): void {
    if (typeof of === "string" && CAGE_FEATURE_TYPES.has(known.features.get(of) ?? "")) {
        const edited = known.subdCages.get(of)?.edited ?? of;
        throw new DesignProblem(path, `the faces of "${of}" follow ${edited === of ? "its cage" : `the cage of "${edited}"`}: move the cage's points to shape them, rather than a freeform face`);
    }
}
