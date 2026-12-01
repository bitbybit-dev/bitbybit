import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import type { OCCTSheetMetal } from "./sheet-metal";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Part = Models.OCCT.SheetPart<TopoDS_Shape>;
type Point = Inputs.Base.Point3;
type FlangeInputs = Partial<Inputs.OCCT.SheetMetalFlangeDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge, TopoDS_Shape>>;

interface TestBend {
    id: string;
    direction: string;
    axis: { origin: Point; direction: Inputs.Base.Vector3 };
    span: [number, number];
    innerRadius: number;
    faces: { inner: number[]; outer: number[]; ends: number[] };
}

interface TestRecord {
    regions: { id: string; faces: { inside: number[]; outside: number[] } }[];
    bends: TestBend[];
    forms: { faces: number[] }[];
}

const THICKNESS = 2;
const PRECISION = 6;
const INSIDE = "#00aa00";
const OUTSIDE = "#aa0000";
const LOOK = { regionColor: "#ffffff", bendColor: "#9fb8d6", formColor: "#ff4400" };

describe("OCCT sheet metal, its sides colored", () => {
    let kernel: BitbybitOcctModule;
    let occHelper: OccHelper;
    let occt: OCCTService;
    let sheetMetal: OCCTSheetMetal;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occHelper = new OccHelper(kernel);
        occt = new OCCTService(kernel, occHelper);
        sheetMetal = occt.fabrication.sheetMetal;
    }, 120_000);

    const plate = (): Part => sheetMetal.plate({ face: occt.shapes.face.createRectangleFace({ width: 120, length: 80, center: [0, 0, 0], direction: [0, 1, 0] }), thickness: THICKNESS, name: "base" });
    const flanged = (part: Part, direction: Inputs.Base.Vector3, inputs: FlangeInputs): Part => sheetMetal.flange({ part, insideFace: sheetMetal.insideFace({ part, region: "base" }), edge: sheetMetal.insideEdgeToward({ part, region: "base", direction }), length: 20, ...inputs });
    const upAndDown = (): Part => {
        const up = flanged(plate(), [1, 0, 0], { name: "up" });
        const down = flanged(up, [-1, 0, 0], { name: "down", direction: Inputs.OCCT.sheetMetalBendDirectionEnum.down });
        return sheetMetal.form({ part: down, face: sheetMetal.insideFace({ part: down, region: "base" }), kind: Inputs.OCCT.sheetMetalFormEnum.louver, points: [[0, 0, 0]], along: [0, 0, 1], length: 30, width: 10, height: 4, name: "vent" });
    };
    const recordOf = (part: Part): TestRecord => JSON.parse(part.record) as TestRecord;
    const groupOf = (part: Part, color: string): number[] => part.appearance?.faces.find(group => group.color === color)?.indexes ?? [];
    const faceAt = (part: Part, index: number): TopoDS_Face => occt.shapes.face.getFace({ shape: part.shape, index });
    const middleOf = (part: Part, index: number): Point => occt.shapes.face.pointOnUV({ shape: faceAt(part, index), paramU: 0.5, paramV: 0.5 });
    const typeOf = (part: Part, index: number): string => kernel.GetFaceSurfaceType(faceAt(part, index));
    const offPlane = (part: Part, region: string, point: Point): number => {
        const frame = part.frames[region]!;
        return Math.abs(occHelper.base.vector.dot({ first: occHelper.base.vector.sub({ first: point, second: frame.origin }), second: frame.normal }));
    };
    const radiusAbout = (bend: TestBend, point: Point): number => {
        const along = (at: number): Point => occHelper.base.vector.add({ first: bend.axis.origin, second: occHelper.base.vector.mul({ vector: bend.axis.direction, scalar: at }) }) as Point;
        return occHelper.base.line.distanceToPoint({ line: { start: along(bend.span[0]), end: along(bend.span[1]) }, point });
    };
    const layerNear = (part: Part, record: TestRecord, index: number): number => {
        const region = record.regions.find(candidate => [...candidate.faces.inside, ...candidate.faces.outside].includes(index));
        if (region !== undefined) {
            return offPlane(part, region.id, middleOf(part, index));
        }
        const bend = record.bends.find(candidate => [...candidate.faces.inner, ...candidate.faces.outer].includes(index))!;
        const radius = radiusAbout(bend, middleOf(part, index));
        const towardTheTurn = bend.direction === "down" ? bend.innerRadius + THICKNESS : bend.innerRadius;
        return Math.abs(radius - towardTheTurn);
    };

    it("should paint the side the part bends up toward in the inside color and the other in the outside color, through a bend up and a bend down", () => {
        // Arrange
        const part = upAndDown();
        const record = recordOf(part);

        // Act
        const shown = sheetMetal.colorByKind({ part, insideColor: INSIDE, outsideColor: OUTSIDE });

        // Assert
        const inside = groupOf(shown, INSIDE);
        const outside = groupOf(shown, OUTSIDE);
        expect(record.bends.map(bend => bend.direction).sort()).toEqual(["down", "up"]);
        expect(inside.filter(index => typeOf(part, index) === "cylinder")).toHaveLength(2);
        expect(outside.filter(index => typeOf(part, index) === "cylinder")).toHaveLength(2);
        inside.forEach(index => expect(layerNear(part, record, index)).toBeCloseTo(0, PRECISION));
        outside.forEach(index => expect(layerNear(part, record, index)).toBeCloseTo(THICKNESS, PRECISION));
        expect(inside.filter(index => outside.includes(index))).toEqual([]);
    });

    it("should keep the bends' ends, the walls and the forms in their own colors under side colors", () => {
        // Arrange
        const part = upAndDown();
        const record = recordOf(part);
        const forms = record.forms.flatMap(form => form.faces).sort((a, b) => a - b);
        const ends = record.bends.flatMap(bend => bend.faces.ends).filter(index => !forms.includes(index)).sort((a, b) => a - b);

        // Act
        const shown = sheetMetal.colorByKind({ part, insideColor: INSIDE, outsideColor: OUTSIDE, wallColor: "#333333" });
        const plain = sheetMetal.colorByKind({ part, wallColor: "#333333" });

        // Assert
        expect(forms.length).toBeGreaterThan(0);
        expect(groupOf(shown, LOOK.formColor)).toEqual(forms);
        expect(groupOf(shown, LOOK.bendColor)).toEqual(ends);
        expect(groupOf(shown, "#333333")).toEqual(groupOf(plain, "#333333"));
        expect(groupOf(shown, LOOK.regionColor)).toEqual([]);
    });

    it("should leave the faces of a side with no color in the colors of their kinds", () => {
        // Arrange
        const part = upAndDown();
        const plain = sheetMetal.colorByKind({ part });

        // Act
        const shown = sheetMetal.colorByKind({ part, insideColor: INSIDE });

        // Assert
        const inside = groupOf(shown, INSIDE);
        expect(groupOf(shown, LOOK.regionColor)).toEqual(groupOf(plain, LOOK.regionColor).filter(index => !inside.includes(index)));
        expect(groupOf(shown, LOOK.bendColor)).toEqual(groupOf(plain, LOOK.bendColor).filter(index => !inside.includes(index)));
        expect(groupOf(shown, OUTSIDE)).toEqual([]);
    });

    it("should give exactly the look of the kinds when neither side has a color, left out or empty", () => {
        // Arrange
        const part = upAndDown();

        // Act
        const plain = sheetMetal.colorByKind({ part });
        const empty = sheetMetal.colorByKind({ part, insideColor: "", outsideColor: "" });

        // Assert
        expect(empty.appearance).toEqual(plain.appearance);
        expect(plain.appearance?.faces.map(group => group.color)).toEqual([LOOK.regionColor, LOOK.bendColor, LOOK.formColor]);
    });
});
