import { describe, it, expect, vi, afterEach } from "vitest";
import { DecalTextImages, decalFontUrlsOf, decalTextPixelsOf, decalTextPngOf, imageDecalOf, pngLinkOf } from "./decal-text";
import type { WithDecals } from "./decal-text-types";
import { DECAL_FONT_MOST_BYTES, DECAL_FONT_READ_MS } from "./decal-text.constants";
import type * as Models from "./models";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const UNREADABLE = new Uint8Array([1, 2, 3, 4]);
const SERIF = "https://cdn.example.com/serif.ttf";
const SANS = "https://cdn.example.com/sans.ttf";

const words = (more: Partial<Models.OCCT.DesignBuiltDecalText> = {}): Models.OCCT.DesignBuiltDecalText => ({
    text: "Oak",
    color: "#1a1a1a",
    background: "#ffffff",
    backgroundOpacity: 0,
    align: "center",
    lineSpacing: 1.4,
    letterSpacing: 0,
    padding: 0.1,
    strokeWidth: 0.12,
    resolution: 32,
    ...more,
});

const label = (more: Partial<Models.OCCT.DesignBuiltDecal> = {}): Models.OCCT.DesignBuiltDecal => ({
    id: "label",
    text: words(),
    faces: [0],
    frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] },
    size: [4, 2],
    ...more,
});

const logo: Models.OCCT.DesignBuiltDecal = { id: "logo", image: { url: "logo.png" }, faces: [1], frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: [2, 2] };

const shape = (decals: Models.OCCT.DesignBuiltDecal[]): WithDecals & { shape: string } => ({ shape: "plate", appearance: { color: "#ff0000", faces: [], decals } });

const pixelsOf = (png: Uint8Array): number[] => {
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    return [view.getUint32(16), view.getUint32(20)];
};

const decalsOf = (item: WithDecals): Models.OCCT.DesignBuiltDecal[] => item.appearance?.decals ?? [];

const REFUSED: [string, string, Models.OCCT.DesignBuiltDecalText, Models.OCCT.DesignBuiltDecal["size"], Uint8Array | undefined][] = [
    ["a text longer than it draws", "text", words({ text: "x".repeat(10001) }), [4, 2], undefined],
    ["a resolution below the least", "resolution", words({ resolution: 8 }), [4, 2], undefined],
    ["a resolution above the most", "resolution", words({ resolution: 5000 }), [4, 2], undefined],
    ["a resolution that is not whole", "resolution", words({ resolution: 32.5 }), [4, 2], undefined],
    ["a color that is not hex", "color", words({ color: "red" }), [4, 2], undefined],
    ["a background that is not hex", "background", words({ background: "white" }), [4, 2], undefined],
    ["a background opacity above one", "backgroundOpacity", words({ backgroundOpacity: 2 }), [4, 2], undefined],
    ["an alignment it does not know", "align", words({ align: "justify" as "left" }), [4, 2], undefined],
    ["a negative line spacing", "lineSpacing", words({ lineSpacing: -1 }), [4, 2], undefined],
    ["a letter spacing that is not a number", "letterSpacing", words({ letterSpacing: Number.NaN }), [4, 2], undefined],
    ["a padding out of its range", "padding", words({ padding: 0.6 }), [4, 2], undefined],
    ["a stroke width out of its range", "strokeWidth", words({ strokeWidth: 2 }), [4, 2], undefined],
    ["a size that gives no pixels", "height", words(), [0, 0], undefined],
    ["font bytes it cannot read", "font", words(), [4, 2], UNREADABLE],
];

describe("the image a decal's text is drawn into", () => {
    it("should give the decal's longer side the resolution and the shorter side its share, at least one pixel", () => {
        // Act
        const sizes = [decalTextPixelsOf([8, 4], 1024), decalTextPixelsOf([4, 8], 1024), decalTextPixelsOf([3, 3], 100), decalTextPixelsOf([1000, 1], 16)];

        // Assert
        expect(sizes).toStrictEqual([[1024, 512], [512, 1024], [100, 100], [16, 1]]);
    });

    it("should draw the same PNG bytes for the same text and size, sized as the decal's proportions ask, and other bytes for other text", () => {
        // Act
        const first = decalTextPngOf(words(), [4, 2], undefined);
        const again = decalTextPngOf(words(), [4, 2], undefined);
        const other = decalTextPngOf(words({ text: "Pine" }), [4, 2], undefined);

        // Assert
        expect([...first.subarray(0, 8)]).toStrictEqual(PNG_SIGNATURE);
        expect(pixelsOf(first)).toStrictEqual([32, 16]);
        expect(again).toStrictEqual(first);
        expect(other).not.toStrictEqual(first);
    });

    it.each(REFUSED)("should refuse %s, naming the %s", (_what, property, text, size, font) => {
        // Act & Assert
        expect(() => decalTextPngOf(text, size, font)).toThrow(expect.objectContaining({ name: "InputError", property }));
    });

    it("should write a PNG's bytes as a data link that reads back to the same bytes", () => {
        // Arrange
        const png = decalTextPngOf(words(), [4, 2], undefined);

        // Act
        const link = pngLinkOf(png);

        // Assert
        expect(link.startsWith("data:image/png;base64,")).toBe(true);
        expect(new Uint8Array(Buffer.from(link.slice("data:image/png;base64,".length), "base64"))).toStrictEqual(png);
    });

    it("should lay the drawn image in place of the text, keeping where the decal sits and how it is shown", () => {
        // Act
        const turned = imageDecalOf(label({ rotation: 30, opacity: 0.5 }), { url: "drawn.png" });
        const plain = imageDecalOf(label(), { url: "drawn.png" });

        // Assert
        expect(turned).toStrictEqual({ id: "label", image: { url: "drawn.png" }, faces: [0], frame: label().frame, size: [4, 2], rotation: 30, opacity: 0.5 });
        expect(plain).toStrictEqual({ id: "label", image: { url: "drawn.png" }, faces: [0], frame: label().frame, size: [4, 2] });
    });

    it("should list the fonts the text decals name, each once, in the order they come", () => {
        // Arrange
        const mono = "https://cdn.example.com/mono.ttf";
        const items = [shape([label({ text: words({ font: { url: SERIF } }) }), logo, label()]), shape([label({ text: words({ font: { url: mono } }) }), label({ text: words({ font: { url: SERIF } }) })]), { appearance: undefined }];

        // Act
        const urls = decalFontUrlsOf(items);

        // Assert
        expect(urls).toStrictEqual([SERIF, mono]);
    });
});

describe("text decals drawn into images before a renderer lays them", () => {
    it("should give back an item without text decals as it is", async () => {
        // Arrange
        const images = new DecalTextImages(vi.fn());
        const items = [shape([logo]), shape([]), { appearance: undefined }, { appearance: { faces: [] } }];

        // Act
        const drawn = await images.allWithTextImages(items);

        // Assert
        expect(drawn.map((item, at) => item === items[at])).toStrictEqual([true, true, true, true]);
    });

    it("should lay each text decal as the PNG its text draws, in its place among the image decals, keeping the rest of the item", async () => {
        // Arrange
        const images = new DecalTextImages(vi.fn());
        const item = shape([logo, label({ rotation: 15 }), label({ id: "wide", size: [8, 2] })]);

        // Act
        const drawn = await images.withTextImages(item);

        // Assert
        expect(drawn).toStrictEqual({
            shape: "plate",
            appearance: { color: "#ff0000", faces: [], decals: [
                logo,
                imageDecalOf(label({ rotation: 15 }), { url: pngLinkOf(decalTextPngOf(words(), [4, 2], undefined)) }),
                imageDecalOf(label({ id: "wide", size: [8, 2] }), { url: pngLinkOf(decalTextPngOf(words(), [8, 2], undefined)) }),
            ] },
        });
        expect(item.appearance?.decals?.[1]).toHaveProperty("text");
    });

    it("should draw the same text at the same size once, handing back the image it drew, and draw it again once more than the kept number of other texts came between", async () => {
        // Arrange
        const images = new DecalTextImages(vi.fn());
        const first = await images.withTextImages(shape([label()]));
        const again = await images.withTextImages(shape([label({ id: "twin" })]));
        const others = Array.from({ length: 64 }, (_, at) => label({ id: `other${at}`, text: words({ text: `Text ${at}` }) }));

        // Act
        await images.withTextImages(shape(others));
        const redrawn = await images.withTextImages(shape([label()]));

        // Assert
        expect(decalsOf(again)[0]?.image).toBe(decalsOf(first)[0]?.image);
        expect(decalsOf(redrawn)[0]?.image).toStrictEqual(decalsOf(first)[0]?.image);
        expect(decalsOf(redrawn)[0]?.image).not.toBe(decalsOf(first)[0]?.image);
    });

    it("should draw at most the first 64 text decals of one call across its items, keep its image decals and read no font of the ones left out", async () => {
        // Arrange
        const readFont = vi.fn();
        const images = new DecalTextImages(readFont);
        const lettering = (from: number, count: number): Models.OCCT.DesignBuiltDecal[] => Array.from({ length: count }, (_, at) => label({ id: `text${from + at}`, text: words({ text: `Text ${from + at}`, resolution: 16 }) }));
        const items = [shape(lettering(0, 40)), shape([...lettering(40, 24), label({ id: "text64", text: words({ font: { url: SERIF } }) }), label({ id: "text65", text: words({ text: "Text 65", resolution: 16 }) }), logo])];

        // Act
        const drawn = await images.allWithTextImages(items);
        const next = await images.withTextImages(shape(lettering(70, 1)));

        // Assert
        expect(drawn.map(item => decalsOf(item).length)).toStrictEqual([40, 25]);
        expect(decalsOf(drawn[1]!).slice(-2).map(decal => decal.id)).toStrictEqual(["text63", "logo"]);
        expect(readFont).not.toHaveBeenCalled();
        expect(decalsOf(next).map(decal => decal.id)).toStrictEqual(["text70"]);
    });

    it("should leave out the text decals that would bring one call past the pixels of 64 square decals of 1024 pixels a side, reading none of their fonts", async () => {
        // Arrange
        const readFont = vi.fn((_url: string) => Promise.reject(new Error("offline")));
        const images = new DecalTextImages(readFont);
        const large = Array.from({ length: 5 }, (_, at) => label({ id: `large${at}`, size: [1, 1], text: words({ resolution: 4096, font: { url: `large${at}.ttf` } }) }));
        const some = label({ id: "some", size: [1, 1], text: words({ resolution: 1024, font: { url: "some.ttf" } }) });

        // Act
        await images.allWithTextImages([shape(large), shape([some])]);
        await images.allWithTextImages([shape([...large.slice(0, 3), some])]);

        // Assert
        expect(readFont.mock.calls.map(([url]) => url)).toStrictEqual(["large0.ttf", "large1.ttf", "large2.ttf", "large3.ttf", "large0.ttf", "large1.ttf", "large2.ttf", "some.ttf"]);
    });

    it("should start reading every font of a call's text decals before it waits for any of them", async () => {
        // Arrange
        const answers: ((bytes: Uint8Array) => void)[] = [];
        const readFont = vi.fn((_url: string) => new Promise<Uint8Array>(resolve => { answers.push(resolve); }));
        const images = new DecalTextImages(readFont);
        const item = shape([label({ text: words({ font: { url: SERIF } }) }), label({ id: "sans", text: words({ font: { url: SANS } }) })]);

        // Act
        const drawing = images.withTextImages(item);
        const asked = readFont.mock.calls.map(([url]) => url);
        answers[0]!(UNREADABLE);
        answers[1]!(UNREADABLE);
        await drawing;

        // Assert
        expect(asked).toStrictEqual([SERIF, SANS]);
    });

    it("should let other work run before it draws an image it has not drawn before, and not before handing back one it kept", async () => {
        // Arrange
        const images = new DecalTextImages(vi.fn());
        const order: string[] = [];
        const otherWork = (name: string): Promise<void> => new Promise(resolve => setTimeout(() => { order.push(name); resolve(); }, 0));

        // Act
        const queued = otherWork("other work");
        await images.withTextImages(shape([label()])).then(() => order.push("drawn"));
        await queued;
        const queuedAgain = otherWork("other work again");
        await images.withTextImages(shape([label({ id: "twin" })])).then(() => order.push("kept"));
        await queuedAgain;

        // Assert
        expect(order).toStrictEqual(["other work", "drawn", "kept", "other work again"]);
    });

    it("should read a font once for every decal and draw that names it, and leave out a decal whose font bytes cannot be read", async () => {
        // Arrange
        const readFont = vi.fn((_url: string) => Promise.resolve(UNREADABLE));
        const images = new DecalTextImages(readFont);
        const serif = words({ font: { url: SERIF } });

        // Act
        const first = await images.withTextImages(shape([label({ text: serif }), logo, label({ id: "bold", text: { ...serif, text: "Elm" } })]));
        const second = await images.withTextImages(shape([label({ text: serif }), label({ id: "plain" })]));

        // Assert
        expect(readFont.mock.calls.map(([url]) => url)).toStrictEqual([SERIF]);
        expect(decalsOf(first).map(decal => decal.id)).toStrictEqual(["logo"]);
        expect(decalsOf(second).map(decal => decal.id)).toStrictEqual(["plain"]);
    });

    it("should leave out a decal whose font could not be read, and read the font again on the next draw", async () => {
        // Arrange
        const readFont = vi.fn(() => Promise.reject(new Error("offline")));
        const images = new DecalTextImages(readFont);
        const item = shape([label({ text: words({ font: { url: SERIF } }) }), logo]);

        // Act
        const first = await images.withTextImages(item);
        const second = await images.withTextImages(item);

        // Assert
        expect(decalsOf(first)).toStrictEqual([logo]);
        expect(decalsOf(second)).toStrictEqual([logo]);
        expect(readFont).toHaveBeenCalledTimes(2);
    });

    it("should read a font again once more than the kept number of other fonts were read after it", async () => {
        // Arrange
        const readFont = vi.fn((url: string) => Promise.resolve(new TextEncoder().encode(url)));
        const images = new DecalTextImages(readFont);
        const naming = (url: string): WithDecals => shape([label({ text: words({ font: { url } }) })]);
        await images.withTextImages(naming(SERIF));
        await images.withTextImages(naming(SERIF));
        const callsBefore = readFont.mock.calls.length;

        // Act
        await images.allWithTextImages(Array.from({ length: 16 }, (_, at) => naming(`https://cdn.example.com/font${at}.ttf`)));
        await images.withTextImages(naming(SERIF));

        // Assert
        expect(callsBefore).toBe(1);
        expect(readFont.mock.calls.filter(([url]) => url === SERIF)).toHaveLength(2);
    });

    it("should leave out a text decal whose values cannot be drawn and keep the decals around it", async () => {
        // Arrange
        const images = new DecalTextImages(vi.fn());
        const item = shape([label({ id: "huge", text: words({ resolution: 99999 }) }), logo, label({ id: "grey", text: words({ color: "grey" }) })]);

        // Act
        const drawn = await images.withTextImages(item);

        // Assert
        expect(decalsOf(drawn)).toStrictEqual([logo]);
    });

    it("should give back a design build without text decals as it is, and one with them with its parts' text drawn and the rest of the build kept", async () => {
        // Arrange
        const images = new DecalTextImages(vi.fn());
        const plain = { parts: [shape([logo])], components: ["lid"] };
        const lettered = { parts: [shape([logo]), shape([label()])], components: ["lid"] };

        // Act
        const unchanged = await images.buildWithTextImages(plain);
        const drawn = await images.buildWithTextImages(lettered);

        // Assert
        expect(unchanged).toBe(plain);
        expect(drawn.components).toBe(lettered.components);
        expect(drawn.parts[0]).toBe(lettered.parts[0]);
        expect(decalsOf(drawn.parts[1]!)[0]?.image?.url.startsWith("data:image/png;base64,")).toBe(true);
    });
});

describe("the fonts text decals read", () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const naming = (url: string): WithDecals => shape([label({ text: words({ font: { url } }) }), logo]);

    it("should stop waiting for a font that takes longer than its time to read, cancel the read, leave the decal out and read the font again on the next draw", async () => {
        // Arrange
        vi.useFakeTimers();
        const signals: (AbortSignal | undefined)[] = [];
        const readFont = vi.fn((_url: string, signal?: AbortSignal) => {
            signals.push(signal);
            return new Promise<Uint8Array>(() => undefined);
        });
        const images = new DecalTextImages(readFont);
        const first = images.withTextImages(naming(SERIF));

        // Act
        await vi.advanceTimersByTimeAsync(DECAL_FONT_READ_MS);
        const drawn = await first;
        void images.withTextImages(naming(SERIF));

        // Assert
        expect(decalsOf(drawn)).toStrictEqual([logo]);
        expect(signals.map(signal => signal?.aborted)).toStrictEqual([true, false]);
    });

    it("should leave out a decal whose font is larger than a font may be, and read the font again on the next draw", async () => {
        // Arrange
        const readFont = vi.fn(() => Promise.resolve(new Uint8Array(DECAL_FONT_MOST_BYTES + 1)));
        const images = new DecalTextImages(readFont);

        // Act
        const first = await images.withTextImages(naming(SERIF));
        const second = await images.withTextImages(naming(SERIF));

        // Assert
        expect([decalsOf(first), decalsOf(second)]).toStrictEqual([[logo], [logo]]);
        expect(readFont).toHaveBeenCalledTimes(2);
    });

    it("should keep a font read again after it left the kept fonts when its earlier read fails late", async () => {
        // Arrange
        let serifReads = 0;
        let failFirst: (reason: Error) => void = () => undefined;
        const readFont = vi.fn((url: string): Promise<Uint8Array> => {
            serifReads += url === SERIF ? 1 : 0;
            return url === SERIF && serifReads === 1 ? new Promise((_, reject) => { failFirst = reject; }) : Promise.resolve(new TextEncoder().encode(url));
        });
        const images = new DecalTextImages(readFont);
        const pending = images.withTextImages(naming(SERIF));
        await images.allWithTextImages(Array.from({ length: 16 }, (_, at) => naming(`https://cdn.example.com/font${at}.ttf`)));
        await images.withTextImages(naming(SERIF));

        // Act
        failFirst(new Error("offline"));
        await pending;
        await images.withTextImages(naming(SERIF));

        // Assert
        expect(serifReads).toBe(2);
    });

    it("should read a font by fetch from an https, http, data or blob address or a relative path, handing it a way to cancel, and refuse any other address without asking for it", async () => {
        // Arrange
        const fetchFont = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(new Response(UNREADABLE)));
        vi.stubGlobal("fetch", fetchFont);
        const urls = ["https://cdn.example.com/a.ttf", "HTTP://cdn.example.com/b.ttf", "data:font/ttf;base64,AQIDBA==", "blob:https://example.com/0f", "fonts/c.ttf", "file:///fonts/d.ttf", "javascript:alert(1)", "ftp://example.com/e.ttf"];

        // Act
        const drawn = await new DecalTextImages().allWithTextImages(urls.map(naming));

        // Assert
        expect(fetchFont.mock.calls.map(([url, init]) => [url, init?.signal instanceof AbortSignal])).toStrictEqual(urls.slice(0, 5).map(url => [url, true]));
        expect(drawn.map(decalsOf)).toStrictEqual(urls.map(() => [logo]));
    });

    it("should refuse a font whose declared length is over the most a font may be without reading it, and read one declared at the most", async () => {
        // Arrange
        const over = new Response(UNREADABLE, { headers: { "content-length": String(DECAL_FONT_MOST_BYTES + 1) } });
        const most = new Response(UNREADABLE, { headers: { "content-length": String(DECAL_FONT_MOST_BYTES) } });
        vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url === SERIF ? over : most)));

        // Act
        await new DecalTextImages().allWithTextImages([naming(SERIF), naming("fonts/most.ttf")]);

        // Assert
        expect([over.bodyUsed, most.bodyUsed]).toStrictEqual([false, true]);
    });

    it("should stop reading a font whose body runs past the most a font may be, without a declared length", async () => {
        // Arrange
        const chunk = new Uint8Array(1048576);
        let pulled = 0;
        let cancelled = false;
        const body = new ReadableStream<Uint8Array>({
            pull(controller): void {
                pulled += 1;
                controller.enqueue(chunk);
            },
            cancel(): void {
                cancelled = true;
            },
        });
        vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(body))));

        // Act
        const drawn = await new DecalTextImages().withTextImages(naming(SERIF));

        // Assert
        expect(decalsOf(drawn)).toStrictEqual([logo]);
        expect([cancelled, pulled <= DECAL_FONT_MOST_BYTES / chunk.length + 2]).toStrictEqual([true, true]);
    });

    it("should leave out a decal whose font address answers with an error", async () => {
        // Arrange
        const fetchFont = vi.fn(() => Promise.resolve(new Response(null, { status: 404 })));
        vi.stubGlobal("fetch", fetchFont);
        const images = new DecalTextImages();

        // Act
        const first = await images.withTextImages(naming(SERIF));
        const second = await images.withTextImages(naming(SERIF));

        // Assert
        expect([decalsOf(first), decalsOf(second)]).toStrictEqual([[logo], [logo]]);
        expect(fetchFont).toHaveBeenCalledTimes(2);
    });
});
