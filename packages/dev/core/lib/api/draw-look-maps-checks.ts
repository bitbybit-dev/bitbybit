import { Base as BaseTypes, isRecord } from "@bitbybit-dev/base";
import { isFrameShaped, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { checkedSurface } from "@bitbybit-dev/base/lib/api/services/helpers/nurbs/forms";
import { LOOK_IMAGE_SLOTS } from "./draw-look-maps.constants";

const PAIR_SIZE = 2;
const UV_MODES: ReadonlySet<unknown> = new Set(Object.values(BaseTypes.uvMappingEnum));

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isPair(value: unknown, positive: boolean): boolean {
    return Array.isArray(value) && value.length === PAIR_SIZE && value.every(item => isFiniteNumber(item) && (!positive || item > 0));
}

function isImage(value: unknown): boolean {
    return value === undefined || (isRecord(value) && typeof value["url"] === "string" && value["url"].length > 0
        && (value["sha256"] === undefined || typeof value["sha256"] === "string")
        && (value["strength"] === undefined || isFiniteNumber(value["strength"])));
}

/**
 * Whether a value is the images of a look as an appearance gives them: a `size` of two positive
 * numbers, a finite `rotation` and an `offset` of two finite numbers when given, and each image a
 * `url` text with a `sha256` text and a finite `strength` when given.
 * Experimental: what it takes and returns may still change.
 * @param value - The value to check
 * @returns True when a renderer can draw it
 * @beta
 */
export function isLookMaps(value: unknown): boolean {
    return isRecord(value) && isPair(value["size"], true)
        && (value["rotation"] === undefined || isFiniteNumber(value["rotation"]))
        && (value["offset"] === undefined || isPair(value["offset"], false))
        && LOOK_IMAGE_SLOTS.every(key => isImage(value[key]));
}

function isSeams(value: unknown): boolean {
    return value === undefined || (Array.isArray(value) && value.every(index => Number.isInteger(index)));
}

/**
 * Whether a value is how a look's images are laid on its faces: a `mode` of `Base.uvMappingEnum`,
 * a `frame` whose normal has a length and whose direction leaves it when given, and `seams` of
 * integer edge indexes when given.
 * Experimental: what it takes and returns may still change.
 * @param value - The value to check
 * @returns True when a renderer can lay images by it
 * @beta
 */
export function isLookMapping(value: unknown): boolean {
    if (!isRecord(value) || !UV_MODES.has(value["mode"]) || !isSeams(value["seams"])) {
        return false;
    }
    const frame = value["frame"];
    return frame === undefined || (isFrameShaped(frame) && typeof squareFrame(frame.origin, frame.normal, frame.direction) !== "string");
}

function isDecalText(value: unknown): boolean {
    return isRecord(value) && typeof value["text"] === "string" && isImage(value["font"]);
}

function isDecalPicture(value: Record<string, unknown>): boolean {
    const image = value["image"];
    const text = value["text"];
    return image === undefined ? isDecalText(text) : text === undefined && isImage(image);
}

function isDecal(value: unknown): boolean {
    if (!isRecord(value) || typeof value["id"] !== "string" || !isDecalPicture(value)
        || !Array.isArray(value["faces"]) || !value["faces"].every(face => Number.isInteger(face)) || !isPair(value["size"], true)
        || (value["rotation"] !== undefined && !isFiniteNumber(value["rotation"])) || (value["opacity"] !== undefined && !isFiniteNumber(value["opacity"]))) {
        return false;
    }
    const frame = value["frame"];
    return isFrameShaped(frame) && typeof squareFrame(frame.origin, frame.normal, frame.direction) !== "string";
}

/**
 * Whether a value is the decals of an appearance as a renderer draws them: a list whose entries each
 * have an `id` text, either an `image` with a `url` text (and a `sha256` text when given) or a `text`
 * whose own `text` is a text (and whose `font` has a `url` text when given), `faces` of
 * integer indexes, a `size` of two positive numbers, a `frame` whose normal has a length and whose
 * direction leaves it, and a finite `rotation` and `opacity` when given.
 * Experimental: what it takes and returns may still change.
 * @param value - The value to check
 * @returns True when a renderer can draw them
 * @beta
 */
export function isLookDecals(value: unknown): boolean {
    return Array.isArray(value) && value.every(isDecal);
}

function isSurface(value: unknown): boolean {
    try {
        checkedSurface(value as BaseTypes.NurbsSurface, "patch.");
        return true;
    } catch {
        return false;
    }
}

function isUvPatch(value: unknown): boolean {
    return isRecord(value) && Array.isArray(value["indexes"]) && value["indexes"].every(index => Number.isInteger(index)) && isSurface(value["patch"]);
}

/**
 * Whether a value is the texture coordinate patches of an appearance as a renderer reads them: a
 * list whose entries each have `indexes` of integer face indexes and a `patch` that is a NURBS
 * surface `nurbs.surface.pointAt` takes.
 * Experimental: what it takes and returns may still change.
 * @param value - The value to check
 * @returns True when a renderer can read texture coordinates from them
 * @beta
 */
export function isLookUvPatches(value: unknown): boolean {
    return Array.isArray(value) && value.every(isUvPatch);
}
