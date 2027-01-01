import { ContextBase } from "@bitbybit-dev/core";
import type * as THREEJS from "three";
import type { KTX2TextureLoader, SceneView } from "./context-types";

export class Context extends ContextBase {
    scene!: THREEJS.Scene;
    /**
     * Loads KTX2 images, such as three.js's `KTX2Loader` once its transcoder path is set and it has
     * detected what the renderer supports. With one here, images of the texture library load from
     * their KTX2 twins, which stay compressed on the GPU, and an image whose twin fails to load reads
     * its JPEG instead; with none, they load from their JPEG images.
     * @example
     * ```ts
     * import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
     * bitbybit.context.ktx2Loader = new KTX2Loader().setTranscoderPath("/basis/").detectSupport(renderer);
     * ```
     */
    ktx2Loader?: KTX2TextureLoader | undefined;
    /**
     * What the visitor looks through. With it, a drawn live mechanism such as a robot has handles in
     * the scene that people can pull; without it, it has none. Set it before you draw the mechanism.
     * @example
     * ```ts
     * bitbybit.context.view = { camera, canvas: renderer.domElement, orbit };
     * ```
     * @beta
     */
    view?: SceneView | undefined;
}
