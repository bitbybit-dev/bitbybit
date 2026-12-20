import * as THREEJS from "three";
import { lookImagesOf, standInImageLinkOf } from "@bitbybit-dev/core";
import type { FaceLook, ImageDecal, ImageUse, TextureCache, TextureColorSpace } from "@bitbybit-dev/core";

const DECAL_VARIANT = "decal";

function imageTexture(url: string, colorSpace: TextureColorSpace, use: ImageUse): THREEJS.Texture {
    const texture = new THREEJS.TextureLoader().load(url, undefined, undefined, () => {
        new THREEJS.ImageLoader().load(standInImageLinkOf(use), image => {
            texture.image = image;
            texture.needsUpdate = true;
        });
    });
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
 * Each slot reads its image through a texture of its own, and an image that fails to load is
 * replaced by one that leaves the surface as it would look without it.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 */
export function wearLookImages(material: THREEJS.MeshPhysicalMaterial, look: FaceLook, textures: TextureCache<THREEJS.Texture>): void {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const texture = textures.acquire(entry.image, entry.colorSpace, url => imageTexture(url, entry.colorSpace, entry.slot), entry.slot);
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
        const release = (): void => {
            material.removeEventListener("dispose", release);
            images.forEach(entry => textures.release(entry.image, entry.colorSpace, entry.slot));
        };
        material.addEventListener("dispose", release);
    }
}

/**
 * Puts a decal's image on its material as the base color, read with its alpha and clamped at its
 * edges, from the cache under a texture of its own, so a look drawing the same image keeps its
 * repeating one, and lets it go when the material is disposed.
 * @param material - The decal's material
 * @param decal - The decal
 * @param textures - The cache the textures are shared through
 */
export function wearDecalImage(material: THREEJS.MeshPhysicalMaterial, decal: ImageDecal, textures: TextureCache<THREEJS.Texture>): void {
    material.map = textures.acquire(decal.image, "srgb", url => {
        const texture = imageTexture(url, "srgb", "decal");
        texture.wrapS = THREEJS.ClampToEdgeWrapping;
        texture.wrapT = THREEJS.ClampToEdgeWrapping;
        return texture;
    }, DECAL_VARIANT);
    const release = (): void => {
        material.removeEventListener("dispose", release);
        textures.release(decal.image, "srgb", DECAL_VARIANT);
    };
    material.addEventListener("dispose", release);
}
