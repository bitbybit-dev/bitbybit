import * as THREEJS from "three";
import { ktx2TwinOf, lookImagesOf, standInImageLinkOf } from "@bitbybit-dev/core";
import type { FaceLook, ImageDecal, ImageUse, LoadedTwin, LookImage, TextureCache, TextureColorSpace, TextureTwins } from "@bitbybit-dev/core";
import type { KTX2TextureLoader } from "./context-types";

const DECAL_VARIANT = "decal";
const LOOK_SLOTS = ["map", "normalMap", "aoMap", "roughnessMap", "metalnessMap", "emissiveMap"] as const;

function dressed<T extends THREEJS.Texture>(texture: T, colorSpace: TextureColorSpace): T {
    texture.flipY = false;
    texture.colorSpace = colorSpace === "srgb" ? THREEJS.SRGBColorSpace : THREEJS.NoColorSpace;
    texture.wrapS = THREEJS.RepeatWrapping;
    texture.wrapT = THREEJS.RepeatWrapping;
    return texture;
}

function loadImageInto(texture: THREEJS.Texture, url: string, use: ImageUse): void {
    const show = (image: HTMLImageElement): void => {
        texture.image = image;
        texture.needsUpdate = true;
    };
    new THREEJS.ImageLoader().load(url, show, undefined, () => {
        new THREEJS.ImageLoader().load(standInImageLinkOf(use), show);
    });
}

function imageTexture(url: string, colorSpace: TextureColorSpace, use: ImageUse): THREEJS.Texture {
    const texture = dressed(new THREEJS.Texture(), colorSpace);
    loadImageInto(texture, url, use);
    return texture;
}

async function loadedTwin(loader: KTX2TextureLoader, url: string, colorSpace: TextureColorSpace): Promise<LoadedTwin<THREEJS.Texture>> {
    const texture = dressed(await loader.loadAsync(url), colorSpace);
    return { texture, dispose: () => texture.dispose() };
}

function lookTexture(entry: LookImage, twins: TextureTwins<THREEJS.Texture, THREEJS.MeshPhysicalMaterial>, loader: KTX2TextureLoader | undefined): THREEJS.Texture {
    const twin = ktx2TwinOf(entry.image);
    if (loader === undefined || twin === undefined) {
        return imageTexture(entry.image.url, entry.colorSpace, entry.slot);
    }
    const texture = dressed(new THREEJS.Texture(), entry.colorSpace);
    twins.load(texture, loadedTwin(loader, twin.url, entry.colorSpace), () => loadImageInto(texture, entry.image.url, entry.slot));
    return texture;
}

/**
 * Puts a texture in every image slot of a look's material that holds another, so the material
 * shows a twin that has loaded in place of the texture it wore.
 * @param material - The look's material
 * @param from - The texture it wore
 * @param to - The texture to wear instead
 */
export function repointLookSlots(material: THREEJS.MeshPhysicalMaterial, from: THREEJS.Texture, to: THREEJS.Texture): void {
    for (const slot of LOOK_SLOTS) {
        if (material[slot] === from) {
            material[slot] = to;
        }
    }
    material.needsUpdate = true;
}

/**
 * Puts the images of a look on its material, each from the cache into its slot as glTF's
 * metallic-roughness material reads it, read without a vertical flip since the coordinates run
 * down the image, and lets them go when the material is disposed. The mesh carries no tangents, so
 * a normal map's green is turned round, as three.js's glTF loader does then.
 * Each slot reads its image through a texture of its own, and an image that fails to load is
 * replaced by one that leaves the surface as it would look without it. With a KTX2 loader, an
 * image of the texture library loads from its KTX2 twin, and from the image if the twin fails.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 * @param twins - The KTX2 twins of the cached textures
 * @param loader - What loads KTX2 images, if the application gave one
 */
export function wearLookImages(material: THREEJS.MeshPhysicalMaterial, look: FaceLook, textures: TextureCache<THREEJS.Texture>, twins: TextureTwins<THREEJS.Texture, THREEJS.MeshPhysicalMaterial>, loader: KTX2TextureLoader | undefined): void {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const cached = textures.acquire(entry.image, entry.colorSpace, () => lookTexture(entry, twins, loader), entry.slot);
        twins.wear(cached, material);
        const texture = twins.shown(cached);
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
            twins.takeOff(material);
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
