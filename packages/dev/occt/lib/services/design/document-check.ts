import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { DtoRegistry } from "@bitbybit-dev/base";
import { isRecord, unknownProperties } from "@bitbybit-dev/base";
import { OPERATION_API_MAJOR, OPERATION_KERNEL, operationPathOf, versionProblem } from "./format";
import { holePositionIds, setHoleOf } from "./connectors";
import { DesignProblem, pointer } from "./problems";
import { checkIdList, checkKeys, checkLabel, checkObject, checkText } from "./structure";
import { checkHoleFastener, checkHoleSizing } from "./hole-fastener";
import { checkMachiningStandard } from "./standard-checks";
import { takesLengthUnit } from "./helpers";
import type { Check, Known } from "./document-check-types";
import { NAME_ID, checkNames, checkNumber, checkNumbersIn, inputsOf } from "./value-checks";
import { checkLoops, checkPen, commandNames } from "./pen-check";
import { designFunctions, isExpressionObject, parameterTypeOf, parameterValues, parsed, templatePieces } from "./values";
import { CAGE_FEATURE_TYPES, DECAL_TEXT_KEYS, DIMENSIONS, FILTER_POINT_KINDS, FREEFORM_CONTINUITIES, FREEFORM_SIDES, HEX_COLOR, IMAGE_MEDIA_TYPES, RESHAPING_OPERATIONS, SUBD_CONTINUITIES, THICKEN_SIDES } from "./constants";
import { checkDecalText } from "./decal-text-check";
import { checkAsset, checkAssetOfMedia, checkAssetUri } from "./asset-checks";
import { isTriple } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { SHEET_FEATURE_KEYS, checkOutlineRim, checkRecordFrom, checkSheetFeature, checkSheetSettings, rememberOutline, sheetFields, sheetFromKind, sheetRoleProblem } from "./sheet-check";
import { OUTLINE_RIM_ROLE } from "./sheet-names";
import type { SheetCheckPrimitives } from "./sheet-check-types";
import { SHEET_STARTS, isSheetType, maySheet } from "./sheet-kinds";
import type { SheetFeatureType } from "./sheet-types";
import { checkCageSource, checkSubdFeature, checkSubdReference, checkThickenFeature, refuseCageFaces } from "./subd-check";

const FEATURE_ID = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SHA256 = /^[0-9a-f]{64}$/;

/** The patterns the checker holds ids, document ids, colours and hashes to, which the published schema states too. */
export const PATTERNS = { name: /^[A-Za-z_][A-Za-z0-9_-]*$/.source, uuid: UUID.source, color: HEX_COLOR.source, sha256: SHA256.source };

const FACE_SELECTORS = ["ofType", "facing", "extreme", "inBox", "inSphere", "nearest", "onPlane", "bySize", "byRadius", "adjacentTo", "ofEdges", "sortAlong"];
const EDGE_SELECTORS = ["ofType", "along", "extreme", "inBox", "inSphere", "nearest", "onPlane", "byLength", "byRadius", "ofFaces", "tangentChain", "convex", "concave", "sortAlong"];

/** The selectors a reference's `filter` may name, for faces and for edges. */
export const SELECTORS = { faces: FACE_SELECTORS, edges: EDGE_SELECTORS };

const JOINS = ["add", "cut", "intersect"];

const RESERVED_PROPERTIES = ["bomTreatment"];
const COPYING_FEATURES = ["linearPattern", "polarPattern", "mirror"];

/** The properties of the document and of each kind of object in it, besides `extras` and `extensions`. */
export const DOCUMENT_KEYS = {
    document: ["$schema", "schemaVersion", "kind", "id", "units", "up", "meta", "requires", "apis", "parameters", "configurations", "functions", "sheet", "features", "parts", "materials", "assets"],
    units: ["length", "angle"],
    meta: ["name", "description", "authors", "license", "generator", "revision"],
    configuration: ["id", "name", "values"],
    feature: ["id", "type", "name", "suppressed"],
    faceReference: ["of", "role", "from", "copy", "filter", "count", "hint"],
    copy: ["of", "index"],
    edgeReference: ["between", "filter", "count"],
    counterbore: ["diameter", "depth"],
    countersink: ["diameter", "angle"],
    axis: ["origin", "direction"],
    plane: ["origin", "normal"],
    freeformSides: FREEFORM_SIDES,
    freeformMove: ["at", "by"],
    freeformRefinement: ["degree", "counts"],
    frame: ["origin", "normal", "direction"],
    part: ["id", "name", "body", "material", "appearance", "properties", "connectors"],
    connector: ["id", "on", "origin", "axis", "centre", "direction"],
    assembly: ["$schema", "schemaVersion", "kind", "id", "units", "up", "meta", "requires", "parameters", "configurations", "functions", "components", "joints", "connectors", "properties"],
    assemblyConnector: ["id", "component", "connector"],
    component: ["id", "name", "source", "at", "replicate", "pattern", "suppressed", "properties"],
    replicate: ["connector", "to", "flip", "angle", "offset"],
    polarComponentPattern: ["axis", "count", "angle", "start"],
    helicalComponentPattern: ["axis", "count", "angle", "rise", "start"],
    linearComponentPattern: ["direction", "spacing", "count"],
    source: ["document", "version", "part", "configuration", "parameters"],
    joint: ["id", "type", "component", "connector", "to", "flip", "angle", "offset", "limits"],
    jointLimits: ["angle", "offset"],
    material: ["id", "name", "density", "standard", "appearance", "properties", "sheet"],
    appearance: ["color", "metallic", "roughness", "opacity", "emissive", "emissiveStrength", "edgeColor", "maps", "mapping", "faces", "edges", "decals"],
    faceAppearance: ["faces", "material", "color", "metallic", "roughness", "opacity", "emissive", "emissiveStrength", "maps", "mapping"],
    maps: ["size", "rotation", "offset", "baseColor", "normal", "orm", "emissive"],
    image: ["asset"],
    weightedImage: ["asset", "strength"],
    mapping: ["mode", "frame", "align", "seams"],
    edgeAppearance: ["edges", "color"],
    decal: ["id", "asset", "text", "on", "origin", "direction", "size", "rotation", "opacity"],
    decalText: DECAL_TEXT_KEYS,
    asset: ["id", "uri", "sha256", "mediaType"],
};

/** The properties each feature type adds to the ones every feature has. */
export const FEATURE_KEYS: Record<Models.OCCT.DesignFeature["type"], readonly string[]> = {
    sketch: ["on", "start", "pen", "loops", "face"],
    extrude: ["profile", "distance", "direction", "body", "join"],
    revolve: ["profile", "axis", "angle", "body", "join"],
    boolean: ["operation", "body", "tools"],
    fillet: ["body", "edges", "radius"],
    chamfer: ["body", "edges", "distance"],
    linearPattern: ["body", "direction", "spacing", "count"],
    polarPattern: ["body", "axis", "count", "angle"],
    mirror: ["body", "plane", "keepOriginal"],
    transform: ["body", "translate", "rotate", "pivot"],
    pushPull: ["body", "face", "distance", "mode"],
    removeFaces: ["body", "faces"],
    freeformFace: ["body", "face", "continuity", "sides", "degree", "counts", "refinedThrough", "moves"],
    subd: ["cage", "continuity", "levels", "construction", "body", "join"],
    subdThicken: ["source", "thickness", "side", "rimSharpness", "rimLoop", "evenThickness", "continuity", "levels", "body", "join"],
    sweep: ["profile", "path", "body", "join"],
    loft: ["profiles", "solid", "body", "join"],
    shell: ["body", "thickness", "open"],
    hole: ["body", "on", "origin", "direction", "at", "diameter", "fastener", "depth", "tipAngle", "counterbore", "countersink"],
    boss: ["profile", "body", "distance", "until"],
    pocket: ["profile", "body", "distance", "until", "through"],
    keyway: ["body", "on", "at", "flip", "standard", "length", "angle"],
    flat: ["body", "on", "at", "flip", "length", "depth", "angle"],
    ringGroove: ["body", "on", "at", "flip", "standard"],
    knurl: ["body", "on", "at", "flip", "standard", "length", "pitch", "diametralPitch", "pattern"],
    spline: ["body", "on", "at", "flip", "standard", "length", "module", "diameter", "pitch", "teeth"],
    thread: ["body", "on", "at", "flip", "standard", "length", "size", "pitch", "series", "threadsPerInch"],
    import: ["asset", "format", "child"],
    operation: ["operation", "params", "body"],
    script: ["script", "params", "body"],
    ...SHEET_FEATURE_KEYS,
};

/** The feature types that start a body when they name none to join. */
export const BODY_STARTERS: readonly string[] = ["extrude", "revolve", "sweep", "loft", "subd", "subdThicken", "operation", "script", ...SHEET_STARTS];

/** What the check knows of the document before the value it reads. */

export const checkSwitch: Check = (value, path, known) => {
    if (typeof value !== "boolean") {
        checkNumber(value, path, known);
    }
};

export const checkPoint: Check = (value, path, known) => {
    if (!Array.isArray(value) || value.length !== DIMENSIONS) {
        throw new DesignProblem(path, "a point or vector is three numbers or expressions");
    }
    value.forEach((coordinate, index) => checkNumber(coordinate, pointer(path, index), known));
};

const checkBody: Check = (value, path, known) => {
    if (typeof value !== "string" || !known.bodies.has(value)) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not a body made by an earlier feature, or it was used up`);
    }
};

const checkProfile: Check = (value, path, known) => {
    if (typeof value !== "string" || !known.sketches.has(value)) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not a sketch made by an earlier feature`);
    }
};

function framed(keys: readonly string[], what: string): Check {
    return (value, path, known) => {
        checkObject(value, keys, path, false, what);
        keys.forEach(key => checkPoint((value as Record<string, unknown>)[key], pointer(path, key), known));
    };
}

export const checkAxis = framed(DOCUMENT_KEYS.axis, "an axis { origin, direction }");
const checkPlane = framed(DOCUMENT_KEYS.plane, "a plane { origin, normal }");
export const checkFrame = framed(DOCUMENT_KEYS.frame, "a frame { origin, normal, direction }");

function checkFilter(value: unknown, path: string, kind: "faces" | "edges", known: Known): void {
    const selectors = SELECTORS[kind];
    if (!isRecord(value) || typeof value["select"] !== "string" || !selectors.includes(value["select"])) {
        throw new DesignProblem(path, `a filter is { select, ...inputs } with select one of ${selectors.join(", ")}`);
    }
    const inputs = inputsOf(known, `select.${kind}.${value["select"]}`);
    if (inputs !== undefined) {
        checkKeys(value, ["select", ...inputs.filter(input => input !== "shape" && input !== "indexes")], path, false);
    }
    const constraints = known.registry[`select.${kind}.${value["select"]}`]?.constraints ?? {};
    Object.entries(value).forEach(([key, input]) => checkFilterValue(input, constraints[key]?.kind, pointer(path, key), known));
}

function checkFilterValue(value: unknown, kind: string | undefined, path: string, known: Known): void {
    if (isExpressionObject(value)) {
        checkNumber(value.expr, pointer(path, "expr"), known);
    } else if (kind === "number" && typeof value === "string") {
        checkNumber(value, path, known);
    } else if (kind !== undefined && FILTER_POINT_KINDS.has(kind) && Array.isArray(value)) {
        value.forEach((item: unknown, index) => checkFilterValue(item, typeof item === "string" || isExpressionObject(item) ? "number" : undefined, pointer(path, index), known));
    }
}

function checkCount(value: unknown, path: string, required: boolean): void {
    if (value === undefined && !required) {
        return;
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
        throw new DesignProblem(path, "a count is a whole number of at least 1");
    }
}

const WHOLE_NUMBER = /^(0|[1-9][0-9]*)$/;

function checkFrom(from: unknown, of: string, path: string, known: Known): void {
    const type = known.features.get(of);
    if (type === "hole") {
        const ids = known.holePositions.get(of) ?? new Set<string>();
        if (typeof from !== "string" || !ids.has(from)) {
            throw new DesignProblem(path, typeof from === "string" && WHOLE_NUMBER.test(from)
                ? `a hole is named by the id of its position, not by where it comes in "at": give it one, as { "id": "left", "x": ..., "y": ... }`
                : `${JSON.stringify(from)} is not the id of a position of "${of}"`);
        }
        return;
    }
    if (type === "import") {
        if (typeof from !== "string" || !WHOLE_NUMBER.test(from)) {
            throw new DesignProblem(path, `${JSON.stringify(from)} is not the index of a face as text, such as "2"`);
        }
        return;
    }
    const [sketch, ...rest] = typeof from === "string" ? from.split(".") : [];
    const command = rest.join(".");
    if (rest.length === 1 && sketch !== undefined && known.sketches.has(sketch) && WHOLE_NUMBER.test(command) && !known.sketches.get(sketch)!.has(command)) {
        throw new DesignProblem(path, `commands are named by their id, not by their position: give command ${command} of "${sketch}" an id`);
    }
    if (sketch === undefined || rest.length === 0 || !known.sketches.get(sketch)?.has(command)) {
        throw new DesignProblem(path, `${JSON.stringify(from)} is not "<sketch>.<command id>" of an earlier sketch, "<sketch>.<gear id>.<tip, flank or root>" or "<sketch>.<rack id>.<tip, flank, root, back or side>"`);
    }
}

export const checkFaces: Check = (value, path, known) => {
    const reference = checkObject(value, DOCUMENT_KEYS.faceReference, path, false, "a face reference { of, role, from?, copy?, filter?, count? }");
    const of = reference["of"];
    if (typeof of !== "string" || !known.features.has(of)) {
        throw new DesignProblem(pointer(path, "of"), `${JSON.stringify(of)} is not an earlier feature`);
    }
    if (typeof reference["role"] !== "string" || reference["role"] === "") {
        throw new DesignProblem(pointer(path, "role"), "a role is a name such as start, end, side or round");
    }
    const from = reference["from"];
    const type = known.features.get(of);
    if (isSheetType(type)) {
        checkSheetReference(type, of, reference["role"], from, path, known);
    } else if (CAGE_FEATURE_TYPES.has(type ?? "")) {
        checkSubdReference(of, reference["role"], from, path, known);
    } else if (from !== undefined) {
        checkFrom(from, of, pointer(path, "from"), known);
    }
    const copy = reference["copy"];
    if (copy !== undefined) {
        const copyPath = pointer(path, "copy");
        const levels = Array.isArray(copy) ? copy : [copy];
        if (levels.length === 0) {
            throw new DesignProblem(copyPath, "copy is { of, index } or a list of them, one per level");
        }
        const copiers = new Set<string>();
        levels.forEach((level, index) => {
            const levelPath = Array.isArray(copy) ? pointer(copyPath, index) : copyPath;
            const checked = checkObject(level, DOCUMENT_KEYS.copy, levelPath, false, "a copy { of, index }");
            const at = checked["index"];
            const of = checked["of"];
            if (typeof of !== "string" || !COPYING_FEATURES.includes(known.features.get(of) ?? "") || !(at === "all" || (typeof at === "number" && Number.isInteger(at) && at >= 1))) {
                throw new DesignProblem(levelPath, "a copy is { of: <pattern or mirror id>, index: 1 or more, or \"all\" }");
            }
            if (copiers.has(of)) {
                throw new DesignProblem(levelPath, `"${of}" is listed twice: give each level once`);
            }
            copiers.add(of);
        });
    }
    if (reference["filter"] !== undefined) {
        checkFilter(reference["filter"], pointer(path, "filter"), "faces", known);
    }
    checkCount(reference["count"], pointer(path, "count"), false);
    if (reference["hint"] !== undefined) {
        checkHint(reference["hint"], pointer(path, "hint"));
    }
};

function checkSheetReference(type: SheetFeatureType, of: string, role: string, from: unknown, path: string, known: Known): void {
    const problem = sheetRoleProblem(type, of, role);
    if (problem !== undefined) {
        throw new DesignProblem(pointer(path, "role"), problem);
    }
    if (type === "sheetFlange" && role === OUTLINE_RIM_ROLE) {
        checkOutlineRim(of, from, path, known);
    }
    if (from === undefined) {
        return;
    }
    const kind = sheetFromKind(type, role);
    if (kind === "record") {
        checkRecordFrom(from, of, pointer(path, "from"));
    } else if (kind === "command") {
        checkFrom(from, of, pointer(path, "from"), known);
    } else {
        throw new DesignProblem(pointer(path, "from"), `the role ${role} of a ${type} takes no from`);
    }
}

function checkHint(value: unknown, path: string): void {
    const hint = checkObject(value, ["v", "box", "faces"], path, false, "a hint { v: 1, box, faces }");
    if (hint["v"] !== 1) {
        throw new DesignProblem(pointer(path, "v"), "this runner reads hints of version 1");
    }
    const box = checkObject(hint["box"], ["min", "max"], pointer(path, "box"), false, "a box { min, max }");
    const least = box["min"];
    const most = box["max"];
    if (!isTriple(least) || !isTriple(most) || least.some((value, axis) => value > most[axis]!)) {
        throw new DesignProblem(pointer(path, "box"), "a box has a least and a greatest corner of three numbers each");
    }
    const faces = hint["faces"];
    if (!Array.isArray(faces) || faces.length === 0) {
        throw new DesignProblem(pointer(path, "faces"), "faces lists what each face was like, one entry per face");
    }
    faces.forEach((face: unknown, index) => {
        const facePath = pointer(path, "faces", index);
        const checked = checkObject(face, ["type", "area", "centre", "normal", "neighbours"], facePath, false, "a face hint { type, area, centre, normal, neighbours }");
        const area = checked["area"];
        const neighbours = checked["neighbours"];
        if (typeof checked["type"] !== "string" || typeof area !== "number" || !(area >= 0 && area <= 1) || !isTriple(checked["centre"]) || !isTriple(checked["normal"])
            || !Array.isArray(neighbours) || !neighbours.every(name => typeof name === "string")) {
            throw new DesignProblem(facePath, "a face hint has a surface type, an area from 0 to 1, a centre and a normal of three numbers, and the names of its neighbours");
        }
    });
}

const checkEdges: Check = (value, path, known) => {
    const between = isRecord(value) ? value["between"] : undefined;
    if (!isRecord(value) || !Array.isArray(between) || between.length !== 2) {
        throw new DesignProblem(path, "an edge reference is { between: [faces, faces], filter?, count }");
    }
    checkKeys(value, DOCUMENT_KEYS.edgeReference, path, false);
    checkFaces(between[0], pointer(path, "between", 0), known);
    checkFaces(between[1], pointer(path, "between", 1), known);
    if (value["filter"] !== undefined) {
        checkFilter(value["filter"], pointer(path, "filter"), "edges", known);
    }
    checkCount(value["count"], pointer(path, "count"), true);
};

const checkPlacement: Check = (value, path, known) => {
    if (!isRecord(value)) {
        throw new DesignProblem(path, "a sketch is placed { plane }, { frame } or { face }");
    }
    if ("plane" in value) {
        checkKeys(value, ["plane", "offset"], path, false);
        if (!["XY", "XZ", "YZ"].includes(value["plane"] as string)) {
            throw new DesignProblem(pointer(path, "plane"), "a plane is XY, XZ or YZ");
        }
        if (value["offset"] !== undefined) {
            checkNumber(value["offset"], pointer(path, "offset"), known);
        }
    } else if ("frame" in value) {
        checkKeys(value, ["frame"], path, false);
        checkFrame(value["frame"], pointer(path, "frame"), known);
    } else if ("face" in value) {
        checkKeys(value, ["face", "origin", "direction"], path, false);
        checkFaces(value["face"], pointer(path, "face"), known);
        for (const key of ["origin", "direction"]) {
            if (value[key] !== undefined) {
                checkPoint(value[key], pointer(path, key), known);
            }
        }
    } else {
        throw new DesignProblem(path, "a sketch is placed { plane }, { frame } or { face }");
    }
};

function optional(check: Check): Check {
    return (value, path, known) => {
        if (value !== undefined) {
            check(value, path, known);
        }
    };
}

export function oneOf(values: readonly string[], optionalValue: boolean): (value: unknown, path: string) => void {
    return (value, path) => {
        if (value === undefined && optionalValue) {
            return;
        }
        if (typeof value !== "string" || !values.includes(value)) {
            throw new DesignProblem(path, `one of ${values.join(", ")} is expected`);
        }
    };
}

const checkChild: Check = (value, path) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        throw new DesignProblem(path, "a child is the position of a shape in the file's compound, a whole number from 0");
    }
};

export const checkBoolean = (value: unknown, path: string): void => {
    if (typeof value !== "boolean") {
        throw new DesignProblem(path, "true or false is expected");
    }
};

const checkProfiles: Check = (value, path, known) => {
    if (!Array.isArray(value) || value.length < 2) {
        throw new DesignProblem(path, "profiles is a list of two or more sketches");
    }
    value.forEach((profile, index) => checkProfile(profile, pointer(path, index), known));
};

const checkFaceProfile: Check = (value, path, known) => {
    checkProfile(value, path, known);
    if (!known.faceSketches.has(value as string)) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not a sketch on a face: a boss or a pocket starts from one`);
    }
};

function positionIds(value: unknown): Set<string> {
    return new Set((Array.isArray(value) ? value : []).flatMap(position => isRecord(position) && typeof position["id"] === "string" ? [position["id"]] : []));
}

const checkPositions: Check = (value, path, known) => {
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

const checkCountedFaces: Check = (value, path, known) => {
    checkFaces(value, path, known);
    checkCount(isRecord(value) ? value["count"] : undefined, pointer(path, "count"), true);
};

function sized(keys: readonly string[], what: string): Check {
    return (value, path, known) => {
        const checked = checkObject(value, keys, path, false, what);
        keys.forEach(key => checkNumber(checked[key], pointer(path, key), known));
    };
}

const checkTextValue: Check = (value, path, known) => {
    if (isExpressionObject(value)) {
        checkTextExpression(value.expr, pointer(path, "expr"), known);
    } else if (typeof value !== "string") {
        throw new DesignProblem(path, "a text or { expr } is expected");
    }
};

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

function checkExtent(feature: Record<string, unknown>, path: string, kinds: readonly string[]): void {
    const given = kinds.filter(kind => feature[kind] !== undefined);
    if (given.length !== 1) {
        throw new DesignProblem(path, `give exactly one of ${kinds.join(", ")}`);
    }
}

const SHEET_PRIMITIVES: SheetCheckPrimitives = { number: checkNumber, point: checkPoint, boolean: checkBoolean, text: checkTextValue, profile: checkProfile, faces: checkFaces, edges: checkEdges, oneOf, optional };

const FIELDS: Readonly<Record<Exclude<Models.OCCT.DesignFeature["type"], "sketch">, Readonly<Record<string, Check>>>> = {
    extrude: { profile: checkProfile, distance: checkNumber, direction: optional(checkPoint), body: optional(checkBody), join: oneOf(JOINS, true) },
    revolve: { profile: checkProfile, axis: checkAxis, angle: optional(checkNumber), body: optional(checkBody), join: oneOf(JOINS, true) },
    boolean: { operation: oneOf(["union", "difference", "intersection"], false), body: checkBody },
    fillet: { body: checkBody, edges: checkEdges, radius: checkNumber },
    chamfer: { body: checkBody, edges: checkEdges, distance: checkNumber },
    linearPattern: { body: checkBody, direction: checkPoint, spacing: checkNumber, count: checkNumber },
    polarPattern: { body: checkBody, axis: checkAxis, count: checkNumber, angle: optional(checkNumber) },
    mirror: { body: checkBody, plane: checkPlane, keepOriginal: optional(checkBoolean) },
    transform: { body: checkBody, translate: optional(checkPoint), rotate: optional(checkPoint), pivot: optional(checkPoint) },
    pushPull: { body: checkBody, face: checkFaces, distance: checkNumber, mode: oneOf(["extrude", "offset"], true) },
    removeFaces: { body: checkBody, faces: checkCountedFaces },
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
    shell: { body: checkBody, thickness: checkNumber, open: checkCountedFaces },
    hole: {
        body: checkBody, on: checkFaces, origin: optional(checkPoint), direction: optional(checkPoint), at: checkPositions, diameter: optional(checkNumber),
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

function isFeatureType(type: unknown): type is Models.OCCT.DesignFeature["type"] {
    return typeof type === "string" && Object.prototype.hasOwnProperty.call(FEATURE_KEYS, type);
}

function checkFeature(feature: unknown, path: string, known: Known): void {
    if (!isRecord(feature)) {
        throw new DesignProblem(path, "a feature is an object with an id and a type");
    }
    const id = feature["id"];
    if (typeof id !== "string" || !FEATURE_ID.test(id)) {
        throw new DesignProblem(pointer(path, "id"), "an id starts with a letter or _ and holds letters, digits, _ and -");
    }
    if (known.features.has(id)) {
        throw new DesignProblem(pointer(path, "id"), `"${id}" is the id of an earlier feature`);
    }
    const type = feature["type"];
    if (!isFeatureType(type)) {
        throw new DesignProblem(pointer(path, "type"), `${JSON.stringify(type)} is not a feature type: ${Object.keys(FEATURE_KEYS).join(", ")}`);
    }
    if (type === "sketch" && feature["closed"] !== undefined) {
        throw new DesignProblem(pointer(path, "closed"), "a sketch's `closed` is now `face`: the pen's `close` command closes the outline, and `face` false keeps a closed outline a wire");
    }
    checkKeys(feature, [...DOCUMENT_KEYS.feature, ...FEATURE_KEYS[type]], path, true);
    if (feature["name"] !== undefined) {
        checkText(feature["name"], pointer(path, "name"), "a name");
    }
    if (feature["suppressed"] !== undefined) {
        checkSwitch(feature["suppressed"], pointer(path, "suppressed"), known);
    }
    if (type === "sketch") {
        checkPlacement(feature["on"], pointer(path, "on"), known);
        if (feature["start"] !== undefined) {
            checkNumbersIn(feature["start"], pointer(path, "start"), known);
        }
        if (feature["face"] !== undefined) {
            checkBoolean(feature["face"], pointer(path, "face"));
        }
        const drawsNothing = feature["loops"] === undefined && (feature["pen"] === undefined || (Array.isArray(feature["pen"]) && feature["pen"].length === 0));
        known.sketches.set(id, drawsNothing ? new Set() : feature["loops"] === undefined ? checkPen(feature["pen"], pointer(path, "pen"), known) : checkLoops(feature, path, known));
        if (isRecord(feature["on"]) && "face" in feature["on"]) {
            known.faceSketches.add(id);
        }
        known.features.set(id, type);
        return;
    }
    for (const [field, check] of Object.entries(FIELDS[type])) {
        check(feature[field], pointer(path, field), known);
    }
    if (type === "boss" || type === "pocket") {
        checkExtent(feature, path, type === "boss" ? ["distance", "until"] : ["distance", "until", "through"]);
    }
    checkMachiningStandard(type, feature, path);
    if (type === "hole") {
        checkHoleSizing(feature, path);
        known.holePositions.set(id, positionIds(feature["at"]));
    }
    if (type === "subd") {
        checkSubdFeature(feature, path, known, checkPoint, checkNumber);
    }
    if (type === "subdThicken") {
        checkThickenFeature(feature, path, known);
    }
    if (type === "import" && typeof feature["asset"] === "string" && known.assets.has(feature["asset"]) && !known.pinnedAssets.has(feature["asset"])) {
        throw new DesignProblem(pointer(path, "asset"), `the asset "${feature["asset"]}" an import reads needs its sha256, so the document's version pins the geometry it reads`);
    }
    if (type === "script" && typeof feature["script"] === "string" && known.assets.has(feature["script"]) && !known.pinnedAssets.has(feature["script"])) {
        throw new DesignProblem(pointer(path, "script"), `the asset "${feature["script"]}" a script runs needs its sha256, so the document's version pins the code it runs`);
    }
    if (type === "script" && feature["params"] !== undefined) {
        if (!isRecord(feature["params"])) {
            throw new DesignProblem(pointer(path, "params"), "params is an object of the script's inputs");
        }
        checkScriptParams(feature["params"], pointer(path, "params"), known);
    }
    if (type === "boolean") {
        const tools = feature["tools"];
        if (!Array.isArray(tools) || tools.length === 0) {
            throw new DesignProblem(pointer(path, "tools"), "tools is a list of bodies");
        }
        tools.forEach((tool, index) => {
            checkBody(tool, pointer(path, "tools", index), known);
            if (tool === feature["body"] || tools.indexOf(tool) !== index) {
                throw new DesignProblem(pointer(path, "tools", index), "a tool is another body, named once");
            }
        });
        tools.forEach(tool => known.bodies.delete(tool as string));
    }
    if (type === "operation") {
        checkOperation(feature, path, known);
    }
    if (isSheetType(type)) {
        checkSheetFeature(type, feature, path);
        rememberOutline(feature, id, known);
    }
    madeBy(feature, id, type, known);
}

function startsABody(feature: Record<string, unknown>, type: string): boolean {
    return (BODY_STARTERS.includes(type) && feature["body"] === undefined && feature["construction"] !== true) || type === "import";
}

function madeBy(feature: Record<string, unknown>, id: string, type: string, known: Known): void {
    const starts = startsABody(feature, type);
    if (starts) {
        known.bodies.add(id);
    }
    const written = starts ? id : typeof feature["body"] === "string" ? feature["body"] : undefined;
    if (written !== undefined && type !== "sketch") {
        if (maySheet({ type, keepOriginal: feature["keepOriginal"], suppressed: feature["suppressed"] }, known.sheetBodies.has(written))) {
            known.sheetBodies.add(written);
        } else {
            known.sheetBodies.delete(written);
        }
    }
    const joined = type === "sheetJoin" && isRecord(feature["to"]) ? feature["to"]["body"] : undefined;
    if (typeof joined === "string" && joined !== written) {
        known.bodies.delete(joined);
        known.sheetBodies.delete(joined);
    }
    known.features.set(id, type);
}

function checkOperation(feature: Record<string, unknown>, path: string, known: Known): void {
    const operation = feature["operation"];
    const operationPath = operationPathOf(operation);
    if (operationPath === undefined || !known.operations.has(operationPath)) {
        const kernel = typeof operation === "string" ? operation.split(".")[0] : undefined;
        throw new DesignProblem(pointer(path, "operation"), typeof operation === "string" && known.operations.has(operation)
            ? `operation paths name their kernel: write "${OPERATION_KERNEL}.${operation}"`
            : kernel === "manifold" || kernel === "jscad"
                ? `this runner runs ${OPERATION_KERNEL} operations, not ${kernel} ones`
                : `${JSON.stringify(operation)} is not an operation of this package`);
    }
    if (RESHAPING_OPERATIONS.has(operationPath)) {
        throw new DesignProblem(pointer(path, "operation"), "a document reshapes a face with a freeformFace feature, which keeps the reshaping with the document");
    }
    const params = feature["params"];
    if (!isRecord(params)) {
        throw new DesignProblem(pointer(path, "params"), "params is an object of the operation's inputs");
    }
    const unknown = unknownProperties(known.registry, operationPath, params)[0];
    if (unknown !== undefined) {
        throw new DesignProblem(pointer(path, "params", unknown), `"${unknown}" is not an input of ${String(operation)}`);
    }
    if (typeof params["unit"] === "string" && params["unit"] !== known.lengthUnit && takesLengthUnit(known.registry, operationPath)) {
        throw new DesignProblem(pointer(path, "params", "unit"), `the unit is ${params["unit"]}, and this document is in ${known.lengthUnit}: an operation builds in its document's unit, so leave unit out`);
    }
    checkOperationParams(params, pointer(path, "params"), known);
}

function checkOperationParams(value: unknown, path: string, known: Known): void {
    if (Array.isArray(value)) {
        value.forEach((inner, index) => checkOperationParams(inner, pointer(path, index), known));
        return;
    }
    if (!isRecord(value)) {
        return;
    }
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "body") {
        checkBody(value["body"], pointer(path, "body"), known);
        return;
    }
    if (keys.length === 1 && keys[0] === "expr") {
        checkNumber(value["expr"], pointer(path, "expr"), known);
        return;
    }
    Object.entries(value).forEach(([key, inner]) => checkOperationParams(inner, pointer(path, key), known));
}

function checkScriptParams(value: unknown, path: string, known: Known): void {
    if (isRecord(value) && Object.keys(value).length === 1 && "faces" in value) {
        checkFaces(value["faces"], pointer(path, "faces"), known);
        return;
    }
    if (isRecord(value) && Object.keys(value).length === 1 && "edges" in value) {
        checkEdges(value["edges"], pointer(path, "edges"), known);
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((inner, index) => checkScriptParams(inner, pointer(path, index), known));
        return;
    }
    if (isRecord(value) && !(Object.keys(value).length === 1 && ("body" in value || "expr" in value))) {
        Object.entries(value).forEach(([key, inner]) => checkScriptParams(inner, pointer(path, key), known));
        return;
    }
    checkOperationParams(value, path, known);
}

function takeAsMade(feature: unknown, known: Known): void {
    if (!isRecord(feature) || typeof feature["id"] !== "string" || known.features.has(feature["id"])) {
        return;
    }
    const id = feature["id"];
    const type = feature["type"];
    known.features.set(id, String(type));
    if (type === "sketch") {
        const loops: unknown[] = Array.isArray(feature["loops"]) ? feature["loops"] : [];
        const pens = [feature["pen"], ...loops.map(loop => isRecord(loop) ? loop["pen"] : undefined)];
        const commands: unknown[] = pens.flatMap(pen => Array.isArray(pen) ? pen : []);
        known.sketches.set(id, new Set(commands.flatMap(command => isRecord(command) && typeof command["id"] === "string" && command["id"] !== "" ? commandNames(command, command["id"]) : [])));
        if (isRecord(feature["on"]) && "face" in feature["on"]) {
            known.faceSketches.add(id);
        }
    } else if (startsABody(feature, String(type)) || type === "sheetJoin") {
        madeBy(feature, id, String(type), known);
    } else if (type === "hole") {
        known.holePositions.set(id, positionIds(feature["at"]));
    } else if (type === "boolean" && Array.isArray(feature["tools"])) {
        feature["tools"].filter(tool => tool !== feature["body"]).forEach(tool => known.bodies.delete(String(tool)));
    }
    rememberOutline(feature, id, known);
}

/** Checks what every document starts with: its version, its properties, its kind, id, units, up axis, meta, the extensions it requires and the kernel APIs its operations were written against. */
export function checkHeader(document: Record<string, unknown>, record: (run: () => void) => void, keys: readonly string[] = DOCUMENT_KEYS.document, kind: "part" | "assembly" = "part"): void {
    record(() => {
        const problem = versionProblem(document["schemaVersion"]);
        if (problem !== undefined) {
            throw new DesignProblem("/schemaVersion", problem);
        }
    });
    record(() => checkKeys(document, keys, "", true));
    record(() => {
        if (document["$schema"] !== undefined) {
            checkText(document["$schema"], "/$schema", "$schema, the address of the schema the document follows,");
        }
    });
    record(() => oneOf([kind], kind === "part")(document["kind"], "/kind"));
    record(() => {
        if (document["id"] !== undefined && (typeof document["id"] !== "string" || !UUID.test(document["id"]))) {
            throw new DesignProblem("/id", "a document id is a UUID, such as 3f2c9a1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b");
        }
    });
    record(() => {
        if (document["units"] !== undefined) {
            const units = checkObject(document["units"], DOCUMENT_KEYS.units, "/units", false, "units");
            oneOf(Object.values(Inputs.Base.unitOfLengthEnum), true)(units["length"], "/units/length");
            oneOf(["deg"], true)(units["angle"], "/units/angle");
        }
    });
    record(() => oneOf(["y", "z"], true)(document["up"], "/up"));
    record(() => {
        if (document["meta"] !== undefined) {
            const meta = checkObject(document["meta"], DOCUMENT_KEYS.meta, "/meta", false, "meta");
            for (const key of ["name", "description", "license", "generator", "revision"]) {
                if (meta[key] !== undefined) {
                    checkText(meta[key], pointer("/meta", key), key);
                }
            }
            const authors = meta["authors"];
            if (authors !== undefined && (!Array.isArray(authors) || !authors.every(author => typeof author === "string"))) {
                throw new DesignProblem("/meta/authors", "authors is a list of names");
            }
        }
    });
    record(() => {
        const requires = document["requires"];
        if (requires === undefined) {
            return;
        }
        if (!Array.isArray(requires)) {
            throw new DesignProblem("/requires", "requires is a list of extension names");
        }
        if (requires.length > 0) {
            throw new DesignProblem("/requires/0", `this runner supports no extensions, so it cannot build a document that requires ${JSON.stringify(requires[0])}`);
        }
    });
    record(() => checkApis(document["apis"]));
}

function checkApis(apis: unknown): void {
    if (apis === undefined) {
        return;
    }
    if (!isRecord(apis)) {
        throw new DesignProblem("/apis", `apis names the API version each kernel's operations were written against, such as { "${OPERATION_KERNEL}": ${OPERATION_API_MAJOR} }`);
    }
    for (const [kernel, major] of Object.entries(apis)) {
        const path = pointer("/apis", kernel);
        if (kernel !== OPERATION_KERNEL) {
            throw new DesignProblem(path, `this runner runs ${OPERATION_KERNEL} operations, not ${kernel} ones`);
        }
        if (typeof major !== "number" || !Number.isInteger(major) || major < 1) {
            throw new DesignProblem(path, `an API version is a whole number, such as ${OPERATION_API_MAJOR}`);
        }
        if (major !== OPERATION_API_MAJOR) {
            throw new DesignProblem(path, `the operations were written against ${kernel} API ${major}; this runner runs ${kernel} API ${OPERATION_API_MAJOR}`);
        }
    }
}

/** A document's length unit as it states it, millimetres when it states none. */
export function lengthUnitOf(document: Readonly<Record<string, unknown>>): string {
    const units = document["units"];
    return isRecord(units) && typeof units["length"] === "string" ? units["length"] : "mm";
}

function checkParameterUnit(declared: unknown, path: string, lengthUnit: string): void {
    if (!isRecord(declared) || typeof declared["unit"] !== "string") {
        return;
    }
    if (parameterTypeOf(declared) !== "number") {
        throw new DesignProblem(path, "a unit is for number parameters");
    }
    if (![lengthUnit, "deg", "none"].includes(declared["unit"])) {
        throw new DesignProblem(path, `a parameter's unit is ${lengthUnit}, the document's length unit, deg or none`);
    }
}

export function checkParameters(document: Record<string, unknown>, known: Known, record: (run: () => void) => void): void {
    const functions = document["functions"];
    Object.entries(isRecord(functions) ? functions : {}).forEach(([name, declared]) => {
        const args = isRecord(declared) ? declared["args"] : undefined;
        known.functions.set(name, Array.isArray(args) ? args.length : undefined);
    });
    record(() => designFunctions(functions));
    record(() => parameterValues(document, {}).forEach((_, name) => known.parameters.add(name)));
    Object.keys(isRecord(document["parameters"]) ? document["parameters"] : {}).forEach(name => known.parameters.add(name));
    Object.entries(isRecord(document["parameters"]) ? document["parameters"] : {}).forEach(([name, declared]) => record(() => checkParameterUnit(declared, pointer("/parameters", name, "unit"), lengthUnitOf(document))));
    known.parameters.add("configuration");
    const configurations = document["configurations"];
    if (configurations === undefined) {
        return;
    }
    record(() => {
        checkIdList(configurations, "/configurations", "configurations").forEach((configuration, index) => {
            const path = pointer("/configurations", index);
            checkKeys(configuration, DOCUMENT_KEYS.configuration, path, true);
            if (configuration["name"] !== undefined) {
                checkLabel(configuration["name"], pointer(path, "name"));
            }
            parameterValues(document, { configuration: String(configuration["id"]) });
        });
    });
}

export function checkProperties(value: unknown, path: string, known: Known): void {
    if (value === undefined) {
        return;
    }
    if (!isRecord(value)) {
        throw new DesignProblem(path, "properties is an object of named values");
    }
    for (const [name, property] of Object.entries(value)) {
        const propertyPath = pointer(path, name);
        if (RESERVED_PROPERTIES.includes(name)) {
            throw new DesignProblem(propertyPath, `"${name}" is reserved for a later version of the format`);
        }
        if (typeof property === "string") {
            templatePieces(property, propertyPath).forEach(piece => {
                if ("expression" in piece) {
                    checkNames(parsed(piece.expression, propertyPath), propertyPath, known);
                }
            });
        } else if (isRecord(property) && Object.keys(property).length === 1 && "expr" in property) {
            checkNumber(property["expr"], pointer(propertyPath, "expr"), known);
        } else if (typeof property !== "boolean") {
            checkNumber(property, propertyPath, known);
        }
    }
}

function checkLook(value: Record<string, unknown>, path: string, known: Known, onBody: boolean): void {
    checkColor(value["color"], pointer(path, "color"), known);
    checkColor(value["emissive"], pointer(path, "emissive"), known);
    for (const key of ["metallic", "roughness", "opacity", "emissiveStrength"]) {
        if (value[key] !== undefined) {
            checkNumber(value[key], pointer(path, key), known);
        }
    }
    optional(checkMaps)(value["maps"], pointer(path, "maps"), known);
    if (value["mapping"] !== undefined) {
        checkMapping(value["mapping"], pointer(path, "mapping"), known, onBody);
    }
}

const PART_LOOK_LISTS: readonly string[] = ["faces", "edges", "decals"];
const MAPPING_MODES = oneOf(Object.values(Inputs.Base.uvMappingEnum), false);

function twoNumbers(expected: string): Check {
    return (value, path, known) => {
        if (!Array.isArray(value) || value.length !== 2) {
            throw new DesignProblem(path, expected);
        }
        value.forEach((each, index) => checkNumber(each, pointer(path, index), known));
    };
}

const checkImageSize = twoNumbers("a size, its width and height, is two numbers or expressions");

function image(weighted: boolean): Check {
    return (value, path, known) => {
        const checked = weighted
            ? checkObject(value, DOCUMENT_KEYS.weightedImage, path, false, "an image { asset, strength? }")
            : checkObject(value, DOCUMENT_KEYS.image, path, false, "an image { asset }");
        checkImageAsset(checked["asset"], pointer(path, "asset"), known);
        optional(checkNumber)(checked["strength"], pointer(path, "strength"), known);
    };
}

function checkImageAsset(value: unknown, path: string, known: Known): void {
    checkAssetOfMedia(value, path, known, IMAGE_MEDIA_TYPES, "an image");
}

function checkDecals(value: unknown, path: string, known: Known): void {
    checkIdList(value, path, "decals").forEach((decal, index) => {
        const decalPath = pointer(path, index);
        checkKeys(decal, DOCUMENT_KEYS.decal, decalPath, false);
        if ((decal["asset"] === undefined) === (decal["text"] === undefined)) {
            throw new DesignProblem(decalPath, "a decal has an asset or a text, exactly one of the two");
        }
        if (decal["text"] === undefined) {
            checkImageAsset(decal["asset"], pointer(decalPath, "asset"), known);
        } else {
            checkDecalText(decal["text"], pointer(decalPath, "text"), known);
        }
        checkFaces(decal["on"], pointer(decalPath, "on"), known);
        optional(checkPoint)(decal["origin"], pointer(decalPath, "origin"), known);
        optional(checkPoint)(decal["direction"], pointer(decalPath, "direction"), known);
        checkImageSize(decal["size"], pointer(decalPath, "size"), known);
        optional(checkNumber)(decal["rotation"], pointer(decalPath, "rotation"), known);
        optional(checkNumber)(decal["opacity"], pointer(decalPath, "opacity"), known);
    });
}

const checkMaps: Check = (value, path, known) => {
    const maps = checkObject(value, DOCUMENT_KEYS.maps, path, false, "maps { size, rotation?, offset?, baseColor?, normal?, orm?, emissive? }");
    checkImageSize(maps["size"], pointer(path, "size"), known);
    optional(checkNumber)(maps["rotation"], pointer(path, "rotation"), known);
    optional(twoNumbers("an offset, right and up, is two numbers or expressions"))(maps["offset"], pointer(path, "offset"), known);
    for (const key of ["baseColor", "emissive"]) {
        optional(image(false))(maps[key], pointer(path, key), known);
    }
    for (const key of ["normal", "orm"]) {
        optional(image(true))(maps[key], pointer(path, key), known);
    }
};

function checkSeams(value: unknown, mode: unknown, path: string, known: Known, onBody: boolean): void {
    if (!onBody) {
        throw new DesignProblem(path, "a material's look is shared by parts, so it cuts no edges: give the seams to the part's mapping, or a face entry's");
    }
    if (mode !== Inputs.Base.uvMappingEnum.unwrap) {
        throw new DesignProblem(path, "seams are the edges an unwrap mapping cuts, so only the mode unwrap takes them");
    }
    if (!Array.isArray(value)) {
        throw new DesignProblem(path, "seams is a list of edge references, an empty one to cut nothing");
    }
    value.forEach((edges, index) => checkEdges(edges, pointer(path, index), known));
}

function checkMapping(value: unknown, path: string, known: Known, onBody: boolean): void {
    const mapping = checkObject(value, DOCUMENT_KEYS.mapping, path, false, "a mapping { mode, frame?, align?, seams? }");
    MAPPING_MODES(mapping["mode"], pointer(path, "mode"));
    optional(checkFrame)(mapping["frame"], pointer(path, "frame"), known);
    if (mapping["seams"] !== undefined) {
        checkSeams(mapping["seams"], mapping["mode"], pointer(path, "seams"), known, onBody);
    }
    if (mapping["align"] === undefined) {
        return;
    }
    if (!onBody) {
        throw new DesignProblem(pointer(path, "align"), "a material's look is shared by parts, so it aligns to no edge: align the part's mapping, or a face entry's");
    }
    if (mapping["frame"] !== undefined) {
        throw new DesignProblem(pointer(path, "align"), "a mapping takes a frame or an edge to align to, not both");
    }
    checkEdges(mapping["align"], pointer(path, "align"), known);
}

function checkMaterialChoice(value: unknown, path: string, known: Known): void {
    if (isExpressionObject(value)) {
        checkTextExpression(value.expr, pointer(path, "expr"), known);
    } else if (value !== undefined && (typeof value !== "string" || !known.materials.has(value))) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not a material of this document`);
    }
}

function checkColor(value: unknown, path: string, known: Known): void {
    if (isExpressionObject(value)) {
        checkTextExpression(value.expr, pointer(path, "expr"), known);
    } else if (value !== undefined && (typeof value !== "string" || !HEX_COLOR.test(value))) {
        throw new DesignProblem(path, "a colour is #rrggbb or { expr }");
    }
}

function checkTextExpression(text: string, path: string, known: Known): void {
    checkNames(parsed(text, path), path, known);
}

function checkAppearance(value: unknown, path: string, known: Known, onBody: boolean): void {
    if (value === undefined) {
        return;
    }
    const appearance = checkObject(value, onBody ? DOCUMENT_KEYS.appearance : DOCUMENT_KEYS.appearance.filter(key => !PART_LOOK_LISTS.includes(key)), path, false, "an appearance");
    checkLook(appearance, path, known, onBody);
    checkColor(appearance["edgeColor"], pointer(path, "edgeColor"), known);
    const faces = appearance["faces"];
    if (faces !== undefined && !Array.isArray(faces)) {
        throw new DesignProblem(pointer(path, "faces"), "faces is a list of { faces, color?, ... }");
    }
    (faces ?? []).forEach((entry: unknown, index: number) => {
        const entryPath = pointer(path, "faces", index);
        const faceAppearance = checkObject(entry, DOCUMENT_KEYS.faceAppearance, entryPath, false, "a face appearance");
        checkFaces(faceAppearance["faces"], pointer(entryPath, "faces"), known);
        checkMaterialChoice(faceAppearance["material"], pointer(entryPath, "material"), known);
        checkLook(faceAppearance, entryPath, known, onBody);
    });
    const edges = appearance["edges"];
    if (edges !== undefined && !Array.isArray(edges)) {
        throw new DesignProblem(pointer(path, "edges"), "edges is a list of { edges, color? }");
    }
    (edges ?? []).forEach((entry: unknown, index: number) => {
        const entryPath = pointer(path, "edges", index);
        const edgeAppearance = checkObject(entry, DOCUMENT_KEYS.edgeAppearance, entryPath, false, "an edge appearance");
        checkEdges(edgeAppearance["edges"], pointer(entryPath, "edges"), known);
        checkColor(edgeAppearance["color"], pointer(entryPath, "color"), known);
    });
    optional(checkDecals)(appearance["decals"], pointer(path, "decals"), known);
}

function checkMaterials(document: Record<string, unknown>, known: Known, record: (run: () => void) => void): void {
    if (document["materials"] === undefined) {
        return;
    }
    record(() => checkIdList(document["materials"], "/materials", "materials").forEach(material => {
        known.materials.add(String(material["id"]));
        if (material["sheet"] !== undefined) {
            known.gauges.add(String(material["id"]));
        }
    }));
    (Array.isArray(document["materials"]) ? document["materials"] : []).forEach((material: unknown, index) => record(() => {
        const path = pointer("/materials", index);
        const checked = checkObject(material, DOCUMENT_KEYS.material, path, true, "a material");
        for (const key of ["name", "standard"]) {
            if (checked[key] !== undefined) {
                checkText(checked[key], pointer(path, key), key);
            }
        }
        if (checked["density"] !== undefined) {
            checkNumber(checked["density"], pointer(path, "density"), known);
        }
        checkAppearance(checked["appearance"], pointer(path, "appearance"), known, false);
        checkProperties(checked["properties"], pointer(path, "properties"), known);
        if (checked["sheet"] !== undefined) {
            checkSheetSettings(checked["sheet"], pointer(path, "sheet"), known, SHEET_PRIMITIVES);
        }
    }));
}

function checkAssets(document: Record<string, unknown>, known: Known, record: (run: () => void) => void): void {
    if (document["assets"] === undefined) {
        return;
    }
    (Array.isArray(document["assets"]) ? document["assets"] : []).forEach((asset: unknown) => {
        if (isRecord(asset) && typeof asset["id"] === "string") {
            known.assets.add(asset["id"]);
            if (asset["sha256"] !== undefined) {
                known.pinnedAssets.add(asset["id"]);
            }
            if (typeof asset["mediaType"] === "string") {
                known.mediaTypes.set(asset["id"], asset["mediaType"]);
            }
        }
    });
    record(() => checkIdList(document["assets"], "/assets", "assets").forEach((asset, index) => {
        const path = pointer("/assets", index);
        checkKeys(asset, DOCUMENT_KEYS.asset, path, true);
        checkAssetUri(checkText(asset["uri"], pointer(path, "uri"), "a uri"), pointer(path, "uri"));
        if (asset["sha256"] !== undefined && (typeof asset["sha256"] !== "string" || !SHA256.test(asset["sha256"]))) {
            throw new DesignProblem(pointer(path, "sha256"), "a SHA-256 is 64 lower-case hexadecimal digits");
        }
        if (asset["mediaType"] !== undefined) {
            checkText(asset["mediaType"], pointer(path, "mediaType"), "a media type");
        }
    }));
}

function checkParts(document: Record<string, unknown>, known: Known, record: (run: () => void) => void): void {
    if (document["parts"] === undefined) {
        return;
    }
    record(() => checkIdList(document["parts"], "/parts", "parts"));
    (Array.isArray(document["parts"]) ? document["parts"] : []).forEach((part: unknown, index) => record(() => {
        const path = pointer("/parts", index);
        const checked = checkObject(part, DOCUMENT_KEYS.part, path, true, "a part");
        if (checked["name"] !== undefined) {
            checkText(checked["name"], pointer(path, "name"), "a name");
        }
        checkBody(checked["body"], pointer(path, "body"), known);
        checkMaterialChoice(checked["material"], pointer(path, "material"), known);
        checkAppearance(checked["appearance"], pointer(path, "appearance"), known, true);
        checkProperties(checked["properties"], pointer(path, "properties"), known);
        if (checked["connectors"] !== undefined) {
            checkIdList(checked["connectors"], pointer(path, "connectors"), "connectors").forEach((connector, index) => {
                const connectorPath = pointer(path, "connectors", index);
                checkKeys(connector, DOCUMENT_KEYS.connector, connectorPath, true);
                checkFaces(connector["on"], pointer(connectorPath, "on"), known);
                for (const key of ["origin", "direction"]) {
                    if (connector[key] !== undefined) {
                        checkPoint(connector[key], pointer(connectorPath, key), known);
                    }
                }
                const sources = ["origin", "axis", "centre"].filter(key => connector[key] !== undefined);
                if (sources.length > 1) {
                    throw new DesignProblem(pointer(connectorPath, sources[1]!), "a connector's origin comes from one of origin, axis and centre");
                }
                if (connector["axis"] !== undefined) {
                    checkFaces(connector["axis"], pointer(connectorPath, "axis"), known);
                    const hole = setHoleOf(connector["axis"], document);
                    if (hole !== undefined && (holePositionIds(document, hole) ?? []).some(position => position === undefined)) {
                        throw new DesignProblem(pointer(connectorPath, "axis"), `a connector on every wall of "${hole}" is named by the ids of its positions: give each position of "${hole}" one`);
                    }
                }
                if (connector["centre"] !== undefined) {
                    checkEdges(connector["centre"], pointer(connectorPath, "centre"), known);
                }
            });
        }
    }));
}

/** A fresh account of what a check knows, for the operations `registry` lists. */
export function knownFor(registry: DtoRegistry, lengthUnit = "mm"): Known {
    const operations = new Set(Object.keys(registry).filter(path => !path.startsWith("design.")));
    return { features: new Map(), sketches: new Map(), bodies: new Set(), sheetBodies: new Set(), parameters: new Set(), functions: new Map(), materials: new Set(), gauges: new Set(), assets: new Set(), pinnedAssets: new Set(), mediaTypes: new Map(), holePositions: new Map(), flangeOutlines: new Map(), faceSketches: new Set(), subdCages: new Map(), thickenedFaces: 0, registry, operations, lengthUnit };
}

/** A recorder that turns each problem `run` throws into an issue. */
export function recorderOf(issues: Models.OCCT.DesignIssue[]): (run: () => void) => void {
    return (run: () => void): void => {
        try {
            run();
        } catch (error) {
            if (!(error instanceof DesignProblem)) {
                throw error;
            }
            if (!issues.some(issue => issue.path === error.path && issue.message === error.message)) {
                issues.push({ path: error.path, message: error.message });
            }
        }
    };
}

/**
 * Every problem of `document` found without building it: its header, parameters and
 * configurations, each feature's fields, ids and references read in order so a reference can only
 * name what came before it, then its materials, parts and assets. A property the format does not
 * define is a problem. The first problem of each feature is reported; a feature with one is then
 * taken as made, so the features after it are still read.
 */
export function documentIssues(document: unknown, registry: DtoRegistry): Models.OCCT.DesignIssue[] {
    const issues: Models.OCCT.DesignIssue[] = [];
    const record = recorderOf(issues);
    if (!isRecord(document)) {
        return [{ path: "", message: "a design document is an object" }];
    }
    const known = knownFor(registry, lengthUnitOf(document));
    checkHeader(document, record);
    checkParameters(document, known, record);
    checkAssets(document, known, record);
    checkMaterials(document, known, record);
    record(() => {
        if (document["sheet"] !== undefined) {
            checkSheetSettings(document["sheet"], "/sheet", known, SHEET_PRIMITIVES);
        }
    });
    const features = document["features"];
    if (!Array.isArray(features)) {
        issues.push({ path: "/features", message: "features is a list" });
        return issues;
    }
    features.forEach((feature, index) => {
        const found = issues.length;
        record(() => checkFeature(feature, pointer("/features", index), known));
        if (issues.length > found) {
            takeAsMade(feature, known);
        }
    });
    checkParts(document, known, record);
    return issues;
}
