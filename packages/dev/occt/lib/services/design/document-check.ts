import type * as Models from "../../api/models";
import type { DtoRegistry } from "@bitbybit-dev/base";
import { isRecord, unknownProperties } from "@bitbybit-dev/base";
import { OPERATION_KERNEL, operationPathOf } from "./format";
import { holePositionIds, setHoleOf } from "./connectors";
import { DesignProblem, pointer } from "./problems";
import { checkIdList, checkKeys, checkObject, checkText } from "./structure";
import { checkHolePlacing, isOnSketch } from "./holes";
import { checkHoleSizing } from "./hole-fastener";
import { checkMachiningStandard } from "./standard-checks";
import { takesLengthUnit } from "./helpers";
import type { Known } from "./document-check-types";
import { checkNames, checkNumber, checkSwitch, checkBoolean, checkPoint } from "./value-checks";
import { checkDrawing, commandNames } from "./pen-check";
import { checkSketchConstraints } from "./sketch-constraint-check";
import { checkExtent, checkExtrudeExtent, checkRevolveTurn } from "./extent-check";
import { checkRepeated, noteChange } from "./repeat-check";
import { parsed, templatePieces } from "./values";
import { NAME_ID, RESHAPING_OPERATIONS } from "./constants";
import { checkAssetUri } from "./asset-checks";
import { checkSheetFeature, checkSheetSettings, rememberOutline } from "./sheet-check";
import { isSheetType, maySheet } from "./sheet-kinds";
import { checkSubdFeature, checkThickenFeature } from "./subd-check";
import { FEATURE_KEYS, DOCUMENT_KEYS, COPYING_FEATURES, BODY_STARTERS, SHA256 } from "./document-keys";
import { checkPlacement, checkBody, checkFaces, checkEdges } from "./reference-checks";
import { FEATURE_FIELDS, checkPositions, SHEET_PRIMITIVES } from "./feature-fields";
import { checkAppearance, checkMaterialChoice } from "./appearance-check";
import { lengthUnitOf, checkHeader, checkParameters } from "./header-check";

export { DOCUMENT_KEYS, FEATURE_KEYS, PATTERNS, SELECTORS } from "./document-keys";

const RESERVED_PROPERTIES = ["bomTreatment"];

function liesOnAFace(on: unknown): boolean {
    return isRecord(on) && "face" in on && (on["offset"] ?? 0) === 0;
}

function drilledIds({ on, at }: Readonly<Record<string, unknown>>, known: Known): Set<string> | undefined {
    if (!isOnSketch(on)) {
        return positionIds(at);
    }
    const { sketch, points } = on;
    return Array.isArray(points) ? new Set(points.map(String)) : known.sketchPoints.get(String(sketch));
}

function rememberWalls(feature: Readonly<Record<string, unknown>>, id: string, known: Known): void {
    const ids = drilledIds(feature, known);
    if (ids !== undefined) {
        known.holePositions.set(id, ids);
    }
}

function areAllNamed(points: unknown): boolean {
    return points === undefined || (Array.isArray(points) && positionIds(points).size === points.length);
}

function positionIds(value: unknown): Set<string> {
    return new Set((Array.isArray(value) ? value : []).flatMap(position => isRecord(position) && typeof position["id"] === "string" ? [position["id"]] : []));
}

function isFeatureType(type: unknown): type is Models.OCCT.DesignFeature["type"] {
    return typeof type === "string" && Object.prototype.hasOwnProperty.call(FEATURE_KEYS, type);
}

function checkFeature(feature: unknown, path: string, known: Known): void {
    if (!isRecord(feature)) {
        throw new DesignProblem(path, "a feature is an object with an id and a type");
    }
    const id = feature["id"];
    if (typeof id !== "string" || !NAME_ID.test(id)) {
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
        if (feature["face"] !== undefined) {
            checkBoolean(feature["face"], pointer(path, "face"));
        }
        const drawn = checkDrawing(feature, path, known);
        known.sketches.set(id, drawn);
        checkSketchConstraints(feature, path, known, drawn);
        known.sketchPoints.set(id, positionIds(feature["points"]));
        if (liesOnAFace(feature["on"])) {
            known.faceSketches.add(id);
        }
        known.features.set(id, type);
        return;
    }
    const isPlacedBySketch = type === "hole" && isOnSketch(feature["on"]);
    for (const [field, check] of Object.entries(FEATURE_FIELDS[type])) {
        if (field !== "at" || !isPlacedBySketch) {
            check(feature[field], pointer(path, field), known);
        }
    }
    if (type === "boss" || type === "pocket") {
        checkExtent(feature, path, type === "boss" ? ["distance", "until"] : ["distance", "until", "through"]);
    }
    if (type === "extrude") {
        checkExtrudeExtent(feature, path);
    }
    if (type === "revolve") {
        checkRevolveTurn(feature, path);
    }
    checkMachiningStandard(type, feature, path);
    if (type === "hole") {
        checkHolePlacing(feature, path);
        if (feature["at"] === undefined && !isPlacedBySketch) {
            checkPositions(feature["at"], pointer(path, "at"), known);
        }
        checkHoleSizing(feature, path);
        rememberWalls(feature, id, known);
    }
    if (type === "subd") {
        checkSubdFeature(feature, path, known, checkPoint, checkNumber);
    }
    if (type === "subdThicken") {
        checkThickenFeature(feature, path, known);
    }
    if (COPYING_FEATURES.includes(type)) {
        checkRepeated(feature, path, known.changes);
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
    noteChange(feature, id, type, known.changes);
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
    if (type !== "sketch") {
        noteChange(feature, id, String(type), known.changes);
    }
    if (type === "sketch") {
        const loops: unknown[] = Array.isArray(feature["loops"]) ? feature["loops"] : [];
        const pens = [feature["pen"], ...loops.map(loop => isRecord(loop) ? loop["pen"] : undefined)];
        const commands: unknown[] = pens.flatMap(pen => Array.isArray(pen) ? pen : []);
        known.sketches.set(id, new Set(commands.flatMap(command => isRecord(command) && typeof command["id"] === "string" && command["id"] !== "" ? commandNames(command, command["id"]) : [])));
        if (areAllNamed(feature["points"])) {
            known.sketchPoints.set(id, positionIds(feature["points"]));
        }
        if (liesOnAFace(feature["on"])) {
            known.faceSketches.add(id);
        }
    } else if (startsABody(feature, String(type)) || type === "sheetJoin") {
        madeBy(feature, id, String(type), known);
    } else if (type === "hole") {
        rememberWalls(feature, id, known);
    } else if (type === "boolean" && Array.isArray(feature["tools"])) {
        feature["tools"].filter(tool => tool !== feature["body"]).forEach(tool => known.bodies.delete(String(tool)));
    }
    rememberOutline(feature, id, known);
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
    return { features: new Map(), changes: new Map(), sketches: new Map(), sketchPoints: new Map(), bodies: new Set(), sheetBodies: new Set(), parameters: new Set(), functions: new Map(), materials: new Set(), gauges: new Set(), assets: new Set(), pinnedAssets: new Set(), mediaTypes: new Map(), holePositions: new Map(), flangeOutlines: new Map(), faceSketches: new Set(), subdCages: new Map(), thickenedFaces: 0, registry, operations, lengthUnit };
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

export function featureCheck(document: Models.OCCT.DesignPartDocument, registry: DtoRegistry): (feature: Models.OCCT.DesignFeature, index: number) => Models.OCCT.DesignIssue | undefined {
    const known = knownFor(registry, lengthUnitOf({ ...document }));
    ["configuration", ...Object.keys(document.parameters ?? {})].forEach(name => known.parameters.add(name));
    document.features.forEach(feature => takeAsMade(feature, known));
    const checked = new Map<number, string>();
    return (feature, index) => {
        const before = checked.get(index);
        if (before !== undefined) {
            [known.features, known.sketches, known.sketchPoints, known.faceSketches].forEach(names => names.delete(before));
        }
        const issues: Models.OCCT.DesignIssue[] = [];
        recorderOf(issues)(() => checkFeature(feature, pointer("/features", index), known));
        if (issues.length === 0) {
            checked.set(index, feature.id);
        }
        return issues[0];
    };
}
