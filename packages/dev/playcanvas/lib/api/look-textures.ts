import * as pc from "playcanvas";
import { lookImagesOf, standInImageLinkOf } from "@bitbybit-dev/core";
import type { FaceLook, ImageDecal, ImageUse, LookImage, TextureCache, TextureColorSpace } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";

const DECAL_VARIANT = "decal";

function destroyed(texture: pc.Texture): boolean {
    return (texture.device as pc.GraphicsDevice | null) === null;
}

function imageTexture(url: string, colorSpace: TextureColorSpace, device: pc.GraphicsDevice, use: ImageUse): pc.Texture {
    const texture = new pc.Texture(device, {
        name: url,
        addressU: pc.ADDRESS_REPEAT,
        addressV: pc.ADDRESS_REPEAT,
        flipY: false,
        srgb: colorSpace === "srgb",
        mipmaps: true,
    });
    const standIn = standInImageLinkOf(use);
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = (): void => {
        if (destroyed(texture)) {
            return;
        }
        texture.resize(image.width, image.height);
        texture.setSource(image);
    };
    image.onerror = (): void => {
        if (image.src !== standIn) {
            image.src = standIn;
        }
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
 * Each slot reads its image through a texture of its own, and an image that fails to load is
 * replaced by one that leaves the surface as it would look without it.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 * @param device - The device the textures load into
 * @returns The images the material took, to release when it is destroyed
 */
export function wearLookImages(material: pc.StandardMaterial, look: FaceLook, textures: TextureCache<pc.Texture>, device: pc.GraphicsDevice): LookImage[] {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const texture = textures.acquire(entry.image, entry.colorSpace, url => imageTexture(url, entry.colorSpace, device, entry.slot), entry.slot);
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
    images.forEach(entry => textures.release(entry.image, entry.colorSpace, entry.slot));
}

/**
 * Puts a decal's image on its material as the diffuse color, its alpha read as the opacity, read
 * without a vertical flip and clamped at its edges, from the cache under a texture of its own, so a
 * look drawing the same image keeps its repeating one. PlayCanvas materials say nothing when they
 * are destroyed, so the caller lets the image go with `releaseDecalImage` then.
 * @param material - The decal's material
 * @param decal - The decal
 * @param textures - The cache the textures are shared through
 * @param device - The device the texture loads into
 */
export function wearDecalImage(material: pc.StandardMaterial, decal: ImageDecal, textures: TextureCache<pc.Texture>, device: pc.GraphicsDevice): void {
    const texture = textures.acquire(decal.image, "srgb", url => {
        const made = imageTexture(url, "srgb", device, "decal");
        made.addressU = pc.ADDRESS_CLAMP_TO_EDGE;
        made.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
        return made;
    }, DECAL_VARIANT);
    material.diffuseMap = texture;
    material.opacityMap = texture;
    material.opacityMapChannel = "a";
}

/**
 * Lets go of the image a destroyed decal material took.
 * @param image - The decal's image
 * @param textures - The cache it came from
 */
export function releaseDecalImage(image: Models.OCCT.DesignBuiltImage, textures: TextureCache<pc.Texture>): void {
    textures.release(image, "srgb", DECAL_VARIANT);
}
