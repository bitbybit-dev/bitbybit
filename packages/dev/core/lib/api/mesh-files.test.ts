import { GlobalCDNProvider } from "@bitbybit-dev/base";
import { stlOfTriangles } from "@bitbybit-dev/base/lib/api/services/helpers/files/stl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeshFiles } from "./mesh-files";
import { ANSWERED_WITHIN_MS, MESH_FILE_MOST_BYTES, TRY_AGAIN_AFTER_MS } from "./mesh-files.constants";

const TRIANGLE = stlOfTriangles([[0, 0, 0, 1, 0, 0, 0, 1, 0]]);
const NOW = 1000;

describe("the files shapes are drawn from", () => {
    let files: MeshFiles;
    let warned: () => string[];

    const fetching = vi.fn<(address: string, options?: RequestInit) => Promise<Response>>();
    const answers = (status: number, body?: Uint8Array<ArrayBuffer>): void => { fetching.mockImplementation(() => Promise.resolve(new Response(body ?? null, { status }))); };

    beforeEach(() => {
        fetching.mockReset();
        vi.stubGlobal("fetch", fetching);
        vi.spyOn(Date, "now").mockReturnValue(NOW);
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        warned = () => warn.mock.calls.map(([said]) => String(said));
        files = new MeshFiles();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("should load a file once, however often it is asked for, and have its parts from then on", async () => {
        // Arrange
        answers(200, Uint8Array.from(TRIANGLE));

        // Act
        const asked = [files.ask("arm.stl", true), files.ask("arm.stl", false), files.ask("arm.stl", true)];
        const before = files.partsOf("arm.stl", undefined);
        await asked[0]!.settled;

        // Assert
        expect(fetching.mock.calls.map(([address]) => address)).toEqual(["arm.stl"]);
        expect(asked.every(file => file === asked[0])).toBe(true);
        expect(before).toEqual([]);
        expect(files.partsOf("arm.stl", undefined)).toHaveLength(1);
        expect(files.ask("arm.stl", true)).toBe(asked[0]);
        expect(warned()).toEqual([]);
    });

    it("should give a check for collisions its triangles once it is loaded, and load it when nothing has asked before", async () => {
        // Arrange
        answers(200, Uint8Array.from(TRIANGLE));

        // Act
        const before = files.meshesOf("arm.stl", undefined);
        await files.arrived("arm.stl");
        const meshes = files.meshesOf("arm.stl", undefined);

        // Assert
        expect(before).toBeUndefined();
        expect(meshes!.map(({ indices }) => indices)).toEqual([[0, 1, 2]]);
        expect(files.meshesOf("arm.stl", "elbow")).toBeUndefined();
        expect(fetching).toHaveBeenCalledTimes(1);
    });

    it("should tell a check for collisions that a file has failed", async () => {
        // Arrange
        answers(404);

        // Act
        await files.arrived("arm.stl");

        // Assert
        expect(files.meshesOf("arm.stl", undefined)).toBeUndefined();
    });

    it("should give up on a server that does not answer", async () => {
        // Arrange
        vi.useFakeTimers({ now: NOW });
        fetching.mockImplementation((_, { signal } = {}) => new Promise((_resolve, reject) => { signal!.addEventListener("abort", () => { reject(signal!.reason as Error); }); }));
        const silent = files.arrived("silent.stl");

        // Act
        await vi.advanceTimersByTimeAsync(ANSWERED_WITHIN_MS);
        await silent;

        // Assert
        expect(warned()).toEqual([expect.stringMatching(/silent\.stl could not be loaded: the server sent nothing for 30 seconds\./)]);
        vi.useRealTimers();
    });

    it("should wait for a file that takes long to come, and give up on one that stops halfway", async () => {
        // Arrange
        vi.useFakeTimers({ now: NOW });
        const sending: ReadableStreamDefaultController<Uint8Array>[] = [];
        fetching.mockImplementation((_, { signal } = {}) => {
            const body = new ReadableStream<Uint8Array>({
                start: (controller) => {
                    sending.push(controller);
                    signal!.addEventListener("abort", () => { controller.error(signal!.reason); });
                },
            });
            return Promise.resolve(new Response(body, { status: 200 }));
        });
        const bytes = Uint8Array.from(TRIANGLE);
        const almost = ANSWERED_WITHIN_MS - 1;
        const [slow, stalled] = [files.arrived("slow.stl"), files.arrived("stalled.stl")];
        await vi.advanceTimersByTimeAsync(0);

        // Act
        sending.forEach(controller => { controller.enqueue(bytes.slice(0, 50)); });
        await vi.advanceTimersByTimeAsync(almost);
        sending[0]!.enqueue(bytes.slice(50, 100));
        await vi.advanceTimersByTimeAsync(almost);
        sending[0]!.enqueue(bytes.slice(100));
        sending[0]!.close();
        await vi.advanceTimersByTimeAsync(0);
        await Promise.all([slow, stalled]);

        // Assert
        expect(files.partsOf("slow.stl", undefined)).toHaveLength(1);
        expect(files.partsOf("stalled.stl", undefined)).toEqual([]);
        expect(warned()).toEqual([expect.stringMatching(/stalled\.stl could not be loaded: the server sent nothing for 30 seconds\./)]);
        vi.useRealTimers();
    });

    it("should not read a file that says it is larger than one may be", async () => {
        // Arrange
        const over = new Response(Uint8Array.from(TRIANGLE), { headers: { "content-length": String(MESH_FILE_MOST_BYTES + 1) } });
        const most = new Response(Uint8Array.from(TRIANGLE), { headers: { "content-length": String(MESH_FILE_MOST_BYTES) } });
        fetching.mockImplementation(address => Promise.resolve(address === "over.stl" ? over : most));

        // Act
        await Promise.all([files.arrived("over.stl"), files.arrived("most.stl")]);

        // Assert
        expect([over.bodyUsed, files.partsOf("most.stl", undefined).length]).toEqual([false, 1]);
        expect(warned()).toEqual([expect.stringMatching(/over\.stl could not be loaded: it is larger than 256 MB\./)]);
    });

    it("should stop reading a file that goes on past the size one may have", async () => {
        // Arrange
        const piece = new Uint8Array(16_777_216);
        const [pull, cancel] = [vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => { controller.enqueue(piece); }), vi.fn()];
        fetching.mockImplementation(() => Promise.resolve(new Response(new ReadableStream<Uint8Array>({ pull, cancel }))));

        // Act
        await files.arrived("endless.stl");

        // Assert
        expect(cancel).toHaveBeenCalledTimes(1);
        expect(pull.mock.calls.length).toBeLessThanOrEqual(MESH_FILE_MOST_BYTES / piece.length + 2);
        expect(warned()).toEqual([expect.stringMatching(/endless\.stl could not be loaded: it is larger than 256 MB\./)]);
    });

    it("should find an address in Bitbybit's own library where that is served", async () => {
        // Arrange
        answers(200, Uint8Array.from(TRIANGLE));

        // Act
        await files.ask("bitbybit:robots/arm.glb", true).settled;

        // Assert
        expect(fetching.mock.calls.map(([address]) => address)).toEqual([`${GlobalCDNProvider.BITBYBIT_LIBRARY_URL}/robots/arm.glb`]);
    });

    it.each([
        ["an own file that is not there", "arm.glb", () => { answers(404); }, "The 3D shapes in arm.glb could not be loaded: the server answered 404. A link without its shape is drawn as lines, and how it moves does not change."],
        ["a file of the library that is gone", "bitbybit:robots/arm.glb", () => { answers(410); }, "Bitbybit has no 3D shapes to show at the moment (bitbybit:robots/arm.glb): the server answered 410. A link without its shape is drawn as lines, and how it moves does not change."],
        ["a network that is down", "arm.glb", () => { fetching.mockRejectedValue(new TypeError("Failed to fetch")); }, "The 3D shapes in arm.glb could not be loaded: Failed to fetch. A link without its shape is drawn as lines, and how it moves does not change."],
    ])("should warn once and throw nothing for %s", async (_, address, answering, said) => {
        // Arrange
        answering();

        // Act
        await files.ask(address, true).settled;
        await files.ask(address, true).settled;

        // Assert
        expect(files.partsOf(address, undefined)).toEqual([]);
        expect(warned()).toEqual([said]);
        expect(fetching).toHaveBeenCalledTimes(1);
    });

    it("should say what is wrong with a file that holds no shapes", async () => {
        // Arrange
        answers(200, new TextEncoder().encode("<html>moved</html>"));

        // Act
        await files.ask("arm.glb", true).settled;

        // Assert
        expect(warned()[0]).toContain("it has to be a glb, an STL, a Collada file or an OBJ");
    });

    it("should try a file again only a while after it failed, and only when it is asked for anew", async () => {
        // Arrange
        answers(503);
        await files.ask("arm.stl", true).settled;
        answers(200, Uint8Array.from(TRIANGLE));
        const triedAfter = async (waited: number, isAskedAnew: boolean): Promise<number> => {
            vi.mocked(Date.now).mockReturnValue(NOW + waited);
            await files.ask("arm.stl", isAskedAnew).settled;
            return fetching.mock.calls.length;
        };

        // Act
        const tries = [await triedAfter(TRY_AGAIN_AFTER_MS - 1, true), await triedAfter(TRY_AGAIN_AFTER_MS, false), await triedAfter(TRY_AGAIN_AFTER_MS, true)];

        // Assert
        expect(tries).toEqual([1, 1, 2]);
        expect(files.partsOf("arm.stl", undefined)).toHaveLength(1);
    });

    it("should name a part the file lacks once, with the names it has", async () => {
        // Arrange
        answers(200, Uint8Array.from(TRIANGLE));
        const file = files.ask("arm.stl", true);
        await file.settled;
        const { mesh, look } = file.parts![0]!;
        file.parts = [{ mesh, look, names: ["foot"] }, { mesh, look, names: ["hand", "finger"] }];

        // Act
        const found = ["hand", "tail", "tail", "finger"].map(part => files.partsOf("arm.stl", part).length);

        // Assert
        expect(found).toEqual([1, 0, 0, 1]);
        expect(warned()).toEqual(["arm.stl has no part named \"tail\": it has \"foot\", \"hand\" and \"finger\". A link without its shape is drawn as lines."]);
    });
});
