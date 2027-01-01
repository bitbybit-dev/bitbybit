import { describe, it, expect, beforeAll } from "vitest";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { CUBE_FACES, openBoxCage } from "./__test__/subd-cages";
import { DesignCache } from "./cache";
import { runDesign } from "./runner";
import { evenSkin } from "./subd-thicken-even";

type Document = Models.OCCT.DesignPartDocument;
type Part = Models.OCCT.DesignBuiltPart<TopoDS_Shape>;
type Built = Models.OCCT.DesignBuildResult<TopoDS_Shape>;
type Subd = Models.OCCT.DesignSubdFeature;
type Thicken = Models.OCCT.DesignSubdThickenFeature;

const base = new BaseBitByBit();

const shell = (fields: Partial<Subd> = {}): Subd => ({ id: "shell", type: "subd", cage: openBoxCage("s", { tags: { visor: [CUBE_FACES.front] } }), construction: true, ...fields });

const helmet = (fields: Partial<Thicken> = {}): Thicken => ({ id: "helmet", type: "subdThicken", source: "shell", thickness: "t", ...fields });

const sized = (s: number, t: number | string, ...features: Models.OCCT.DesignFeature[]): Document => ({ schemaVersion: 1, parameters: { s, t }, features });

const thickened = (half: number, thickness: number, side = Inputs.Base.thickenSideEnum.inside): Inputs.Base.SubdCage =>
    base.subd.edit.thicken({ cage: openBoxCage(half) as Inputs.Base.SubdCage, thickness, side });

describe("thickened subdivision bodies in design documents", () => {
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
    const limitVolume = (cage: Inputs.Base.SubdCage): number => Math.abs(base.mesh.signedVolume({ mesh: base.mesh.fromIndexed({ mesh: base.subd.limit.toMesh({ cage, level: 5 }) }) }));
    const statuses = (built: Built): string[] => built.report.map(entry => entry.status);
    const solidOf = (built: Built): Part => built.parts.find(part => part.id === "helmet")!;

    it("should thicken a construction's cage into a valid solid, the only part, holding the thickened cage's volume, its faces named outer, inner and rim from their cage faces and by the source's tags", () => {
        // Arrange
        const document = sized(10, 1, shell(), helmet());

        // Act
        const built = occt.design.build({ document });

        // Assert
        const part = solidOf(built);
        expect(statuses(built)).toEqual(["ok", "ok"]);
        expect(built.parts.map(each => each.id)).toEqual(["helmet"]);
        expect(typeOf(part)).toBe(Inputs.OCCT.shapeTypeEnum.solid);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(Math.abs(volume(part) / limitVolume(thickened(10, 1)) - 1)).toBeLessThan(0.005);
        expect(part.faceNames).toHaveLength(14);
        expect([facesNamed(part, "helmet:outer"), facesNamed(part, "helmet:inner"), facesNamed(part, "helmet:rim")].map(faces => faces.length)).toEqual([5, 5, 4]);
        expect(facesNamed(part, "helmet:visor")).toEqual(facesNamed(part, `helmet:outer:${CUBE_FACES.front}`));
        const bottom = facesNamed(part, `helmet:outer:${CUBE_FACES.bottom}`);
        const bottomCopy = facesNamed(part, `helmet:inner:${CUBE_FACES.bottom}.t`);
        expect([bottom, bottomCopy].map(faces => faces.length)).toEqual([1, 1]);
        const gap = middleOf(part, bottomCopy[0]!)[2] - middleOf(part, bottom[0]!)[2];
        expect(gap).toBeGreaterThan(0.8);
        expect(gap).toBeLessThan(1.1);
    });

    it("should run a rim loop on both skins, its faces taking the role and the tags of the face they came from, and fail at the rim loop when it is as wide as the faces beside the border", () => {
        // Arrange
        const looped = sized(10, 1, shell(), helmet({ rimLoop: "t * 2" }));
        const wide = sized(10, 1, shell(), helmet({ rimLoop: 20 }));

        // Act
        const built = occt.design.build({ document: looped });
        const refused = occt.design.build({ document: wide });

        // Assert
        const part = solidOf(built);
        expect(statuses(built)).toEqual(["ok", "ok"]);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(Math.abs(volume(part) / limitVolume(base.subd.edit.thicken({ cage: openBoxCage(10) as Inputs.Base.SubdCage, thickness: 1, rimLoop: 2 })) - 1)).toBeLessThan(0.005);
        expect([facesNamed(part, "helmet:outer"), facesNamed(part, "helmet:inner"), facesNamed(part, "helmet:rim")].map(faces => faces.length)).toEqual([9, 9, 4]);
        const strip = part.faceNames.flat().filter(name => new RegExp(`^helmet:outer:${CUBE_FACES.front}\\.i\\d$`).test(name));
        expect(strip).toHaveLength(1);
        expect(facesNamed(part, "helmet:visor")).toEqual([...facesNamed(part, `helmet:outer:${CUBE_FACES.front}`), ...facesNamed(part, strip[0]!)].sort((a, b) => a - b));
        expect(facesNamed(part, `helmet:inner:${strip[0]!.slice("helmet:outer:".length)}.t`)).toHaveLength(1);
        expect(statuses(refused)).toEqual(["ok", "failed"]);
        expect(refused.report[1]!.messages).toEqual([expect.stringMatching(/^\/features\/1\/rimLoop: A loop 20 in from the open edge would turn face "[^"]+" over: the faces beside the edge are narrower than that there\.$/)]);
    });

    it("should rebuild its solid from the source's cage when its points move, and take both from the cache while they stay", () => {
        // Arrange
        const at = (half: number): Document => sized(half, 1, shell({ cage: openBoxCage(half) }), helmet());

        // Act
        const first = occt.design.build({ document: at(9) });
        const again = occt.design.build({ document: at(9) });
        const moved = occt.design.build({ document: at(11) });

        // Assert
        expect(first.report.map(entry => entry.cached)).toEqual([false, false]);
        expect(again.report.map(entry => entry.cached)).toEqual([true, true]);
        expect(moved.report.map(entry => entry.cached)).toEqual([false, false]);
        expect(Math.abs(volume(solidOf(first)) / limitVolume(thickened(9, 1)) - 1)).toBeLessThan(0.005);
        expect(Math.abs(volume(solidOf(moved)) / limitVolume(thickened(11, 1)) - 1)).toBeLessThan(0.005);
        expect(occt.shapeFix.isValid({ shape: solidOf(moved).shape })).toBe(true);
    });

    it("should take its thickness from an expression of the parameters, and fail at the thickness when it gives 0", () => {
        // Arrange
        const document = sized(8, 3, shell(), helmet({ thickness: "t / 2" }));

        // Act
        const thick = occt.design.build({ document });
        const thin = occt.design.build({ document, parameters: { t: 1 } });
        const none = occt.design.build({ document, parameters: { t: 0 } });

        // Assert
        expect(Math.abs(volume(solidOf(thick)) / limitVolume(thickened(8, 1.5)) - 1)).toBeLessThan(0.005);
        expect(Math.abs(volume(solidOf(thin)) / limitVolume(thickened(8, 0.5)) - 1)).toBeLessThan(0.005);
        expect(statuses(none)).toEqual(["ok", "failed"]);
        expect(none.report[1]!.messages).toEqual(["/features/1/thickness: `thickness` must be a finite number above 0; it is 0."]);
        expect(none.parts).toEqual([]);
    });

    it.each([
        [Inputs.Base.thickenSideEnum.inside, "outer", "inner"],
        [Inputs.Base.thickenSideEnum.outside, "inner", "outer"],
        [Inputs.Base.thickenSideEnum.both, "outer", "inner"],
    ])("should grow the second skin %s, the faces kept from the source naming the %s skin and their copies the %s, into a valid solid of the thickened cage's volume", (side, kept, added) => {
        // Arrange
        const document = sized(10, 1, shell(), helmet({ side }));

        // Act
        const built = occt.design.build({ document });

        // Assert
        const part = solidOf(built);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(Math.abs(volume(part) / limitVolume(thickened(10, 1, side)) - 1)).toBeLessThan(0.005);
        expect(facesNamed(part, `helmet:${kept}:${CUBE_FACES.bottom}`)).toHaveLength(1);
        expect(facesNamed(part, `helmet:${added}:${CUBE_FACES.bottom}.t`)).toHaveLength(1);
    });

    it.each([Inputs.Base.thickenSideEnum.inside, Inputs.Base.thickenSideEnum.outside])("should fit the second skin %s to an even thickness when asked, into a valid solid named as the copied one, holding the volume of the cage it lists", (side) => {
        // Arrange
        const copied = sized(10, 1, shell(), helmet({ side }));
        const even = sized(10, 1, shell(), helmet({ side, evenThickness: true }));

        // Act
        const plain = solidOf(occt.design.build({ document: copied }));
        const fitted = occt.design.build({ document: even, cages: true });

        // Assert
        const part = solidOf(fitted);
        const cage = fitted.cages!.find(entry => entry.id === "helmet")!.cage;
        expect(statuses(fitted)).toEqual(["ok", "ok"]);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(part.faceNames).toEqual(plain.faceNames);
        expect(cage.points).toEqual(evenSkin({ base, occ: kernel, notes: [] }, thickened(10, 1, side), 1).points);
        expect(Math.abs(volume(part) / limitVolume(cage) - 1)).toBeLessThan(0.005);
        expect(Math.abs(volume(part) / volume(plain) - 1)).toBeGreaterThan(0.02);
    });

    it("should leave the source's surface body beside the solid when the source is no construction, and join the solid to a body it names", () => {
        // Arrange
        const beside = sized(10, 1, shell({ construction: false }), helmet());
        const block: Models.OCCT.DesignFeature[] = [
            { id: "base", type: "sketch", on: { plane: "XY", offset: -30 }, pen: [{ type: "hLine", length: 40 }, { type: "vLine", length: 20 }, { type: "hLine", length: -40 }, { type: "close" }] },
            { id: "block", type: "extrude", profile: "base", distance: 4 },
        ];
        const joined = sized(10, 1, shell(), ...block, helmet({ body: "block", join: "add" }));

        // Act
        const both = occt.design.build({ document: beside });
        const one = occt.design.build({ document: joined });

        // Assert
        expect(both.parts.map(part => [part.id, typeOf(part)])).toEqual([["shell", Inputs.OCCT.shapeTypeEnum.shell], ["helmet", Inputs.OCCT.shapeTypeEnum.solid]]);
        expect(statuses(one)).toEqual(["ok", "ok", "ok", "ok"]);
        expect(one.parts.map(part => part.id)).toEqual(["block"]);
        expect(occt.shapeFix.isValid({ shape: one.parts[0]!.shape })).toBe(true);
        expect(facesNamed(one.parts[0]!, "helmet:outer")).toHaveLength(5);
        expect(facesNamed(one.parts[0]!, "helmet:rim").map(index => one.parts[0]!.faceNames[index])).toEqual([["helmet:rim", "helmet:rim:f2.r2", "helmet:rim:f3.r2", "helmet:rim:f4.r2", "helmet:rim:f5.r2"]]);
    });

    it("should list the cages of a construction and of the thickening, and skip the thickening when its source is suppressed or failed", () => {
        // Arrange
        const listed = sized(10, 1, shell(), helmet());
        const suppressed = sized(10, 1, shell({ suppressed: true }), helmet());
        const failing = sized(10, 1, shell({ cage: openBoxCage("s", { creases: [{ a: "p0", b: "p1", sharpness: "s - 20" }] }) }), helmet());

        // Act
        const cages = occt.design.build({ document: listed, cages: true }).cages ?? [];
        const withoutSource = occt.design.build({ document: suppressed });
        const afterFailure = occt.design.build({ document: failing });

        // Assert
        expect(cages.map(entry => [entry.id, entry.cage.faces.length])).toEqual([["shell", 5], ["helmet", 14]]);
        expect(cages[1]!.cage.tags?.["rim"]).toHaveLength(4);
        expect(statuses(withoutSource)).toEqual(["suppressed", "skipped"]);
        expect(withoutSource.report[1]!.messages).toEqual(["cage \"shell\" was suppressed"]);
        expect(statuses(afterFailure)).toEqual(["failed", "skipped"]);
        expect(afterFailure.report[1]!.messages).toEqual(["cage \"shell\" failed earlier"]);
    });

    it("should carry the source cage's texture coordinates into the thickened cage, each copied point taking its source's", () => {
        // Arrange
        const coordinates: Inputs.Base.Point2[] = openBoxCage(1).points.map((_, index) => [index, 2]);
        const textured = shell({ cage: openBoxCage("s", { tags: { visor: [CUBE_FACES.front] }, uvs: { coordinates } }) });

        // Act
        const cages = occt.design.build({ document: sized(12, 1, textured, helmet()), cages: true }).cages ?? [];

        // Assert
        expect(cages.map(entry => entry.cage.uvs)).toEqual([{ coordinates }, { coordinates: [...coordinates, ...coordinates] }]);
    });

    it("should refuse a freeform face on a thickened face when the build reaches it, naming the cage of the source that shapes it", () => {
        // Arrange
        const bulge: Models.OCCT.DesignFreeformFaceFeature = { id: "bulge", type: "freeformFace", body: "helmet", face: { of: "helmet", role: "visor" }, moves: [{ at: [1, 1], by: [0, 0, 1] }] };
        const document = sized(10, 1, shell(), helmet(), bulge);

        // Act
        const report = runDesign(document, {}, { occt, occ: kernel, och, base, cache: new DesignCache(0) }).report.map(entry => [entry.id, entry.status, entry.messages]);

        // Assert
        expect(report).toEqual([
            ["shell", "ok", []],
            ["helmet", "ok", []],
            ["bulge", "failed", ["/features/2/face: this face follows the cage of \"shell\": move the cage's points to shape it, rather than a freeform face"]],
        ]);
    });

    it("should refuse to build a thickening whose source is no earlier feature that makes a cage", () => {
        // Arrange
        const document = sized(10, 1, helmet({ source: "nothing" }));

        // Act
        const build = (): Built => occt.design.build({ document });

        // Assert
        expect(build).toThrow("/features/0/source: \"nothing\" is not an earlier feature: name the subd feature whose cage this one takes");
    });
});
