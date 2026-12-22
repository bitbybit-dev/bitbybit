import { describe, it, expect, vi } from "vitest";
import { textureKeyOf } from "./draw-look-maps-keys";
import { TextureCache } from "./texture-cache";
import type * as Models from "./models";

const OAK_IMAGE: Models.OCCT.DesignBuiltImage = { url: "https://example.com/oak.ktx2", sha256: "ab12" };

describe("textures shared by the materials that draw them", () => {
    it("should make a texture once per image and color space, knowing an image by its url and digest, and share it", () => {
        // Arrange
        const cache = new TextureCache<string>(vi.fn());
        const create = vi.fn((url: string) => `texture of ${url}`);

        // Act
        const first = cache.acquire(OAK_IMAGE, "srgb", create);
        const again = cache.acquire({ url: OAK_IMAGE.url, sha256: "AB12" }, "srgb", create);
        const moved = cache.acquire({ url: "https://cdn.example.com/oak.ktx2", sha256: "ab12" }, "srgb", create);
        const linear = cache.acquire(OAK_IMAGE, "linear", create);

        // Assert
        expect([first, again, moved, linear]).toStrictEqual(["texture of https://example.com/oak.ktx2", first, "texture of https://cdn.example.com/oak.ktx2", first]);
        expect(create).toHaveBeenCalledTimes(3);
        expect(cache.size).toBe(3);
        expect(textureKeyOf({ url: "a|b" }, "linear")).not.toBe(textureKeyOf({ url: "a", sha256: "b|" }, "linear"));
    });

    it("should dispose a texture only when its last user lets it go, and ignore a release of what it does not hold", () => {
        // Arrange
        const dispose = vi.fn();
        const cache = new TextureCache<string>(dispose);
        cache.acquire(OAK_IMAGE, "srgb", url => url);
        cache.acquire(OAK_IMAGE, "srgb", url => url);

        // Act
        cache.release(OAK_IMAGE, "srgb");
        const afterFirst = dispose.mock.calls.length;
        cache.release(OAK_IMAGE, "srgb");
        cache.release(OAK_IMAGE, "srgb");
        cache.release({ url: "never.png" }, "srgb");

        // Assert
        expect(afterFirst).toBe(0);
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(dispose).toHaveBeenCalledWith("https://example.com/oak.ktx2");
        expect(cache.size).toBe(0);
    });

    it("should keep the textures of one image apart by their variant, and release each by its own", () => {
        // Arrange
        const dispose = vi.fn();
        const cache = new TextureCache<string>(dispose);
        const create = vi.fn((url: string) => `${url} #${create.mock.calls.length}`);

        // Act
        const plain = cache.acquire(OAK_IMAGE, "linear", create);
        const strong = cache.acquire(OAK_IMAGE, "linear", create, "level:2");
        cache.release(OAK_IMAGE, "linear", "level:2");

        // Assert
        expect(strong).not.toBe(plain);
        expect(dispose.mock.calls).toStrictEqual([[strong]]);
        expect(textureKeyOf(OAK_IMAGE, "linear", "level:2")).not.toBe(textureKeyOf(OAK_IMAGE, "linear"));
        expect(cache.size).toBe(1);
    });

    it("should dispose every texture it holds when cleared, in use or not", () => {
        // Arrange
        const dispose = vi.fn();
        const cache = new TextureCache<string>(dispose);
        cache.acquire({ url: "a.png" }, "srgb", url => url);
        cache.acquire({ url: "b.png" }, "linear", url => url);

        // Act
        cache.clear();

        // Assert
        expect(dispose.mock.calls).toStrictEqual([["a.png"], ["b.png"]]);
        expect(cache.size).toBe(0);
    });
});
