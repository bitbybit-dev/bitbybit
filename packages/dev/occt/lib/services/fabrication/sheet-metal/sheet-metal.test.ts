import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { OCCTService } from "../../../occ-service";
import type { OCCTSheetMetal } from "./sheet-metal";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Part = Models.OCCT.SheetPart<TopoDS_Shape>;

interface RecordBend {
    id: string;
    regions: [string, string];
    span: [number, number];
    faces: { inner: number[]; outer: number[] };
    innerRadius: number;
    innerRadiusEnd?: number;
    allowance?: { kFactor: number };
}

interface RecordSeam {
    id: string;
    kind: string;
    regions: [string, string];
    gap: number;
}

interface RecordForm {
    id: string;
    kind: string;
}

interface RecordNamed {
    id: string;
    faces?: { inside: number[]; outside: number[] };
}

interface TestRecord {
    settings: Record<string, unknown>;
    regions: RecordNamed[];
    bends: RecordBend[];
    seams: RecordSeam[];
    forms: RecordForm[];
    formed?: RecordNamed[];
}

const THICKNESS = 2;
const QUARTER_BEND_AREA = 3 * Math.PI;
const CORNER_BEND_AREA = 4 * Math.PI;
const PLATE_VOLUME = 100 * 60 * THICKNESS;
const NOT_A_REGION_FACE = "`face` is no region's inside or outside face, so the cut has no side of the sheet to start from: pick one with `insideFace` or `outsideFace`.";
const SETBACK = 4;
const STRAIGHT_RUN = 16;
const CLOSED_HEM_REACH = 2.1;
const CLOSED_HEM_RADIUS = 0.1;
const HEM_LENGTH = 5 * THICKNESS;
const KERF = 0.2;
const SHARE = 1e-7;

const flangeVolumeAlong = (width: number): number => width * (QUARTER_BEND_AREA + STRAIGHT_RUN * THICKNESS - SETBACK * THICKNESS);
const closedHemVolumeAlong = (width: number): number => width * (-CLOSED_HEM_REACH * THICKNESS + 0.5 * Math.PI * ((CLOSED_HEM_RADIUS + THICKNESS) ** 2 - CLOSED_HEM_RADIUS ** 2) + (HEM_LENGTH - CLOSED_HEM_REACH) * THICKNESS);

describe("OCCT sheet metal", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;
    let sheetMetal: OCCTSheetMetal;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
        sheetMetal = occt.fabrication.sheetMetal;
    }, 120_000);

    const plateFace = (): TopoDS_Face => occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
    const plate = (inputs: Partial<Inputs.OCCT.SheetMetalPlateDto<TopoDS_Face>> = {}): Part => sheetMetal.plate({ face: plateFace(), ...inputs });
    const volumeOf = (part: Part): number => occt.shapes.solid.getSolidVolume({ shape: part.shape });
    const recordOf = (part: Part): TestRecord => JSON.parse(part.record) as TestRecord;
    const regionsOf = (part: Part): string[] => recordOf(part).regions.map(region => region.id);
    const bendsOf = (part: Part): RecordBend[] => recordOf(part).bends;
    const seamsOf = (part: Part): RecordSeam[] => recordOf(part).seams;
    const formsOf = (part: Part): RecordForm[] => recordOf(part).forms;
    const insideOf = (part: Part, region: string): TopoDS_Face => sheetMetal.insideFace({ part, region });
    const edgeToward = (part: Part, region: string, direction: Inputs.Base.Vector3): TopoDS_Edge => sheetMetal.insideEdgeToward({ part, region, direction });
    const flanged = (part: Part, inputs: Partial<Inputs.OCCT.SheetMetalFlangeDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge, TopoDS_Shape>> = {}): Part => sheetMetal.flange({ part, insideFace: insideOf(part, "plate1"), edge: edgeToward(part, "plate1", [1, 0, 0]), ...inputs });
    const isSheet = (part: Part): boolean => sheetMetal.check({ part }).isSheet;
    const expectVolume = (part: Part, volume: number): void => {
        expect(Math.abs(volumeOf(part) - volume)).toBeLessThan(SHARE * volume);
    };
    const kernelRefusalOf = (act: () => unknown): string => {
        try {
            act();
        } catch (thrown) {
            return (thrown as Error).message;
        }
        throw new Error("nothing was refused");
    };

    describe("starting a part", () => {

        it("should make a plate of the face's area times the thickness, its walls round the outline and its frame on the inside face", () => {
            // Act
            const part = plate();

            // Assert
            expect(volumeOf(part)).toBeCloseTo(PLATE_VOLUME, 6);
            expect(regionsOf(part)).toEqual(["plate1"]);
            expect(part.roles).toEqual({ walls: [0, 1, 2, 3] });
            expect(part.frames).toEqual({ plate1: { origin: [0, 0, 0], normal: [0, -1, 0], direction: [0, 0, 1] } });
            expect(recordOf(part).settings).toEqual({ bend: { kFactor: 0.5 }, relief: { type: "rectangular" }, corner: { relief: { type: "bendRegion" } } });
        });

        it("should grow the thickness behind the face by default and along its normal in front", () => {
            // Act
            const behind = occt.operations.boundingBoxOfShape({ shape: plate().shape });
            const inFront = occt.operations.boundingBoxOfShape({ shape: plate({ side: Inputs.OCCT.sheetMetalPlateSideEnum.front }).shape });

            // Assert
            expect(behind.min[1]).toBeCloseTo(-THICKNESS, 5);
            expect(behind.max[1]).toBeCloseTo(0, 5);
            expect(inFront.min[1]).toBeCloseTo(0, 5);
            expect(inFront.max[1]).toBeCloseTo(THICKNESS, 5);
        });

        it("should refuse a plate of no thickness, naming the range the thickness takes", () => {
            // Act
            const refusal = kernelRefusalOf(() => plate({ thickness: 0 }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.plate: thickness must be above 0");
        });

        it("should refuse a null face naming the kernel's function and argument", () => {
            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.plate({ face: new kernel.TopoDS_Face() }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.plate: the face is null");
        });

        it("should run a centered U profile into a channel of a region per segment and a bend per corner", () => {
            // Arrange
            const profile = occt.shapes.wire.createPolylineWire({ points: [[0, 30, 0], [0, 0, 0], [50, 0, 0], [50, 30, 0]] });

            // Act
            const channel = sheetMetal.contour({ profile, direction: [0, 0, 1], length: 100, side: Inputs.OCCT.sheetMetalContourSideEnum.centered, name: "channel" });

            // Assert
            expectVolume(channel, 100 * THICKNESS * (27 + 44 + 27) + 600 * Math.PI);
            expect(regionsOf(channel)).toEqual(["channel", "channel.2", "channel.3"]);
            expect(bendsOf(channel).map(bend => [bend.id, ...bend.regions])).toEqual([["channel.b1", "channel", "channel.2"], ["channel.b2", "channel.2", "channel.3"]]);
            expect(Object.keys(channel.roles)).toEqual(["start", "end", "sides"]);
        });

        it("should refuse a closed contour profile", () => {
            // Arrange
            const profile = occt.shapes.wire.createPolylineWire({ points: [[0, 30, 0], [0, 0, 0], [50, 0, 0], [0, 30, 0]] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.contour({ profile, direction: [0, 0, 1] }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.contour: the profile is closed; a contour is drawn open");
        });

        it("should loft a cone between two circles into twelve facets, eleven bends and a seam", () => {
            // Arrange
            const first = occt.shapes.wire.createCircleWire({ radius: 60, center: [0, 0, 0], direction: [0, 0, 1] });
            const second = occt.shapes.wire.createCircleWire({ radius: 30, center: [20, 0, 80], direction: [0, 0, 1] });

            // Act
            const cone = sheetMetal.loft({ first, second, thickness: 1, bendRadius: 1, side: Inputs.OCCT.sheetMetalLoftSideEnum.centered, facetsPerBend: 12 });

            // Assert
            expect(regionsOf(cone)).toEqual(["loft1", ...Array.from({ length: 11 }, (_, index) => `loft1.${index + 2}`)]);
            expect(bendsOf(cone)).toHaveLength(11);
            expect(seamsOf(cone).map(seam => [seam.id, seam.kind])).toEqual([["loft1.s1", "rip"]]);
            expect(Object.keys(cone.roles)).toEqual(["start", "end", "sides", "seam", "reliefs"]);
            expect(isSheet(cone)).toBe(true);
        });

        it("should rule two open profiles into one formed region with no regions or bends", () => {
            // Arrange
            const first = occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [50, 0, 0], [50, 30, 0]] });
            const second = occt.shapes.wire.createPolylineWire({ points: [[0, 0, 40], [60, 0, 40], [60, 40, 40]] });

            // Act
            const formed = sheetMetal.loft({ first, second, thickness: 1, method: Inputs.OCCT.sheetMetalLoftMethodEnum.formed, filletRadius: 5 });

            // Assert
            expect(regionsOf(formed)).toEqual([]);
            expect(recordOf(formed).formed?.map(region => region.id)).toEqual(["loft1"]);
            expect(formed.frames).toEqual({});
            expect(Object.keys(formed.roles)).toEqual(["start", "end", "sides"]);
        });

        it("should refuse a bent loft with no facet count, which is never chosen for the caller", () => {
            // Arrange
            const first = occt.shapes.wire.createCircleWire({ radius: 60, center: [0, 0, 0], direction: [0, 0, 1] });
            const second = occt.shapes.wire.createCircleWire({ radius: 30, center: [20, 0, 80], direction: [0, 0, 1] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.loft({ first, second, thickness: 1 }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.loft: a bent loft needs a number of facets per bend: it is faceted by the count the call gives, with none by default");
        });

        it("should sweep an L profile along an elbow, its web one region round the corner and its wall mitered", () => {
            // Arrange
            const profile = occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [0, -30, 0], [0, -30, 20]] });
            const path = occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [100, 0, 0], [100, 80, 0]] });
            const miterGap = 0.1 / Math.cos(0.25 * Math.PI);
            const shortened = 0.02;

            // Act
            const rim = sheetMetal.sweep({ profile, path, thickness: 2, bendRadius: 2 });

            // Assert
            expectVolume(rim, 28 * 2 * 114 + 18 * 2 * (131 - miterGap) + QUARTER_BEND_AREA * (128 - miterGap - shortened) + 28 * 2 * 94 + 18 * 2 * (111 - miterGap) + QUARTER_BEND_AREA * (108 - miterGap - shortened));
            expect(regionsOf(rim)).toEqual(["sweep1", "sweep1.2", "sweep1.3"]);
            expect(seamsOf(rim).map(seam => [seam.kind, seam.gap])).toEqual([["butt", 0.2]]);
            expect(rim.roles["mitres"]?.length).toBeGreaterThan(0);
        });

        it("should refuse a sweep along a curved path", () => {
            // Arrange
            const profile = occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [0, -30, 0], [0, -30, 20]] });
            const path = occt.shapes.wire.createCircleWire({ radius: 30, center: [0, 0, 0], direction: [0, 0, 1] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.sweep({ profile, path }));

            // Assert
            expect(refusal).toContain("fabrication.sheetMetal.sweep: the path has a curved edge");
        });
    });

    describe("flanges and hems", () => {

        it("should bend a flange up off the edge, its bend of the sheet's radius and its run to the outer sharp", () => {
            // Arrange
            const base = plate();

            // Act
            const part = flanged(base);

            // Assert
            expectVolume(part, PLATE_VOLUME + flangeVolumeAlong(60));
            expect(regionsOf(part)).toEqual(["plate1", "flange1"]);
            expect(bendsOf(part).map(bend => [bend.id, bend.innerRadius, ...bend.regions])).toEqual([["flange1.b1", THICKNESS, "plate1", "flange1"]]);
            expect(Object.keys(part.roles)).toEqual(["end", "sides", "legEnds", "reliefs"]);
            expect(occt.operations.boundingBoxOfShape({ shape: part.shape }).max[1]).toBeCloseTo(18, 5);
        });

        it("should take the sheet's bend radius when the flange gives none, and its own when it does", () => {
            // Arrange
            const base = plate({ bendRadius: 3 });

            // Act
            const radii = [flanged(base), flanged(base, { bendRadius: 5 })].map(part => bendsOf(part)[0]!.innerRadius);

            // Assert
            expect(radii).toEqual([3, 5]);
        });

        it("should refuse a flange shorter than the sheet's minimum flange, which it inherits", () => {
            // Arrange
            const base = plate({ minimumFlange: 25 });

            // Act
            const refusal = kernelRefusalOf(() => flanged(base));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.flange: the length is shorter than the sheet's minimum flange");
        });

        it("should refuse a name the part already holds, as the kernel words it", () => {
            // Arrange
            const base = plate({ name: "base" });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.flange({ part: base, insideFace: insideOf(base, "base"), edge: edgeToward(base, "base", [1, 0, 0]), name: "base" }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.flange: the record already holds a region named base; give the feature another name");
        });

        it("should bend a partial flange with rectangular reliefs at both ends of its span", () => {
            // Arrange
            const base = plate();
            const reliefs = 2 * (SETBACK + THICKNESS) * THICKNESS * THICKNESS;

            // Act
            const part = flanged(base, { extentStart: 10, extentEnd: 10 });

            // Assert
            expectVolume(part, PLATE_VOLUME + flangeVolumeAlong(40) - reliefs);
            expect(part.roles["reliefs"]?.length).toBeGreaterThan(0);
        });

        it("should bend a Z flange of two bends from a profile", () => {
            // Arrange
            const base = plate();

            // Act
            const part = flanged(base, { angle: 65, length: 15, profile: [{ angle: -65, length: 20 }] });

            // Assert
            expect(regionsOf(part)).toEqual(["plate1", "flange1", "flange1.2"]);
            expect(bendsOf(part).map(bend => bend.id)).toEqual(["flange1.b1", "flange1.b2"]);
            expect(isSheet(part)).toBe(true);
        });

        it("should bend mitered flanges off every edge of a plate, a butt seam at each corner", () => {
            // Arrange
            const base = plate();
            const insideFace = insideOf(base, "plate1");
            const edges = occt.shapes.edge.getEdges({ shape: insideFace });

            // Act
            const tray = sheetMetal.flanges({ part: base, insideFace, edges, length: 25, cornerRelief: Inputs.OCCT.sheetMetalCornerReliefEnum.circular });

            // Assert
            expect(regionsOf(tray)).toEqual(["plate1", "flange1", "flange1.2", "flange1.3", "flange1.4"]);
            expect(seamsOf(tray).map(seam => [seam.id, seam.kind])).toEqual([["flange1.m1", "butt"], ["flange1.m2", "butt"], ["flange1.m3", "butt"], ["flange1.m4", "butt"]]);
            expect(Object.keys(tray.roles)).toEqual(expect.arrayContaining(["corners", "1.end", "4.sides"]));
            expect(isSheet(tray)).toBe(true);
        });

        it("should give each mitered flange its own faces alone in its roles: its top as its end, its two leg ends among its sides", () => {
            // Arrange
            const base = plate();
            const insideFace = insideOf(base, "plate1");
            const edges = occt.shapes.edge.getEdges({ shape: insideFace });

            // Act
            const tray = sheetMetal.flanges({ part: base, insideFace, edges, length: 25, cornerRelief: Inputs.OCCT.sheetMetalCornerReliefEnum.circular });

            // Assert
            const flanges = [1, 2, 3, 4];
            const regions = recordOf(tray).regions.slice(1);
            const role = (name: string): number[] => tray.roles[name] ?? [];
            const besideInside = (at: number): number[] => occt.select.faces.adjacentTo({ shape: tray.shape, indexes: regions[at]!.faces!.inside });
            expect(flanges.map(n => [role(`${n}.end`).length, role(`${n}.legEnds`).length])).toEqual([[1, 2], [1, 2], [1, 2], [1, 2]]);
            expect(new Set(flanges.flatMap(n => role(`${n}.end`))).size).toBe(4);
            expect(new Set(flanges.flatMap(n => role(`${n}.sides`))).size).toBe(flanges.flatMap(n => role(`${n}.sides`)).length);
            flanges.forEach((n, at) => {
                expect(role(`${n}.sides`)).toEqual(expect.arrayContaining(role(`${n}.legEnds`)));
                expect(besideInside(at)).toEqual(expect.arrayContaining([...role(`${n}.end`), ...role(`${n}.legEnds`)]));
            });
        });

        it("should refuse mitered flanges with no edge", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.flanges({ part: base, insideFace: insideOf(base, "plate1"), edges: [] }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.flanges: there is no edge to flange");
        });

        it("should fold a closed hem back over the sheet with the least gap between its layers", () => {
            // Arrange
            const base = plate();

            // Act
            const hemmed = sheetMetal.hem({ part: base, insideFace: insideOf(base, "plate1"), edge: edgeToward(base, "plate1", [-1, 0, 0]) });

            // Assert
            expectVolume(hemmed, PLATE_VOLUME + closedHemVolumeAlong(60));
            expect(regionsOf(hemmed)).toEqual(["plate1", "hem1"]);
        });

        it("should fold a hem given no length five times the part's own thickness long", () => {
            // Arrange
            const base = plate({ thickness: 1.5 });
            const hem = (length?: number): Part => sheetMetal.hem({ part: base, insideFace: insideOf(base, "plate1"), edge: edgeToward(base, "plate1", [-1, 0, 0]), length });

            // Act
            const left = volumeOf(hem());
            const fiveThicknesses = volumeOf(hem(7.5));
            const ten = volumeOf(hem(10));

            // Assert
            expect(left).toBeCloseTo(fiveThicknesses, 6);
            expect(ten - left).toBeCloseTo(60 * 2.5 * 1.5, 3);
        });

        it("should fold a double hem given no length as far as its folds reach when a wide gap takes them past five thicknesses", () => {
            // Arrange
            const base = plate({ thickness: 1 });
            const hem = (length?: number): Part => sheetMetal.hem({ part: base, insideFace: insideOf(base, "plate1"), edge: edgeToward(base, "plate1", [-1, 0, 0]), style: Inputs.OCCT.sheetMetalHemStyleEnum.double, gap: 2, length });

            // Act
            const left = volumeOf(hem());
            const reach = volumeOf(hem(5.5));

            // Assert
            expect(left).toBeCloseTo(reach, 6);
        });

        it("should refuse an open hem without a gap", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.hem({ part: base, insideFace: insideOf(base, "plate1"), edge: edgeToward(base, "plate1", [-1, 0, 0]), style: Inputs.OCCT.sheetMetalHemStyleEnum.open }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.hem: an open hem needs a gap greater than 0");
        });

        it("should run a teardrop given no length as far as fits before it meets the sheet", () => {
            // Arrange
            const base = plate();
            const teardrop = (length?: number): Part => sheetMetal.hem({ part: base, insideFace: insideOf(base, "plate1"), edge: edgeToward(base, "plate1", [1, 0, 0]), style: Inputs.OCCT.sheetMetalHemStyleEnum.teardrop, length });

            // Act
            const longest = teardrop();
            const shorter = teardrop(3);

            // Assert
            expect(isSheet(longest)).toBe(true);
            expect(isSheet(shorter)).toBe(true);
            expect(volumeOf(longest) - volumeOf(shorter)).toBeCloseTo(60 * THICKNESS * (4.545584 - 3), 3);
        });

        it("should refuse a teardrop given a longer run than fits, naming the most that fits", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.hem({ part: base, insideFace: insideOf(base, "plate1"), edge: edgeToward(base, "plate1", [1, 0, 0]), style: Inputs.OCCT.sheetMetalHemStyleEnum.teardrop, length: 10 }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.hem: a teardrop hem's run reaches at most 4.54558 here before it meets the sheet; give a shorter length, a larger radius or leave the length out");
        });
    });

    describe("bends, lances, joins and closures", () => {

        it("should fold a plate along a line, laying the band it takes out at the sheet's K-factor", () => {
            // Arrange
            const kFactor = 0.3;
            const base = plate({ kFactor });
            const band = 0.5 * Math.PI * (THICKNESS + kFactor * THICKNESS);

            // Act
            const folded = sheetMetal.bend({ part: base, insideFace: insideOf(base, "plate1"), from: [0, 0, -40], to: [0, 0, 40] });

            // Assert
            expectVolume(folded, PLATE_VOLUME + 60 * (QUARTER_BEND_AREA - band * THICKNESS));
            expect(regionsOf(folded)).toEqual(["plate1", "fold1"]);
            expect(bendsOf(folded).map(bend => [bend.id, bend.allowance?.kFactor])).toEqual([["fold1.b1", 0.3]]);
            expect(folded.roles["moved"]?.length).toBeGreaterThan(0);
        });

        it("should jog a plate with two opposite bends named for a jog", () => {
            // Arrange
            const base = plate();

            // Act
            const jogged = sheetMetal.bend({ part: base, insideFace: insideOf(base, "plate1"), from: [0, 0, -40], to: [0, 0, 40], angle: 30, offset: 6 });

            // Assert
            expectVolume(jogged, PLATE_VOLUME);
            expect(regionsOf(jogged)).toEqual(["plate1", "jog1", "jog1.2"]);
            expect(bendsOf(jogged).map(bend => bend.id)).toEqual(["jog1.b1", "jog1.b2"]);
        });

        it("should read a fold's K-factor from the sheet's bend table between its rows", () => {
            // Arrange
            const gives = Inputs.OCCT.sheetMetalBendTableValueEnum.kFactor;
            const base = plate({ bendTable: [{ thickness: 2, radius: 2, angle: 60, gives, value: 0.4 }, { thickness: 2, radius: 2, angle: 120, gives, value: 0.5 }] });

            // Act
            const folded = sheetMetal.bend({ part: base, insideFace: insideOf(base, "plate1"), from: [0, 0, -40], to: [0, 0, 40] });

            // Assert
            expect(bendsOf(folded)[0]!.allowance?.kFactor).toBeCloseTo(0.45, 12);
        });

        it("should refuse a fold the bend table does not reach", () => {
            // Arrange
            const gives = Inputs.OCCT.sheetMetalBendTableValueEnum.kFactor;
            const base = plate({ bendTable: [{ thickness: 2, radius: 2, angle: 60, gives, value: 0.4 }, { thickness: 2, radius: 2, angle: 120, gives, value: 0.5 }] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.bend({ part: base, insideFace: insideOf(base, "plate1"), from: [0, 0, -40], to: [0, 0, 40], angle: 150 }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.bend: the bend table does not reach 150 degrees at thickness 2 and radius 2: its angles there run from 60 to 120 degrees, and a table is not extrapolated");
        });

        it("should refuse a fold whose line misses the part", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.bend({ part: base, insideFace: insideOf(base, "plate1"), from: [200, 0, -40], to: [200, 0, 40] }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.bend: the bend line does not split the sheet in two");
        });

        it("should lance a tongue out of a plate through a slot one kerf wide", () => {
            // Arrange
            const base = plate();
            const hinge = 20;
            const depth = 12;
            const slotStart = -0.25 * QUARTER_BEND_AREA - KERF;
            const slot = (hinge + 2 * KERF) * (depth + KERF - slotStart) - hinge * (depth - slotStart);

            // Act
            const lanced = sheetMetal.lance({ part: base, insideFace: insideOf(base, "plate1"), from: [-10, 0, 10], to: [10, 0, 10], depth });

            // Assert
            expectVolume(lanced, PLATE_VOLUME - THICKNESS * slot);
            expect(regionsOf(lanced)).toEqual(["plate1", "lance1"]);
            expect(bendsOf(lanced).map(bend => bend.id)).toEqual(["lance1.b1"]);
            expect(lanced.roles["walls"]?.length).toBeGreaterThan(0);
        });

        it("should refuse a lance whose tongue is shorter than its bend takes", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.lance({ part: base, insideFace: insideOf(base, "plate1"), from: [-10, 0, 10], to: [10, 0, 10], depth: 0.5 }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.lance: the tab's depth 0.5 is no longer than its bend takes (2.35619)");
        });

        describe("two plates drawn where they lie", () => {
            const floorAndWall = (wallThickness = THICKNESS): [Part, Part] => [
                sheetMetal.plate({ face: occt.shapes.face.createPolygonFace({ points: [[0, -60, 0], [60, -60, 0], [60, 0, 0], [0, 0, 0]] }), side: Inputs.OCCT.sheetMetalPlateSideEnum.front, bendRadius: 3 }),
                sheetMetal.plate({ face: occt.shapes.face.createPolygonFace({ points: [[0, 5, -30], [0, 5, -10], [60, 5, -10], [60, 5, -30]] }), thickness: wallThickness, side: Inputs.OCCT.sheetMetalPlateSideEnum.front }),
            ];
            const joined = (first: Part, second: Part, inputs: Partial<Inputs.OCCT.SheetMetalJoinDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge>> = {}): Part => sheetMetal.join({
                first,
                firstInsideFace: insideOf(first, regionsOf(first)[0]!),
                firstEdge: edgeToward(first, regionsOf(first)[0]!, [0, 1, 0]),
                second,
                secondInsideFace: insideOf(second, regionsOf(second)[0]!),
                secondEdge: edgeToward(second, regionsOf(second)[0]!, [0, 0, 1]),
                ...inputs,
            });

            it("should join them with one bend, renumbering the second plate's default name the first uses", () => {
                // Arrange
                const [floor, wall] = floorAndWall();

                // Act
                const part = joined(floor, wall);

                // Assert
                expect(regionsOf(part)).toEqual(["plate1", "plate2"]);
                expect(bendsOf(part).map(bend => [bend.id, bend.innerRadius, ...bend.regions])).toEqual([["join1.b1", 3, "plate1", "plate2"]]);
                expect(Object.keys(part.roles)).toEqual(["reliefs"]);
                expect(isSheet(part)).toBe(true);
            });

            it("should join them with a conical bend where the end radius differs", () => {
                // Arrange
                const [floor, wall] = floorAndWall();

                // Act
                const part = joined(floor, wall, { endRadius: 6, name: "cone" });

                // Assert
                expect(bendsOf(part).map(bend => [bend.id, [bend.innerRadius, bend.innerRadiusEnd].sort()])).toEqual([["cone.b1", [3, 6]]]);
            });

            it("should refuse plates of two thicknesses", () => {
                // Arrange
                const [floor, wall] = floorAndWall(3);

                // Act
                const refusal = kernelRefusalOf(() => joined(floor, wall));

                // Assert
                expect(refusal).toBe("fabrication.sheetMetal.join: the two sheets are not of one thickness");
            });
        });

        describe("a corner between two flanges", () => {
            const cornered = (): Part => {
                const base = sheetMetal.plate({ face: occt.shapes.face.createPolygonFace({ points: [[0, -30, 0], [40, -30, 0], [40, 0, 0], [0, 0, 0]] }), side: Inputs.OCCT.sheetMetalPlateSideEnum.front, bendRadius: 3, name: "base" });
                const front = sheetMetal.flange({ part: base, insideFace: insideOf(base, "base"), edge: edgeToward(base, "base", [0, 1, 0]), extentStart: 12, name: "front" });
                return sheetMetal.flange({ part: front, insideFace: insideOf(front, "base"), edge: edgeToward(front, "base", [1, 0, 0]), extentEnd: 12, name: "side" });
            };
            const closed = (part: Part, gap: number): Part => sheetMetal.closeCorner({
                part,
                firstInsideFace: insideOf(part, "front"),
                firstEndFace: sheetMetal.endFaceToward({ part, region: "front", direction: [1, 0, 0] }),
                secondInsideFace: insideOf(part, "side"),
                secondEndFace: sheetMetal.endFaceToward({ part, region: "side", direction: [0, 1, 0] }),
                gap,
            });
            const zoneOf = (part: Part, corners: [number, number][]): TopoDS_Shape => {
                const frame = part.frames["base"]!;
                const low = frame.origin[2] + Math.min(0, THICKNESS * frame.normal[2]);
                return occt.operations.extrude({ shape: occt.shapes.face.createPolygonFace({ points: corners.map(([x, y]) => [x, y, low]) }), direction: [0, 0, THICKNESS] });
            };
            const inSheet = (part: Part, zone: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape: occt.booleans.intersection({ shapes: [part.shape, zone], keepEdges: false }) });
            const plateCornerOf = (part: Part): number => inSheet(part, zoneOf(part, [[28, -5], [35, -5], [35, -12], [40, -12], [40, 0], [28, 0]]));
            const reliefsBesideOf = (part: Part): number => [[[28, -8], [34, -8], [34, -5], [28, -5]], [[32, -12], [35, -12], [35, -6], [32, -6]]]
                .map(corners => zoneOf(part, corners as [number, number][]))
                .reduce((sum, zone) => sum + occt.shapes.solid.getSolidVolume({ shape: zone }) - inSheet(part, zone), 0);
            const spanOf = (part: Part, id: string): number => {
                const bend = bendsOf(part).find(candidate => candidate.id === id)!;
                return bend.span[1] - bend.span[0];
            };

            it("should overlap the first flange over the second's edge, carrying both bends whole to the corner, their reliefs filled, and recording a seam", () => {
                // Arrange
                const part = cornered();
                const firstReach = 12;
                const secondReach = 9.5;
                const run = 15;
                const carry = 7 - 0.5 * THICKNESS;

                // Act
                const closedCorner = closed(part, 0.5);

                // Assert
                expect(reliefsBesideOf(part)).toBeGreaterThan(0);
                expectVolume(closedCorner, volumeOf(part) + (firstReach + secondReach) * run * THICKNESS + 2 * carry * CORNER_BEND_AREA - plateCornerOf(part) + reliefsBesideOf(part));
                expect(["front.b1", "side.b1"].map(id => spanOf(closedCorner, id) - spanOf(part, id))).toEqual([expect.closeTo(carry, 7), expect.closeTo(carry, 7)]);
                expect(bendsOf(closedCorner).map(bend => [bend.faces.inner.length, bend.faces.outer.length])).toEqual([[1, 1], [1, 1]]);
                expect(seamsOf(closedCorner).map(seam => [seam.id, seam.kind, ...seam.regions, seam.gap])).toEqual([["closure1", "overlap", "front", "side", 0.5]]);
                expect(isSheet(closedCorner)).toBe(true);
            });

            it("should refuse legs whose end faces do not face each other square", () => {
                // Arrange
                const part = cornered();
                const front = insideOf(part, "front");
                const side = insideOf(part, "side");

                // Act
                const refusal = kernelRefusalOf(() => sheetMetal.closeCorner({ part, firstInsideFace: front, firstEndFace: front, secondInsideFace: side, secondEndFace: side }));

                // Assert
                expect(refusal).toBe("fabrication.sheetMetal.closeCorner: the first leg's end does not face the other leg square; meet such legs mitred instead");
            });

            it("should rip a welded corner apart at the edge between the two flanges", () => {
                // Arrange
                const welded = closed(cornered(), 0);
                const edge = sheetMetal.edgeBetween({ part: welded, first: "front", second: "side" });

                // Act
                const ripped = sheetMetal.ripEdge({ part: welded, edge });

                // Assert
                const edgeIndex = occt.shapes.edge.getEdges({ shape: welded.shape }).findIndex(candidate => candidate.IsSame(edge));
                const regionsAtEdge = occt.select.faces.ofEdges({ shape: welded.shape, indexes: [edgeIndex] })
                    .map(face => recordOf(welded).regions.find(region => [...region.faces!.inside, ...region.faces!.outside].includes(face))!.id);
                expectVolume(ripped, volumeOf(welded) - KERF * Math.SQRT2 * THICKNESS * 15);
                expect([...new Set(regionsAtEdge)].sort()).toEqual(["front", "side"]);
                expect(seamsOf(ripped).map(seam => [seam.id, seam.kind, ...seam.regions])).toEqual([["rip1", "rip", ...new Set(regionsAtEdge)]]);
                expect(ripped.roles["walls"]?.length).toBeGreaterThan(0);
            });

            it("should refuse to rip at an edge that lies within one region", () => {
                // Arrange
                const part = cornered();
                const edge = sheetMetal.insideEdgeToward({ part, region: "base", direction: [0, -1, 0] });

                // Act
                const refusal = kernelRefusalOf(() => sheetMetal.ripEdge({ part, edge }));

                // Assert
                expect(refusal).toBe("fabrication.sheetMetal.ripEdge: the edge does not lie where two regions meet: the faces at it belong to 1 region");
            });
        });
    });

    describe("rips, tabs, cuts, corners and moves", () => {

        it("should rip a slit in from the outline, the region staying one", () => {
            // Arrange
            const base = plate();

            // Act
            const slit = sheetMetal.rip({ part: base, insideFace: insideOf(base, "plate1"), from: [-60, 0, 0], to: [-20, 0, 0], gap: 0.5 });

            // Assert
            expectVolume(slit, PLATE_VOLUME - 30 * 0.5 * THICKNESS);
            expect(regionsOf(slit)).toEqual(["plate1"]);
            expect(slit.roles["walls"]?.length).toBeGreaterThan(0);
        });

        it("should refuse a rip closed all round", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.rip({ part: base, insideFace: insideOf(base, "plate1"), from: [-10, 0, 0], to: [10, 0, 0] }));

            // Assert
            expect(refusal).toContain("fabrication.sheetMetal.rip: both ends of the rip lie inside the material");
        });

        it("should add a tab where it reaches past the region", () => {
            // Arrange
            const base = plate();
            const tab = occt.shapes.face.createRectangleFace({ width: 20, length: 20, center: [-55, 0, 0], direction: [0, 1, 0] });

            // Act
            const tabbed = sheetMetal.tab({ part: base, insideFace: insideOf(base, "plate1"), tab });

            // Assert
            expectVolume(tabbed, PLATE_VOLUME + 15 * 20 * THICKNESS);
            expect(regionsOf(tabbed)).toEqual(["plate1"]);
            expect(tabbed.roles["walls"]?.length).toBeGreaterThan(0);
        });

        it("should refuse a tab off the region's plane", () => {
            // Arrange
            const base = plate();
            const tab = occt.shapes.face.createRectangleFace({ width: 20, length: 20, center: [-55, 5, 0], direction: [0, 1, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.tab({ part: base, insideFace: insideOf(base, "plate1"), tab }));

            // Assert
            expect(refusal).toBe("`tab` lies 5 off the inside face's plane, more than a hundredth of the thickness: draw it on the face, or move it onto it.");
        });

        it("should move a tab drawn a hair off the face onto it", () => {
            // Arrange
            const base = plate();
            const tab = occt.shapes.face.createRectangleFace({ width: 20, length: 20, center: [-55, 0.003, 0], direction: [0, 1, 0] });

            // Act
            const tabbed = sheetMetal.tab({ part: base, insideFace: insideOf(base, "plate1"), tab });

            // Assert
            expectVolume(tabbed, PLATE_VOLUME + 15 * 20 * THICKNESS);
        });

        it("should cut through as on the face with a profile drawn a hair off it", () => {
            // Arrange
            const base = plate();
            const hole = occt.shapes.wire.createCircleWire({ radius: 5, center: [0, -0.003, 0], direction: [0, 1, 0] });

            // Act
            const drilled = sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [hole] });

            // Assert
            expectVolume(drilled, PLATE_VOLUME - 25 * Math.PI * THICKNESS);
        });

        it("should pocket from the face with a profile drawn a hair off it", () => {
            // Arrange
            const base = plate();
            const hole = occt.shapes.wire.createCircleWire({ radius: 5, center: [0, -0.003, 0], direction: [0, 1, 0] });

            // Act
            const pocketed = sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [hole], depth: 1 });

            // Assert
            expectVolume(pocketed, PLATE_VOLUME - 25 * Math.PI);
        });

        it("should turn a profile tilted a hair against the face onto it, and cut as on the face", () => {
            // Arrange
            const base = plate();
            const tilted = occt.shapes.wire.createPolygonWire({ points: [[-5, 0.001, -5], [5, 0.001, -5], [5, 0.006, 5], [-5, 0.006, 5]] });

            // Act
            const drilled = sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [tilted] });

            // Assert
            expectVolume(drilled, PLATE_VOLUME - 100 * THICKNESS);
        });

        it("should refuse a profile tilted farther against the face, naming how far its far side lies", () => {
            // Arrange
            const base = plate();
            const tilted = occt.shapes.wire.createPolygonWire({ points: [[25, 0, -5], [35, 0, -5], [35, 0.05, 5], [25, 0.05, 5]] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [tilted] }));

            // Assert
            expect(refusal).toBe("profile 1 lies 0.05 off the inside face's plane, more than a hundredth of the thickness: draw it on the face, or move it onto it.");
        });

        it("should refuse a cut's profile farther off the face, naming which and how far", () => {
            // Arrange
            const base = plate();
            const onFace = occt.shapes.wire.createCircleWire({ radius: 5, center: [-30, 0, 0], direction: [0, 1, 0] });
            const offFace = occt.shapes.wire.createCircleWire({ radius: 5, center: [30, 1, 0], direction: [0, 1, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [onFace, offFace] }));

            // Assert
            expect(refusal).toBe("profile 2 lies 1 off the inside face's plane, more than a hundredth of the thickness: draw it on the face, or move it onto it.");
        });

        it("should refuse a cut from the plate's end face, which is no region's inside or outside face", () => {
            // Arrange
            const base = plate();
            const end = sheetMetal.endFaceToward({ part: base, region: "plate1", direction: [1, 0, 0] });
            const onEnd = occt.shapes.wire.createCircleWire({ radius: 0.5, center: [50, -1, 0], direction: [1, 0, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: end, profiles: [onEnd] }));

            // Assert
            expect(refusal).toBe(NOT_A_REGION_FACE);
        });

        it("should refuse a cut from a bend's face, which is no region's inside or outside face either", () => {
            // Arrange
            const part = flanged(plate());
            const bendFace = occt.shapes.face.getFace({ shape: part.shape, index: bendsOf(part)[0]!.faces.outer[0]! });
            const hole = occt.shapes.wire.createCircleWire({ radius: 2, center: [51, 1, 0], direction: [1, 0, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part, face: bendFace, profiles: [hole] }));

            // Assert
            expect(refusal).toBe(NOT_A_REGION_FACE);
        });

        it("should refuse a cut's profile on the face's plane but past its outline, naming which", () => {
            // Arrange
            const base = plate();
            const onFace = occt.shapes.wire.createCircleWire({ radius: 5, center: [-30, 0, 0], direction: [0, 1, 0] });
            const pastOutline = occt.shapes.wire.createCircleWire({ radius: 5, center: [80, 0, 0], direction: [0, 1, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [onFace, pastOutline] }));

            // Assert
            expect(refusal).toBe("profile 2 lies on the face's plane but nowhere on the face, so it would cut nothing: draw it where it overlaps the face.");
        });

        it("should refuse a cut's profile that only touches the face's outline from outside", () => {
            // Arrange
            const base = plate();
            const touching = occt.shapes.wire.createCircleWire({ radius: 5, center: [55, 0, 0], direction: [0, 1, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [touching] }));

            // Assert
            expect(refusal).toBe("profile 1 lies on the face's plane but nowhere on the face, so it would cut nothing: draw it where it overlaps the face.");
        });

        it("should cut a hole from the outside face with a profile drawn on its plane", () => {
            // Arrange
            const base = plate();
            const hole = occt.shapes.wire.createCircleWire({ radius: 5, center: [-30, -THICKNESS, 0], direction: [0, 1, 0] });

            // Act
            const drilled = sheetMetal.cut({ part: base, face: sheetMetal.outsideFace({ part: base, region: "plate1" }), profiles: [hole] });

            // Assert
            expectVolume(drilled, PLATE_VOLUME - Math.PI * 5 ** 2 * THICKNESS);
        });

        it("should refuse a profile on the outside face's plane but past its outline, as on the inside face", () => {
            // Arrange
            const base = plate();
            const pastOutline = occt.shapes.wire.createCircleWire({ radius: 5, center: [80, -THICKNESS, 0], direction: [0, 1, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: sheetMetal.outsideFace({ part: base, region: "plate1" }), profiles: [pastOutline] }));

            // Assert
            expect(refusal).toBe("profile 1 lies on the face's plane but nowhere on the face, so it would cut nothing: draw it where it overlaps the face.");
        });

        it("should put a profile a hair off the outside face's plane onto it before cutting", () => {
            // Arrange
            const base = plate();
            const nearPlane = occt.shapes.wire.createCircleWire({ radius: 5, center: [-30, -THICKNESS + THICKNESS / 200, 0], direction: [0, 1, 0] });

            // Act
            const drilled = sheetMetal.cut({ part: base, face: sheetMetal.outsideFace({ part: base, region: "plate1" }), profiles: [nearPlane] });

            // Assert
            expectVolume(drilled, PLATE_VOLUME - Math.PI * 5 ** 2 * THICKNESS);
        });

        it("should refuse a profile on the inside face's plane handed the outside face, naming the outside face's plane", () => {
            // Arrange
            const base = plate();
            const insidePlane = occt.shapes.wire.createCircleWire({ radius: 5, center: [-30, 0, 0], direction: [0, 1, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: sheetMetal.outsideFace({ part: base, region: "plate1" }), profiles: [insidePlane] }));

            // Assert
            expect(refusal).toBe("profile 1 lies 2 off the outside face's plane, more than a hundredth of the thickness: draw it on the face, or move it onto it.");
        });

        it("should notch a strip along the outline with a profile reaching far past both ends of it", () => {
            // Arrange
            const base = plate();
            const strip = occt.shapes.wire.createRectangleWire({ width: 820, length: 10, center: [-52.5, 0, 30], direction: [0, 1, 0] });

            // Act
            const notched = sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [strip] });

            // Assert
            expectVolume(notched, PLATE_VOLUME - 100 * 5 * THICKNESS);
        });

        it("should leave a strip a hair from flat, whose every point misses the face, to the cut, which says it bounds no flat face", () => {
            // Arrange
            const base = plate();
            const lift = THICKNESS / 1000;
            const warped = occt.shapes.wire.createPolylineWire({ points: [[-462.5, 0, 25], [357.5, 0, 25], [357.5, lift, 35], [-462.5, 0, 35], [-462.5, 0, 25]] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [warped] }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.cut: profile 1 bounds no flat face");
        });

        it("should cut a hole through and pocket one, recording only the pocket", () => {
            // Arrange
            const base = plate();
            const hole = occt.shapes.wire.createCircleWire({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });

            // Act
            const drilled = sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [hole] });
            const pocketed = sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [hole], depth: 1 });

            // Assert
            expectVolume(drilled, PLATE_VOLUME - 25 * Math.PI * THICKNESS);
            expectVolume(pocketed, PLATE_VOLUME - 25 * Math.PI);
            expect(formsOf(drilled)).toEqual([]);
            expect(formsOf(pocketed).map(form => [form.id, form.kind])).toEqual([["pocket1", "pocket"]]);
            expect(Object.keys(drilled.roles)).toEqual(["walls", "floors"]);
        });

        it("should refuse a pocket as deep as the sheet", () => {
            // Arrange
            const base = plate();
            const hole = occt.shapes.wire.createCircleWire({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.cut({ part: base, face: insideOf(base, "plate1"), profiles: [hole], depth: 3 }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.cut: a pocket's depth lies strictly between 0 and the thickness; a cut through the sheet takes no depth");
        });

        it("should round the four corners of a plate", () => {
            // Arrange
            const base = plate();
            const radius = 5;

            // Act
            const rounded = sheetMetal.roundCorners({ part: base, insideFace: insideOf(base, "plate1"), size: radius });

            // Assert
            expectVolume(rounded, PLATE_VOLUME - 4 * (radius ** 2 - 0.25 * Math.PI * radius ** 2) * THICKNESS);
            expect(rounded.roles["rounds"]).toHaveLength(4);
        });

        it("should round only the corners points name, each point a vertex of its corner", () => {
            // Arrange
            const base = plate();
            const radius = 5;
            const frontRight: Inputs.Base.Point3 = [50, 0, 30];
            const backLeft: Inputs.Base.Point3 = [-50, 0, -30];

            // Act
            const rounded = sheetMetal.roundCorners({ part: base, insideFace: insideOf(base, "plate1"), size: radius, at: [frontRight, backLeft] });

            // Assert
            expectVolume(rounded, PLATE_VOLUME - 2 * (radius ** 2 - 0.25 * Math.PI * radius ** 2) * THICKNESS);
            expect(rounded.roles["rounds"]).toHaveLength(2);
        });

        it("should refuse a point that lies near no corner, by its place in the list", () => {
            // Arrange
            const base = plate();
            const frontRight: Inputs.Base.Point3 = [50, 0, 30];
            const middle: Inputs.Base.Point3 = [0, 0, 0];

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.roundCorners({ part: base, insideFace: insideOf(base, "plate1"), size: 5, at: [frontRight, middle] }));

            // Assert
            expect(refusal).toContain("at[1] is not within a tenth of the thickness of a corner of the face");
        });

        it("should refuse a round too large for the corner's sides", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.roundCorners({ part: base, insideFace: insideOf(base, "plate1"), size: 50 }));

            // Assert
            expect(refusal).toContain("fabrication.sheetMetal.roundCorners: OCCT could not round the corners");
        });

        it("should mirror a flanged part with its record's frames", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const mirrored = sheetMetal.transform({ part, transformation: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] });

            // Assert
            expectVolume(mirrored, volumeOf(part));
            expect(mirrored.frames["flange1"]!.origin[0]).toBeCloseTo(-part.frames["flange1"]!.origin[0], 9);
            expect(mirrored.roles).toEqual({});
            expect(isSheet(mirrored)).toBe(true);
        });

        it("should refuse a matrix that scales", () => {
            // Arrange
            const part = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.transform({ part, transformation: [[2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1]] }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.transform: the matrix is not a rigid motion or a mirror (it scales or shears)");
        });

        it("should refuse a missing matrix as an input error that names transformation", () => {
            // Arrange
            const part = plate();
            const missing: unknown = undefined;

            // Act
            const act = (): Part => sheetMetal.transform({ part, transformation: missing as Inputs.Base.TransformMatrix });

            // Assert
            expect(act).toThrow(InputError);
            expect(act).toThrow("`transformation` is not a matrix of 16 finite numbers, or a list of them.");
        });

        it("should refuse an empty list of matrices as an input error that names transformation", () => {
            // Arrange
            const part = plate();

            // Act
            const act = (): Part => sheetMetal.transform({ part, transformation: [] });

            // Assert
            expect(act).toThrow(InputError);
            expect(act).toThrow("`transformation` holds no matrix: it needs a matrix of 16 finite numbers, or a list of them.");
        });
    });

    describe("forms", () => {

        it("should press two louvers, each recorded and given a role under the name and its number", () => {
            // Arrange
            const base = plate();

            // Act
            const vented = sheetMetal.form({ part: base, face: insideOf(base, "plate1"), kind: Inputs.OCCT.sheetMetalFormEnum.louver, points: [[0, 0, -10], [0, 0, 10]], along: [1, 0, 0], length: 40, width: 8, height: 4 });

            // Assert
            expect(formsOf(vented).map(form => [form.id, form.kind])).toEqual([["louver1.1", "louver"], ["louver1.2", "louver"]]);
            expect(Object.keys(vented.roles).sort()).toEqual(["forms", "louver1.1", "louver1.2"]);
            expect(isSheet(vented)).toBe(true);
        });

        it("should press a dimple and draw an extruded hole", () => {
            // Arrange
            const base = plate();
            const insideFace = insideOf(base, "plate1");

            // Act
            const dimpled = sheetMetal.form({ part: base, face: insideFace, points: [[30, 0, 0]], diameter: 20, depth: 6, draft: 20 });
            const holed = sheetMetal.form({ part: dimpled, face: insideOf(dimpled, "plate1"), kind: Inputs.OCCT.sheetMetalFormEnum.extrudedHole, points: [[-20, 0, 0]], diameter: 10, height: 6 });

            // Assert
            expect(formsOf(holed).map(form => [form.id, form.kind])).toEqual([["dimple1.1", "dimple"], ["extrudedHole1.1", "extrudedHole"]]);
            expect(isSheet(holed)).toBe(true);
        });

        it("should emboss along a closed profile with rounded corners", () => {
            // Arrange
            const base = plate();
            const profile = occt.fillets.fillet2d({ shape: occt.shapes.wire.createRectangleWire({ width: 30, length: 20, center: [-20, 0, 0], direction: [0, 1, 0] }), radius: 6 });

            // Act
            const embossed = sheetMetal.form({ part: base, face: insideOf(base, "plate1"), kind: Inputs.OCCT.sheetMetalFormEnum.emboss, curves: [profile], depth: 6, draft: 20 });

            // Assert
            expect(formsOf(embossed).map(form => form.id)).toEqual(["emboss1.1"]);
        });

        it("should refuse a size another kind of form takes", () => {
            // Arrange
            const base = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.form({ part: base, face: insideOf(base, "plate1"), points: [[0, 0, 0]], diameter: 12, depth: 4, length: 3 }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.form: length is not a setting of a dimple");
        });

        it("should press gussets across a flange's bend", () => {
            // Arrange
            const part = flanged(plate());
            const [across] = sheetMetal.bendNames({ part });

            // Act
            const stiffened = sheetMetal.gusset({ part, across: across!, positions: [15, 45], width: 8, depth: 3 });

            // Assert
            expect(formsOf(stiffened).map(form => [form.id, form.kind])).toEqual([["gusset1.1", "gusset"], ["gusset1.2", "gusset"]]);
            expect(volumeOf(stiffened)).toBeGreaterThan(volumeOf(part));
        });

        it("should refuse a gusset across a bend the part does not hold", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.gusset({ part, across: "nothing", positions: [15] }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.gusset: the record holds no bend named nothing");
        });
    });

    describe("checking a part", () => {

        it("should find a flanged part a sheet with no problems or warnings", () => {
            // Act
            const report = sheetMetal.check({ part: flanged(plate()) });

            // Assert
            expect(report).toEqual({ isSheet: true, problems: [], warnings: [] });
        });

        it("should report a part whose record claims another thickness", () => {
            // Arrange
            const part = plate();
            const record = part.record.replace("\"thickness\":2.0", "\"thickness\":3.0");

            // Act
            const report = sheetMetal.check({ part: { ...part, record } });

            // Assert
            expect(report.isSheet).toBe(false);
            expect(report.problems).toHaveLength(1);
            expect(report.problems[0]).toMatch(/^the record does not match the shape: /);
        });

        it("should report a record that a boolean outside the sheet operations left behind as the one problem that it no longer matches", () => {
            // Arrange
            const part = flanged(plate());
            const boss = occt.shapes.solid.createCylinder({ radius: 8, height: 20, center: [0, -10, 0], direction: [0, 1, 0] });
            const shape = occt.booleans.union({ shapes: [part.shape, boss], keepEdges: false });

            // Act
            const report = sheetMetal.check({ part: { ...part, shape } });

            // Assert
            expect(report.isSheet).toBe(false);
            expect(report.problems).toHaveLength(1);
            expect(report.problems[0]).toMatch(/^the record does not match the shape: .*; a shape changed outside the sheet operations, by a boolean for one, numbers its faces anew$/);
        });

        it("should warn of a bend tighter than the sheet's minimum radius", () => {
            // Act
            const report = sheetMetal.check({ part: flanged(plate({ minimumRadius: 3 })) });

            // Assert
            expect(report.isSheet).toBe(true);
            expect(report.warnings).toEqual(["the sheet's bend radius 2.0 is below its minimum radius 3.0", "bend flange1.b1's inner radius 2.0 is below the sheet's minimum radius 3.0"]);
        });

        it("should refuse a null shape naming the kernel's function", () => {
            // Arrange
            const part = plate();

            // Act
            const refusal = kernelRefusalOf(() => sheetMetal.check({ part: { ...part, shape: new kernel.TopoDS_Shape() } }));

            // Assert
            expect(refusal).toBe("fabrication.sheetMetal.check: the shape is null");
        });
    });

    describe("default names", () => {

        it("should build an unnamed sequence with every name free and the part a sheet", () => {
            // Arrange
            const base = plate();
            const first = flanged(base);
            const second = sheetMetal.flange({ part: first, insideFace: insideOf(first, "plate1"), edge: edgeToward(first, "plate1", [-1, 0, 0]) });
            const hemmed = sheetMetal.hem({ part: second, insideFace: insideOf(second, "plate1"), edge: edgeToward(second, "plate1", [0, 0, 1]), extentStart: 10, extentEnd: 10 });
            const lanced = sheetMetal.lance({ part: hemmed, insideFace: insideOf(hemmed, "plate1"), from: [-10, 0, 0], to: [10, 0, 0], depth: 12 });

            // Act
            const dimpled = sheetMetal.form({ part: lanced, face: insideOf(lanced, "plate1"), points: [[30, 0, -15]], diameter: 16, depth: 6, draft: 20 });

            // Assert
            expect(regionsOf(dimpled)).toEqual(["plate1", "flange1", "flange2", "hem1", "lance1"]);
            expect(bendsOf(dimpled).map(bend => bend.id)).toEqual(["flange1.b1", "flange2.b1", "hem1.b1", "lance1.b1"]);
            expect(formsOf(dimpled).map(form => form.id)).toEqual(["dimple1.1"]);
            expect(isSheet(dimpled)).toBe(true);
        });

        it("should take a name given as an empty text for no name", () => {
            // Act
            const part = plate({ name: "" });

            // Assert
            expect(regionsOf(part)).toEqual(["plate1"]);
        });
    });
});
