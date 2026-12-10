import { isRecord } from "@bitbybit-dev/base";
import type { Check, Known } from "./document-check-types";
import { DesignProblem, pointer } from "./problems";
import { checkObject } from "./structure";
import { NOT_A_SHEET } from "./sheet-kinds";
import { isNumberedRim, OUTLINE_RIM_ROLE, RECORD_ROLES } from "./sheet-names";
import type { SheetFeatureType } from "./sheet-types";
import type { SheetCheckPrimitives, SheetFromKind, WordCheck } from "./sheet-check-types";

/** The settings of a sheet, as the document's `sheet`, a gauge's and a start feature's own. */
export const SHEET_SETTINGS_KEYS = ["thickness", "bendRadius", "kFactor", "bendTable", "relief", "reliefWidth", "reliefDepth", "cornerRelief", "cornerReliefSize", "minimumFlange", "minimumRadius"];

const BEND_TABLE_ROW_KEYS = ["thickness", "radius", "angle", "gives", "value"];
const FLANGE_SEGMENT_KEYS = ["angle", "length", "bendRadius"];
const JOIN_TARGET_KEYS = ["body", "edge"];

/** The properties of the objects inside the sheet features and settings, which the published schema states too. */
export const SHEET_OBJECT_KEYS = { settings: SHEET_SETTINGS_KEYS, bendTableRow: BEND_TABLE_ROW_KEYS, flangeSegment: FLANGE_SEGMENT_KEYS, joinTarget: JOIN_TARGET_KEYS };
const START_KEYS = [...SHEET_SETTINGS_KEYS, "gauge"];

const RELIEFS = ["rectangular", "obround", "tear", "none"];
const CORNER_RELIEFS = ["bendRegion", "circular", "square"];
const UP_OR_DOWN = ["up", "down"];
const FOLD_POSITIONS = ["centerline", "bendOutside"];
const FIXED_SIDES = ["left", "right"];
const CONTOUR_SIDES = ["left", "right", "centered"];
const AT_POINTS = ["dimple", "louver", "bridge", "extrudedHole"];
const ALONG_PROFILES = ["emboss", "bead"];
const END_CORNER_KEYS = ["startCornerRelief", "startCornerReliefSize", "endCornerRelief", "endCornerReliefSize"];

/** The properties each sheet feature type adds to the ones every feature has. */
export const SHEET_FEATURE_KEYS: Readonly<Record<SheetFeatureType, readonly string[]>> = {
    sheetPlate: ["profile", "side", ...START_KEYS],
    sheetContour: ["profile", "direction", "length", "side", "symmetric", ...START_KEYS],
    sheetLoft: ["profiles", "side", "method", "facetsPerBend", "gap", "filletRadius", ...START_KEYS],
    sheetSweep: ["profile", "path", "side", "gap", ...START_KEYS],
    sheetFlange: [
        "body", "edges", "angle", "length", "direction", "lengthReference", "position", "extentStart", "extentEnd", "startSideAngle", "startSideOffset", "endSideAngle", "endSideOffset",
        "taperFrom", "profile", "outline", "bendRadius", "kFactor", "relief", "reliefWidth", "reliefDepth", ...END_CORNER_KEYS, "gap", "cornerRelief", "cornerReliefSize",
    ],
    sheetHem: ["body", "edge", "style", "length", "direction", "position", "gap", "radius", "angle", "extentStart", "extentEnd", "kFactor", "relief", "reliefWidth", "reliefDepth", ...END_CORNER_KEYS],
    sheetBend: ["body", "face", "line", "angle", "direction", "position", "fixed", "offset", "bendRadius", "kFactor"],
    sheetLance: ["body", "face", "line", "depth", "angle", "direction", "position", "fixed", "kerf", "bendRadius", "kFactor"],
    sheetJoin: ["body", "edge", "to", "bendRadius", "endRadius", "kFactor", "relief", "reliefWidth", "reliefDepth"],
    sheetCloseCorner: ["body", "ends", "kind", "gap"],
    sheetRip: ["body", "face", "line", "edge", "gap"],
    sheetTab: ["body", "face", "profile"],
    sheetCut: ["body", "face", "profile", "depth"],
    sheetRoundCorners: ["body", "face", "size", "kind", "corners", "style"],
    sheetForm: ["body", "face", "kind", "points", "profile", "along", "direction", "length", "width", "height", "depth", "diameter", "draft", "angle", "kerf", "bendRadius", "kFactor"],
    sheetGusset: ["body", "across", "positions", "width", "depth", "bendRadius"],
};

const ONE_FLANGE_ONLY = ["extentStart", "extentEnd", "startSideAngle", "startSideOffset", "endSideAngle", "endSideOffset", "taperFrom", "profile", "outline", "relief", "reliefWidth", "reliefDepth", ...END_CORNER_KEYS];
const SEVERAL_FLANGES_ONLY = ["gap", "cornerRelief", "cornerReliefSize"];

const FLANGE_ROLES = ["end", "sides", "legEnds", "reliefs"];

const API_ROLES: Readonly<Record<SheetFeatureType, readonly string[]>> = {
    sheetPlate: ["walls"],
    sheetContour: ["start", "end", "sides"],
    sheetLoft: ["start", "end", "sides", "seam", "reliefs"],
    sheetSweep: ["mitres"],
    sheetFlange: [...FLANGE_ROLES, "corners"],
    sheetHem: [...FLANGE_ROLES, "corners"],
    sheetBend: ["moved"],
    sheetLance: ["walls"],
    sheetJoin: ["reliefs"],
    sheetCloseCorner: [],
    sheetRip: ["walls"],
    sheetTab: ["walls"],
    sheetCut: ["walls", "floors"],
    sheetRoundCorners: ["rounds"],
    sheetForm: ["forms"],
    sheetGusset: ["forms"],
};

const MAKES_REGIONS: readonly SheetFeatureType[] = ["sheetPlate", "sheetContour", "sheetLoft", "sheetSweep", "sheetFlange", "sheetHem", "sheetBend", "sheetLance", "sheetJoin", "sheetRip"];
const NUMBERED_FLANGE_ROLE = /^[1-9][0-9]*\.(end|sides|legEnds|reliefs|rim\.[1-9][0-9]*)$/;

function rolesOf(type: SheetFeatureType): string[] {
    return [...API_ROLES[type], ...(MAKES_REGIONS.includes(type) ? RECORD_ROLES : [])];
}

function namesOwnItem(type: SheetFeatureType, of: string, role: string): boolean {
    if (type === "sheetForm" || type === "sheetGusset") {
        return role.startsWith(`${of}.`);
    }
    if (type === "sheetFlange") {
        return role === OUTLINE_RIM_ROLE || isNumberedRim(role) || NUMBERED_FLANGE_ROLE.test(role);
    }
    return type === "sheetHem" && isNumberedRim(role);
}

/** What a reference's role is wrong with on a sheet feature `of` of `type`, or undefined when the feature names faces by it. */
export function sheetRoleProblem(type: SheetFeatureType, of: string, role: string): string | undefined {
    if (rolesOf(type).includes(role) || namesOwnItem(type, of, role)) {
        return undefined;
    }
    const roles = rolesOf(type);
    return roles.length === 0
        ? `a ${type} names no faces of its own: name the faces of the features it changed`
        : `a ${type} names its faces ${roles.join(", ")}${type === "sheetFlange" ? ", rim and rim.1 on for an outline's edges, and for several edges 1.end, 1.sides and on" : type === "sheetForm" || type === "sheetGusset" ? `, and each one's "${of}.1" on` : ""}, not ${JSON.stringify(role)}`;
}

/** What `from` names on a role of a sheet feature: a region's or a bend's name, a sketch command, or nothing. */
export function sheetFromKind(type: SheetFeatureType, role: string): SheetFromKind {
    if (RECORD_ROLES.includes(role)) {
        return "record";
    }
    return (type === "sheetPlate" && role === "walls") || (type === "sheetFlange" && role === OUTLINE_RIM_ROLE) ? "command" : "none";
}

/** Remembers the sketch a flange draws by its `outline`, whose commands name the flange's `rim` faces. */
export function rememberOutline(feature: Record<string, unknown>, id: string, known: Known): void {
    if (feature["type"] === "sheetFlange" && typeof feature["outline"] === "string") {
        known.flangeOutlines.set(id, feature["outline"]);
    }
}

/** Refuses a `rim` reference to a flange that draws no outline, and a `from` on it that names a command of another sketch. */
export function checkOutlineRim(of: string, from: unknown, path: string, known: Known): void {
    const outline = known.flangeOutlines.get(of);
    if (outline === undefined) {
        throw new DesignProblem(pointer(path, "role"), `rim names the faces along the edges of a flange's outline, and "${of}" draws none: the far face of a flange is its end`);
    }
    if (typeof from === "string" && !from.startsWith(`${outline}.`)) {
        throw new DesignProblem(pointer(path, "from"), `${JSON.stringify(from)} is not a command of "${outline}", the outline "${of}" draws`);
    }
}

/** Refuses a `from` on a record role that is not the name of one of the feature's regions or bends. */
export function checkRecordFrom(from: unknown, of: string, path: string): void {
    if (typeof from !== "string" || (from !== of && !from.startsWith(`${of}.`))) {
        throw new DesignProblem(path, `${JSON.stringify(from)} is not the name of a region or a bend of "${of}": its regions are "${of}", "${of}.2" and on, its bends "${of}.b1" and on`);
    }
}

function words(values: readonly string[], primitives: SheetCheckPrimitives): WordCheck {
    return primitives.oneOf(values, true);
}

function rows(primitives: SheetCheckPrimitives, keys: readonly string[], what: string, wordKeys: Readonly<Record<string, readonly string[]>>): Check {
    return (value, path, known) => {
        if (!Array.isArray(value)) {
            throw new DesignProblem(path, `${what} is a list`);
        }
        value.forEach((row, index) => {
            const at = pointer(path, index);
            const checked = checkObject(row, keys, at, false, what.replace(/s$/, ""));
            keys.forEach(key => {
                const word = wordKeys[key];
                if (word !== undefined) {
                    primitives.oneOf(word, true)(checked[key], pointer(at, key));
                } else if (checked[key] !== undefined) {
                    primitives.number(checked[key], pointer(at, key), known);
                }
            });
        });
    };
}

function settingsFields(primitives: SheetCheckPrimitives): Record<string, Check> {
    const number = primitives.optional(primitives.number);
    return {
        thickness: number, bendRadius: number, kFactor: number,
        bendTable: primitives.optional(rows(primitives, BEND_TABLE_ROW_KEYS, "bend table rows", { gives: ["kFactor", "allowance", "deduction"] })),
        relief: words(RELIEFS, primitives), reliefWidth: number, reliefDepth: number,
        cornerRelief: words(CORNER_RELIEFS, primitives), cornerReliefSize: number, minimumFlange: number, minimumRadius: number,
    };
}

/** Checks a `sheet` block of settings, the document's or a gauge's. */
export function checkSheetSettings(value: unknown, path: string, known: Known, primitives: SheetCheckPrimitives): void {
    const block = checkObject(value, SHEET_SETTINGS_KEYS, path, false, "sheet settings");
    Object.entries(settingsFields(primitives)).forEach(([key, check]) => check(block[key], pointer(path, key), known));
}

const sheetBody: Check = (value, path, known) => {
    if (typeof value !== "string" || !known.bodies.has(value)) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not a body made by an earlier feature, or it was used up`);
    }
    if (!known.sheetBodies.has(value)) {
        throw new DesignProblem(path, `"${value}" ${NOT_A_SHEET}`);
    }
};

function line(primitives: SheetCheckPrimitives): Check {
    return (value, path, known) => {
        if (!Array.isArray(value) || value.length !== 2) {
            throw new DesignProblem(path, "a line is two points, [[x, y, z], [x, y, z]]");
        }
        value.forEach((point, index) => primitives.point(point, pointer(path, index), known));
    };
}

function listOf(check: Check, what: string, count?: number): Check {
    return (value, path, known) => {
        if (!Array.isArray(value) || value.length === 0 || (count !== undefined && value.length !== count)) {
            throw new DesignProblem(path, `${what} is a list of ${count === undefined ? "one or more" : count}`);
        }
        value.forEach((item, index) => check(item, pointer(path, index), known));
    };
}

function corner(primitives: SheetCheckPrimitives): Check {
    return (value, path, known) => {
        if (Array.isArray(value)) {
            primitives.point(value, path, known);
            return;
        }
        primitives.edges(value, path, known);
        if (edgeCount(value) !== 1) {
            throw new DesignProblem(pointer(path, "count"), "a corner is one edge through the thickness: its count is 1");
        }
    };
}

function gauge(primitives: SheetCheckPrimitives): Check {
    return (value, path, known) => {
        if (value === undefined) {
            return;
        }
        primitives.text(value, path, known);
        if (typeof value === "string" && !known.gauges.has(value)) {
            throw new DesignProblem(path, known.materials.has(value) ? `the material "${value}" has no sheet settings, so it is no gauge: give it a sheet block` : `${JSON.stringify(value)} is not a material of this document`);
        }
    };
}

function joinTarget(primitives: SheetCheckPrimitives): Check {
    return (value, path, known) => {
        const target = checkObject(value, JOIN_TARGET_KEYS, path, false, "a join's target { body, edge }");
        sheetBody(target["body"], pointer(path, "body"), known);
        primitives.edges(target["edge"], pointer(path, "edge"), known);
    };
}

/** The checks of each sheet feature's fields, built from the checks the document's own features use. */
export function sheetFields(primitives: SheetCheckPrimitives): Readonly<Record<SheetFeatureType, Readonly<Record<string, Check>>>> {
    const number = primitives.optional(primitives.number);
    const point = primitives.optional(primitives.point);
    const settings = settingsFields(primitives);
    const start = { ...settings, gauge: gauge(primitives) };
    const direction = words(UP_OR_DOWN, primitives);
    const bendOverrides = { bendRadius: number, kFactor: number };
    const reliefOverrides = { relief: words(RELIEFS, primitives), reliefWidth: number, reliefDepth: number };
    const endCorners = {
        startCornerRelief: words(CORNER_RELIEFS, primitives), startCornerReliefSize: number, endCornerRelief: words(CORNER_RELIEFS, primitives), endCornerReliefSize: number,
    };
    const segments = rows(primitives, FLANGE_SEGMENT_KEYS, "flange segments", {});
    const fold = { body: sheetBody, face: primitives.faces, line: line(primitives), angle: number, direction, position: words(FOLD_POSITIONS, primitives), fixed: words(FIXED_SIDES, primitives), ...bendOverrides };
    return {
        sheetPlate: { profile: primitives.profile, side: words(["back", "front", "centered"], primitives), ...start },
        sheetContour: { profile: primitives.profile, direction: point, length: number, side: words(CONTOUR_SIDES, primitives), symmetric: primitives.optional(primitives.boolean), ...start },
        sheetLoft: {
            profiles: listOf(primitives.profile, "profiles", 2), side: words(["inside", "outside", "centered"], primitives), method: words(["bent", "formed"], primitives),
            facetsPerBend: number, gap: number, filletRadius: number, ...start,
        },
        sheetSweep: { profile: primitives.profile, path: primitives.profile, side: words(CONTOUR_SIDES, primitives), gap: number, ...start },
        sheetFlange: {
            body: sheetBody, edges: primitives.edges, angle: number, length: number, direction, lengthReference: words(["outerSharp", "innerSharp", "tangent"], primitives),
            position: words(["materialInside", "materialOutside", "bendOutside"], primitives), extentStart: number, extentEnd: number, startSideAngle: number, startSideOffset: number,
            endSideAngle: number, endSideOffset: number, taperFrom: words(["tangent", "edge"], primitives), profile: primitives.optional(segments), outline: primitives.optional(primitives.profile),
            ...bendOverrides, ...reliefOverrides, ...endCorners, gap: number, cornerRelief: words(CORNER_RELIEFS, primitives), cornerReliefSize: number,
        },
        sheetHem: {
            body: sheetBody, edge: primitives.edges, style: words(["closed", "open", "teardrop", "rolled", "double"], primitives), length: number, direction, position: words(["inside", "outside"], primitives),
            gap: number, radius: number, angle: number, extentStart: number, extentEnd: number, kFactor: number, ...reliefOverrides, ...endCorners,
        },
        sheetBend: { ...fold, offset: number },
        sheetLance: { ...fold, depth: number, kerf: number },
        sheetJoin: { body: sheetBody, edge: primitives.edges, to: joinTarget(primitives), ...bendOverrides, endRadius: number, ...reliefOverrides },
        sheetCloseCorner: { body: sheetBody, ends: listOf(primitives.faces, "ends", 2), kind: words(["overlap", "underlap", "butt"], primitives), gap: number },
        sheetRip: { body: sheetBody, face: primitives.optional(primitives.faces), line: primitives.optional(line(primitives)), edge: primitives.optional(primitives.edges), gap: number },
        sheetTab: { body: sheetBody, face: primitives.faces, profile: primitives.profile },
        sheetCut: { body: sheetBody, face: primitives.faces, profile: primitives.profile, depth: number },
        sheetRoundCorners: {
            body: sheetBody, face: primitives.faces, size: number, kind: words(["all", "convex", "concave"], primitives), corners: primitives.optional(listOf(corner(primitives), "corners")),
            style: words(["round", "bevel"], primitives),
        },
        sheetForm: {
            body: sheetBody, face: primitives.faces, kind: words([...AT_POINTS, ...ALONG_PROFILES], primitives), points: primitives.optional(listOf(primitives.point, "points")),
            profile: primitives.optional(primitives.profile), along: point, direction, length: number, width: number, height: number, depth: number, diameter: number, draft: number,
            angle: number, kerf: number, ...bendOverrides,
        },
        sheetGusset: { body: sheetBody, across: primitives.faces, positions: listOf(primitives.number, "positions"), width: number, depth: number, bendRadius: number },
    };
}

function refusedWith(feature: Readonly<Record<string, unknown>>, keys: readonly string[], path: string, why: string): void {
    const given = keys.find(key => feature[key] !== undefined);
    if (given !== undefined) {
        throw new DesignProblem(pointer(path, given), why);
    }
}

function edgeCount(reference: unknown): number | undefined {
    return isRecord(reference) && typeof reference["count"] === "number" ? reference["count"] : undefined;
}

/** Checks what a sheet feature's fields say together, once each field has passed its own check. */
export function checkSheetFeature(type: SheetFeatureType, feature: Readonly<Record<string, unknown>>, path: string): void {
    switch (type) {
        case "sheetFlange": {
            const count = edgeCount(feature["edges"]);
            if (count !== undefined && count > 1) {
                refusedWith(feature, ONE_FLANGE_ONLY, path, "flanges on several edges each run their whole edge and meet mitred: extents, slanted sides, a profile, an outline, a relief and end corners are for one edge");
            } else {
                refusedWith(feature, SEVERAL_FLANGES_ONLY, path, "a gap and a corner relief are where flanges on several edges meet: give the edges a count above 1, or leave it out; one flange's ends take startCornerRelief and endCornerRelief");
            }
            return;
        }
        case "sheetHem":
            if (edgeCount(feature["edge"]) !== 1) {
                throw new DesignProblem(pointer(path, "edge", "count"), "a hem folds one edge: its count is 1");
            }
            return;
        case "sheetRip":
            if ((feature["line"] === undefined) === (feature["edge"] === undefined)) {
                throw new DesignProblem(path, "a rip runs along a line across a region's inside face, or apart along an edge where two regions meet: give exactly one of line and edge");
            }
            if (feature["line"] !== undefined && feature["face"] === undefined) {
                throw new DesignProblem(path, "a rip along a line needs the region's inside face its line crosses: give face");
            }
            refusedWith(feature, feature["edge"] === undefined ? [] : ["face"], path, "a rip along an edge takes the regions the edge lies between, and no face");
            return;
        case "sheetJoin":
            if (isRecord(feature["to"]) && feature["to"]["body"] === feature["body"]) {
                throw new DesignProblem(pointer(path, "to", "body"), "a join joins two sheet bodies: name another body");
            }
            return;
        case "sheetForm": {
            const kind = typeof feature["kind"] === "string" ? feature["kind"] : AT_POINTS[0]!;
            const atPoints = AT_POINTS.includes(kind);
            if (feature[atPoints ? "points" : "profile"] === undefined) {
                throw new DesignProblem(path, atPoints ? `a ${kind} is pressed at points: give points` : `an ${kind} runs along the outlines of a sketch: give profile`);
            }
            refusedWith(feature, [atPoints ? "profile" : "points"], path, atPoints ? `a ${kind} is pressed at points, and takes no profile` : `an ${kind} runs along a profile, and takes no points`);
            return;
        }
        case "sheetRoundCorners":
            refusedWith(feature, feature["corners"] === undefined ? [] : ["kind"], path, "kind and corners both choose the corners: give one of them");
            return;
        default:
            return;
    }
}
