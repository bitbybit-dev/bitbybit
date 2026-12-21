import type { LoadedTwin } from "./draw-look-maps-types";
import type { TwinState } from "./texture-twins-types";

/**
 * The KTX2 twins of textures: a material wears a texture until the texture's twin has loaded, then
 * the twin, and a texture whose twin fails to load reads its own image instead. A twin goes with
 * its texture, and one that loads after its texture has gone is let go at once.
 * Experimental: its members may still change.
 * @beta
 */
export class TextureTwins<T, M> {
    private readonly states = new Map<T, TwinState<T, M>>();
    private readonly repoint: (material: M, from: T, to: T) => void;

    /**
     * Keeps the twins of the textures a renderer's materials wear.
     * @param repoint - Puts the second texture in every slot of a material that holds the first
     */
    constructor(repoint: (material: M, from: T, to: T) => void) {
        this.repoint = repoint;
    }

    /**
     * Loads the twin of a texture: once it has loaded, every material wearing the texture wears the
     * twin; if it fails, the texture reads its own image.
     * @param texture - The texture the materials wear
     * @param twin - The twin as it loads
     * @param fallBack - Loads the texture's own image into it
     */
    load(texture: T, twin: Promise<LoadedTwin<T>>, fallBack: () => void): void {
        const state: TwinState<T, M> = { wearers: new Set(), forgotten: false };
        this.states.set(texture, state);
        void twin.then(loaded => {
            if (state.forgotten) {
                loaded.dispose();
                return;
            }
            state.twin = loaded;
            state.wearers.forEach(material => this.repoint(material, texture, loaded.texture));
        }, () => {
            if (!state.forgotten) {
                fallBack();
            }
        });
    }

    /**
     * The texture a material wearing a texture shows: the texture's twin once it has loaded, else
     * the texture itself.
     * @param texture - The texture
     * @returns The texture to show
     */
    shown(texture: T): T {
        return this.states.get(texture)?.twin?.texture ?? texture;
    }

    /**
     * Notes that a material wears a texture, so it wears the texture's twin once that has loaded.
     * A texture with no twin loading is left alone.
     * @param texture - The texture
     * @param material - The material wearing it
     */
    wear(texture: T, material: M): void {
        this.states.get(texture)?.wearers.add(material);
    }

    /**
     * Notes that a material wears none of the textures any more.
     * @param material - The material
     */
    takeOff(material: M): void {
        this.states.forEach(state => state.wearers.delete(material));
    }

    /**
     * Forgets a texture that has gone, letting its twin go; a twin that loads later is let go then.
     * @param texture - The texture
     */
    forget(texture: T): void {
        const state = this.states.get(texture);
        if (state === undefined) {
            return;
        }
        this.states.delete(texture);
        state.forgotten = true;
        state.twin?.dispose();
    }
}
