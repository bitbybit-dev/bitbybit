import { describe, it, expect, vi, afterEach } from "vitest";
import { CACHE_CONFIG } from "./constants";
import { textureKeyOf } from "./draw-look-maps-keys";
import { MaterialCache, materialKeyForLog } from "./material-cache";

const linked = (text: string): string => `decal:${textureKeyOf({ url: `data:image/png;base64,${text}` }, "srgb")}`;

const cacheWearing = (worn: ReadonlySet<string>, ...limits: number[]): { cache: MaterialCache<string>; freed: string[]; ask: (key: string) => Promise<void> } => {
    const freed: string[] = [];
    const cache = new MaterialCache<string>({ free: material => freed.push(material), worn: () => worn }, ...limits);
    const ask = async (key: string): Promise<void> => {
        cache.getOrCreate(key, () => key);
        await Promise.resolve();
    };
    return { cache, freed, ask };
};

describe("the materials a renderer shares", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("should make a material once per key, and again once it was forgotten", () => {
        // Arrange
        const create = vi.fn(() => ({}));
        const cache = new MaterialCache<object>({ free: vi.fn(), worn: () => new Set() });

        // Act
        const first = cache.getOrCreate("red", create);
        const again = cache.getOrCreate("red", create);
        cache.forget("red");
        const anew = cache.getOrCreate("red", create);

        // Assert
        expect(again).toBe(first);
        expect(anew).not.toBe(first);
        expect(cache.size).toBe(1);
    });

    it("should free the data-link one asked for longest ago once more are held than allowed, and leave other keys out of it", async () => {
        // Arrange
        const plain = ["look:#ff0000", `decal:${textureKeyOf({ url: "https://example.com/data:oak.png" }, "srgb")}`];
        const { cache, freed, ask } = cacheWearing(new Set(), 10, 2);

        // Act
        for (const key of [linked("AAAA"), ...plain, linked("BBBB"), linked("AAAA")]) {
            await ask(key);
        }
        const before = [...freed];
        await ask(linked("CCCC"));

        // Assert
        expect(before).toStrictEqual([]);
        expect(freed).toStrictEqual([linked("BBBB")]);
        expect(cache.size).toBe(4);
    });

    it("should free the oldest ones past the limit with a warning that cuts their data links short", async () => {
        // Arrange
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const { cache, freed, ask } = cacheWearing(new Set(), 2, 2);

        // Act
        for (const key of [linked("AAAA"), "red", "blue"]) {
            await ask(key);
        }

        // Assert
        expect(freed).toStrictEqual([linked("AAAA")]);
        expect(cache.size).toBe(2);
        expect(warn.mock.calls).toStrictEqual([[`Material cache full, evicted: ${materialKeyForLog(linked("AAAA"))}`]]);
    });

    it("should hold as many as the cache configuration says when not told", async () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const { cache, freed, ask } = cacheWearing(new Set());
        const keys = Array.from({ length: CACHE_CONFIG.MAX_DATA_LINK_MATERIALS }, (_, at) => linked(`K${at}`));
        for (const key of keys) {
            await ask(key);
        }
        const within = [...freed];

        // Act
        await ask(linked("one more"));
        for (let filler = cache.size; filler <= CACHE_CONFIG.MAX_MATERIALS; filler++) {
            await ask(`filler-${filler}`);
        }

        // Assert
        expect(within).toStrictEqual([]);
        expect(freed).toStrictEqual([keys[0], keys[1]]);
        expect(cache.size).toBe(CACHE_CONFIG.MAX_MATERIALS);
    });

    it.each([
        ["data links", linked],
        ["colors", (text: string): string => `look:${text}`],
    ])("should never free a worn one, holding more than either limit while more are worn, and free the oldest once they are not, for %s", async (_name, keyOf) => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const keys = ["AAAA", "BBBB", "CCCC", "DDDD"].map(keyOf);
        const worn = new Set(keys.slice(0, 3));
        const { cache, freed, ask } = cacheWearing(worn, 2, 2);

        // Act
        for (const key of keys.slice(0, 3)) {
            await ask(key);
        }
        const whileWorn = [cache.size, freed.length];
        worn.delete(keys[1]!);
        worn.add(keys[3]!);
        await ask(keys[3]!);

        // Assert
        expect(whileWorn).toStrictEqual([3, 0]);
        expect(freed).toStrictEqual([keys[1]]);
        expect(cache.size).toBe(3);
    });

    it("should look at what is worn once, after everything a drawing asks for at once is put on", async () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const worn = vi.fn(() => new Set(["blue", "green"]));
        const free = vi.fn();
        const cache = new MaterialCache<string>({ free, worn }, 1);

        // Act
        ["red", "blue", "green"].forEach(key => cache.getOrCreate(key, () => key));
        const during = free.mock.calls.length;
        await Promise.resolve();

        // Assert
        expect(during).toBe(0);
        expect(free.mock.calls).toStrictEqual([["red"]]);
        expect(worn).toHaveBeenCalledTimes(1);
    });

    it("should give a forgotten one's place to another", async () => {
        // Arrange
        const { cache, freed, ask } = cacheWearing(new Set(), 10, 2);
        await ask(linked("AAAA"));
        await ask(linked("BBBB"));

        // Act
        cache.forget(linked("AAAA"));
        await ask(linked("CCCC"));

        // Assert
        expect(freed).toStrictEqual([]);
        expect(cache.size).toBe(2);
    });

    it("should free every one when cleared, worn or not, going on past one that cannot be freed", () => {
        // Arrange
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const refused = new Error("already gone");
        const freed: string[] = [];
        const cache = new MaterialCache<string>({
            free: material => {
                if (material === "red") {
                    throw refused;
                }
                freed.push(material);
            },
            worn: () => new Set(["red", "blue"]),
        });
        ["red", "blue", "green"].forEach(key => cache.getOrCreate(key, () => key));

        // Act
        cache.clear();

        // Assert
        expect(freed).toStrictEqual(["blue", "green"]);
        expect(cache.size).toBe(0);
        expect(warn.mock.calls).toStrictEqual([["Error disposing material red:", refused]]);
    });

    it("should show a material key in a log with each data link cut after its media type and every other key as it is", () => {
        // Act
        const shown = [materialKeyForLog(linked("QUJD")), materialKeyForLog("look:#ff0000:-:-"), materialKeyForLog(textureKeyOf({ url: "https://example.com/oak.png" }, "srgb"))];

        // Assert
        expect(shown).toStrictEqual([
            "decal:[\"data:image/png;base64,...\",null,\"srgb\",\"\"]",
            "look:#ff0000:-:-",
            "[\"https://example.com/oak.png\",null,\"srgb\",\"\"]",
        ]);
    });
});
