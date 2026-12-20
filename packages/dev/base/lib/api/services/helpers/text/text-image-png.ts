import * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { hexChannels } from "../color/color-forms";
import { pngOf } from "../files/png";
import type { RasterImage } from "../files/png-types";
import { trueTypeFontOf } from "../files/truetype";
import type { TrueTypeFont } from "../files/truetype-types";
import { checkedChoice, checkedNumber, checkedWhole } from "../geometry/input-checks";
import { textImage } from "./text-image";
import { TEXT_IMAGE_MATCH_CHAIN, TEXT_IMAGE_MOST_CHARACTERS, TEXT_IMAGE_MOST_PADDING, TEXT_IMAGE_MOST_SIDE } from "./text-image.constants";
import type { ColorBytes, TextImageAlign, TextImageSpec, TextImageValues } from "./text-image-types";

const ALIGNS: readonly TextImageAlign[] = Object.values(Inputs.Base.horizontalAlignEnum);

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function colorBytesOf(color: unknown, property: string): ColorBytes {
    const channels = typeof color === "string" ? hexChannels(color) : undefined;
    if (channels === undefined) {
        throw new InputError(`\`${property}\` must be a hex color such as #1a1a1a; it is ${String(color)}.`, property);
    }
    return channels;
}

function fontOf(font: unknown): TrueTypeFont | undefined {
    if (font === undefined) {
        return undefined;
    }
    if (!(font instanceof Uint8Array)) {
        throw new InputError("`font` must be the bytes of a TrueType font file.", "font");
    }
    try {
        return trueTypeFontOf(font);
    } catch (error) {
        throw new InputError(`\`font\` cannot be read: ${messageOf(error)}`, "font");
    }
}

function drawn(spec: TextImageSpec): RasterImage {
    try {
        return textImage(spec);
    } catch (error) {
        if (error instanceof InputError || spec.font === undefined) {
            throw error;
        }
        throw new InputError(`\`font\` cannot be drawn: ${messageOf(error)}`, "font");
    }
}

export function textImagePngOf(values: TextImageValues): Uint8Array {
    if (typeof values.text !== "string" || values.text.length > TEXT_IMAGE_MOST_CHARACTERS) {
        throw new InputError(`\`text\` must be a text of at most ${TEXT_IMAGE_MOST_CHARACTERS} characters.`, "text");
    }
    return pngOf(drawn({
        text: values.text,
        font: fontOf(values.font),
        width: checkedWhole(values.width, "width", 1, TEXT_IMAGE_MOST_SIDE),
        height: checkedWhole(values.height, "height", 1, TEXT_IMAGE_MOST_SIDE),
        color: colorBytesOf(values.color, "color"),
        background: colorBytesOf(values.background, "background"),
        backgroundOpacity: checkedNumber(values.backgroundOpacity, "backgroundOpacity", 0, 1),
        align: checkedChoice(values.align, ALIGNS, "align"),
        lineSpacing: checkedNumber(values.lineSpacing, "lineSpacing", 0),
        letterSpacing: checkedNumber(values.letterSpacing, "letterSpacing"),
        padding: checkedNumber(values.padding, "padding", 0, TEXT_IMAGE_MOST_PADDING),
        letterHeight: values.letterHeight === undefined ? undefined : checkedNumber(values.letterHeight, "letterHeight", 0, TEXT_IMAGE_MOST_SIDE),
        strokeWidth: checkedNumber(values.strokeWidth, "strokeWidth", 0, 1),
    }), TEXT_IMAGE_MATCH_CHAIN);
}
