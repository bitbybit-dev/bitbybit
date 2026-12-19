import * as THREEJS from "three";
import { lookImagesOf } from "@bitbybit-dev/core";
import type { FaceLook, TextureCache, TextureColorSpace } from "@bitbybit-dev/core";

function imageTexture(url: string, colorSpace: TextureColorSpace): THREEJS.Texture {
    const texture = new THREEJS.TextureLoader().load(url);
    texture.flipY = false;
    texture.colorSpace = colorSpace === "srgb" ? THREEJS.SRGBColorSpace : THREEJS.NoColorSpace;
    texture.wrapS = THREEJS.RepeatWrapping;
    texture.wrapT = THREEJS.RepeatWrapping;
    return texture;
}

/**
 * Puts the images of a look on its material, each from the cache into its slot as glTF's
 * metallic-roughness material reads it, read without a vertical flip since the coordinates run
 * down the image, and lets them go when the material is disposed. The mesh carries no tangents, so
 * a normal map's green is turned round, as three.js's glTF loader does then.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 */
export function wearLookImages(material: THREEJS.MeshPhysicalMaterial, look: FaceLook, textures: TextureCache<THREEJS.Texture>): void {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const texture = textures.acquire(entry.image, entry.colorSpace, url => imageTexture(url, entry.colorSpace));
        if (entry.slot === "baseColor") {
            material.map = texture;
        } else if (entry.slot === "normal") {
            material.normalMap = texture;
            material.normalScale.set(entry.strength, -entry.strength);
        } else if (entry.slot === "orm") {
            material.aoMap = texture;
            material.aoMapIntensity = entry.strength;
            material.roughnessMap = texture;
            material.metalnessMap = texture;
        } else {
            material.emissiveMap = texture;
        }
    }
    if (images.length > 0) {
        material.addEventListener("dispose", () => images.forEach(entry => textures.release(entry.image, entry.colorSpace)));
    }
}
