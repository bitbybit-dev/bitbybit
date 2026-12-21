import { ContextBase } from "@bitbybit-dev/core";
import type * as pc from "playcanvas";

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
}
