import type * as THREEJS from "three";

/**
 * Loads a KTX2 image into a texture, as three.js's `KTX2Loader` does.
 */
export interface KTX2TextureLoader {
    /**
     * Loads the KTX2 image at an address into a texture.
     * @param url - Where the image is
     * @returns The texture, once the image has loaded
     */
    loadAsync(url: string): Promise<THREEJS.Texture>;
}
