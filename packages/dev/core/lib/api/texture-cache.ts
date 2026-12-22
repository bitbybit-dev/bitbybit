import type * as Models from "./models";
import { textureKeyOf } from "./draw-look-maps-keys";
import type { CachedTexture, TextureColorSpace } from "./draw-look-maps-types";

/**
 * Textures shared by the materials that draw the same image, counted by their users, so a texture is
 * disposed only when the last material using it lets it go and never while one still draws it.
 * Experimental: its members may still change.
 * @beta
 */
export class TextureCache<T> {
    private readonly textures = new Map<string, CachedTexture<T>>();
    private readonly dispose: (texture: T) => void;

    /**
     * @param dispose - Frees a texture no material uses any more
     */
    constructor(dispose: (texture: T) => void) {
        this.dispose = dispose;
    }

    /** How many textures the cache holds. */
    get size(): number {
        return this.textures.size;
    }

    /**
     * The texture of an image read in a color space, made by `create` from the image's url the first
     * time and shared after, with one more user counted.
     * @param image - The image
     * @param colorSpace - How its numbers are read
     * @param create - Makes the texture from the image's url
     * @param variant - What else tells two textures of the image apart, as `textureKeyOf` takes it
     * @returns The texture
     */
    acquire(image: Models.OCCT.DesignBuiltImage, colorSpace: TextureColorSpace, create: (url: string) => T, variant = ""): T {
        const key = textureKeyOf(image, colorSpace, variant);
        const cached = this.textures.get(key);
        if (cached !== undefined) {
            cached.users++;
            return cached.texture;
        }
        const texture = create(image.url);
        this.textures.set(key, { texture, users: 1 });
        return texture;
    }

    /**
     * One user of an image's texture lets it go; when it was the last, the texture is disposed. Each
     * user releases once, as each acquired once; an image the cache does not hold is ignored.
     * @param image - The image
     * @param colorSpace - How its numbers are read
     * @param variant - The variant it was acquired with
     */
    release(image: Models.OCCT.DesignBuiltImage, colorSpace: TextureColorSpace, variant = ""): void {
        const key = textureKeyOf(image, colorSpace, variant);
        const cached = this.textures.get(key);
        if (cached === undefined) {
            return;
        }
        cached.users--;
        if (cached.users === 0) {
            this.textures.delete(key);
            this.dispose(cached.texture);
        }
    }

    /** Disposes every texture the cache holds, in use or not, for a scene that is going away. */
    clear(): void {
        const textures = [...this.textures.values()];
        this.textures.clear();
        textures.forEach(cached => this.dispose(cached.texture));
    }
}
