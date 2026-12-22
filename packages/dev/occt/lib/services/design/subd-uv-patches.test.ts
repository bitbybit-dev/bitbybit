import { describe, it, expect, beforeAll, vi } from "vitest";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { cubeCage, openBoxCage } from "./__test__/subd-cages";

type Document = Models.OCCT.DesignPartDocument;
type Look = Models.OCCT.DesignAppearance;

const base = new BaseBitByBit();
const MAPS: Models.OCCT.DesignMaps = { size: [1, 1], baseColor: { asset: "grain" } };
const BY_UV: Look = { maps: MAPS, mapping: { mode: "uv" } };
const CUBE_UVS: Inputs.Base.SubdUvs = { coordinates: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 2], [1, 2], [1, 3], [0, 3]] };
const KNOB_CENTRE: [number, number, number] = [20, 10, 10];
const SKETCH: Models.OCCT.DesignFeature = {
    id: "base", type: "sketch", on: { plane: "XY" }, start: [0, 0],
    pen: [{ type: "hLine", id: "bottom", length: 40 }, { type: "vLine", id: "right", length: 20 }, { type: "hLine", id: "top", length: -40 }, { type: "close", id: "left" }],
};

const documentOf = (half: number, features: Models.OCCT.DesignFeature[], appearance: Look, body = "lid"): Document => ({
    schemaVersion: 1,
    parameters: { s: half },
    assets: [{ id: "grain", uri: "textures/grain.png" }],
    features,
    parts: [{ id: "shown", body, appearance }],
});

const lid = (fields: Partial<Models.OCCT.DesignSubdCage> = { uvs: CUBE_UVS }): Models.OCCT.DesignSubdFeature => ({ id: "lid", type: "subd", cage: cubeCage("s", [0, 0, 0], fields) });

const knobbed = (half: number): Models.OCCT.DesignFeature[] => [
    SKETCH,
    { id: "block", type: "extrude", profile: "base", distance: 10 },
    { id: "knob", type: "subd", cage: cubeCage(half, KNOB_CENTRE, { uvs: CUBE_UVS }), body: "block", join: "cut" },
];

const networkOf = (cage: Inputs.Base.SubdCage): Inputs.Base.SubdPatches => base.subd.limit.toNurbsPatches({ cage, continuity: Inputs.Base.patchContinuityEnum.tangent });

const patchesByQuad = (cage: Inputs.Base.SubdCage): Map<string, Inputs.Base.NurbsSurface> => {
    const network = networkOf(cage);
    return new Map(network.uvPatches!.map((patch, index) => [network.quadIds[index]!, patch]));
};

const quadOf = (names: readonly string[], feature: string): string | undefined => names.map(name => name.split("@")[0]!.split(":")).find(parts => parts[0] === feature && parts.length === 3)?.[2];

const expectedPatches = (faceNames: string[][], feature: string, byQuad: Map<string, Inputs.Base.NurbsSurface>): Models.OCCT.DesignBuiltUvPatch[] => {
    const faces = new Map<string, number[]>();
    faceNames.forEach((names, face) => {
        const quad = quadOf(names, feature);
        if (quad !== undefined) {
            faces.set(quad, [...faces.get(quad) ?? [], face]);
        }
    });
    return [...faces].map(([quad, indexes]) => ({ indexes, patch: byQuad.get(quad)! })).sort((a, b) => a.indexes[0]! - b.indexes[0]!);
};

describe("the texture coordinate patches a design build hands the faces of cages", () => {
    let occt: OCCTService;
    let kernel: BitbybitOcctModule;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel, new OccHelper(kernel));
    }, 120_000);

    it("should hand each face a cage with texture coordinates made the patch of its quad when the part's look lays images by uv mapping", () => {
        // Arrange
        const document = documentOf(10, [lid()], BY_UV);
        const byQuad = patchesByQuad({ points: cubeCage(10).points as Inputs.Base.Point3[], faces: cubeCage(10).faces, uvs: CUBE_UVS });

        // Act
        const [part] = occt.design.build({ document }).parts;

        // Assert
        expect(part!.faceNames).toHaveLength(6);
        expect(part!.appearance?.uvPatches).toEqual(expectedPatches(part!.faceNames, "lid", byQuad));
        expect(part!.appearance?.uvPatches?.flatMap(entry => entry.indexes).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it("should mesh each face of a cage over its quad's own parameters, so a patch read at a mesh point's parameters reads where the surface has that point", () => {
        // Arrange
        const document = documentOf(15, [lid()], BY_UV);
        const network = networkOf({ points: cubeCage(15).points as Inputs.Base.Point3[], faces: cubeCage(15).faces, uvs: CUBE_UVS });
        const [part] = occt.design.build({ document }).parts;

        // Act
        const mesh = occt.shapeToMesh({ shape: part!.shape, precision: 0.5, adjustYtoZ: false });

        // Assert
        mesh.faceList.forEach(face => {
            const quad = quadOf(part!.faceNames[face.faceIndex]!, "lid")!;
            const patch = network.patches[network.quadIds.indexOf(quad)]!;
            const placed = Array.from({ length: face.uvs.length / 2 }, (_, at) => base.nurbs.surface.pointAt({ surface: patch, u: face.uvs[at * 2]!, v: face.uvs[at * 2 + 1]! }));
            expect(face.uvs.length).toBeGreaterThan(0);
            placed.forEach((point, at) => point.forEach((value, axis) => expect(value).toBeCloseTo(face.vertexCoord[at * 3 + axis]!, 6)));
        });
    });

    it("should hand the faces a pattern copies from a cage's faces the patch of the quad they were copied from", () => {
        // Arrange
        const row: Models.OCCT.DesignFeature = { id: "row", type: "linearPattern", body: "lid", direction: [1, 0, 0], spacing: 30, count: 2 };
        const document = documentOf(10, [lid(), row], BY_UV);
        const byQuad = patchesByQuad({ points: cubeCage(10).points as Inputs.Base.Point3[], faces: cubeCage(10).faces, uvs: CUBE_UVS });

        // Act
        const built = occt.design.build({ document });
        const [part] = built.parts;

        // Assert
        expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
        expect(part!.faceNames).toHaveLength(12);
        expect(part!.appearance?.uvPatches).toEqual(expectedPatches(part!.faceNames, "lid", byQuad));
        expect(part!.appearance?.uvPatches?.map(entry => entry.indexes.length)).toEqual([2, 2, 2, 2, 2, 2]);
    });

    it("should hand the patches when only a face entry lays images by uv mapping, and none when no look does or the cage has no texture coordinates", () => {
        // Arrange
        const onFaces: Look = { faces: [{ faces: { of: "lid", role: "surface", from: "f1" }, maps: MAPS, mapping: { mode: "uv" } }] };
        const byBox: Look = { maps: MAPS, mapping: { mode: "box" } };

        // Act
        const [faceEntry] = occt.design.build({ document: documentOf(11, [lid()], onFaces) }).parts;
        const [boxed] = occt.design.build({ document: documentOf(12, [lid()], byBox) }).parts;
        const [bare] = occt.design.build({ document: documentOf(13, [lid({})], BY_UV) }).parts;

        // Assert
        expect(faceEntry!.appearance?.uvPatches).toHaveLength(6);
        expect(boxed!.appearance).not.toHaveProperty("uvPatches");
        expect(bare!.appearance).not.toHaveProperty("uvPatches");
    });

    it("should keep the patch of every face of a cage a cut leaves in another body, and give the other body's faces none", () => {
        // Arrange
        const document = documentOf(5, knobbed(5), BY_UV, "block");
        const knob = cubeCage(5, KNOB_CENTRE);
        const byQuad = patchesByQuad({ points: knob.points as Inputs.Base.Point3[], faces: knob.faces, uvs: CUBE_UVS });

        // Act
        const built = occt.design.build({ document });
        const [part] = built.parts;

        // Assert
        expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
        const listed = part!.appearance!.uvPatches!;
        expect(listed).toEqual(expectedPatches(part!.faceNames, "knob", byQuad));
        expect(listed.length).toBeGreaterThan(0);
        expect(listed.flatMap(entry => entry.indexes).every(face => part!.faceNames[face]!.some(name => name.startsWith("knob:")))).toBe(true);
        expect(part!.faceNames.some(names => names.every(name => !name.startsWith("knob:")))).toBe(true);
    });

    it("should hand each build patches of its own, so changing one changes no later build's", () => {
        // Arrange
        const document = documentOf(14, [lid()], BY_UV);
        const first = occt.design.build({ document });
        const handed = structuredClone(first.parts[0]!.appearance!.uvPatches);

        // Act
        first.parts[0]!.appearance!.uvPatches![0]!.patch.poles[0]![0]![0] = 99;
        const again = occt.design.build({ document });

        // Assert
        expect(again.report.map(entry => entry.cached)).toEqual([true]);
        expect(again.parts[0]!.appearance!.uvPatches).toEqual(handed);
    });

    describe("in a build that makes the cage's feature no more", () => {
        const ROW: Models.OCCT.DesignFeature = { id: "row", type: "linearPattern", body: "lid", direction: [1, 0, 0], spacing: 60, count: 2 };
        const SCALED: Look = { maps: { ...MAPS, size: [2, 2] }, mapping: { mode: "uv" } };
        const freshService = (): OCCTService => new OCCTService(kernel, new OccHelper(kernel));

        it("should keep the patches when a later feature's body is kept, so the cage's own feature is passed over", () => {
            // Arrange
            const service = freshService();
            const first = service.design.build({ document: documentOf(16, [lid(), ROW], BY_UV) });

            // Act
            const again = service.design.build({ document: documentOf(16, [lid(), ROW], SCALED) });

            // Assert
            expect(again.report.map(entry => entry.cached)).toEqual([true, true]);
            expect(first.parts[0]!.appearance!.uvPatches).toHaveLength(6);
            expect(again.parts[0]!.appearance!.uvPatches).toEqual(first.parts[0]!.appearance!.uvPatches);
        });

        it.each([
            { from: "the thickening itself", later: [] },
            { from: "a later feature that copies it", later: [ROW] },
        ])("should not fit the second skin of a kept thickening again when only a look of $from by uv mapping changes", ({ later }) => {
            // Arrange
            const shell: Models.OCCT.DesignSubdFeature = { id: "shell", type: "subd", construction: true, cage: openBoxCage(10) };
            const wall: Models.OCCT.DesignSubdThickenFeature = { id: "lid", type: "subdThicken", source: "shell", thickness: 1, evenThickness: true };
            const service = freshService();
            const fit = vi.spyOn(kernel, "SubdFitToOffset");
            const first = service.design.build({ document: documentOf(19, [shell, wall, ...later], BY_UV) });
            const made = fit.mock.calls.length;

            // Act
            const again = service.design.build({ document: documentOf(19, [shell, wall, ...later], SCALED) });
            const fitted = fit.mock.calls.length;
            fit.mockRestore();

            // Assert
            expect(first.report.map(entry => entry.status)).toEqual(["ok", "ok", ...later.map(() => "ok")]);
            expect(again.report.every(entry => entry.cached)).toBe(true);
            expect([made, fitted]).toEqual([1, 1]);
            expect(again.parts[0]!.appearance).not.toHaveProperty("uvPatches");
        });

        it.each([
            { from: "a cage", features: [lid()] },
            { from: "a cage a later feature copies", features: [lid(), ROW] },
            { from: "a cage with its own continuity and levels", features: [{ ...lid(), continuity: "position", levels: 2 } satisfies Models.OCCT.DesignSubdFeature] },
        ])("should work the patches out again for a body from $from that the caller supplies", ({ features }) => {
            // Arrange
            const document = documentOf(17, features, BY_UV);
            const [made] = freshService().design.build({ document }).parts;

            // Act
            const [part] = freshService().design.build({ document, outcomes: [{ hash: made!.shapeHash, shape: made!.shape, names: made!.faceNames }] }).parts;

            // Assert
            expect(made!.appearance!.uvPatches!.length).toBeGreaterThan(0);
            expect(part!.appearance!.uvPatches).toEqual(made!.appearance!.uvPatches);
        });

        it("should hand no patches for a supplied body from a cage without texture coordinates", () => {
            // Arrange
            const document = documentOf(18, [lid({})], BY_UV);
            const [made] = freshService().design.build({ document }).parts;

            // Act
            const [part] = freshService().design.build({ document, outcomes: [{ hash: made!.shapeHash, shape: made!.shape, names: made!.faceNames }] }).parts;

            // Assert
            expect(part!.appearance).not.toHaveProperty("uvPatches");
        });
    });
});
