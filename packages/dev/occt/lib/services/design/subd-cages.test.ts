import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import { CUBE_FACES, CUBE_TOP_EDGES, cubeCage } from "./__test__/subd-cages";

type Document = Models.OCCT.DesignPartDocument;
type Feature = Models.OCCT.DesignSubdFeature;
type Built = Models.OCCT.DesignBuildResult<TopoDS_Shape>;

const CUBE_POINT_IDS = ["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7"];
const CUBE_FACE_IDS = ["f0", "f1", "f2", "f3", "f4", "f5"];
const HALF_SIDES = { listed: 10, named: 11, unasked: 12, cached: 13, cachedUnasked: 14, handedOut: 15, refused: 16, supplied: 17, suppliedShape: 18, textured: 19 } as const;
const MOVED_COORDINATE = 99;
const SHARPNESS_DROP = 20;
const CREASE_SHARPNESS = 2;
const SYMMETRY_HEIGHT = 4;
const SHARPER_CREASE = 3;
const TOO_FEW_LEVELS = 2;
const SMOOTH_NORMAL: Models.OCCT.DesignPoint = [1, 0, 0];
const CUBE_UVS: Models.OCCT.DesignSubdCage["uvs"] = { coordinates: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 2], [1, 2], [1, 3], [0, 3]] };

const lid = (fields: Partial<Models.OCCT.DesignSubdCage> = {}, feature: Partial<Feature> = {}): Feature => ({ id: "lid", type: "subd", cage: cubeCage("s", [0, 0, 0], fields), ...feature });

const fixedLid: Models.OCCT.DesignFeature = { id: "fixed", type: "operation", operation: "occt.shapeFix.fixSolid", params: { shape: { body: "lid" } }, body: "lid" };

const documentOf = (half: number, ...features: Models.OCCT.DesignFeature[]): Document => ({ schemaVersion: 1, parameters: { s: half, sharp: CREASE_SHARPNESS, lift: SYMMETRY_HEIGHT, lv: TOO_FEW_LEVELS }, features });

const creasedTop = (sharpness: Models.OCCT.DesignNumber): Models.OCCT.DesignSubdCrease[] => CUBE_TOP_EDGES.map(([a, b]) => ({ a, b, sharpness }));

describe("the cages a design build lists", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel, new OccHelper(kernel));
    }, 120_000);

    const reportOf = (built: Built): [string, string, boolean][] => built.report.map(entry => [entry.id, entry.status, entry.cached]);

    it("should list a subd feature's cage as the build read it, its expressions resolved through the parameters and its ids filled in", () => {
        // Arrange
        const document = documentOf(HALF_SIDES.listed, lid({ creases: creasedTop("sharp"), corners: ["p0"], tags: { top: [CUBE_FACES.top] }, symmetry: { origin: [0, 0, "lift"], normal: SMOOTH_NORMAL } }));
        const written = JSON.stringify(document);

        // Act
        const built = occt.design.build({ document, cages: true });

        // Assert
        expect(reportOf(built)).toEqual([["lid", "ok", false]]);
        expect(built.cages).toEqual([{
            id: "lid",
            cage: {
                points: cubeCage(HALF_SIDES.listed).points,
                faces: cubeCage(HALF_SIDES.listed).faces,
                pointIds: CUBE_POINT_IDS,
                faceIds: CUBE_FACE_IDS,
                creases: creasedTop(CREASE_SHARPNESS),
                corners: ["p0"],
                tags: { top: [CUBE_FACES.top] },
                symmetry: { origin: [0, 0, SYMMETRY_HEIGHT], normal: SMOOTH_NORMAL },
            },
        }]);
        expect(JSON.stringify(document)).toBe(written);
    });

    it("should keep the ids the document gives its points and faces", () => {
        // Arrange
        const pointIds = CUBE_POINT_IDS.map(id => `corner-${id}`);
        const faceIds = CUBE_FACE_IDS.map(id => `side-${id}`);

        // Act
        const built = occt.design.build({ document: documentOf(HALF_SIDES.named, lid({ pointIds, faceIds })), cages: true });

        // Assert
        expect(built.cages!.map(({ cage }) => [cage.pointIds, cage.faceIds])).toEqual([[pointIds, faceIds]]);
    });

    it("should leave the cages out when they are not asked for", () => {
        // Act
        const built = occt.design.build({ document: documentOf(HALF_SIDES.unasked, lid()) });

        // Assert
        expect("cages" in built).toBe(false);
    });

    it("should list an equal cage when a later build takes the feature's outcome from the cache, asked or not the first time, a later feature rewriting its body", () => {
        // Arrange
        const document = documentOf(HALF_SIDES.cached, lid(), fixedLid);
        const unasked = documentOf(HALF_SIDES.cachedUnasked, lid(), fixedLid);

        // Act
        const first = occt.design.build({ document, cages: true });
        const again = occt.design.build({ document, cages: true });
        const plain = occt.design.build({ document: unasked });
        const asked = occt.design.build({ document: unasked, cages: true });

        // Assert
        expect(reportOf(again)).toEqual([["lid", "ok", true], ["fixed", "ok", true]]);
        expect(again.cages).toEqual(first.cages);
        expect(first.cages!.map(listed => listed.id)).toEqual(["lid"]);
        expect(plain.cages).toBeUndefined();
        expect(reportOf(asked)).toEqual([["lid", "ok", true], ["fixed", "ok", true]]);
        expect(asked.cages!.map(({ cage }) => cage.points)).toEqual([cubeCage(HALF_SIDES.cachedUnasked).points]);
    });

    it("should list the cage of a subd feature whose outcome the caller supplies, read from the document, and again when a later build takes that outcome from the cache", () => {
        // Arrange
        const document = documentOf(HALF_SIDES.supplied, lid({ tags: { top: [CUBE_FACES.top] } }));
        const made = occt.design.build({ document, cages: true });
        const other = occt.design.build({ document: documentOf(HALF_SIDES.suppliedShape, lid()) }).parts[0]!;
        const opening = new OCCTService(kernel, new OccHelper(kernel));
        const outcomes = [{ hash: made.parts[0]!.shapeHash, shape: other.shape, names: other.faceNames }];
        const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });

        // Act
        const supplied = opening.design.build({ document, cages: true, outcomes });
        const again = opening.design.build({ document, cages: true });

        // Assert
        expect(volumeOf(supplied.parts[0]!.shape)).toBeCloseTo(volumeOf(other.shape), 6);
        expect(supplied.cages).toEqual(made.cages);
        expect(reportOf(again)).toEqual([["lid", "ok", true]]);
        expect(again.cages).toEqual(made.cages);
    });

    it("should hand each build cages of its own, so changing one changes no later build's", () => {
        // Arrange
        const document = documentOf(HALF_SIDES.handedOut, lid({ tags: { top: [CUBE_FACES.top] } }));
        const first = occt.design.build({ document, cages: true });
        const listed = structuredClone(first.cages);

        // Act
        first.cages![0]!.cage.points[0]![0] = MOVED_COORDINATE;
        first.cages![0]!.cage.pointIds![0] = "moved";
        first.cages![0]!.cage.tags!["top"]!.push(CUBE_FACES.bottom);
        const again = occt.design.build({ document, cages: true });

        // Assert
        expect(reportOf(again)).toEqual([["lid", "ok", true]]);
        expect(again.cages).toEqual(listed);
    });

    it("should list a cage's texture coordinates as the document gives them, and hand each build a copy of its own", () => {
        // Arrange
        const document = documentOf(HALF_SIDES.textured, lid({ uvs: CUBE_UVS }));
        const first = occt.design.build({ document, cages: true });

        // Act
        first.cages![0]!.cage.uvs!.coordinates[0]![0] = MOVED_COORDINATE;
        const again = occt.design.build({ document, cages: true });

        // Assert
        expect(reportOf(again)).toEqual([["lid", "ok", true]]);
        expect(again.cages![0]!.cage.uvs).toEqual(CUBE_UVS);
        expect(document.features[0]).toEqual(lid({ uvs: CUBE_UVS }));
    });

    it.each([
        ["for levels its creases cannot follow, given through a parameter", lid({ creases: creasedTop(SHARPER_CREASE) }, { levels: "lv" }), SHARPER_CREASE, `/features/0/levels: \`levels\` is ${TOO_FEW_LEVELS}, fewer than this cage needs: its sharpest crease, of sharpness ${SHARPER_CREASE}, needs ${SHARPER_CREASE}. Leave it out for the least.`],
        ["for a crease whose expression gives a sharpness below 0", lid({ creases: creasedTop(`s - ${SHARPNESS_DROP}`) }), HALF_SIDES.refused - SHARPNESS_DROP, `/features/0/cage: \`cage.creases[0].sharpness\` must be a finite number from 0 to 10; it is ${HALF_SIDES.refused - SHARPNESS_DROP}.`],
    ])("should still list the cage of a feature the build refuses %s", (_, feature, sharpness, message) => {
        // Act
        const built = occt.design.build({ document: documentOf(HALF_SIDES.refused, feature), cages: true });

        // Assert
        expect(built.report.map(entry => [entry.status, entry.messages])).toEqual([["failed", [message]]]);
        expect(built.cages!.map(({ id, cage }) => [id, cage.creases!.map(crease => crease.sharpness), cage.pointIds])).toEqual([["lid", creasedTop(sharpness).map(crease => crease.sharpness), CUBE_POINT_IDS]]);
    });
});
