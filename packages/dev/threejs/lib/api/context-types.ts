import type { ThreeJSSceneControlsOptions } from "./inputs/threejs-scene-controls-inputs";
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

/**
 * What the visitor looks through: the camera, the element its picture fills, and what turns the camera.
 * @beta Fields may be added.
 */
export type SceneView = Pick<ThreeJSSceneControlsOptions, "camera" | "canvas" | "orbit">;
