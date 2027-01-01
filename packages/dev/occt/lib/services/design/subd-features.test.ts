import { describe, it, expect, beforeAll } from "vitest";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { DesignCache } from "./cache";
import { runDesign } from "./runner";
import { CUBE_DIRECTIONS, CUBE_FACES, CUBE_TOP_EDGES, cubeCage, flatCage, prismCage } from "./__test__/subd-cages";

type Document = Models.OCCT.DesignPartDocument;
type Part = Models.OCCT.DesignBuiltPart<TopoDS_Shape>;
type Feature = Models.OCCT.DesignSubdFeature;

const base = new BaseBitByBit();

const BLOCK_VOLUME = 40 * 20 * 10;

const PRISM_BOTTOM_CORNERS: Inputs.Base.Point3[] = [[0, 0, 0], [0, 10, 0], [10, 0, 0]];

const lid = (fields: Partial<Feature> = {}): Feature => ({ id: "lid", type: "subd", cage: cubeCage("s", [0, 0, 0], { tags: { top: [CUBE_FACES.top] } }), ...fields });

const sized = (s: number, ...features: Models.OCCT.DesignFeature[]): Document => ({ schemaVersion: 1, parameters: { s, sharp: 3 }, features });

const onBlock = (...extra: Models.OCCT.DesignFeature[]): Document => ({
    schemaVersion: 1,
    features: [
        { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: 40 }, { type: "vLine", length: 20 }, { type: "hLine", length: -40 }, { type: "close" }] },
        { id: "block", type: "extrude", profile: "base", distance: 10 },
        ...extra,
    ],
});

describe("subdivision bodies in design documents", () => {
    let kernel: BitbybitOcctModule;
    let och: OccHelper;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        och = new OccHelper(kernel);
        occt = new OCCTService(kernel, och);
    }, 120_000);

    const facesNamed = (part: Part, name: string): number[] => part.faceNames.flatMap((names, index) => names.includes(name) ? [index] : []);
    const volume = (part: Part): number => occt.shapes.solid.getSolidVolume({ shape: part.shape });
    const typeOf = (part: Part): Inputs.OCCT.shapeTypeEnum => occt.shapes.shape.getShapeType({ shape: part.shape });
    const middleOf = (part: Part, index: number): Inputs.Base.Point3 => {
        const face = occt.shapes.face.getFace({ shape: part.shape, index });
        try {
            return occt.shapes.face.pointOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });
        } finally {
            face.delete();
        }
    };
    const limitVolume = (cage: Models.OCCT.DesignSubdCage): number => Math.abs(base.mesh.signedVolume({ mesh: base.mesh.fromIndexed({ mesh: base.subd.limit.toMesh({ cage: cage as Inputs.Base.SubdCage, level: 5 }) }) }));
    const statuses = (built: Models.OCCT.DesignBuildResult<TopoDS_Shape>): string[] => built.report.map(entry => entry.status);
    const failure = (document: Document): string[] => occt.design.build({ document }).report.find(entry => entry.status === "failed")?.messages ?? [];
    const runFailure = (document: Document): string[] => runDesign(document, {}, { occt, occ: kernel, och, base, cache: new DesignCache(0) }).report.find(entry => entry.status === "failed")?.messages ?? [];

    it("should make a closed cage into a valid solid with a face for each cage face where that face is, named by the tag holding it or surface", () => {
        // Arrange
        const document = sized(10, lid());
        const written = JSON.stringify(document);

        // Act
        const built = occt.design.build({ document });

        // Assert
        const part = built.parts[0]!;
        expect(statuses(built)).toEqual(["ok"]);
        expect(typeOf(part)).toBe(Inputs.OCCT.shapeTypeEnum.solid);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(Math.abs(volume(part) / limitVolume(cubeCage(10)) - 1)).toBeLessThan(0.005);
        expect(part.faceNames).toHaveLength(6);
        expect(facesNamed(part, "lid:top")).toEqual(facesNamed(part, "lid:top:f1"));
        expect(facesNamed(part, "lid:top")).toHaveLength(1);
        expect(facesNamed(part, "lid:surface")).toHaveLength(5);
        expect(part.faceNames[facesNamed(part, "lid:surface:f0")[0]!]).toEqual(["lid:surface", "lid:surface:f0"]);
        Object.entries(CUBE_FACES).forEach(([side, faceId]) => {
            const [index] = facesNamed(part, `lid:${side === "top" ? "top" : "surface"}:${faceId}`);
            const middle = middleOf(part, index!);
            const direction = base.vector.normalized({ vector: middle });
            expect(direction).toEqual(CUBE_DIRECTIONS[side as keyof typeof CUBE_FACES].map(value => expect.closeTo(value, 6)));
        });
        expect(JSON.stringify(document)).toBe(written);
    });

    it("should size the cage by expressions in its points and sharpen its creases by expressions in their sharpness", () => {
        // Arrange
        const creased = lid({ cage: cubeCage("s", [0, 0, 0], { creases: CUBE_TOP_EDGES.map(([a, b]) => ({ a, b, sharpness: "sharp" })) }) });

        // Act
        const [small, large, sharpened] = [sized(10, lid()), sized(20, lid()), sized(10, creased)].map(document => occt.design.build({ document }).parts[0]!);

        // Assert
        expect(volume(large!) / volume(small!)).toBeCloseTo(8, 6);
        expect(volume(sharpened!)).toBeGreaterThan(volume(small!) * 1.05);
        expect(occt.shapeFix.isValid({ shape: sharpened!.shape })).toBe(true);
    });

    it("should meet its faces at the continuity asked for, finer at more levels, keeping one face per cage face and refusing too few levels", () => {
        // Act
        const [tangent, position, least, finer] = [{}, { continuity: "position" as const }, { levels: 2 }, { levels: "s / 5 + 1" }].map(fields => occt.design.build({ document: sized(10, lid(fields)) }));
        const tooFew = runFailure(sized(10, lid({ levels: 1 })));

        // Assert
        const volumes = [tangent, position, least, finer].map(built => {
            expect(statuses(built!)).toEqual(["ok"]);
            expect(built!.parts[0]!.faceNames).toHaveLength(6);
            return volume(built!.parts[0]!);
        });
        const [smooth, touching, fewest, fine] = volumes;
        expect(Math.abs(touching! / smooth! - 1)).toBeLessThan(0.01);
        expect(touching).not.toBeCloseTo(smooth!, 3);
        expect(fewest).toBeCloseTo(smooth!, 9);
        expect(Math.abs(fine! / smooth! - 1)).toBeLessThan(0.005);
        expect(fine).not.toBeCloseTo(smooth!, 3);
        expect(tooFew).toEqual(["/features/0/levels: `levels` is 1, fewer than this cage needs: tangent continuity needs 2. Leave it out for the least."]);
    });

    it("should start a surface body from a cage with a border, and refuse to join one to a body", () => {
        // Arrange
        const sheet: Feature = { id: "sheet", type: "subd", cage: flatCage(10) };

        // Act
        const built = occt.design.build({ document: { schemaVersion: 1, features: [sheet] } });
        const joined = runFailure(onBlock({ ...sheet, body: "block" }));

        // Assert
        const part = built.parts[0]!;
        expect(statuses(built)).toEqual(["ok"]);
        expect(typeOf(part)).toBe(Inputs.OCCT.shapeTypeEnum.shell);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(part.faceNames).toEqual(["f0", "f1", "f2", "f3"].map(faceId => ["sheet:surface", `sheet:surface:${faceId}`]));
        expect(joined).toEqual(["/features/2/cage: the cage has a border, so its surface bounds no volume to join to a body: close the cage, or leave body out to start a surface body"]);
    });

    it("should add the smooth solid to a body or cut it away, the faces of both keeping their names", () => {
        // Arrange
        const knob = (join?: Feature["join"]): Feature => ({ id: "knob", type: "subd", cage: cubeCage(5, [20, 10, 10]), body: "block", ...(join === undefined ? {} : { join }) });

        // Act
        const [added, cut] = [knob(), knob("cut")].map(feature => occt.design.build({ document: onBlock(feature) }));

        // Assert
        [added, cut].forEach(built => {
            const part = built!.parts[0]!;
            expect(statuses(built!)).toEqual(["ok", "ok", "ok"]);
            expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
            expect(facesNamed(part, "knob:surface").length).toBeGreaterThan(0);
            expect(facesNamed(part, "block:side")).toHaveLength(4);
            expect(facesNamed(part, "block:start")).toHaveLength(1);
        });
        expect(volume(added!.parts[0]!)).toBeGreaterThan(BLOCK_VOLUME);
        expect(volume(cut!.parts[0]!)).toBeLessThan(BLOCK_VOLUME);
        expect(volume(added!.parts[0]!) - BLOCK_VOLUME).toBeCloseTo(BLOCK_VOLUME - volume(cut!.parts[0]!), 6);
    });

    it("should name the corner quads of a cage with a face of other than four sides by their face's id and by their own, each at its corner of its face", () => {
        // Act
        const built = occt.design.build({ document: { schemaVersion: 1, features: [{ id: "prism", type: "subd", cage: prismCage(10, 10) }] } });

        // Assert
        const part = built.parts[0]!;
        expect(statuses(built)).toEqual(["ok"]);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(part.faceNames).toHaveLength(3 + 3 + 3 * 4);
        expect(facesNamed(part, "prism:surface")).toHaveLength(18);
        expect(facesNamed(part, "prism:surface:f0")).toHaveLength(3);
        expect(facesNamed(part, "prism:surface:f2")).toHaveLength(4);
        expect(part.faceNames[facesNamed(part, "prism:surface:f0.2")[0]!]).toEqual(["prism:surface", "prism:surface:f0", "prism:surface:f0.2"]);
        expect(facesNamed(part, "prism:surface:f2.3")).toHaveLength(1);
        const middles = [0, 1, 2].map(slot => middleOf(part, facesNamed(part, `prism:surface:f0.${slot}`)[0]!));
        const nearestQuads = PRISM_BOTTOM_CORNERS.map(corner => {
            const distances = middles.map(middle => base.point.distance({ startPoint: middle, endPoint: corner }));
            return distances.indexOf(Math.min(...distances));
        });
        expect(nearestQuads).toEqual([0, 1, 2]);
    });

    it("should refuse to reshape a face a cage made when the build reaches a freeform face on it, after a join or a feature that renames its faces too", () => {
        // Arrange
        const top: Models.OCCT.DesignFaceReference = { of: "lid", role: "top" };
        const bulge = (body: string, face: Models.OCCT.DesignFaceReference): Models.OCCT.DesignFreeformFaceFeature => ({ id: "bulge", type: "freeformFace", body, face, moves: [{ at: [1, 1], by: [0, 0, 1] }] });
        const highest = (of: string, role: string): Models.OCCT.DesignFaceReference => ({ of, role, filter: { select: "extreme", direction: [0, 0, 1] }, count: 1 });
        const fixed: Models.OCCT.DesignFeature = { id: "fixed", type: "operation", operation: "occt.shapeFix.fixSolid", params: { shape: { body: "lid" } }, body: "lid" };
        const knob: Feature = { id: "knob", type: "subd", cage: cubeCage(5, [20, 10, 10]), body: "block" };

        // Act
        const [onCage, afterRenaming, afterJoin] = [
            sized(10, lid(), bulge("lid", top)),
            sized(10, lid(), fixed, bulge("lid", highest("fixed", "face"))),
            onBlock(knob, bulge("block", highest("knob", "surface"))),
        ].map(document => runDesign(document, {}, { occt, occ: kernel, och, base, cache: new DesignCache(0) }).report.map(entry => [entry.id, entry.status, entry.messages]));

        // Assert
        expect(onCage).toEqual([
            ["lid", "ok", []],
            ["bulge", "failed", ["/features/1/face: this face follows the cage of \"lid\": move the cage's points to shape it, rather than a freeform face"]],
        ]);
        expect(afterRenaming).toEqual([
            ["lid", "ok", []],
            ["fixed", "ok", []],
            ["bulge", "failed", ["/features/2/face: this face comes from \"fixed\", which made it from a body with faces that follow a subd cage and kept no names to tell them apart: a freeform face reshapes only faces no cage made"]],
        ]);
        expect(afterJoin).toEqual([
            ["base", "ok", []],
            ["block", "ok", []],
            ["knob", "ok", []],
            ["bulge", "failed", ["/features/3/face: this face follows the cage of \"knob\": move the cage's points to shape it, rather than a freeform face"]],
        ]);
    });

    it("should refuse a crease whose expression gives a sharpness below 0, at the cage and naming the crease", () => {
        // Arrange
        const flattened = lid({ cage: cubeCage("s", [0, 0, 0], { creases: [{ a: "p4", b: "p5", sharpness: "s - 20" }] }) });

        // Act
        const messages = failure(sized(10, flattened));

        // Assert
        expect(messages).toEqual(["/features/0/cage: `cage.creases[0].sharpness` must be a finite number from 0 to 10; it is -10."]);
    });
});
