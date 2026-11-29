import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { OCCTService } from "../../../occ-service";
import type { OCCTSheetMetal } from "./sheet-metal";
import type * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Part = Models.OCCT.SheetPart<TopoDS_Shape>;

interface RecordRegion {
    id: string;
    faces: { inside: number[]; outside: number[] };
}

interface TestRecord {
    regions: RecordRegion[];
    bends: { faces: { inner: number[] } }[];
}

describe("OCCT sheet metal pickers", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;
    let sheetMetal: OCCTSheetMetal;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
        sheetMetal = occt.fabrication.sheetMetal;
    }, 120_000);

    const plate = (name?: string): Part => sheetMetal.plate({ face: occt.shapes.face.createRectangleFace({ width: 120, length: 80, center: [0, 0, 0], direction: [0, 1, 0] }), name });
    const recordOf = (part: Part): TestRecord => JSON.parse(part.record) as TestRecord;
    const regionOf = (part: Part, name: string): RecordRegion => recordOf(part).regions.find(region => region.id === name)!;
    const faceAt = (part: Part, index: number): TopoDS_Face => occt.shapes.face.getFace({ shape: part.shape, index });
    const areaOf = (face: TopoDS_Face): number => occt.shapes.face.getFaceArea({ shape: face });
    const middleOf = (edge: TopoDS_Edge): Inputs.Base.Point3 => occt.shapes.edge.pointOnEdgeAtParam({ shape: edge, param: 0.5 });
    const lengthOf = (edge: TopoDS_Edge): number => occt.shapes.edge.getEdgeLength({ shape: edge });
    const flanged = (part: Part, inputs: Partial<Inputs.OCCT.SheetMetalFlangeDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge, TopoDS_Shape>> = {}): Part => sheetMetal.flange({ part, insideFace: sheetMetal.insideFace({ part, region: "plate1" }), edge: sheetMetal.insideEdgeToward({ part, region: "plate1", direction: [0, 0, 1] }), ...inputs });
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

    describe("names", () => {

        it("should list the regions and the bends in the order the record holds them", () => {
            // Arrange
            const part = flanged(flanged(plate(), { name: "lip" }), { extentStart: 30, extentEnd: 30 });

            // Act
            const names = [sheetMetal.regionNames({ part }), sheetMetal.bendNames({ part })];

            // Assert
            expect(names).toEqual([["plate1", "lip", "flange1"], ["lip.b1", "flange1.b1"]]);
        });

        it("should refuse a part whose record is not a sheet metal record", () => {
            // Arrange
            const part = { ...plate(), record: "not a record" };

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.regionNames({ part }));

            // Assert
            expect(refusal.property).toBe("part");
            expect(refusal.message).toContain("is not a sheet metal record");
        });

        it("should refuse something that is not a part", () => {
            // Arrange
            const notAPart: unknown = undefined;

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.bendNames({ part: notAPart as Part }));

            // Assert
            expect(refusal.property).toBe("part");
        });
    });

    describe("faces by region", () => {

        it("should pick the region's inside and outside faces as its record names them", () => {
            // Arrange
            const part = plate();
            const region = regionOf(part, "plate1");

            // Act
            const faces = [sheetMetal.insideFace({ part, region: "plate1" }), sheetMetal.outsideFace({ part, region: "plate1" })];

            // Assert
            expect(faces[0]!.IsSame(faceAt(part, region.faces.inside[0]!))).toBe(true);
            expect(faces[1]!.IsSame(faceAt(part, region.faces.outside[0]!))).toBe(true);
            expect(faces.map(areaOf).map(area => Math.round(area))).toEqual([9600, 9600]);
            expect(occt.shapes.face.pointOnUV({ shape: faces[1]!, paramU: 0.5, paramV: 0.5 })[1]).toBeCloseTo(-2, 9);
        });

        it("should pick the largest of a region's several inside faces, as a swept web mitered round a corner has", () => {
            // Arrange
            const profile = occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [0, -30, 0], [0, -30, 20]] });
            const path = occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [100, 0, 0], [100, 80, 0]] });
            const part = sheetMetal.sweep({ profile, path, thickness: 2, bendRadius: 2 });
            const insideAreas = regionOf(part, "sweep1").faces.inside.map(index => areaOf(faceAt(part, index)));

            // Act
            const largest = sheetMetal.insideFace({ part, region: "sweep1" });

            // Assert
            expect(insideAreas.length).toBeGreaterThan(1);
            expect(areaOf(largest)).toBeCloseTo(Math.max(...insideAreas), 9);
        });

        it("should refuse a region the part does not hold, listing those it does", () => {
            // Arrange
            const part = plate("base");

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.insideFace({ part, region: "lid" }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["region", "`region` is \"lid\", which the part does not hold; its regions are base."]);
        });

        it("should refuse a region with no face on the side asked for", () => {
            // Arrange
            const part = plate();
            const record = JSON.parse(part.record) as TestRecord;
            record.regions[0]!.faces.outside = [];

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.outsideFace({ part: { ...part, record: JSON.stringify(record) }, region: "plate1" }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["region", "`region` plate1 has no face on that side."]);
        });
    });

    describe("end faces of a region", () => {
        const middleOf = (face: TopoDS_Face): Inputs.Base.Point3 => occt.shapes.face.pointOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });

        it("should pick a flange's end at each side, the faces its role legEnds lists", () => {
            // Arrange
            const part = flanged(plate());
            const legEnds = part.roles["legEnds"]!;
            const directions: Inputs.Base.Vector3[] = [[1, 0, 0], [-1, 0, 0]];

            // Act
            const ends = directions.map(direction => sheetMetal.endFaceToward({ part, region: "flange1", direction }));

            // Assert
            expect(legEnds).toHaveLength(2);
            expect(ends.map(end => legEnds.find(index => end.IsSame(faceAt(part, index)))).sort()).toEqual([...legEnds].sort());
            expect(ends.map(end => middleOf(end)[0])).toEqual([expect.closeTo(60, 9), expect.closeTo(-60, 9)]);
        });

        it("should pick a flange's rim when the direction runs up its height, the face its role end lists", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const rim = sheetMetal.endFaceToward({ part, region: "flange1", direction: [0, 1, 0] });

            // Assert
            expect(rim.IsSame(faceAt(part, part.roles["end"]![0]!))).toBe(true);
        });

        it("should keep picking a flange's ends after a later operation, whose roles no longer list them", () => {
            // Arrange
            const first = flanged(plate());
            const part = sheetMetal.flange({ part: first, insideFace: sheetMetal.insideFace({ part: first, region: "plate1" }), edge: sheetMetal.insideEdgeToward({ part: first, region: "plate1", direction: [0, 0, -1] }), extentStart: 10, extentEnd: 10 });

            // Act
            const end = sheetMetal.endFaceToward({ part, region: "flange1", direction: [1, 0, 0] });

            // Assert
            expect(part.roles["legEnds"]!.some(index => end.IsSame(faceAt(part, index)))).toBe(false);
            expect(middleOf(end)[0]).toBeCloseTo(60, 9);
            expect(areaOf(end)).toBeCloseTo(areaOf(sheetMetal.endFaceToward({ part: first, region: "flange1", direction: [1, 0, 0] })), 9);
        });

        it("should refuse a direction that points nowhere", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.endFaceToward({ part, region: "flange1", direction: [0, 0, 0] }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["direction", "`direction` is [0, 0, 0], which points nowhere."]);
        });

        it("should refuse a region the part does not hold", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.endFaceToward({ part, region: "lid", direction: [1, 0, 0] }));

            // Assert
            expect(refusal.property).toBe("region");
        });

        it("should refuse a region with no planar face through the thickness beside its inside face", () => {
            // Arrange
            const part = flanged(plate());
            const record = JSON.parse(part.record) as TestRecord;
            const flange = record.regions.find(region => region.id === "flange1")!;
            flange.faces.outside = [...flange.faces.outside, ...flange.faces.inside];
            flange.faces.inside = [...record.bends[0]!.faces.inner];

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.endFaceToward({ part: { ...part, record: JSON.stringify(record) }, region: "flange1", direction: [1, 0, 0] }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["region", "`region` flange1 has no planar face through the thickness at its outline."]);
        });
    });

    describe("edges of an inside face", () => {

        it("should pick the edge lying furthest along a direction", () => {
            // Arrange
            const part = plate();
            const directions: Inputs.Base.Vector3[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1]];

            // Act
            const edges = directions.map(direction => sheetMetal.insideEdgeToward({ part, region: "plate1", direction }));

            // Assert
            expect(edges.map(middleOf).map(point => point.map(value => Math.round(value)))).toEqual([[60, 0, 0], [-60, 0, 0], [0, 0, 40]]);
        });

        it("should pick the longest of the edges lying as far, as beside a flange that stops short", () => {
            // Arrange
            const part = flanged(plate(), { extentStart: 10, extentEnd: 70 });

            // Act
            const edge = sheetMetal.insideEdgeToward({ part, region: "plate1", direction: [0, 0, 1] });

            // Assert
            expect(lengthOf(edge)).toBeCloseTo(68, 9);
            expect(middleOf(edge)[2]).toBeCloseTo(40, 9);
        });

        it("should pick the edge whose middle lies nearest a point", () => {
            // Arrange
            const part = plate();

            // Act
            const edge = sheetMetal.insideEdgeNearest({ part, region: "plate1", point: [10, 0, -38] });

            // Assert
            expect(middleOf(edge).map(value => Math.round(value))).toEqual([0, 0, -40]);
        });

        it("should refuse a point that is not a point", () => {
            // Arrange
            const part = plate();
            const twoNumbers: unknown = [1, 2];

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.insideEdgeNearest({ part, region: "plate1", point: twoNumbers as Inputs.Base.Point3 }));

            // Assert
            expect(refusal.property).toBe("point");
        });

        it("should refuse a direction with no length", () => {
            // Arrange
            const part = plate();

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.insideEdgeToward({ part, region: "plate1", direction: [0, 0, 0] }));

            // Assert
            expect(refusal.property).toBe("direction");
        });

        it("should refuse a direction that points nowhere before it looks for the region", () => {
            // Arrange
            const part = plate();

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.insideEdgeToward({ part, region: "lid", direction: [0, 0, 0] }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["direction", "`direction` is [0, 0, 0], which points nowhere."]);
        });
    });

    describe("an edge between two regions", () => {

        it("should refuse two regions whose faces do not meet", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.edgeBetween({ part, first: "plate1", second: "flange1" }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["second", "`first` plate1 and `second` flange1 share no edge: their faces do not meet."]);
        });

        it("should refuse a region the part does not hold, naming which", () => {
            // Arrange
            const part = plate();

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.edgeBetween({ part, first: "plate1", second: "lid" }));

            // Assert
            expect(refusal.property).toBe("second");
        });
    });

    describe("faces by role", () => {

        it("should pick the faces of a role the last operation returned", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const ends = sheetMetal.facesOfRole({ part, role: "end" });

            // Assert
            expect(ends).toHaveLength(part.roles["end"]!.length);
            expect(ends[0]!.IsSame(faceAt(part, part.roles["end"]![0]!))).toBe(true);
            expect(sheetMetal.facesOfRole({ part, role: "reliefs" })).toEqual([]);
        });

        it("should refuse a role the part does not name, listing those it does", () => {
            // Arrange
            const part = flanged(plate());

            // Act
            const refusal = inputRefusalOf(() => sheetMetal.facesOfRole({ part, role: "rim" }));

            // Assert
            expect([refusal.property, refusal.message]).toEqual(["role", "`role` is \"rim\", which the part does not name; its roles are end, sides, legEnds, reliefs."]);
        });

        it("should refuse a role on a part without roles, and one naming a face the part does not have", () => {
            // Arrange
            const part = plate();
            const noRoles: unknown = undefined;

            // Act
            const refusals = [
                inputRefusalOf(() => sheetMetal.facesOfRole({ part: { ...part, roles: noRoles as Record<string, number[]> }, role: "walls" })),
                inputRefusalOf(() => sheetMetal.facesOfRole({ part: { ...part, roles: { walls: [0, 600] } }, role: "walls" })),
            ];

            // Assert
            expect(refusals.map(refusal => refusal.message)).toEqual(["`role` is \"walls\", which the part does not name; its roles are none.", "`role` names face 600, which the part does not have: it has 6 faces."]);
        });
    });
});
