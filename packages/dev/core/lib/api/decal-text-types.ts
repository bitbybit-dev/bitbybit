import type * as Models from "./models";

/**
 * A decal with its image, as a renderer lays it: a decal that had text has the image its text was
 * drawn into.
 * Experimental: its shape may still change.
 * @beta
 */
export type ImageDecal = Models.OCCT.DesignBuiltDecal & { image: Models.OCCT.DesignBuiltImage };

/**
 * Reads the bytes of the font file at a url, and stops when the signal it is given is aborted.
 * Experimental: its shape may still change.
 * @beta
 */
export type FontReader = (url: string, signal?: AbortSignal) => Promise<Uint8Array>;

/**
 * Something whose look may hold decals, such as a part a design build returns or a shape with its
 * appearance.
 * Experimental: its shape may still change.
 * @beta
 */
export interface WithDecals {
    /**
     * The look whose decals are drawn, if there is one.
     */
    appearance?: Models.OCCT.DesignBuiltAppearance | undefined;
}

/**
 * Something holding parts whose looks may hold decals, such as a design build.
 * Experimental: its shape may still change.
 * @beta
 */
export interface WithPartDecals {
    /**
     * The parts, each with its look.
     */
    parts: readonly WithDecals[];
}
