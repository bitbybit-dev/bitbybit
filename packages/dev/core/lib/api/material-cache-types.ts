/**
 * What only a renderer knows about its materials: how one is freed, and which of them the surfaces
 * in its scene wear.
 * Experimental: its shape may still change.
 * @beta
 */
export interface MaterialEngine<M> {
    /** Lets a material go, with what it holds in the engine, such as its textures. */
    free: (material: M) => void;
    /** The materials the surfaces in the scene wear now, whatever else is among them. */
    worn: () => ReadonlySet<unknown>;
}
