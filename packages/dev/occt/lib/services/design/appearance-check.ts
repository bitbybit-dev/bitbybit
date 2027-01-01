import * as Inputs from "../../api/inputs";
import { DesignProblem, pointer } from "./problems";
import { checkIdList, checkKeys, checkObject } from "./structure";
import type { Check, Known } from "./document-check-types";
import { checkNumber, twoNumbers, optional, oneOf, checkPoint, checkTextExpression } from "./value-checks";
import { isExpressionObject } from "./values";
import { HEX_COLOR, IMAGE_MEDIA_TYPES } from "./constants";
import { checkDecalText } from "./decal-text-check";
import { checkAssetOfMedia } from "./asset-checks";
import { DOCUMENT_KEYS } from "./document-keys";
import { checkFaces, checkEdges, checkFrame } from "./reference-checks";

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

export function checkMaterialChoice(value: unknown, path: string, known: Known): void {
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

export function checkAppearance(value: unknown, path: string, known: Known, onBody: boolean): void {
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
