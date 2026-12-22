import * as pc from "playcanvas";
import { ktx2TwinOf, lookImagesOf, standInImageLinkOf } from "@bitbybit-dev/core";
import type { FaceLook, ImageDecal, ImageUse, LoadedTwin, LookImage, TextureCache, TextureColorSpace, TextureTwins } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import type { SharedTwin } from "./look-textures-types";

const SHARED_TWINS = new WeakMap<pc.AssetRegistry, Map<string, SharedTwin>>();
const DECAL_VARIANT = "decal";
const LOOK_SLOTS = ["diffuseMap", "normalMap", "aoMap", "glossMap", "metalnessMap", "emissiveMap"] as const;

function destroyed(texture: pc.Texture): boolean {
    return (texture.device as pc.GraphicsDevice | null) === null;
}

function emptyTexture(url: string, colorSpace: TextureColorSpace, device: pc.GraphicsDevice): pc.Texture {
    return new pc.Texture(device, {
        name: url,
        addressU: pc.ADDRESS_REPEAT,
        addressV: pc.ADDRESS_REPEAT,
        flipY: false,
        srgb: colorSpace === "srgb",
        mipmaps: true,
    });
}

function loadImageInto(texture: pc.Texture, url: string, use: ImageUse): void {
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
}

function imageTexture(url: string, colorSpace: TextureColorSpace, device: pc.GraphicsDevice, use: ImageUse): pc.Texture {
    const texture = emptyTexture(url, colorSpace, device);
    loadImageInto(texture, url, use);
    return texture;
}

function requestedTwin(assets: pc.AssetRegistry, url: string, colorSpace: TextureColorSpace): SharedTwin {
    const asset = new pc.Asset(url, "texture", { url }, { srgb: colorSpace === "srgb" });
    const loaded = new Promise<pc.Texture>((resolve, reject) => {
        asset.once("load", () => resolve(asset.resource as pc.Texture));
        asset.once("error", (error: unknown) => {
            letTwinGo(assets, url, asset);
            reject(new Error(`the KTX2 image at ${url} did not load`, { cause: error }));
        });
    });
    return { asset, loaded, users: 0 };
}

function letTwinGo(assets: pc.AssetRegistry, url: string, asset: pc.Asset): void {
    SHARED_TWINS.get(assets)?.delete(url);
    assets.remove(asset);
    asset.unload();
}

async function loadedTwin(assets: pc.AssetRegistry, url: string, colorSpace: TextureColorSpace): Promise<LoadedTwin<pc.Texture>> {
    const twins = SHARED_TWINS.get(assets) ?? new Map<string, SharedTwin>();
    SHARED_TWINS.set(assets, twins);
    const known = twins.get(url);
    const twin = known ?? requestedTwin(assets, url, colorSpace);
    twin.users += 1;
    if (known === undefined) {
        twins.set(url, twin);
        assets.add(twin.asset);
        assets.load(twin.asset);
    }
    const texture = await twin.loaded;
    return {
        texture,
        dispose: (): void => {
            twin.users -= 1;
            if (twin.users === 0) {
                letTwinGo(assets, url, twin.asset);
            }
        },
    };
}

function lookTexture(entry: LookImage, device: pc.GraphicsDevice, twins: TextureTwins<pc.Texture, pc.StandardMaterial>, assets: pc.AssetRegistry | undefined): pc.Texture {
    const twin = ktx2TwinOf(entry.image);
    if (assets === undefined || twin === undefined) {
        return imageTexture(entry.image.url, entry.colorSpace, device, entry.slot);
    }
    const texture = emptyTexture(entry.image.url, entry.colorSpace, device);
    twins.load(texture, loadedTwin(assets, twin.url, entry.colorSpace), () => loadImageInto(texture, entry.image.url, entry.slot));
    return texture;
}

/**
 * Puts a texture in every image slot of a look's material that holds another, so the material
 * shows a twin that has loaded in place of the texture it wore.
 * @param material - The look's material
 * @param from - The texture it wore
 * @param to - The texture to wear instead
 */
export function repointLookSlots(material: pc.StandardMaterial, from: pc.Texture, to: pc.Texture): void {
    for (const slot of LOOK_SLOTS) {
        if (material[slot] === from) {
            material[slot] = to;
        }
    }
    material.update();
}

/**
 * Puts the images of a look on its material, each from the cache into its slot as glTF's
 * metallic-roughness material reads it, read without a vertical flip since the coordinates run
 * down the image. An occlusion-roughness-metalness image reads its roughness as roughness, with the
 * look's metalness and roughness as factors. PlayCanvas materials say nothing when they are
 * destroyed, so the images come back for the caller to release then.
 * Each slot reads its image through a texture of its own, and an image that fails to load is
 * replaced by one that leaves the surface as it would look without it. With an asset registry to
 * load KTX2 through, an image of the texture library loads from its KTX2 twin, and from the image
 * if the twin fails.
 * @param material - The look's material
 * @param look - The look
 * @param textures - The cache the textures are shared through
 * @param device - The device the textures load into
 * @param twins - The KTX2 twins of the cached textures
 * @param assets - The registry KTX2 twins load through, when the application reads KTX2
 * @returns The images the material took, to release when it is destroyed
 */
export function wearLookImages(material: pc.StandardMaterial, look: FaceLook, textures: TextureCache<pc.Texture>, device: pc.GraphicsDevice, twins: TextureTwins<pc.Texture, pc.StandardMaterial>, assets: pc.AssetRegistry | undefined): LookImage[] {
    const images = lookImagesOf(look.maps);
    for (const entry of images) {
        const cached = textures.acquire(entry.image, entry.colorSpace, () => lookTexture(entry, device, twins, assets), entry.slot);
        twins.wear(cached, material);
        const texture = twins.shown(cached);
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
