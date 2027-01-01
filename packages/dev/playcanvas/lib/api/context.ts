import { ContextBase } from "@bitbybit-dev/core";
import type * as pc from "playcanvas";
import type { SceneView } from "./context-types";

export class Context extends ContextBase {
    app!: pc.AppBase;
    scene!: pc.Entity;
    /**
     * Whether images of the texture library load from their KTX2 twins, which stay compressed on the
     * GPU. PlayCanvas reads KTX2 through its Basis transcoder, so set it once `pc.basisInitialize`
     * has been given the transcoder's files; an image whose twin fails to load reads its JPEG
     * instead. Left false, they load from their JPEG images.
     * @example
     * ```ts
     * pc.basisInitialize({ glueUrl: "/basis/basis.wasm.js", wasmUrl: "/basis/basis.wasm.wasm", fallbackUrl: "/basis/basis.js" });
     * bitbybit.context.readsKtx2 = true;
     * ```
     */
    readsKtx2 = false;
    /**
     * What the visitor looks through. With it, a drawn live mechanism such as a robot has handles in
     * the scene that people can pull; without it, it has none. Set it before you draw the mechanism.
     * @example
     * ```ts
     * bitbybit.context.view = { camera: orbit.cameraEntity, orbit };
     * ```
     * @beta
     */
    view?: SceneView | undefined;
}
