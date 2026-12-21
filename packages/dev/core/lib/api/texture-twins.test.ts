import { describe, it, expect, vi, type Mock } from "vitest";
import { TextureTwins } from "./texture-twins";
import type { LoadedTwin } from "./draw-look-maps-types";

interface FakeTexture {
    name: string;
}

interface FakeMaterial {
    slots: FakeTexture[];
}

interface Pending {
    promise: Promise<LoadedTwin<FakeTexture>>;
    resolve: (twin: LoadedTwin<FakeTexture>) => void;
    reject: (reason: unknown) => void;
}

const pending = (): Pending => {
    let resolve: Pending["resolve"] = () => undefined;
    let reject: Pending["reject"] = () => undefined;
    const promise = new Promise<LoadedTwin<FakeTexture>>((done, fail) => {
        resolve = done;
        reject = fail;
    });
    return { promise, resolve, reject };
};

const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

const twinsOf = (): TextureTwins<FakeTexture, FakeMaterial> => new TextureTwins<FakeTexture, FakeMaterial>((material, from, to) => {
    material.slots = material.slots.map(slot => slot === from ? to : slot);
});

const loadedTwin = (name: string): LoadedTwin<FakeTexture> & { dispose: Mock<() => void> } => ({ texture: { name }, dispose: vi.fn<() => void>() });

describe("the KTX2 twins of textures", () => {
    it("should move every slot of every material wearing a texture to its twin once it loads, and show the twin from then on", async () => {
        // Arrange
        const twins = twinsOf();
        const oak: FakeTexture = { name: "oak" };
        const other: FakeTexture = { name: "other" };
        const twin = loadedTwin("oak twin");
        const fallBack = vi.fn();
        const first: FakeMaterial = { slots: [oak, other, oak] };
        const second: FakeMaterial = { slots: [oak] };
        twins.load(oak, Promise.resolve(twin), fallBack);
        twins.wear(oak, first);
        twins.wear(oak, second);

        // Act
        await settled();

        // Assert
        expect(first.slots).toStrictEqual([twin.texture, other, twin.texture]);
        expect(second.slots[0]).toBe(twin.texture);
        expect(twins.shown(oak)).toBe(twin.texture);
        expect(fallBack).not.toHaveBeenCalled();
        expect(twin.dispose).not.toHaveBeenCalled();
    });

    it("should show a texture itself while its twin loads, and a texture with no twin as it is", () => {
        // Arrange
        const twins = twinsOf();
        const oak: FakeTexture = { name: "oak" };
        const plain: FakeTexture = { name: "plain" };
        const material: FakeMaterial = { slots: [plain] };
        twins.load(oak, pending().promise, vi.fn());

        // Act
        twins.wear(plain, material);

        // Assert
        expect(twins.shown(oak)).toBe(oak);
        expect(twins.shown(plain)).toBe(plain);
        expect(material.slots[0]).toBe(plain);
    });

    it("should load a texture's own image when its twin fails, leaving its materials on it", async () => {
        // Arrange
        const twins = twinsOf();
        const oak: FakeTexture = { name: "oak" };
        const material: FakeMaterial = { slots: [oak] };
        const loading = pending();
        const fallBack = vi.fn();
        twins.load(oak, loading.promise, fallBack);
        twins.wear(oak, material);

        // Act
        loading.reject(new Error("offline"));
        await settled();

        // Assert
        expect(fallBack).toHaveBeenCalledTimes(1);
        expect(material.slots[0]).toBe(oak);
        expect(twins.shown(oak)).toBe(oak);
    });

    it("should leave a material that took the textures off on the texture when the twin loads", async () => {
        // Arrange
        const twins = twinsOf();
        const oak: FakeTexture = { name: "oak" };
        const kept: FakeMaterial = { slots: [oak] };
        const gone: FakeMaterial = { slots: [oak] };
        const loading = pending();
        const twin = loadedTwin("oak twin");
        twins.load(oak, loading.promise, vi.fn());
        twins.wear(oak, kept);
        twins.wear(oak, gone);

        // Act
        twins.takeOff(gone);
        loading.resolve(twin);
        await settled();

        // Assert
        expect(kept.slots[0]).toBe(twin.texture);
        expect(gone.slots[0]).toBe(oak);
    });

    it("should let a loaded twin go with its texture, and a twin that loads after its texture has gone at once", async () => {
        // Arrange
        const twins = twinsOf();
        const early: FakeTexture = { name: "early" };
        const late: FakeTexture = { name: "late" };
        const failing: FakeTexture = { name: "failing" };
        const earlyTwin = loadedTwin("early twin");
        const lateTwin = loadedTwin("late twin");
        const lateLoading = pending();
        const failingLoading = pending();
        const material: FakeMaterial = { slots: [late] };
        const fallBack = vi.fn();
        twins.load(early, Promise.resolve(earlyTwin), vi.fn());
        twins.load(late, lateLoading.promise, vi.fn());
        twins.load(failing, failingLoading.promise, fallBack);
        twins.wear(late, material);
        await settled();

        // Act
        twins.forget(early);
        twins.forget(late);
        twins.forget(failing);
        twins.forget(failing);
        lateLoading.resolve(lateTwin);
        failingLoading.reject(new Error("offline"));
        await settled();

        // Assert
        expect(earlyTwin.dispose).toHaveBeenCalledTimes(1);
        expect(lateTwin.dispose).toHaveBeenCalledTimes(1);
        expect(material.slots[0]).toBe(late);
        expect(fallBack).not.toHaveBeenCalled();
        expect(twins.shown(early)).toBe(early);
    });
});
