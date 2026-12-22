import { pngLinkOf, pngOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/png";
import { LOOK_MATERIAL_PRESETS } from "./bitbybit/look-presets.constants";
import { LOOK_PRESET_FILES, LOOK_PRESET_TWIN_FILES } from "./bitbybit/look.constants";
import type { LookPresetTwin } from "./bitbybit/look-presets-types";
import type * as Models from "./models";
import { LOOK_IMAGE_SLOTS } from "./draw-look-maps.constants";
import type { ImageUse, LookImage } from "./draw-look-maps-types";

const COLOR_SLOTS: ReadonlySet<string> = new Set(["baseColor", "emissive"]);
const FULL = 255;
const HALF = 128;
const STAND_IN_PIXELS: Readonly<Record<ImageUse, readonly number[]>> = {
    baseColor: [FULL, FULL, FULL, FULL],
    normal: [HALF, HALF, FULL, FULL],
    orm: [FULL, FULL, 0, FULL],
    emissive: [0, 0, 0, FULL],
    decal: [0, 0, 0, 0],
};
const standInLinks = new Map<ImageUse, string>();
const TWIN_SLOTS = ["baseColor", "normal", "orm"] as const;
const LIBRARY_TWINS: ReadonlyMap<string, LookPresetTwin> = new Map(Object.values(LOOK_MATERIAL_PRESETS).flatMap(row => TWIN_SLOTS.map(slot => [
    row.sha256[slot], { file: LOOK_PRESET_FILES[slot], twin: LOOK_PRESET_TWIN_FILES[slot], sha256: row.ktx2[slot] },
] as const)));

/**
 * The images a look draws, each with the slot it goes in, its color space (sRGB for the base color
 * and emissive images, linear for the normal and occlusion-roughness-metalness ones) and its
 * strength, 1 when it gives none, in the order base color, normal, orm, emissive.
 * Experimental: what it takes and returns may still change.
 * @param maps - The images of the look, or undefined for a look that draws none
 * @returns The images, empty when there are none
 * @beta
 */
export function lookImagesOf(maps: Models.OCCT.DesignBuiltMaps | undefined): LookImage[] {
    if (maps === undefined) {
        return [];
    }
    return LOOK_IMAGE_SLOTS.flatMap((slot): LookImage[] => {
        const image: Models.OCCT.DesignBuiltWeightedImage | undefined = maps[slot];
        return image === undefined ? [] : [{ slot, image, colorSpace: COLOR_SLOTS.has(slot) ? "srgb" : "linear", strength: image.strength ?? 1 }];
    });
}

/**
 * The KTX2 twin of an image of the texture library: the same image compressed for the GPU, as glTF's
 * `KHR_texture_basisu` reads it, in the file beside it. An image is the library's when its `sha256`
 * is that of one of a preset's images and its `url` ends in that image's file name, wherever it is
 * served; the twin's url is the same with the twin's file name, and the twin has its own `sha256`.
 * Every other image has none.
 * Experimental: what it takes and returns may still change.
 * @param image - The image
 * @returns The twin, or undefined for an image the library keeps no twin of
 * @beta
 */
export function ktx2TwinOf(image: Models.OCCT.DesignBuiltImage): Models.OCCT.DesignBuiltImage | undefined {
    const known = image.sha256 === undefined ? undefined : LIBRARY_TWINS.get(image.sha256.toLowerCase());
    if (known === undefined || !image.url.endsWith(`/${known.file}`)) {
        return undefined;
    }
    return { url: `${image.url.slice(0, -known.file.length)}${known.twin}`, sha256: known.sha256 };
}

/**
 * The data link of a one-pixel image a renderer draws in place of an image that failed to load,
 * chosen so the surface looks as it would without that image: white for a base color, a flat normal,
 * full occlusion with the look's roughness and no metalness, no glow, and nothing at all for a decal.
 * Experimental: what it takes and returns may still change.
 * @param use - What the image that failed was drawn as
 * @returns A `data:image/png;base64,` link
 * @beta
 */
export function standInImageLinkOf(use: ImageUse): string {
    const known = standInLinks.get(use);
    if (known !== undefined) {
        return known;
    }
    const link = pngLinkOf(pngOf({ width: 1, height: 1, pixels: Uint8Array.from(STAND_IN_PIXELS[use]) }));
    standInLinks.set(use, link);
    return link;
}

/**
 * The links a renderer loads an image of a look from, each tried when the one before it fails: the
 * image's KTX2 twin (`ktx2TwinOf`) when the renderer reads KTX2 and the texture library keeps one,
 * then the image itself, then the stand-in that leaves the surface as it would look without the
 * image (`standInImageLinkOf`).
 * Experimental: what it takes and returns may still change.
 * @param image - The image
 * @param use - What the image is drawn as
 * @param readsKtx2 - Whether the renderer reads KTX2 images
 * @returns The links, the stand-in last
 * @beta
 */
export function imageSourcesOf(image: Models.OCCT.DesignBuiltImage, use: ImageUse, readsKtx2: boolean): string[] {
    const twin = readsKtx2 ? ktx2TwinOf(image) : undefined;
    return [...(twin === undefined ? [] : [twin.url]), image.url, standInImageLinkOf(use)];
}
