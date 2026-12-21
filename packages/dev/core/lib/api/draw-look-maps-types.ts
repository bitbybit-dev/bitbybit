import type * as Models from "./models";

/**
 * The images a look draws and how they are laid on its faces, as a face look carries them.
 * Experimental: its shape may still change.
 * @beta
 */
export interface MappedLook {
    maps?: Models.OCCT.DesignBuiltMaps | undefined;
    mapping?: Models.OCCT.DesignBuiltMapping | undefined;
}

/**
 * One face of a mesh as the texture coordinates are laid on it: its points, normals, triangles and own surface parameters.
 * Experimental: its shape may still change.
 * @beta
 */
export interface MappedFace {
    vertexCoord: ArrayLike<number>;
    normalCoord: ArrayLike<number>;
    triIndexes: ArrayLike<number>;
    uvs?: ArrayLike<number> | undefined;
}

/**
 * A look and its faces, in the order they are merged.
 * Experimental: its shape may still change.
 * @beta
 */
export interface MappedFaces {
    look: MappedLook;
    faces: readonly MappedFace[];
}

/**
 * How a texture's numbers are read: `srgb` for colors (base color, emissive), `linear` for data (normal, occlusion, roughness and metalness).
 * Experimental: its shape may still change.
 * @beta
 */
export type TextureColorSpace = "srgb" | "linear";

/**
 * The material slot an image of a look goes in, as glTF's metallic-roughness material names them.
 * Experimental: its shape may still change.
 * @beta
 */
export type LookImageSlot = "baseColor" | "normal" | "orm" | "emissive";

/**
 * What an image is drawn as: one of a look's slots, or a decal.
 * Experimental: its shape may still change.
 * @beta
 */
export type ImageUse = LookImageSlot | "decal";

/**
 * An image of a look with the slot it goes in, the color space it is read in and how strongly it acts.
 * Experimental: its shape may still change.
 * @beta
 */
export interface LookImage {
    slot: LookImageSlot;
    image: Models.OCCT.DesignBuiltImage;
    colorSpace: TextureColorSpace;
    strength: number;
}

/**
 * A texture a cache holds, with how many materials use it.
 * Experimental: its shape may still change.
 * @beta
 */
export interface CachedTexture<T> {
    texture: T;
    users: number;
}

/**
 * A texture loaded from an image's KTX2 twin, with what lets it go.
 * Experimental: its shape may still change.
 * @beta
 */
export interface LoadedTwin<T> {
    /** The texture the twin loaded into. */
    texture: T;
    /** Lets the texture go, with whatever the renderer loaded it through. */
    dispose: () => void;
}
