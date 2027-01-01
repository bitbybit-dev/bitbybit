import { isRecord } from "@bitbybit-dev/base";
import { DesignProblem, pointer } from "./problems";
import { checkKeys, checkObject } from "./structure";
import type { Check, Known } from "./document-check-types";
import { checkNumber, inputsOf, checkPoint } from "./value-checks";
import { isExpressionObject } from "./values";
import { CAGE_FEATURE_TYPES, FILTER_POINT_KINDS } from "./constants";
import { isTriple } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { checkOutlineRim, checkRecordFrom, sheetFromKind, sheetRoleProblem } from "./sheet-check";
import { OUTLINE_RIM_ROLE } from "./sheet-names";
import { isSheetType } from "./sheet-kinds";
import type { SheetFeatureType } from "./sheet-types";
import { checkSubdReference } from "./subd-check";
import { DOCUMENT_KEYS, SELECTORS, COPYING_FEATURES } from "./document-keys";

export const checkBody: Check = (value, path, known) => {
    if (typeof value !== "string" || !known.bodies.has(value)) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not a body made by an earlier feature, or it was used up`);
    }
};

export const checkProfile: Check = (value, path, known) => {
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
export const checkPlane = framed(DOCUMENT_KEYS.plane, "a plane { origin, normal }");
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
        const ids = known.holePositions.get(of);
        if (ids !== undefined && (typeof from !== "string" || !ids.has(from))) {
            throw new DesignProblem(path, typeof from === "string" && WHOLE_NUMBER.test(from)
                ? `a wall is named by the id of its position, or of its point in a sketch, not by where that comes in the list: give a position in "at" one, as { "id": "left", "x": ..., "y": ... }`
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

export const checkEdges: Check = (value, path, known) => {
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

export function oneOrMore(check: Check, field: string, what: string): Check {
    return (value, path, known) => {
        if (!Array.isArray(value)) {
            check(value, path, known);
            return;
        }
        if (value.length === 0) {
            throw new DesignProblem(path, `${field} is ${what} reference or a list of one or more`);
        }
        value.forEach((reference, index) => check(reference, pointer(path, index), known));
    };
}

export const checkEdgePicks = oneOrMore(checkEdges, "edges", "an edge");

export const checkPlacement: Check = (value, path, known) => {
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
        checkKeys(value, ["face", "offset", "origin", "direction"], path, false);
        checkFaces(value["face"], pointer(path, "face"), known);
        if (value["offset"] !== undefined) {
            checkNumber(value["offset"], pointer(path, "offset"), known);
        }
        for (const key of ["origin", "direction"]) {
            if (value[key] !== undefined) {
                checkPoint(value[key], pointer(path, key), known);
            }
        }
    } else {
        throw new DesignProblem(path, "a sketch is placed { plane }, { frame } or { face }");
    }
};

function checkDrilledPoints(points: unknown, sketch: string, path: string, known: Known): void {
    const own = known.sketchPoints.get(sketch);
    if (own === undefined) {
        return;
    }
    if (own.size === 0) {
        throw new DesignProblem(pointer(path, "sketch"), `the sketch "${sketch}" has no points: a hole on a sketch is drilled at the sketch's points`);
    }
    if (points === undefined) {
        return;
    }
    if (!Array.isArray(points) || points.length === 0) {
        throw new DesignProblem(pointer(path, "points"), "points lists one or more of the sketch's points by id: leave it out to drill them all");
    }
    points.forEach((point: unknown, index) => {
        if (typeof point !== "string" || !own.has(point)) {
            throw new DesignProblem(pointer(path, "points", index), `${JSON.stringify(point)} is not a point of the sketch "${sketch}": it has ${[...own].join(", ")}`);
        }
        if (points.indexOf(point) !== index) {
            throw new DesignProblem(pointer(path, "points", index), "a point is listed once");
        }
    });
}

export const checkHolePlacement: Check = (value, path, known) => {
    if (isRecord(value) && "sketch" in value) {
        checkKeys(value, ["sketch", "points"], path, false);
        checkProfile(value["sketch"], pointer(path, "sketch"), known);
        checkDrilledPoints(value["points"], String(value["sketch"]), path, known);
        return;
    }
    if (isRecord(value) && ("plane" in value || "frame" in value)) {
        checkPlacement(value, path, known);
        return;
    }
    if (!isRecord(value) || !("of" in value)) {
        throw new DesignProblem(path, "a hole starts on a face { of, role, from?, copy?, filter?, count? }, on a { plane }, on a { frame } or on a { sketch }");
    }
    checkFaces(value, path, known);
};

export const checkCountedFaces: Check = (value, path, known) => {
    checkFaces(value, path, known);
    checkCount(isRecord(value) ? value["count"] : undefined, pointer(path, "count"), true);
};
