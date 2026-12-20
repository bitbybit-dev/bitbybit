import { DECAL_TEXT_LEAST_RESOLUTION, TEXT_IMAGE_MOST_CHARACTERS, TEXT_IMAGE_MOST_PADDING, TEXT_IMAGE_MOST_SIDE } from "@bitbybit-dev/base/lib/api/services/helpers/text/text-image.constants";
import * as Inputs from "../../api/inputs";
import { checkAssetOfMedia } from "./asset-checks";
import { DECAL_TEXT_KEYS, DECAL_TEXT_MOST_STROKE, FONT_MEDIA_TYPES, HEX_COLOR } from "./constants";
import type { Known } from "./document-check-types";
import { DesignProblem, pointer } from "./problems";
import { checkObject } from "./structure";

const DECAL_TEXT_ALIGNS: readonly string[] = Object.values(Inputs.Base.horizontalAlignEnum);

function checkFontAsset(value: unknown, path: string, known: Known): void {
    checkAssetOfMedia(value, path, known, FONT_MEDIA_TYPES, "a font");
}

function checkLiteralColor(value: unknown, path: string): void {
    if (value !== undefined && (typeof value !== "string" || !HEX_COLOR.test(value))) {
        throw new DesignProblem(path, "a colour here is #rrggbb, written as it is");
    }
}

function checkLiteralNumber(value: unknown, path: string, name: string, least: number, most: number): void {
    if (value === undefined) {
        return;
    }
    if (typeof value !== "number" || !Number.isFinite(value) || value < least || value > most) {
        const range = most === Infinity ? (least === -Infinity ? "" : ` from ${least}`) : ` from ${least} to ${most}`;
        throw new DesignProblem(path, `${name} is a number${range}, written as it is`);
    }
}

function checkResolution(value: unknown, path: string): void {
    if (value !== undefined && (typeof value !== "number" || !Number.isInteger(value) || value < DECAL_TEXT_LEAST_RESOLUTION || value > TEXT_IMAGE_MOST_SIDE)) {
        throw new DesignProblem(path, `resolution is a whole number from ${DECAL_TEXT_LEAST_RESOLUTION} to ${TEXT_IMAGE_MOST_SIDE}`);
    }
}

/**
 * Refuses a decal's text record that is not plain values the text image can be drawn from: the text
 * itself, a font asset, colours, the alignment and the spacing, each written as it is.
 */
export function checkDecalText(value: unknown, path: string, known: Known): void {
    const record = checkObject(value, DECAL_TEXT_KEYS, path, false, `a decal's text { ${DECAL_TEXT_KEYS.map(key => key === "text" ? key : `${key}?`).join(", ")} }`);
    const text = record["text"];
    if (typeof text !== "string" || text.length > TEXT_IMAGE_MOST_CHARACTERS) {
        throw new DesignProblem(pointer(path, "text"), `text is plain text of at most ${TEXT_IMAGE_MOST_CHARACTERS} characters`);
    }
    if (record["font"] !== undefined) {
        checkFontAsset(record["font"], pointer(path, "font"), known);
    }
    checkLiteralColor(record["color"], pointer(path, "color"));
    checkLiteralColor(record["background"], pointer(path, "background"));
    checkLiteralNumber(record["backgroundOpacity"], pointer(path, "backgroundOpacity"), "backgroundOpacity", 0, 1);
    const align = record["align"];
    if (align !== undefined && (typeof align !== "string" || !DECAL_TEXT_ALIGNS.includes(align))) {
        throw new DesignProblem(pointer(path, "align"), `one of ${DECAL_TEXT_ALIGNS.join(", ")} is expected`);
    }
    checkLiteralNumber(record["lineSpacing"], pointer(path, "lineSpacing"), "lineSpacing", 0, Infinity);
    checkLiteralNumber(record["letterSpacing"], pointer(path, "letterSpacing"), "letterSpacing", -Infinity, Infinity);
    checkLiteralNumber(record["padding"], pointer(path, "padding"), "padding", 0, TEXT_IMAGE_MOST_PADDING);
    checkLiteralNumber(record["strokeWidth"], pointer(path, "strokeWidth"), "strokeWidth", 0, DECAL_TEXT_MOST_STROKE);
    checkResolution(record["resolution"], pointer(path, "resolution"));
}
