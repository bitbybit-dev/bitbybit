import { describe, it, expect, beforeAll } from "vitest";
import initOpenCascade from "@bitbybit-dev/occt/bitbybit-dev-occt/bitbybit-dev-occt";
import { initializationComplete, onMessageInput } from "./occ-worker";

type Ref = { type: string; hash: number };
type Look = { color: string; faces: { indexes: number[]; color: string }[]; edges: { indexes: number[]; color: string }[] };
type Part = { shape: Ref; record: string; roles: Record<string, number[]>; frames: Record<string, unknown>; appearance?: Look };
type Report = { isSheet: boolean; problems: string[]; warnings: string[] };

const call = <R>(functionName: string, inputs: Record<string, unknown>): Promise<R> => new Promise<R>((resolve, reject) => {
    onMessageInput({ action: { functionName, inputs: { ...inputs } }, uid: functionName }, message => {
        if (message === "busy") {
            return;
        }
        const data = message as { result: R; error?: string };
        if (data.error) {
            reject(new Error(data.error));
        } else {
            resolve(data.result);
        }
    });
});

describe("sheet metal parts, through the worker", () => {
    beforeAll(async () => {
        initializationComplete(await initOpenCascade(), undefined, true);
    }, 120_000);

    const plate = async (): Promise<Part> => {
        const face = await call<Ref>("shapes.face.createRectangleFace", { width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
        return call<Part>("fabrication.sheetMetal.plate", { face, name: "base" });
    };

    it("should hand a part's shape back as a reference and take the part whole into the next operation", async () => {
        // Arrange
        const base = await plate();
        const insideFace = await call<Ref>("fabrication.sheetMetal.insideFace", { part: base, region: "base" });
        const edge = await call<Ref>("fabrication.sheetMetal.insideEdgeToward", { part: base, region: "base", direction: [1, 0, 0] });

        // Act
        const bracket = await call<Part>("fabrication.sheetMetal.flange", { part: base, insideFace, edge, length: 30 });

        // Assert
        expect(bracket.shape.type).toBe("occ-shape");
        expect(await call<string[]>("fabrication.sheetMetal.regionNames", { part: bracket })).toEqual(["base", "flange1"]);
        expect(Object.keys(bracket.roles)).toEqual(["end", "sides", "legEnds", "reliefs"]);
        expect(await call<Report>("fabrication.sheetMetal.check", { part: bracket })).toEqual({ isSheet: true, problems: [], warnings: [] });
    });

    it("should make a flange segment as plain data that a flange takes in its profile", async () => {
        // Arrange
        const base = await plate();
        const insideFace = await call<Ref>("fabrication.sheetMetal.insideFace", { part: base, region: "base" });
        const edge = await call<Ref>("fabrication.sheetMetal.insideEdgeToward", { part: base, region: "base", direction: [1, 0, 0] });
        const row = await call<Record<string, unknown>>("fabrication.sheetMetal.create.bendTableRow", { value: 0.4 });

        // Act
        const segment = await call<Record<string, unknown>>("fabrication.sheetMetal.create.flangeSegment", { angle: -90, length: 12 });
        const stepped = await call<Part>("fabrication.sheetMetal.flange", { part: base, insideFace, edge, length: 20, profile: [segment] });

        // Assert
        expect(row).toEqual({ thickness: 2, radius: 2, angle: 90, gives: "kFactor", value: 0.4 });
        expect(segment).toEqual({ angle: -90, length: 12 });
        expect(await call<string[]>("fabrication.sheetMetal.bendNames", { part: stepped })).toEqual(["flange1.b1", "flange1.b2"]);
    });

    it("should hand a colored part back under a reference of its own, its appearance whole, and draw its bend lines as wires", async () => {
        // Arrange
        const base = await plate();
        const insideFace = await call<Ref>("fabrication.sheetMetal.insideFace", { part: base, region: "base" });
        const edge = await call<Ref>("fabrication.sheetMetal.insideEdgeToward", { part: base, region: "base", direction: [1, 0, 0] });
        const bracket = await call<Part>("fabrication.sheetMetal.flange", { part: base, insideFace, edge, length: 30 });

        // Act
        const shown = await call<Part>("fabrication.sheetMetal.colorByKind", { part: bracket });
        const lines = await call<Ref[]>("fabrication.sheetMetal.bendLines", { part: shown });

        // Assert
        expect(shown.shape.hash).not.toBe(bracket.shape.hash);
        expect(shown.appearance?.faces.map(group => group.color)).toEqual(["#ffffff", "#9fb8d6"]);
        expect(shown.appearance?.edges[0]?.indexes).toHaveLength(4);
        expect(lines.map(line => line.type)).toEqual(["occ-shape", "occ-shape"]);
        expect(await call<number[]>("shapes.wire.getWiresLengths", { shapes: lines })).toEqual([expect.closeTo(60, 9), expect.closeTo(60, 9)]);
    });

    it("should reject with the kernel's own refusal", async () => {
        // Arrange
        const base = await plate();
        const insideFace = await call<Ref>("fabrication.sheetMetal.insideFace", { part: base, region: "base" });
        const edge = await call<Ref>("fabrication.sheetMetal.insideEdgeToward", { part: base, region: "base", direction: [1, 0, 0] });

        // Act
        const refused = call<Part>("fabrication.sheetMetal.hem", { part: base, insideFace, edge, style: "open" });

        // Assert
        await expect(refused).rejects.toThrow("fabrication.sheetMetal.hem: an open hem needs a gap greater than 0");
    });
});
