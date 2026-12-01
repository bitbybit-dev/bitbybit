import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../../occ-service";
import type { OCCTSheetMetal } from "./sheet-metal";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Part = Models.OCCT.SheetPart<TopoDS_Shape>;

interface TestRecord {
    regions: { id: string }[];
    bends: { id: string; regions: [string, string] }[];
    forms: { id: string; kind: string }[];
}

const THICKNESS = 2;
const WIDTH = 120;
const DEPTH = 80;
const FLANGE_PER_WIDTH = 3 * Math.PI + 16 * THICKNESS - 4 * THICKNESS;
const HEM_LENGTH = 8;
const HEM_REACH = 2.1;
const HEM_RADIUS = 0.1;
const HOLE_RADIUS = 6;
const SHARE = 1e-7;

describe("OCCT sheet metal gallery", () => {
    let occt: OCCTService;
    let sheetMetal: OCCTSheetMetal;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
        sheetMetal = occt.fabrication.sheetMetal;
    }, 120_000);

    const recordOf = (part: Part): TestRecord => JSON.parse(part.record) as TestRecord;
    const volumeOf = (part: Part): number => occt.shapes.solid.getSolidVolume({ shape: part.shape });

    it("should build a hemmed U-channel with a hole and a louver from names and directions alone, and find it a sheet", () => {
        // Arrange
        const face = occt.shapes.face.createRectangleFace({ width: WIDTH, length: DEPTH, center: [0, 0, 0], direction: [0, 1, 0] });
        const base = sheetMetal.plate({ face, thickness: THICKNESS, name: "base" });
        const front = sheetMetal.flange({ part: base, insideFace: sheetMetal.insideFace({ part: base, region: "base" }), edge: sheetMetal.insideEdgeToward({ part: base, region: "base", direction: [0, 0, 1] }), length: 20, name: "front" });
        const back = sheetMetal.flange({ part: front, insideFace: sheetMetal.insideFace({ part: front, region: "base" }), edge: sheetMetal.insideEdgeToward({ part: front, region: "base", direction: [0, 0, -1] }), length: 20, name: "back" });
        const hemmed = sheetMetal.hem({ part: back, insideFace: sheetMetal.insideFace({ part: back, region: "front" }), edge: sheetMetal.insideEdgeToward({ part: back, region: "front", direction: [0, 1, 0] }), length: HEM_LENGTH, name: "frontHem" });
        const hole = occt.shapes.wire.createCircleWire({ radius: HOLE_RADIUS, center: [0, 0, 0], direction: [0, 1, 0] });
        const drilled = sheetMetal.cut({ part: hemmed, face: sheetMetal.insideFace({ part: hemmed, region: "base" }), profiles: [hole] });
        const hemVolume = WIDTH * (-HEM_REACH * THICKNESS + 0.5 * Math.PI * ((HEM_RADIUS + THICKNESS) ** 2 - HEM_RADIUS ** 2) + (HEM_LENGTH - HEM_REACH) * THICKNESS);
        const drilledVolume = WIDTH * DEPTH * THICKNESS + 2 * WIDTH * FLANGE_PER_WIDTH + hemVolume - Math.PI * HOLE_RADIUS ** 2 * THICKNESS;

        // Act
        const channel = sheetMetal.form({ part: drilled, face: sheetMetal.insideFace({ part: drilled, region: "base" }), kind: Inputs.OCCT.sheetMetalFormEnum.louver, points: [[-30, 0, 0]], along: [1, 0, 0], length: 30, width: 10, height: 4, name: "vent" });

        // Assert
        expect(Math.abs(volumeOf(drilled) - drilledVolume)).toBeLessThan(SHARE * drilledVolume);
        expect(sheetMetal.regionNames({ part: channel })).toEqual(["base", "front", "back", "frontHem"]);
        expect(recordOf(channel).bends.map(bend => [bend.id, ...bend.regions])).toEqual([["front.b1", "base", "front"], ["back.b1", "base", "back"], ["frontHem.b1", "front", "frontHem"]]);
        expect(recordOf(channel).forms.map(form => [form.id, form.kind])).toEqual([["vent.1", "louver"]]);
        expect(sheetMetal.check({ part: channel })).toEqual({ isSheet: true, problems: [], warnings: [] });
    });

    it("should build a plate with rounded corners, a lance and a partial flange stiffened by gussets, and find it a sheet", () => {
        // Arrange
        const face = occt.shapes.face.createRectangleFace({ width: WIDTH, length: DEPTH, center: [0, 0, 0], direction: [0, 1, 0] });
        const base = sheetMetal.plate({ face, bendRadius: 3 });
        const rounded = sheetMetal.roundCorners({ part: base, insideFace: sheetMetal.insideFace({ part: base, region: "plate1" }), size: 4 });
        const lanced = sheetMetal.lance({ part: rounded, insideFace: sheetMetal.insideFace({ part: rounded, region: "plate1" }), from: [-10, 0, 0], to: [10, 0, 0], depth: 15 });
        const walled = sheetMetal.flange({ part: lanced, insideFace: sheetMetal.insideFace({ part: lanced, region: "plate1" }), edge: sheetMetal.insideEdgeToward({ part: lanced, region: "plate1", direction: [1, 0, 0] }), extentStart: 10, extentEnd: 10, relief: Inputs.OCCT.sheetMetalReliefEnum.obround });
        const [across] = sheetMetal.bendNames({ part: walled }).filter(name => name.startsWith("flange"));

        // Act
        const tray = sheetMetal.gusset({ part: walled, across: across!, positions: [15, 45] });

        // Assert
        expect(sheetMetal.regionNames({ part: tray })).toEqual(["plate1", "lance1", "flange1"]);
        expect(recordOf(tray).forms.map(form => form.id)).toEqual(["gusset1.1", "gusset1.2"]);
        expect(sheetMetal.check({ part: tray }).isSheet).toBe(true);
    });
});
