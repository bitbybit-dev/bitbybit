import { Base as BaseTypes } from "@bitbybit-dev/base";
import type * as Models from "./models";
import type { FaceLook } from "./draw-appearance";
import type { ImageDecal } from "./decal-text-types";
import { kept } from "./bounded-map";
import { LONG_URLS_NUMBERED, LOOK_IMAGE_SLOTS, NO_OFFSET, SHORT_URL_LENGTH } from "./draw-look-maps.constants";
import type { MappedLook, TextureColorSpace } from "./draw-look-maps-types";

const numberOfLongUrl = new Map<string, number>();
let longUrls = 0;

function shortUrlOf(url: string): string {
    return url.length <= SHORT_URL_LENGTH ? url : `#${numberOfLongUrl.get(url) ?? kept(numberOfLongUrl, url, ++longUrls, LONG_URLS_NUMBERED)}`;
}

function imageKeyOf(image: Models.OCCT.DesignBuiltWeightedImage | undefined): (string | number | null)[] | null {
    return image === undefined ? null : [image.url, image.sha256?.toLowerCase() ?? null, image.strength ?? null];
}

/**
 * A text that every look drawing the same images, placed and laid the same way, shares: each
 * image by its `url` and `sha256`, with its strength, the placement and the mapping. A `url` longer
 * than 2,048 characters, such as a data link, is told by a number instead, so the text holds only
 * while the page runs. Empty for a look that draws no images.
 * Experimental: what it takes and returns may still change.
 * @param look - The images of a look and how they are laid
 * @returns The text, or an empty one
 * @beta
 */
export function lookMapsKeyOf(look: MappedLook): string {
    const { maps, mapping } = look;
    if (maps === undefined) {
        return "";
    }
    const frame = mapping?.frame;
    return JSON.stringify([
        maps.size, maps.rotation ?? 0, maps.offset ?? NO_OFFSET,
        ...LOOK_IMAGE_SLOTS.map(key => maps[key]).map(image => imageKeyOf(image && { ...image, url: shortUrlOf(image.url) })),
        mapping?.mode ?? BaseTypes.uvMappingEnum.auto,
        frame === undefined ? null : [frame.origin, frame.normal, frame.direction],
        ...(mapping?.seams === undefined ? [] : [mapping.seams]),
    ]);
}

/**
 * The text a texture cache knows an image by: its `url` and `sha256`, with the color space it is
 * read in and, when given, a variant for an engine that keeps a setting on the texture itself, such
 * as a normal map's strength.
 * Experimental: what it takes and returns may still change.
 * @param image - The image
 * @param colorSpace - How its numbers are read
 * @param variant - What else tells two textures of the image apart, empty for nothing
 * @returns The key
 * @beta
 */
export function textureKeyOf(image: Models.OCCT.DesignBuiltImage, colorSpace: TextureColorSpace, variant = ""): string {
    return JSON.stringify([image.url, image.sha256?.toLowerCase() ?? null, colorSpace, variant]);
}

/**
 * The text a renderer caches the material of a look by: what the material is made of, so looks that
 * differ only in where their images lie or how strongly the faces show through share one. How an
 * image is placed is in the texture coordinates, and the opacity is a part of a cache key of its own.
 * Experimental: what it takes and returns may still change.
 * @param look - The look
 * @returns The key
 * @beta
 */
export function lookMaterialKeyOf(look: FaceLook): string {
    const { color, metallic, roughness, emissive, emissiveStrength, maps } = look;
    const images = maps === undefined ? "" : JSON.stringify(LOOK_IMAGE_SLOTS.map(slot => imageKeyOf(maps[slot])));
    return `look:${color}:${metallic ?? "-"}:${roughness ?? "-"}:${emissive ?? "-"}:${emissiveStrength ?? "-"}:${images}`;
}

/**
 * The text a renderer caches the material of a decal by: the image it draws.
 * Experimental: what it takes and returns may still change.
 * @param decal - The decal
 * @returns The key
 * @beta
 */
export function decalMaterialKeyOf(decal: ImageDecal): string {
    return `decal:${textureKeyOf(decal.image, "srgb")}`;
}
