import * as pc from "playcanvas";
import { lookImagesOf } from "@bitbybit-dev/core";
import type { FaceLook, LookImage, TextureCache, TextureColorSpace } from "@bitbybit-dev/core";

function imageTexture(url: string, colorSpace: TextureColorSpace, device: pc.GraphicsDevice): pc.Texture {
    const texture = new pc.Texture(device, {
        name: url,
        addressU: pc.ADDRESS_REPEAT,
        addressV: pc.ADDRESS_REPEAT,
        flipY: false,
        srgb: colorSpace === "srgb",
        mipmaps: true,
    });
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = (): void => {
        texture.resize(image.width, image.height);
        texture.setSource(image);
    };
    image.src = url;
    return texture;
}

/**
 * Puts the images of a look on its material, each from the cache into its slot as glTF's
 * metallic-roughness material reads it, read without a vertical flip since the coordinates run
 * down the image. An occlusion-roughness-metalness image reads its roughness as roughness, with the
 * look's metalness and roughness as factors. PlayCanvas materials say nothing when they are
 * destroyed, so the images come back for the caller to release then.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 * @param device - The device the textures load into
 * @returns The images the material took, to release when it is destroyed
 */
export function wearLookImages(material: pc.StandardMaterial, look: FaceLook, textures: TextureCache<pc.Texture>, device: pc.GraphicsDevice): LookImage[] {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const texture = textures.acquire(entry.image, entry.colorSpace, url => imageTexture(url, entry.colorSpace, device));
        if (entry.slot === "baseColor") {
            material.diffuseMap = texture;
        } else if (entry.slot === "normal") {
            material.normalMap = texture;
            material.bumpiness = entry.strength;
        } else if (entry.slot === "orm") {
            material.aoMap = texture;
            material.aoMapChannel = "r";
            material.aoIntensity = entry.strength;
            material.glossMap = texture;
            material.glossMapChannel = "g";
            material.glossInvert = true;
            material.gloss = look.roughness ?? 1;
            material.metalnessMap = texture;
            material.metalnessMapChannel = "b";
            material.useMetalness = true;
            material.metalness = look.metallic ?? 1;
        } else {
            material.emissiveMap = texture;
        }
    }
    return images;
}

/**
 * Lets go of the images a destroyed material took.
 * @param images - The images `wearLookImages` returned for it
 * @param textures - The cache they came from
 */
export function releaseLookImages(images: readonly LookImage[], textures: TextureCache<pc.Texture>): void {
    images.forEach(entry => textures.release(entry.image, entry.colorSpace));
}
