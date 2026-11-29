import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import type { OCCTSheetMetal } from "./sheet-metal";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Part = Models.OCCT.SheetPart<TopoDS_Shape>;
type Point = Inputs.Base.Point3;
type FlangeInputs = Partial<Inputs.OCCT.SheetMetalFlangeDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge, TopoDS_Shape>>;

interface TestLayers {
    inside: number[];
    outside: number[];
}

interface TestRegion {
    id: string;
    faces: TestLayers;
}

interface TestBend {
    id: string;
    direction: string;
    regions: [string, string];
    axis: { origin: Point; direction: Inputs.Base.Vector3 };
    span: [number, number];
    innerRadius: number;
    innerRadiusEnd?: number;
    faces: { inner: number[]; outer: number[]; ends: number[] };
}

interface TestRecord {
    settings: Record<string, unknown>;
    regions: TestRegion[];
    bends: TestBend[];
    forms: { id: string; faces: number[] }[];
    formed?: TestRegion[];
}

interface ExpectedKinds {
    regions: number[];
    bends: number[];
    formed: number[];
    forms: number[];
}

const THICKNESS = 2;
const PRECISION = 6;
const STALE = "`part` holds a record that no longer matches its shape, as after a boolean or a transform outside the sheet metal operations; `fabrication.sheetMetal.check` says why.";
const LOOK = { regionColor: "#ffffff", bendColor: "#9fb8d6", formedColor: "#c6d2e0", formColor: "#ff4400", edgeColor: "#5f6773", tangentEdgeColor: "#5f6773" };

describe("OCCT sheet metal, shown", () => {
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

    const rectangle = (): TopoDS_Face => occt.shapes.face.createRectangleFace({ width: 120, length: 80, center: [0, 0, 0], direction: [0, 1, 0] });
    const plate = (inputs: Partial<Inputs.OCCT.SheetMetalPlateDto<TopoDS_Face>> = {}): Part => sheetMetal.plate({ face: rectangle(), thickness: THICKNESS, name: "base", ...inputs });
    const flanged = (part: Part, region: string, direction: Inputs.Base.Vector3, inputs: FlangeInputs = {}): Part => sheetMetal.flange({ part, insideFace: sheetMetal.insideFace({ part, region }), edge: sheetMetal.insideEdgeToward({ part, region, direction }), ...inputs });
    const recordOf = (part: Part): TestRecord => JSON.parse(part.record) as TestRecord;
    const bendOf = (part: Part, id: string): TestBend => recordOf(part).bends.find(bend => bend.id === id)!;
    const faceAt = (part: Part, index: number): TopoDS_Face => occt.shapes.face.getFace({ shape: part.shape, index });
    const typeOf = (part: Part, index: number): string => kernel.GetFaceSurfaceType(faceAt(part, index));
    const middleOf = (part: Part, index: number): Point => occt.shapes.face.pointOnUV({ shape: faceAt(part, index), paramU: 0.5, paramV: 0.5 });
    const endsOf = (wire: TopoDS_Wire): [Point, Point] => [occt.shapes.wire.startPointOnWire({ shape: wire }), occt.shapes.wire.endPointOnWire({ shape: wire })];
    const axisLineOf = (bend: TestBend): Inputs.Base.Line3 => ({
        start: occHelper.base.vector.add({ first: bend.axis.origin, second: occHelper.base.vector.mul({ vector: bend.axis.direction, scalar: bend.span[0] }) }) as Point,
        end: occHelper.base.vector.add({ first: bend.axis.origin, second: occHelper.base.vector.mul({ vector: bend.axis.direction, scalar: bend.span[1] }) }) as Point,
    });
    const radiusAbout = (bend: TestBend, point: Point): number => occHelper.base.line.distanceToPoint({ line: axisLineOf(bend), point });
    const alongAxis = (bend: TestBend, point: Point): number => occHelper.base.vector.dot({ first: occHelper.base.vector.sub({ first: point, second: bend.axis.origin }), second: bend.axis.direction });
    const reachAlong = (bend: TestBend, wire: TopoDS_Wire): number => {
        const [start, end] = endsOf(wire);
        return occHelper.base.vector.dot({ first: occHelper.base.vector.sub({ first: end, second: start }), second: bend.axis.direction });
    };
    const gapBetween = (first: TopoDS_Shape, second: TopoDS_Shape): number => {
        const [onFirst, onSecond] = occt.operations.closestPointsBetweenTwoShapes({ shape1: first, shape2: second });
        return occHelper.base.point.distance({ startPoint: onFirst, endPoint: onSecond });
    };
    const offPlane = (part: Part, region: string, point: Point): number => {
        const frame = part.frames[region]!;
        return occHelper.base.vector.dot({ first: occHelper.base.vector.sub({ first: point, second: frame.origin }), second: frame.normal });
    };
    const sorted = (indexes: number[]): number[] => [...new Set(indexes)].sort((a, b) => a - b);
    const expectedKindsOf = (record: TestRecord): ExpectedKinds => {
        const forms = sorted(record.forms.flatMap(form => form.faces));
        const bends = sorted(record.bends.flatMap(bend => [...bend.faces.inner, ...bend.faces.outer, ...bend.faces.ends])).filter(index => !forms.includes(index));
        const formed = sorted((record.formed ?? []).flatMap(region => [...region.faces.inside, ...region.faces.outside])).filter(index => !forms.includes(index) && !bends.includes(index));
        const regions = sorted(record.regions.flatMap(region => [...region.faces.inside, ...region.faces.outside])).filter(index => !forms.includes(index) && !bends.includes(index) && !formed.includes(index));
        return { regions, bends, formed, forms };
    };
    const groupOf = (part: Part, color: string): number[] => part.appearance?.faces.find(group => group.color === color)?.indexes ?? [];
    const inputRefusalOf = (act: () => unknown): InputError => {
        try {
            act();
        } catch (thrown) {
            if (thrown instanceof InputError) {
                return thrown;
            }
            throw thrown;
        }
        throw new Error("nothing was refused");
    };

    const channel = (): Part => {
        const front = flanged(plate(), "base", [0, 0, 1], { length: 20, name: "front" });
        const back = flanged(front, "base", [0, 0, -1], { length: 20, name: "back" });
        const hemmed = sheetMetal.hem({ part: back, insideFace: sheetMetal.insideFace({ part: back, region: "front" }), edge: sheetMetal.insideEdgeToward({ part: back, region: "front", direction: [0, 1, 0] }), length: 8, name: "frontHem" });
        const hole = occt.shapes.wire.createCircleWire({ radius: 6, center: [0, 0, 0], direction: [0, 1, 0] });
        const drilled = sheetMetal.cut({ part: hemmed, face: sheetMetal.insideFace({ part: hemmed, region: "base" }), profiles: [hole] });
        return sheetMetal.form({ part: drilled, face: sheetMetal.insideFace({ part: drilled, region: "base" }), kind: Inputs.OCCT.sheetMetalFormEnum.louver, points: [[-30, 0, 0]], along: [1, 0, 0], length: 30, width: 10, height: 4, name: "vent" });
    };
    const stiffened = (): Part => {
        const base = plate({ name: "plate1", bendRadius: 3 });
        const walled = flanged(base, "plate1", [1, 0, 0], { extentStart: 10, extentEnd: 10, relief: Inputs.OCCT.sheetMetalReliefEnum.obround });
        return sheetMetal.gusset({ part: walled, across: "flange1.b1", positions: [15, 45] });
    };
    const jogged = (): Part => {
        const base = plate();
        return sheetMetal.bend({ part: base, insideFace: sheetMetal.insideFace({ part: base, region: "base" }), from: [0, 0, -40], to: [0, 0, 40], angle: 30, offset: 6 });
    };
    const coned = (): Part => {
        const floor = sheetMetal.plate({ face: occt.shapes.face.createPolygonFace({ points: [[0, -60, 0], [60, -60, 0], [60, 0, 0], [0, 0, 0]] }), side: Inputs.OCCT.sheetMetalPlateSideEnum.front, bendRadius: 3 });
        const wall = sheetMetal.plate({ face: occt.shapes.face.createPolygonFace({ points: [[0, 5, -30], [0, 5, -10], [60, 5, -10], [60, 5, -30]] }), side: Inputs.OCCT.sheetMetalPlateSideEnum.front });
        return sheetMetal.join({
            first: floor,
            firstInsideFace: sheetMetal.insideFace({ part: floor, region: "plate1" }),
            firstEdge: sheetMetal.insideEdgeToward({ part: floor, region: "plate1", direction: [0, 1, 0] }),
            second: wall,
            secondInsideFace: sheetMetal.insideFace({ part: wall, region: "plate1" }),
            secondEdge: sheetMetal.insideEdgeToward({ part: wall, region: "plate1", direction: [0, 0, 1] }),
            endRadius: 6,
            name: "cone",
        });
    };
    const formedLoft = (): Part => sheetMetal.loft({
        first: occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [50, 0, 0], [50, 30, 0]] }),
        second: occt.shapes.wire.createPolylineWire({ points: [[0, 0, 40], [60, 0, 40], [60, 40, 40]] }),
        thickness: 1,
        method: Inputs.OCCT.sheetMetalLoftMethodEnum.formed,
        filletRadius: 5,
    });

    describe("creating the pieces operations take in lists", () => {

        it("should make bend table rows that start a part with the same record as rows written by hand", () => {
            // Arrange
            const gives = Inputs.OCCT.sheetMetalBendTableValueEnum.kFactor;
            const written = [{ thickness: 2, radius: 2, angle: 60, gives, value: 0.4 }, { thickness: 2, radius: 2, angle: 120, gives, value: 0.5 }];
            const fold = (part: Part): Part => sheetMetal.bend({ part, insideFace: sheetMetal.insideFace({ part, region: "base" }), from: [0, 0, -40], to: [0, 0, 40] });

            // Act
            const rows = written.map(row => sheetMetal.create.bendTableRow(row));

            // Assert
            expect(rows).toEqual(written);
            expect(fold(plate({ bendTable: rows })).record).toBe(fold(plate({ bendTable: written })).record);
        });

        it("should make bend table rows that a contour flange reads as it does rows written by hand", () => {
            // Arrange
            const written = [{ angle: 90, value: 0.3 }, { angle: 100, value: 0.3 }];
            const contour = (bendTable: Inputs.OCCT.SheetMetalBendTableRowDto[]): Part => sheetMetal.contour({ profile: occt.shapes.wire.createPolylineWire({ points: [[0, 30, 0], [0, 0, 0], [50, 0, 0]] }), direction: [0, 0, 1], thickness: THICKNESS, bendTable });

            // Act
            const rows = written.map(row => sheetMetal.create.bendTableRow(row));

            // Assert
            expect(rows).toEqual(written.map(row => ({ thickness: 2, radius: 2, gives: Inputs.OCCT.sheetMetalBendTableValueEnum.kFactor, ...row })));
            expect(contour(rows).record).toBe(contour(written).record);
            expect(recordOf(contour(rows)).settings).toMatchObject({ bend: { method: "table", rows: [{ angle: 90 }, { angle: 100 }] } });
        });

        it("should make flange segments that bend the same Z flange as segments written by hand", () => {
            // Arrange
            const written = [{ angle: -65, length: 20 }];
            const zFlange = (profile: Inputs.OCCT.SheetMetalFlangeSegmentDto[]): Part => flanged(plate(), "base", [1, 0, 0], { angle: 65, length: 15, profile });

            // Act
            const profile = written.map(segment => sheetMetal.create.flangeSegment(segment));

            // Assert
            expect(profile).toEqual(written);
            expect(zFlange(profile).record).toBe(zFlange(written).record);
            expect(recordOf(zFlange(profile)).bends.map(bend => bend.id)).toEqual(["flange1.b1", "flange1.b2"]);
        });

        it("should make a flange segment whose own bend radius the flange's second bend takes", () => {
            // Act
            const segment = sheetMetal.create.flangeSegment({ angle: 90, length: 10, bendRadius: 5 });
            const part = flanged(plate(), "base", [1, 0, 0], { length: 20, profile: [segment] });

            // Assert
            expect(segment).toEqual({ angle: 90, length: 10, bendRadius: 5 });
            expect(recordOf(part).bends.map(bend => bend.innerRadius)).toEqual([2, 5]);
        });
    });

    describe("coloring a part by kind", () => {

        it("should color a flange's regions and its bend, and mark the four edges where the bend meets them", () => {
            // Arrange
            const part = flanged(plate(), "base", [1, 0, 0], { length: 20 });

            // Act
            const shown = sheetMetal.colorByKind({ part });

            // Assert
            expect(shown.appearance).toEqual({
                color: LOOK.regionColor,
                edgeColor: LOOK.edgeColor,
                faces: [{ indexes: [1, 3, 10, 11], color: LOOK.regionColor }, { indexes: [4, 5, 7, 9], color: LOOK.bendColor }],
                edges: [{ indexes: [4, 9, 15, 18], color: LOOK.tangentEdgeColor }],
            });
            expect([5, 7].map(index => typeOf(part, index))).toEqual(["cylinder", "cylinder"]);
        });

        it.each([
            ["a hemmed channel with a hole and a louver", channel, 3],
            ["a flange stiffened by gussets", stiffened, 1],
            ["a jog", jogged, 2],
            ["a conical join", coned, 1],
        ])("should color %s exactly as its record groups the faces, the bend faces where the record's axes say", (_, make, bendCount) => {
            // Arrange
            const part = make();
            const record = recordOf(part);
            const faceCount = occt.shapes.face.getFaces({ shape: part.shape }).length;
            const expected = expectedKindsOf(record);

            // Act
            const shown = sheetMetal.colorByKind({ part });

            // Assert
            expect(record.bends).toHaveLength(bendCount);
            expect(groupOf(shown, LOOK.regionColor)).toEqual(expected.regions);
            expect(groupOf(shown, LOOK.bendColor)).toEqual(expected.bends);
            expect(groupOf(shown, LOOK.formColor)).toEqual(expected.forms);
            expect(shown.appearance?.faces.flatMap(group => group.indexes).length).toBeLessThan(faceCount);
            record.bends.filter(bend => bend.innerRadiusEnd === undefined).forEach(bend => {
                const layerRadius = (index: number): number => radiusAbout(bend, middleOf(part, index));
                bend.faces.inner.forEach(index => expect(layerRadius(index)).toBeCloseTo(bend.innerRadius, PRECISION));
                bend.faces.outer.forEach(index => expect(layerRadius(index)).toBeCloseTo(bend.innerRadius + THICKNESS, PRECISION));
                [...bend.faces.inner, ...bend.faces.outer].forEach(index => expect(typeOf(part, index)).toBe("cylinder"));
            });
            record.bends.filter(bend => bend.innerRadiusEnd !== undefined).forEach(bend => {
                [...bend.faces.inner, ...bend.faces.outer].forEach(index => expect(typeOf(part, index)).toBe("cone"));
                bend.faces.ends.forEach(index => expect(typeOf(part, index)).toBe("plane"));
            });
            expect(sheetMetal.check({ part }).isSheet).toBe(true);
            record.regions.forEach(region => {
                region.faces.inside.filter(index => expected.regions.includes(index)).forEach(index => expect(offPlane(part, region.id, middleOf(part, index))).toBeCloseTo(0, PRECISION));
                region.faces.outside.filter(index => expected.regions.includes(index)).forEach(index => expect(Math.abs(offPlane(part, region.id, middleOf(part, index)))).toBeCloseTo(THICKNESS, PRECISION));
            });
        });

        it("should mark every edge where a bend meets a region, four to a bend, and none where a gusset breaks the bend", () => {
            // Arrange
            const part = stiffened();
            const bend = bendOf(part, "flange1.b1");

            // Act
            const shown = sheetMetal.colorByKind({ part });

            // Assert
            expect(bend.faces.inner).toHaveLength(3);
            expect(shown.appearance?.edges).toEqual([{ indexes: occt.select.edges.between({ shape: part.shape, indexes: [...bend.faces.inner, ...bend.faces.outer], otherIndexes: recordOf(part).regions.flatMap(region => [...region.faces.inside, ...region.faces.outside]) }), color: LOOK.tangentEdgeColor }]);
            expect(shown.appearance?.edges?.[0]?.indexes).toHaveLength(12);
        });

        it("should color a formed loft's faces as formed, with no bends to mark", () => {
            // Arrange
            const part = formedLoft();

            // Act
            const shown = sheetMetal.colorByKind({ part, formedColor: "#c0c8d0" });

            // Assert
            expect(shown.appearance?.faces).toEqual([{ indexes: [0, 1, 2, 4, 5, 6], color: "#c0c8d0" }]);
            expect(shown.appearance?.edges).toEqual([]);
        });

        it("should color the walls through the thickness when a wall color is given, and leave them the region color when it is empty", () => {
            // Arrange
            const part = flanged(plate(), "base", [1, 0, 0], { length: 20 });

            // Act
            const walled = sheetMetal.colorByKind({ part, wallColor: "#333333", tangentEdgeColor: "#2f78c4" });
            const plain = sheetMetal.colorByKind({ part, wallColor: "" });

            // Assert
            expect(groupOf(walled, "#333333")).toEqual([0, 2, 6, 8, 12, 13]);
            expect(walled.appearance?.edges).toEqual([{ indexes: [4, 9, 15, 18], color: "#2f78c4" }]);
            expect(plain.appearance?.faces.map(group => group.color)).toEqual([LOOK.regionColor, LOOK.bendColor]);
        });

        it("should return the same part with its appearance for the next operation, which returns its part without one", () => {
            // Arrange
            const part = plate();
            const shown = sheetMetal.colorByKind({ part });

            // Act
            const next = flanged(shown, "base", [1, 0, 0], { length: 20 });

            // Assert
            expect(shown.shape).not.toBe(part.shape);
            expect(shown.shape.IsSame(part.shape)).toBe(true);
            expect([shown.record, shown.roles, shown.frames]).toEqual([part.record, part.roles, part.frames]);
            expect(part.appearance).toBeUndefined();
            expect(next.appearance).toBeUndefined();
            expect(next.record).toBe(flanged(part, "base", [1, 0, 0], { length: 20 }).record);
        });

        it("should refuse a part whose record names a face its shape does not have", () => {
            // Arrange
            const part = flanged(plate(), "base", [1, 0, 0]);
            const record = recordOf(part);
            const faulty = { ...part, record: JSON.stringify({ ...JSON.parse(part.record), bends: record.bends.map(bend => ({ ...bend, faces: { ...bend.faces, ends: [99] } })) }) };

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.colorByKind({ part: faulty }));

            // Assert
            expect(refusal.property).toBe("part");
            expect(refusal.message).toBe(STALE);
        });

        it.each([
            ["after a boolean outside the sheet metal operations", (part: Part): Part => ({ ...part, shape: occt.booleans.union({ shapes: [part.shape, occt.shapes.solid.createCylinder({ radius: 8, height: 20, center: [0, -10, 0], direction: [0, 1, 0] })], keepEdges: false }) })],
            ["with the record of the plate it was made from", (part: Part): Part => ({ ...part, record: plate().record })],
            ["with the record of another part", (part: Part): Part => ({ ...part, record: jogged().record })],
        ])("should refuse a part whose record no longer matches its shape, %s, in its looks and its bend lines", (_, staled) => {
            // Arrange
            const part = staled(flanged(plate(), "base", [1, 0, 0], { length: 20 }));

            // Act
            const refusals = [inputRefusalOf(() => sheetMetal.colorByKind({ part })), inputRefusalOf(() => sheetMetal.bendLines({ part }))];

            // Assert
            expect(refusals.map(refusal => [refusal.property, refusal.message])).toEqual([["part", STALE], ["part", STALE]]);
        });

        it.each([
            ["claims no thickness", (record: Record<string, unknown>): Record<string, unknown> => ({ ...record, thickness: 0 })],
            ["holds a region without a frame", (record: Record<string, unknown>): Record<string, unknown> => ({ ...record, regions: (record["regions"] as Record<string, unknown>[]).map(region => ({ ...region, frame: {} })) })],
            ["holds a region whose normal has no length", (record: Record<string, unknown>): Record<string, unknown> => ({ ...record, regions: (record["regions"] as Record<string, unknown>[]).map(region => ({ ...region, frame: { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] } })) })],
        ])("should refuse a part whose record %s as one that no longer matches its shape", (_, damaged) => {
            // Arrange
            const part = flanged(plate(), "base", [1, 0, 0], { length: 20 });
            const faulty = { ...part, record: JSON.stringify(damaged(JSON.parse(part.record) as Record<string, unknown>)) };

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.colorByKind({ part: faulty }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["part", STALE]);
        });

        it("should take the fresh part those were made from, in its looks and its bend lines", () => {
            // Arrange
            const part = flanged(plate(), "base", [1, 0, 0], { length: 20 });

            // Act
            const shown = sheetMetal.colorByKind({ part });
            const lines = sheetMetal.bendLines({ part });

            // Assert
            expect(shown.appearance?.faces).toHaveLength(2);
            expect(lines).toHaveLength(2);
        });
    });

    describe("drawing a part's bend lines", () => {

        it.each([
            ["up", Inputs.OCCT.sheetMetalBendDirectionEnum.up, 2],
            ["down", Inputs.OCCT.sheetMetalBendDirectionEnum.down, 4],
        ])("should draw a flange bent %s two inside tangent lines on its regions' inside faces, the bend's width long and %s from its axis", (_, direction, radius) => {
            // Arrange
            const part = flanged(plate(), "base", [1, 0, 0], { length: 20, direction });
            const bend = bendOf(part, "flange1.b1");

            // Act
            const lines = sheetMetal.bendLines({ part });

            // Assert
            expect(lines).toHaveLength(2);
            lines.forEach(line => {
                expect(reachAlong(bend, line)).toBeCloseTo(80, PRECISION);
                endsOf(line).forEach(end => expect(radiusAbout(bend, end)).toBeCloseTo(radius, PRECISION));
            });
            expect(gapBetween(lines[0]!, sheetMetal.insideFace({ part, region: "base" }))).toBeCloseTo(0, PRECISION);
            expect(gapBetween(lines[1]!, sheetMetal.insideFace({ part, region: "flange1" }))).toBeCloseTo(0, PRECISION);
        });

        it("should draw a flange's outside tangent lines on its regions' outside faces", () => {
            // Arrange
            const part = flanged(plate(), "base", [1, 0, 0], { length: 20 });
            const bend = bendOf(part, "flange1.b1");

            // Act
            const lines = sheetMetal.bendLines({ part, kind: Inputs.OCCT.sheetMetalBendLineEnum.outsideTangents });

            // Assert
            expect(lines.map(line => endsOf(line).map(end => radiusAbout(bend, end)))).toEqual([[4, 4], [4, 4]].map(pair => pair.map(value => expect.closeTo(value, PRECISION))));
            expect(gapBetween(lines[0]!, sheetMetal.outsideFace({ part, region: "base" }))).toBeCloseTo(0, PRECISION);
            expect(gapBetween(lines[1]!, sheetMetal.outsideFace({ part, region: "flange1" }))).toBeCloseTo(0, PRECISION);
        });

        it("should draw one center line halfway round each bend of a jog, on the inside layer of the bend up and the bend down", () => {
            // Arrange
            const part = jogged();
            const names = sheetMetal.bendNames({ part });

            // Act
            const centers = sheetMetal.bendLines({ part, kind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter });
            const outsideCenters = sheetMetal.bendLines({ part, kind: Inputs.OCCT.sheetMetalBendLineEnum.outsideCenter });

            // Assert
            expect(names).toEqual(["jog1.b1", "jog1.b2"]);
            expect(centers).toHaveLength(2);
            names.forEach((name, at) => {
                const bend = bendOf(part, name);
                const [first, second] = sheetMetal.bendLines({ part, bend: name });
                const [start] = endsOf(centers[at]!);
                expect(radiusAbout(bend, start)).toBeCloseTo(bend.direction === "up" ? 2 : 4, PRECISION);
                expect(radiusAbout(bend, endsOf(outsideCenters[at]!)[0])).toBeCloseTo(bend.direction === "up" ? 4 : 2, PRECISION);
                expect(reachAlong(bend, centers[at]!)).toBeCloseTo(80, PRECISION);
                expect(gapBetween(centers[at]!, first!)).toBeCloseTo(gapBetween(centers[at]!, second!), PRECISION);
            });
        });

        it.each([
            ["inside", Inputs.OCCT.sheetMetalBendLineEnum.insideCenter, { up: 1.75, down: 4.25 }],
            ["outside", Inputs.OCCT.sheetMetalBendLineEnum.outsideCenter, { up: 4.25, down: 1.75 }],
            ["inside tangent", Inputs.OCCT.sheetMetalBendLineEnum.insideTangents, { up: 1.75, down: 4.25 }],
        ])("should stand a jog's %s lines off their layer by the lift, toward the axis off the inner layer and away from it off the outer, keeping their reach", (_, kind, radii) => {
            // Arrange
            const part = jogged();
            const names = sheetMetal.bendNames({ part });

            // Act
            const lines = names.map(bend => sheetMetal.bendLines({ part, kind, bend, lift: 0.25 }));

            // Assert
            names.forEach((name, at) => {
                const bend = bendOf(part, name);
                const expected = bend.direction === "up" ? radii.up : radii.down;
                lines[at]!.forEach(line => {
                    endsOf(line).forEach(end => expect(radiusAbout(bend, end)).toBeCloseTo(expected, PRECISION));
                    expect(reachAlong(bend, line)).toBeCloseTo(80, PRECISION);
                });
            });
        });

        it("should lift a closed hem's inside center line no more than half the way to its axis", () => {
            // Arrange
            const part = channel();
            const bend = bendOf(part, "frontHem.b1");

            // Act
            const [line] = sheetMetal.bendLines({ part, kind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter, bend: "frontHem.b1", lift: 0.25 });

            // Assert
            endsOf(line!).forEach(end => expect(radiusAbout(bend, end)).toBeCloseTo(0.05, PRECISION));
        });

        it.each([
            ["below 0", -0.1],
            ["not finite", Number.NaN],
        ])("should refuse a lift %s", (_, lift) => {
            // Arrange
            const part = jogged();

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.bendLines({ part, lift }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["lift", `\`lift\` must be a finite number 0 or more; it is ${String(lift)}.`]);
        });

        it("should draw one line per bend, each bend's lines as asking for it by name gives them, in the order of the bend names", () => {
            // Arrange
            const part = channel();
            const names = sheetMetal.bendNames({ part });
            const kind = Inputs.OCCT.sheetMetalBendLineEnum.insideCenter;

            // Act
            const all = sheetMetal.bendLines({ part, kind });

            // Assert
            expect(names).toEqual(["front.b1", "back.b1", "frontHem.b1"]);
            expect(all.map(endsOf)).toEqual(names.flatMap(bend => sheetMetal.bendLines({ part, kind, bend }).map(endsOf)));
            expect(all).toHaveLength(3);
            expect(radiusAbout(bendOf(part, "frontHem.b1"), endsOf(all[2]!)[0])).toBeCloseTo(0.1, PRECISION);
            expect(reachAlong(bendOf(part, "frontHem.b1"), all[2]!)).toBeCloseTo(120, PRECISION);
        });

        it("should run a conical bend's lines on its cone between the plates' end planes, the inside tangents along its whole span", () => {
            // Arrange
            const part = coned();
            const bend = bendOf(part, "cone.b1");
            const gapsTo = (index: number, line: TopoDS_Wire): number[] => occt.operations.distancesToShapeFromPoints({ shape: faceAt(part, index), points: endsOf(line) });
            const kinds = Object.values(Inputs.OCCT.sheetMetalBendLineEnum);
            const insideFaceOf = (region: string): number => recordOf(part).regions.find(candidate => candidate.id === region)!.faces.inside[0]!;

            // Act
            const tangents = sheetMetal.bendLines({ part });
            const [center] = sheetMetal.bendLines({ part, kind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter });
            const every = kinds.flatMap(kind => sheetMetal.bendLines({ part, kind }));

            // Assert
            expect(tangents).toHaveLength(2);
            expect(every).toHaveLength(6);
            [...tangents, center!].forEach(line => gapsTo(bend.faces.inner[0]!, line).forEach(gap => expect(gap).toBeCloseTo(0, PRECISION)));
            tangents.forEach((line, at) => gapsTo(insideFaceOf(bend.regions[at]!), line).forEach(gap => expect(gap).toBeCloseTo(0, PRECISION)));
            tangents.forEach(line => expect(endsOf(line).map(end => alongAxis(bend, end))).toEqual([expect.closeTo(bend.span[0], PRECISION), expect.closeTo(bend.span[1], PRECISION)]));
            every.forEach(line => expect([gapsTo(bend.faces.ends[0]!, line), gapsTo(bend.faces.ends[1]!, line)].map(gaps => Math.min(...gaps))).toEqual([expect.closeTo(0, PRECISION), expect.closeTo(0, PRECISION)]));
        });

        it("should draw a bend that gussets break as whole lines across its width", () => {
            // Arrange
            const part = stiffened();
            const bend = bendOf(part, "flange1.b1");

            // Act
            const tangents = sheetMetal.bendLines({ part, bend: "flange1.b1" });
            const centers = sheetMetal.bendLines({ part, bend: "flange1.b1", kind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter });

            // Assert
            expect(bend.faces.inner).toHaveLength(3);
            expect(tangents).toHaveLength(2);
            expect(centers).toHaveLength(1);
            [...tangents, ...centers].forEach(line => expect(reachAlong(bend, line)).toBeCloseTo(bend.span[1] - bend.span[0], PRECISION));
        });

        it("should draw no lines for a part without bends", () => {
            // Act
            const lines = sheetMetal.bendLines({ part: formedLoft() });

            // Assert
            expect(lines).toEqual([]);
        });

        it("should refuse a bend the part does not hold, listing those it does", () => {
            // Arrange
            const part = jogged();

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.bendLines({ part, bend: "lid" }));

            // Assert
            expect(refusal.property).toBe("bend");
            expect(refusal.message).toBe("`bend` is \"lid\", which the part does not hold; its bends are jog1.b1, jog1.b2.");
        });

        it("should refuse a part whose record holds a bend without an axis", () => {
            // Arrange
            const part = jogged();
            const faulty = { ...part, record: JSON.stringify({ ...JSON.parse(part.record), bends: recordOf(part).bends.map(bend => ({ ...bend, axis: {} })) }) };

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.bendLines({ part: faulty }));

            // Assert
            expect(refusal.property).toBe("part");
            expect(refusal.message).toBe("`part` holds a record whose bend jog1.b1 has no axis: pass the part a sheet metal operation returned.");
        });
    });
});
