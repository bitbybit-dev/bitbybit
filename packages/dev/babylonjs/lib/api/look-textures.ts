import * as BABYLON from "@babylonjs/core";
import { lookImagesOf } from "@bitbybit-dev/core";
import type { FaceLook, LookImage, TextureCache, TextureColorSpace } from "@bitbybit-dev/core";

function variantOf(entry: LookImage): string {
    return entry.slot === "normal" ? `level:${entry.strength}` : "";
}

function imageTexture(url: string, colorSpace: TextureColorSpace, scene: BABYLON.Scene): BABYLON.Texture {
    const texture = new BABYLON.Texture(url, scene, false, false);
    texture.gammaSpace = colorSpace === "srgb";
    return texture;
}

/**
 * Puts the images of a look on its material, each from the cache into its slot as glTF's
 * metallic-roughness material reads it, read without a vertical flip since the coordinates run
 * down the image, and lets them go when the material is disposed. A normal map's strength is kept
 * on its texture, so each strength has a texture of its own, and its directions are read as Babylon's
 * glTF loader reads them in a scene of the same handedness.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 * @param scene - The scene the textures load into
 */
export function wearLookImages(material: BABYLON.PBRMetallicRoughnessMaterial, look: FaceLook, textures: TextureCache<BABYLON.Texture>, scene: BABYLON.Scene): void {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const texture = textures.acquire(entry.image, entry.colorSpace, url => imageTexture(url, entry.colorSpace, scene), variantOf(entry));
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
