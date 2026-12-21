import * as BABYLON from "@babylonjs/core";
import { imageSourcesOf, lookImagesOf } from "@bitbybit-dev/core";
import type { FaceLook, ImageDecal, LookImage, TextureCache, TextureColorSpace } from "@bitbybit-dev/core";

const DECAL_VARIANT = "decal";

function variantOf(entry: LookImage): string {
    return entry.slot === "normal" ? `level:${entry.strength}` : entry.slot;
}

function imageTexture(sources: readonly string[], colorSpace: TextureColorSpace, scene: BABYLON.Scene): BABYLON.Texture {
    const texture = new BABYLON.Texture(sources[0] ?? null, scene, { noMipmap: false, invertY: false });
    texture.gammaSpace = colorSpace === "srgb";
    fallBackOnError(texture, sources, 1);
    return texture;
}

function fallBackOnError(texture: BABYLON.Texture, sources: readonly string[], next: number): void {
    const loading = texture.getInternalTexture();
    const following = sources[next];
    if (loading === null || following === undefined) {
        return;
    }
    loading.onErrorObservable.addOnce(() => queueMicrotask(() => {
        if (texture.getInternalTexture() === loading) {
            texture.updateURL(following);
            fallBackOnError(texture, sources, next + 1);
        }
    }));
}

/**
 * Puts the images of a look on its material, each from the cache into its slot as glTF's
 * metallic-roughness material reads it, read without a vertical flip since the coordinates run
 * down the image, and lets them go when the material is disposed. A normal map's strength is kept
 * on its texture, so each strength has a texture of its own, and its directions are read as Babylon's
 * glTF loader reads them in a scene of the same handedness.
 * Each slot reads its image through a texture of its own. An image of the texture library loads from
 * its KTX2 twin, which stays compressed on the GPU, and from the image itself when the twin fails; an
 * image that fails to load is replaced by one that leaves the surface as it would look without it.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 * @param scene - The scene the textures load into
 */
export function wearLookImages(material: BABYLON.PBRMetallicRoughnessMaterial, look: FaceLook, textures: TextureCache<BABYLON.Texture>, scene: BABYLON.Scene): void {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const texture = textures.acquire(entry.image, entry.colorSpace, () => imageTexture(imageSourcesOf(entry.image, entry.slot, true), entry.colorSpace, scene), variantOf(entry));
        if (entry.slot === "baseColor") {
            material.baseTexture = texture;
        } else if (entry.slot === "normal") {
            texture.level = entry.strength;
            material.normalTexture = texture;
            material.invertNormalMapX = !scene.useRightHandedSystem;
            material.invertNormalMapY = scene.useRightHandedSystem;
        } else if (entry.slot === "orm") {
            material.metallicRoughnessTexture = texture;
            material.occlusionTexture = texture;
            material.occlusionStrength = entry.strength;
        } else {
            material.emissiveTexture = texture;
        }
    }
    if (images.length > 0) {
        material.onDisposeObservable.addOnce(() => images.forEach(entry => textures.release(entry.image, entry.colorSpace, variantOf(entry))));
    }
}

/**
 * Puts a decal's image on its material as the base color, read with its alpha and clamped at its
 * edges, from the cache under a texture of its own, so a look drawing the same image keeps its
 * opaque one, and lets it go when the material is disposed.
 * @param material - The decal's material
 * @param decal - The decal
 * @param textures - The cache the textures are shared through
 * @param scene - The scene the texture loads into
 */
export function wearDecalImage(material: BABYLON.PBRMetallicRoughnessMaterial, decal: ImageDecal, textures: TextureCache<BABYLON.Texture>, scene: BABYLON.Scene): void {
    material.baseTexture = textures.acquire(decal.image, "srgb", () => {
        const texture = imageTexture(imageSourcesOf(decal.image, "decal", false), "srgb", scene);
        texture.hasAlpha = true;
        texture.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
        texture.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
        return texture;
    }, DECAL_VARIANT);
    material.onDisposeObservable.addOnce(() => textures.release(decal.image, "srgb", DECAL_VARIANT));
}
