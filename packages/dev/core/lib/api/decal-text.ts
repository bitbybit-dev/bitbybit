import { InputError } from "@bitbybit-dev/base";
import type { Base as BaseTypes } from "@bitbybit-dev/base";
import { pngLinkOf as basePngLinkOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/png";
import { textImagePngOf } from "@bitbybit-dev/base/lib/api/services/helpers/text/text-image-png";
import { DECAL_TEXT_LEAST_RESOLUTION, TEXT_IMAGE_MOST_SIDE } from "@bitbybit-dev/base/lib/api/services/helpers/text/text-image.constants";
import { checkedWhole } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { kept } from "./bounded-map";
import type * as Models from "./models";
import type { FontReader, ImageDecal, WithDecals, WithPartDecals } from "./decal-text-types";
import { DECAL_FONTS_KEPT, DECAL_FONT_MOST_BYTES, DECAL_FONT_READ_MS, DECAL_FONT_URL_SCHEMES, DECAL_TEXTS_DRAWN_AT_ONCE, DECAL_TEXT_IMAGES_KEPT, DECAL_TEXT_PIXELS_DRAWN_AT_ONCE } from "./decal-text.constants";

const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

function tooLarge(url: string): Error {
    return new Error(`The font at ${url} is larger than ${DECAL_FONT_MOST_BYTES} bytes`);
}

function joined(chunks: readonly Uint8Array[], length: number): Uint8Array {
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.length;
    }
    return bytes;
}

async function cappedBytes(response: Response, url: string): Promise<Uint8Array> {
    if (Number(response.headers.get("content-length")) > DECAL_FONT_MOST_BYTES) {
        throw tooLarge(url);
    }
    if (response.body === null) {
        return new Uint8Array(await response.arrayBuffer());
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
        length += read.value.length;
        if (length > DECAL_FONT_MOST_BYTES) {
            await reader.cancel();
            throw tooLarge(url);
        }
        chunks.push(read.value);
    }
    return joined(chunks, length);
}

async function fetchedBytes(url: string, signal?: AbortSignal): Promise<Uint8Array> {
    const scheme = URL_SCHEME.exec(url)?.[1]?.toLowerCase();
    if (scheme !== undefined && !DECAL_FONT_URL_SCHEMES.includes(scheme)) {
        throw new Error(`A font is read from an https, http, data or blob address or a relative path, not from ${scheme}:`);
    }
    const response = await fetch(url, signal === undefined ? undefined : { signal });
    if (!response.ok) {
        throw new Error(`The font at ${url} answered ${response.status}`);
    }
    return cappedBytes(response, url);
}

/**
 * The width and height in pixels of the image a decal's text is drawn into: `resolution` along the
 * decal's longer side, and the shorter side in proportion, at least 1.
 * Experimental: what it takes and returns may still change.
 * @param size - The decal's width and height
 * @param resolution - The pixels along the longer side
 * @returns The width and height in pixels
 * @beta
 */
export function decalTextPixelsOf(size: BaseTypes.Vector2, resolution: number): BaseTypes.Vector2 {
    const [width, height] = size;
    const shorter = (side: number, other: number): number => Math.max(1, Math.round(resolution * side / other));
    return width >= height ? [resolution, shorter(height, width)] : [shorter(width, height), resolution];
}

/**
 * Draws a decal's text into a PNG image of the decal's proportions, as large as fits inside its
 * padding, in the font whose bytes are given or the built-in line font when there are none. The
 * same text, size and font give the same bytes on every device.
 * Experimental: what it takes and returns may still change.
 * @param text - The decal's text
 * @param size - The decal's width and height
 * @param font - The bytes of the TrueType font the text names, if it names one
 * @returns The bytes of the PNG image
 * @throws InputError when a value is out of its range, a colour is not a hex colour, the decal's
 * size gives no pixels or the font cannot be read
 * @beta
 */
export function decalTextPngOf(text: Models.OCCT.DesignBuiltDecalText, size: BaseTypes.Vector2, font: Uint8Array | undefined): Uint8Array {
    const [width, height] = decalTextPixelsOf(size, checkedWhole(text.resolution, "resolution", DECAL_TEXT_LEAST_RESOLUTION, TEXT_IMAGE_MOST_SIDE));
    return textImagePngOf({
        text: text.text,
        font,
        width,
        height,
        color: text.color,
        background: text.background,
        backgroundOpacity: text.backgroundOpacity,
        align: text.align,
        lineSpacing: text.lineSpacing,
        letterSpacing: text.letterSpacing,
        padding: text.padding,
        letterHeight: undefined,
        strokeWidth: text.strokeWidth,
    });
}

/**
 * The data link of a PNG image's bytes.
 * Experimental: what it takes and returns may still change.
 * @param png - The bytes of the PNG image
 * @returns A `data:image/png;base64,` link
 * @beta
 */
export function pngLinkOf(png: Uint8Array): string {
    return basePngLinkOf(png);
}

/**
 * A decal laying the given image in place of its text.
 * Experimental: what it takes and returns may still change.
 * @param decal - The decal
 * @param image - The image its text was drawn into
 * @returns The decal with the image and without the text
 * @beta
 */
export function imageDecalOf(decal: Models.OCCT.DesignBuiltDecal, image: Models.OCCT.DesignBuiltImage): ImageDecal {
    return {
        id: decal.id,
        image,
        faces: decal.faces,
        frame: decal.frame,
        size: decal.size,
        ...(decal.rotation === undefined ? {} : { rotation: decal.rotation }),
        ...(decal.opacity === undefined ? {} : { opacity: decal.opacity }),
    };
}

/**
 * The urls of the fonts the text decals of the given looks name, each once.
 * Experimental: what it takes and returns may still change.
 * @param items - The parts or shapes whose looks hold the decals
 * @returns The urls
 * @beta
 */
export function decalFontUrlsOf(items: readonly WithDecals[]): string[] {
    return fontUrlsOf(items.flatMap(item => item.appearance?.decals ?? []));
}

function fontUrlsOf(decals: readonly Models.OCCT.DesignBuiltDecal[]): string[] {
    return [...new Set(decals.flatMap(decal => decal.text?.font === undefined ? [] : [decal.text.font.url]))];
}

function hasTextDecals(item: WithDecals): boolean {
    return (item.appearance?.decals ?? []).some(decal => decal.text !== undefined);
}

function drawnAtOnce(items: readonly WithDecals[]): Set<Models.OCCT.DesignBuiltDecal> {
    const chosen = new Set<Models.OCCT.DesignBuiltDecal>();
    let texts = 0;
    let pixels = 0;
    for (const decal of items.flatMap(item => item.appearance?.decals ?? [])) {
        if (decal.text === undefined) {
            continue;
        }
        const [width, height] = decalTextPixelsOf(decal.size, decal.text.resolution);
        if (texts < DECAL_TEXTS_DRAWN_AT_ONCE && pixels + width * height <= DECAL_TEXT_PIXELS_DRAWN_AT_ONCE) {
            texts++;
            pixels += width * height;
            chosen.add(decal);
        }
    }
    return chosen;
}

function nextTask(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * Draws the text of decals into images before a renderer lays them, keeping the fonts it read and
 * the images it drew, so drawing the same text again costs nothing. A font is read once from its
 * url, by `fetch` unless another reader is given, and read again on the next draw when reading it
 * failed, took longer than 30 seconds or gave more than 32 MiB. `fetch` reads only https, http,
 * data and blob addresses and relative paths. A text decal whose font cannot be read, or whose text
 * cannot be drawn, is left out. One call draws at most 64 text decals, the first in the order of
 * its items and their decals, and at most 67,108,864 pixels, as many as 64 square decals of 1,024
 * pixels a side, and leaves out the rest; it reads their fonts at the same time and
 * lets other work run before it draws each image it has not drawn before.
 * Experimental: its members may still change.
 * @beta
 */
export class DecalTextImages {
    private readonly fonts = new Map<string, Promise<Uint8Array | undefined>>();
    private readonly images = new Map<string, Models.OCCT.DesignBuiltImage | undefined>();

    /**
     * @param readFont - Reads the bytes of a font from its url
     */
    constructor(private readonly readFont: FontReader = fetchedBytes) {
    }

    /**
     * The same item with the text of its decals drawn into images; an item without text decals is
     * given back as it is.
     * @param item - A part or a shape with its appearance
     * @returns The item whose decals all lay images
     */
    async withTextImages<T extends WithDecals>(item: T): Promise<T> {
        return (await this.drawnItems([item]))[0] ?? item;
    }

    /**
     * The same items with the text of their decals drawn into images.
     * @param items - Parts or shapes with their appearance
     * @returns The items whose decals all lay images, in the same order
     */
    async allWithTextImages<T extends WithDecals>(items: readonly T[]): Promise<T[]> {
        return this.drawnItems(items);
    }

    /**
     * The same design build with the text of its parts' decals drawn into images; a build without
     * text decals is given back as it is.
     * @param build - A design build, or anything holding parts with their appearance
     * @returns The build whose decals all lay images
     */
    async buildWithTextImages<B extends WithPartDecals>(build: B): Promise<B> {
        if (!build.parts.some(hasTextDecals)) {
            return build;
        }
        return { ...build, parts: await this.drawnItems(build.parts) };
    }

    private async drawnItems<T extends WithDecals>(items: readonly T[]): Promise<T[]> {
        const chosen = drawnAtOnce(items);
        const fonts = new Map(fontUrlsOf([...chosen]).map(url => [url, this.fontOf(url)] as const));
        const drawn: T[] = [];
        for (const item of items) {
            const appearance = item.appearance;
            if (appearance?.decals === undefined || !hasTextDecals(item)) {
                drawn.push(item);
                continue;
            }
            const decals: Models.OCCT.DesignBuiltDecal[] = [];
            for (const decal of appearance.decals) {
                if (decal.text === undefined) {
                    decals.push(decal);
                } else if (chosen.has(decal)) {
                    const image = await this.drawnImageOf(decal.text, decal.size, fonts);
                    if (image !== undefined) {
                        decals.push(imageDecalOf(decal, image));
                    }
                }
            }
            drawn.push({ ...item, appearance: { ...appearance, decals } });
        }
        return drawn;
    }

    private async drawnImageOf(text: Models.OCCT.DesignBuiltDecalText, size: BaseTypes.Vector2, fonts: ReadonlyMap<string, Promise<Uint8Array | undefined>>): Promise<Models.OCCT.DesignBuiltImage | undefined> {
        const fontUrl = text.font?.url;
        const font = fontUrl === undefined ? undefined : await fonts.get(fontUrl);
        if (fontUrl !== undefined && font === undefined) {
            return undefined;
        }
        const key = JSON.stringify([text, size]);
        if (!this.images.has(key)) {
            await nextTask();
        }
        return this.imageOf(key, text, size, font);
    }

    private fontOf(url: string): Promise<Uint8Array | undefined> {
        const known = this.fonts.get(url);
        if (known !== undefined) {
            return known;
        }
        const reading: Promise<Uint8Array | undefined> = this.boundedRead(url).catch((): undefined => {
            if (this.fonts.get(url) === reading) {
                this.fonts.delete(url);
            }
            return undefined;
        });
        return kept(this.fonts, url, reading, DECAL_FONTS_KEPT);
    }

    private async boundedRead(url: string): Promise<Uint8Array> {
        const reading = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timedOut = new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
                reading.abort();
                reject(new Error(`The font at ${url} took longer than ${DECAL_FONT_READ_MS} ms`));
            }, DECAL_FONT_READ_MS);
        });
        try {
            const bytes = await Promise.race([this.readFont(url, reading.signal), timedOut]);
            if (bytes.length > DECAL_FONT_MOST_BYTES) {
                throw tooLarge(url);
            }
            return bytes;
        } finally {
            clearTimeout(timer);
        }
    }

    private imageOf(key: string, text: Models.OCCT.DesignBuiltDecalText, size: BaseTypes.Vector2, font: Uint8Array | undefined): Models.OCCT.DesignBuiltImage | undefined {
        if (this.images.has(key)) {
            return this.images.get(key);
        }
        try {
            return kept(this.images, key, { url: pngLinkOf(decalTextPngOf(text, size, font)) }, DECAL_TEXT_IMAGES_KEPT);
        } catch (error) {
            if (error instanceof InputError) {
                return kept(this.images, key, undefined, DECAL_TEXT_IMAGES_KEPT);
            }
            throw error;
        }
    }
}
