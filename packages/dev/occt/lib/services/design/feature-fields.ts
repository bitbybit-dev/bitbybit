import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { isRecord } from "@bitbybit-dev/base";
import { DesignProblem, pointer } from "./problems";
import { checkKeys, checkObject } from "./structure";
import { checkHoleFastener } from "./hole-fastener";
import type { Check } from "./document-check-types";
import { checkNumber, twoNumbers, optional, checkBoolean, oneOf, checkPoint, checkTextValue, checkTextExpression } from "./value-checks";
import { FREEFORM_CONTINUITIES, NAME_ID, SHELL_CORNERS, SUBD_CONTINUITIES, THICKEN_SIDES } from "./constants";
import { checkAsset } from "./asset-checks";
import { sheetFields } from "./sheet-check";
import type { SheetCheckPrimitives } from "./sheet-check-types";
import { checkCageSource, refuseCageFaces } from "./subd-check";
import { checkProfile, checkBody, checkFaces, checkEdges, checkAxis, checkEdgePicks, checkPlane, oneOrMore, checkCountedFaces, checkHolePlacement } from "./reference-checks";
import { DOCUMENT_KEYS } from "./document-keys";

const JOINS = ["add", "cut", "intersect"];

const checkChild: Check = (value, path) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        throw new DesignProblem(path, "a child is the position of a shape in the file's compound, a whole number from 0");
    }
};

function checkOnly(field: string): Check {
    return (value, path) => {
        if (value !== true) {
            throw new DesignProblem(path, `${field} is true or left out`);
        }
    };
}

const checkProfiles: Check = (value, path, known) => {
    if (!Array.isArray(value) || value.length < 2) {
        throw new DesignProblem(path, "profiles is a list of two or more sketches");
    }
    value.forEach((profile, index) => checkProfile(profile, pointer(path, index), known));
};

const checkFaceProfile: Check = (value, path, known) => {
    checkProfile(value, path, known);
    if (!known.faceSketches.has(value as string)) {
        throw new DesignProblem(path, `${JSON.stringify(value)} does not lie on a face: a boss or a pocket starts from a sketch on a face, without an offset`);
    }
};

export const checkPositions: Check = (value, path, known) => {
    if (!Array.isArray(value) || value.length === 0) {
        throw new DesignProblem(path, "at is a list of positions, [x, y] or { id, x, y }");
    }
    const ids = new Set<string>();
    value.forEach((position, index) => {
        const at = pointer(path, index);
        if (isRecord(position)) {
            checkKeys(position, ["id", "x", "y"], at, false);
            const id = position["id"];
            if (typeof id !== "string" || !NAME_ID.test(id) || ids.has(id)) {
                throw new DesignProblem(pointer(at, "id"), "a position's id is distinct, starts with a letter or _ and holds letters, digits, _ and -");
            }
            ids.add(id);
            checkNumber(position["x"], pointer(at, "x"), known);
            checkNumber(position["y"], pointer(at, "y"), known);
            return;
        }
        if (!Array.isArray(position) || position.length !== 2) {
            throw new DesignProblem(at, "a position is [x, y] or { id, x, y }");
        }
        position.forEach((coordinate, axis) => checkNumber(coordinate, pointer(at, axis), known));
    });
};

function sized(keys: readonly string[], what: string): Check {
    return (value, path, known) => {
        const checked = checkObject(value, keys, path, false, what);
        keys.forEach(key => checkNumber(checked[key], pointer(path, key), known));
    };
}

const MACHINED: Record<string, Check> = { body: checkBody, on: checkFaces, at: optional(checkNumber), flip: optional(checkBoolean) };
const SHAFT_STANDARD = oneOf(["din", "ansi"], true);
const CONTINUITY = oneOf(FREEFORM_CONTINUITIES, true);

const checkReshapedBody: Check = (value, path, known) => {
    checkBody(value, path, known);
    if (known.sheetBodies.has(value as string)) {
        throw new DesignProblem(path, `"${String(value)}" is a sheet body, whose faces stay flat or bent: a freeform face reshapes a face of a body that is not a sheet body`);
    }
};

const checkReshapedFace: Check = (value, path, known) => {
    checkFaces(value, path, known);
    refuseCageFaces((value as Record<string, unknown>)["of"], path, known);
};

const checkPair = twoNumbers("two numbers or expressions are expected, one along each direction of the face's surface");

const checkFreeformSides: Check = (value, path) => {
    const sides = checkObject(value, DOCUMENT_KEYS.freeformSides, path, false, "sides { uStart?, uEnd?, vStart?, vEnd? }");
    DOCUMENT_KEYS.freeformSides.forEach(side => CONTINUITY(sides[side], pointer(path, side)));
};

const checkFreeformMoves: Check = (value, path, known) => {
    if (!Array.isArray(value)) {
        throw new DesignProblem(path, "moves is a list of { at, by }");
    }
    value.forEach((move, index) => {
        const at = pointer(path, index);
        const checked = checkObject(move, DOCUMENT_KEYS.freeformMove, at, false, "a move { at, by }");
        checkPair(checked["at"], pointer(at, "at"), known);
        checkPoint(checked["by"], pointer(at, "by"), known);
    });
};

const checkFreeformRefinements: Check = (value, path, known) => {
    if (!Array.isArray(value)) {
        throw new DesignProblem(path, "refinedThrough is a list of { degree?, counts? }");
    }
    value.forEach((step, index) => {
        const at = pointer(path, index);
        const checked = checkObject(step, DOCUMENT_KEYS.freeformRefinement, at, false, "a refinement { degree?, counts? }");
        DOCUMENT_KEYS.freeformRefinement.forEach(key => optional(checkPair)(checked[key], pointer(at, key), known));
    });
};

export const SHEET_PRIMITIVES: SheetCheckPrimitives = { number: checkNumber, point: checkPoint, boolean: checkBoolean, text: checkTextValue, profile: checkProfile, faces: checkFaces, edges: checkEdges, oneOf, optional };

export const FEATURE_FIELDS: Readonly<Record<Exclude<Models.OCCT.DesignFeature["type"], "sketch">, Readonly<Record<string, Check>>>> = {
    extrude: {
        profile: checkProfile, distance: optional(checkNumber), secondDistance: optional(checkNumber), through: optional(checkOnly("through")),
        until: optional(checkFaces), untilNext: optional(checkOnly("untilNext")), flip: optional(checkBoolean), symmetric: optional(checkBoolean),
        direction: optional(checkPoint), body: optional(checkBody), join: oneOf(JOINS, true),
    },
    revolve: { profile: checkProfile, axis: checkAxis, angle: optional(checkNumber), secondAngle: optional(checkNumber), symmetric: optional(checkBoolean), body: optional(checkBody), join: oneOf(JOINS, true) },
    boolean: { operation: oneOf(["union", "difference", "intersection"], false), body: checkBody },
    fillet: { body: checkBody, edges: checkEdgePicks, radius: checkNumber },
    chamfer: { body: checkBody, edges: checkEdgePicks, distance: checkNumber },
    linearPattern: { body: checkBody, direction: checkPoint, spacing: checkNumber, count: checkNumber },
    polarPattern: { body: checkBody, axis: checkAxis, count: checkNumber, angle: optional(checkNumber) },
    mirror: { body: checkBody, plane: checkPlane, keepOriginal: optional(checkBoolean) },
    transform: { body: checkBody, translate: optional(checkPoint), rotate: optional(checkPoint), pivot: optional(checkPoint) },
    pushPull: { body: checkBody, face: checkFaces, distance: checkNumber, mode: oneOf(["extrude", "offset"], true) },
    removeFaces: { body: checkBody, faces: oneOrMore(checkCountedFaces, "faces", "a face") },
    freeformFace: {
        body: checkReshapedBody, face: checkReshapedFace, continuity: CONTINUITY, sides: optional(checkFreeformSides),
        degree: optional(checkPair), counts: optional(checkPair), refinedThrough: optional(checkFreeformRefinements), moves: optional(checkFreeformMoves),
    },
    subd: { continuity: oneOf(SUBD_CONTINUITIES, true), levels: optional(checkNumber), construction: optional(checkBoolean), body: optional(checkBody), join: oneOf(JOINS, true) },
    subdThicken: {
        source: checkCageSource, thickness: checkNumber, side: oneOf(THICKEN_SIDES, true), rimSharpness: optional(checkNumber), rimLoop: optional(checkNumber), evenThickness: optional(checkBoolean),
        continuity: oneOf(SUBD_CONTINUITIES, true),
        levels: optional(checkNumber), body: optional(checkBody), join: oneOf(JOINS, true),
    },
    sweep: { profile: checkProfile, path: checkProfile, body: optional(checkBody), join: oneOf(JOINS, true) },
    loft: { profiles: checkProfiles, solid: optional(checkBoolean), body: optional(checkBody), join: oneOf(JOINS, true) },
    shell: { body: checkBody, thickness: checkNumber, open: oneOrMore(checkCountedFaces, "open", "a face"), corners: oneOf(SHELL_CORNERS, true) },
    hole: {
        body: checkBody, on: checkHolePlacement, origin: optional(checkPoint), direction: optional(checkPoint), flip: optional(checkBoolean), at: optional(checkPositions), diameter: optional(checkNumber),
        fastener: optional((value, path, known) => { checkHoleFastener(value, path, (text, at) => { checkTextExpression(text, at, known); }); }),
        depth: optional(checkNumber), tipAngle: optional(checkNumber),
        counterbore: optional(sized(DOCUMENT_KEYS.counterbore, "a counterbore { diameter, depth }")), countersink: optional(sized(DOCUMENT_KEYS.countersink, "a countersink { diameter, angle }")),
    },
    boss: { profile: checkFaceProfile, body: checkBody, distance: optional(checkNumber), until: optional(checkFaces) },
    pocket: { profile: checkFaceProfile, body: checkBody, distance: optional(checkNumber), until: optional(checkFaces), through: optional(checkBoolean) },
    keyway: { ...MACHINED, standard: SHAFT_STANDARD, length: checkNumber, angle: optional(checkNumber) },
    flat: { ...MACHINED, length: checkNumber, depth: checkNumber, angle: optional(checkNumber) },
    ringGroove: { ...MACHINED, standard: SHAFT_STANDARD },
    knurl: { ...MACHINED, standard: SHAFT_STANDARD, length: checkNumber, pitch: optional(checkNumber), diametralPitch: optional(checkNumber), pattern: oneOf(["straight", "left", "right", "diamond"], true) },
    spline: { ...MACHINED, standard: SHAFT_STANDARD, length: checkNumber, module: optional(checkNumber), diameter: optional(checkNumber), pitch: optional(checkTextValue), teeth: optional(checkNumber) },
    thread: {
        ...MACHINED, standard: oneOf(["iso", "ansi"], true), length: checkNumber, size: optional(checkTextValue), pitch: optional(checkNumber),
        series: oneOf(Object.values(Inputs.Engineering.ansiThreadSeriesEnum), true), threadsPerInch: optional(checkNumber),
    },
    import: { asset: checkAsset, format: oneOf(["brep", "brep-binary", "step", "iges"], true), child: optional(checkChild) },
    operation: { body: optional(checkBody) },
    script: { script: checkAsset, body: optional(checkBody) },
    ...sheetFields(SHEET_PRIMITIVES),
};
