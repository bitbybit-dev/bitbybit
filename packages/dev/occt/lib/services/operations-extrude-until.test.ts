import { beforeAll, describe, expect, it } from "vitest";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../api/inputs";
import { OCCTService } from "../occ-service";

type Vec3 = Inputs.Base.Vector3;
type Extrude = Omit<Inputs.OCCT.ExtrudeUntilDto<TopoDS_Shape>, "shape" | "until">;

const UP: Vec3 = [0, 0, 1];
const DOWN: Vec3 = [0, 0, -1];

describe("operations.extrudeUntil", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const square = (size: number, center: Vec3 = [0, 0, 0]): TopoDS_Face => occt.shapes.face.createSquareFace({ size, center, direction: UP });
    const slab = (bottom: number, size = 40, x = 0): TopoDS_Shape => occt.shapes.solid.createBox({ width: size, height: size, length: 2, center: [x, 0, bottom + 1] });
    const tilted = (shape: TopoDS_Shape, angle: number, height: number): TopoDS_Shape => occt.transforms.rotateAroundCenter({ shape, axis: [1, 0, 0], angle, center: [0, 0, height] });
    const rod = (height: number, radius: number, length = 40): TopoDS_Shape => occt.shapes.solid.createCylinder({ radius, height: length, center: [-length / 2, 0, height], direction: [1, 0, 0], originOnCenter: false });
    const compound = (...shapes: TopoDS_Shape[]): TopoDS_Shape => occt.shapes.compound.makeCompound({ shapes });
    const lowestFaceOf = (shape: TopoDS_Shape): TopoDS_Face => occt.shapes.face.getFace({ shape, index: occt.select.faces.extreme({ shape, direction: DOWN })[0]! });
    const sideOf = (shape: TopoDS_Shape, type: string): TopoDS_Face => occt.shapes.face.getFaces({ shape }).find(face => kernel.GetFaceSurfaceType(face) === type)!;
    const wallOf = (shape: TopoDS_Shape): TopoDS_Face => sideOf(shape, "cylinder");
    const disc = (radius: number, center: Vec3 = [0, 0, 0]): TopoDS_Face => occt.shapes.face.createCircleFace({ radius, center, direction: UP });
    const coneFrom = (radius1: number, radius2: number, bottom: number, height: number): TopoDS_Face => sideOf(occt.shapes.solid.createCone({ radius1, radius2, height, center: [0, 0, bottom], direction: UP, angle: 360 }), "cone");
    const sweptWall = (outline: TopoDS_Shape): TopoDS_Face => sideOf(occt.operations.extrude({ shape: outline, direction: [2, 0, 0] }), "extrusion");
    const wholeSurfaceOf = (face: TopoDS_Face): TopoDS_Face => occt.shapes.face.faceFromSurface({ shape: occt.geom.surfaces.surfaceFromFace({ shape: face }), tolerance: 1e-7 });
    const resurfaced = (shape: TopoDS_Shape, surface: RegExp, instead: string): TopoDS_Face => occt.shapes.face.getFace({ shape: occt.io.loadBrep({ brepData: occt.io.saveShapeBrep({ shape }).replace(surface, instead) }), index: 0 });
    const extruded = (shape: TopoDS_Shape, until: TopoDS_Shape, more: Extrude = {}): TopoDS_Shape => occt.operations.extrudeUntil({ shape, until, ...more });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolids({ shape }).reduce((sum, solid) => sum + occt.shapes.solid.getSolidVolume({ shape: solid }), 0);
    const heightsOf = (shape: TopoDS_Shape): number[] => {
        const { min, max } = occt.analysis.measure.tightBoundingBox({ shape });
        return [min[2], max[2]];
    };

    describe("where it ends", () => {
        it("should end at the first face of a body, as one valid solid", () => {
            // Act
            const result = extruded(square(4), slab(10));

            // Assert
            expect(result.ShapeType()).toBe(kernel.TopAbs_ShapeEnum.SOLID);
            expect(occt.shapeFix.isValid({ shape: result })).toBe(true);
            expect(volumeOf(result)).toBeCloseTo(160, 6);
        });

        it("should be cut to the slope of what it meets", () => {
            // Act
            const result = extruded(square(4), tilted(slab(10), 30, 10));

            // Assert
            const rise = 2 * Math.tan(Math.PI / 6);
            expect(volumeOf(result)).toBeCloseTo(160, 6);
            expect(heightsOf(result)).toStrictEqual([expect.closeTo(0, 6), expect.closeTo(10 + rise, 6)]);
        });

        it("should take a face as going on past its edges, and a body as it is", () => {
            // Arrange
            const narrow = slab(10, 2, 60);

            // Act
            const result = extruded(square(4), lowestFaceOf(narrow));

            // Assert
            expect(volumeOf(result)).toBeCloseTo(160, 6);
            expect(() => extruded(square(4), narrow)).toThrow("A part of `shape` has nothing of `until` ahead of it to stop at");
        });

        it("should end at a face without edges, as a whole plane has", () => {
            // Arrange
            const plane = wholeSurfaceOf(square(1, [0, 0, 10]));

            // Act
            const result = extruded(square(4), plane);

            // Assert
            expect(volumeOf(result)).toBeCloseTo(160, 6);
        });

        it("should end at the first faces it meets when one body is in front of another", () => {
            // Act
            const result = extruded(square(4), compound(slab(20), slab(10)));

            // Assert
            expect(heightsOf(result)).toStrictEqual([expect.closeTo(0, 6), expect.closeTo(10, 6)]);
        });

        it.each([{ height: 10, ends: 5 }, { height: -10, ends: -5 }])("should end on the near side of a rod at height $height, across its seam", ({ height, ends }) => {
            // Arrange
            const round = rod(height, 5);

            // Act
            const results = [round, wallOf(round)].map(until => extruded(square(4), until));

            // Assert
            const reach = Math.abs(ends) + 5 - Math.sqrt(25 - 4);
            results.forEach(result => {
                expect(heightsOf(result).map(Math.abs).sort((a, b) => a - b)).toStrictEqual([expect.closeTo(0, 6), expect.closeTo(reach, 5)]);
            });
            expect(occt.shapes.face.getFaces({ shape: results[1]! })).toHaveLength(6);
        });

        it("should follow the body when it moves", () => {
            // Arrange
            const profile = square(4);

            // Act
            const volumes = [10, 25].map(bottom => volumeOf(extruded(profile, slab(bottom))));

            // Assert
            expect(volumes).toStrictEqual([expect.closeTo(160, 6), expect.closeTo(400, 6)]);
        });
    });

    describe("the surface a face lies on", () => {
        it("should end at a cone whose tip points at the profile", () => {
            // Act
            const result = extruded(disc(1), coneFrom(0, 5, 20, 10));

            // Assert
            expect(heightsOf(result)).toStrictEqual([expect.closeTo(0, 6), expect.closeTo(22, 6)]);
            expect(volumeOf(result)).toBeCloseTo(Math.PI * (20 + 4 / 3), 6);
        });

        it("should reach a steep cone far beyond the face it is given", () => {
            // Arrange
            const slope = Math.tan(3 * Math.PI / 180);

            // Act
            const result = extruded(disc(0.5, [5, 0, 0]), coneFrom(10, 10 - 2 * slope, 10, 2), { direction: UP });

            // Assert
            expect(heightsOf(result)[1]).toBeCloseTo(10 + 5.5 / slope, 5);
            expect(occt.shapeFix.isValid({ shape: result })).toBe(true);
        });

        it("should reach a cone it nearly runs along", () => {
            // Arrange
            const lean = Math.tan(43 * Math.PI / 180);

            // Act
            const result = extruded(disc(0.5, [20, 0, 0]), coneFrom(5, 7, 10, 2), { direction: [lean, 0, 1] });

            // Assert
            expect(heightsOf(result)[1]).toBeCloseTo(25.5 / (1 - lean), 3);
        });

        it("should follow a ball well past the small patch of it that is given", () => {
            // Arrange
            const patch = sideOf(occt.booleans.intersection({ shapes: [occt.shapes.solid.createSphere({ radius: 20, center: [0, 0, 30] }), slab(9, 1)], keepEdges: true }), "sphere");

            // Act
            const result = extruded(square(16), patch);

            // Assert
            expect(heightsOf(result)).toStrictEqual([expect.closeTo(0, 6), expect.closeTo(30 - Math.sqrt(400 - 128), 5)]);
        });

        it("should end at the wall of an extruded curve, open or closed", () => {
            // Arrange
            const waves = occt.shapes.wire.interpolatePoints({ points: [-10, -6, -2, 2, 6, 10].map((y, index): Vec3 => [-1, y, 20 + index % 2]), periodic: false, tolerance: 1e-7 });
            const oval = occt.shapes.wire.createEllipseWire({ radiusMinor: 4, radiusMajor: 6, center: [-1, 0, 20], direction: [1, 0, 0] });

            // Act
            const volumes = [waves, oval].map(outline => volumeOf(extruded(square(4), sweptWall(outline))));

            // Assert
            const underTheOval = 80 - 24 * (Math.sqrt(3) / 4 + Math.PI / 6);
            expect(volumes).toStrictEqual([expect.closeTo(328, 5), expect.closeTo(4 * underTheOval, 5)]);
        });

        it("should end at the inner wall of a shelled curve, as it goes on past its edges", () => {
            // Arrange
            const waves = occt.shapes.wire.interpolatePoints({ points: [-10, -6, -2, 2, 6, 10].map((y, index): Vec3 => [-1, y, 20 + index % 2]), periodic: false, tolerance: 1e-7 });
            const shell = (length: number): TopoDS_Face => sideOf(occt.operations.offset({ shape: occt.operations.extrude({ shape: waves, direction: [length, 0, 0] }), distance: 1, tolerance: 1e-3 }), "offset");

            // Act
            const [short, long] = [2, 8].map(length => volumeOf(extruded(square(1.5, [0, 3, 0]), shell(length))));

            // Assert
            expect(short).toBeCloseTo(long!, 5);
            expect(volumeOf(extruded(square(4), shell(2)))).toBeGreaterThan(300);
        });

        it("should end at the waist an endless slanting line makes when it turns", () => {
            // Arrange
            const turned = occt.operations.revolve({ shape: occt.shapes.edge.line({ start: [-10, 4, -3], end: [10, 4, 3] }), angle: 360, direction: [1, 0, 0], copy: false });
            const waist = resurfaced(occt.transforms.translate({ shape: turned, translation: [0, 0, 20] }), /(Surfaces 1\n7 .*\n)8 .*\n/, "$1");

            // Act
            const result = extruded(square(4), waist);

            // Assert
            expect(heightsOf(result)).toStrictEqual([expect.closeTo(0, 6), expect.closeTo(20 - Math.sqrt(12), 5)]);
            expect(occt.shapeFix.isValid({ shape: result })).toBe(true);
        });

        it.each([0, 180])("should end on a strip of a rod wherever the rod's seam lies, turned by %i degrees", angle => {
            // Arrange
            const turned = occt.transforms.rotateAroundCenter({ shape: rod(20, 5), axis: [1, 0, 0], angle, center: [0, 0, 20] });
            const strip = wallOf(occt.booleans.intersection({ shapes: [turned, occt.shapes.solid.createBox({ width: 40, height: 2, length: 20, center: [0, 2, 10] })], keepEdges: true }));

            // Act
            const result = extruded(square(8), strip);

            // Assert
            expect(volumeOf(result)).toBeCloseTo(8 * (148 - 25 * Math.asin(0.8)), 5);
        });

        it("should take a flat face whose surface ends with it as going on all the same", () => {
            // Arrange
            const ending = resurfaced(square(4, [0, 0, 10]), /(Surfaces 1\n)(.*\n)/, "$110 -2 2 -2 2 \n$2");

            // Act
            const result = extruded(square(8), ending);

            // Assert
            expect(kernel.GetFaceSurfaceType(ending)).toBe("trimmed");
            expect(volumeOf(result)).toBeCloseTo(640, 6);
        });
    });

    describe("which way it goes", () => {
        it.each([{ bottom: 10, spans: [0, 10] }, { bottom: -12, spans: [-10, 0] }])("should find the side where the body lies from $bottom by itself", ({ bottom, spans }) => {
            // Act
            const result = extruded(square(4), slab(bottom));

            // Assert
            expect(heightsOf(result)).toStrictEqual(spans.map(height => expect.closeTo(height, 6)));
        });

        it("should go along a slanting direction, whatever its length", () => {
            // Act
            const results = [[1, 0, 1], [30, 0, 30]].map(direction => extruded(square(4), slab(10), { direction: direction as Vec3 }));

            // Assert
            results.forEach(result => {
                const { min, max } = occt.analysis.measure.tightBoundingBox({ shape: result });
                expect([min[0], max[0]]).toStrictEqual([expect.closeTo(-2, 6), expect.closeTo(12, 6)]);
                expect(volumeOf(result)).toBeCloseTo(160, 6);
            });
        });

        it("should ask for a direction between two bodies, and take it", () => {
            // Arrange
            const around = compound(slab(10), slab(-22));

            // Act
            const result = extruded(square(4), around, { direction: DOWN });

            // Assert
            expect(heightsOf(result)).toStrictEqual([expect.closeTo(-20, 6), expect.closeTo(0, 6)]);
            expect(() => extruded(square(4), around)).toThrow("`until` lies on both sides of `shape`: give a `direction` to say which way to go.");
        });
    });

    describe("what it starts from", () => {
        it("should sweep each of several faces in one plane", () => {
            // Act
            const result = extruded(compound(square(2, [-5, 0, 0]), square(2, [5, 0, 0])), slab(10));

            // Assert
            expect(result.ShapeType()).toBe(kernel.TopAbs_ShapeEnum.COMPOUND);
            expect(occt.shapes.solid.getSolids({ shape: result })).toHaveLength(2);
            expect(volumeOf(result)).toBeCloseTo(80, 6);
        });

        it("should sweep faces of different outlines, whichever comes first", () => {
            // Arrange
            const [round, edged] = [disc(1, [6, 0, 0]), square(4)];

            // Act
            const volumes = [compound(round, edged), compound(edged, round)].map(profile => volumeOf(extruded(profile, slab(10))));

            // Assert
            const both = 160 + 10 * Math.PI;
            expect(volumes).toStrictEqual([expect.closeTo(both, 5), expect.closeTo(both, 5)]);
        });

        it("should keep a hole of the profile, and take a face stretched into a freeform one", () => {
            // Arrange
            const ring = occt.shapes.face.createFaceFromWires({ shapes: [occt.shapes.wire.createCircleWire({ radius: 3, center: [0, 0, 0], direction: UP }), occt.shapes.wire.createCircleWire({ radius: 1, center: [0, 0, 0], direction: DOWN })], planar: true });
            const oval = occt.transforms.scale3d({ shape: ring, scale: [2, 1, 1], center: [0, 0, 0] });

            // Act
            const volumes = [ring, oval].map(profile => volumeOf(extruded(profile, slab(10))));

            // Assert
            expect(volumes).toStrictEqual([expect.closeTo(80 * Math.PI, 4), expect.closeTo(160 * Math.PI, 3)]);
        });

        it("should leave the profile and the body as they were", () => {
            // Arrange
            const profile = square(4);
            const body = tilted(slab(10), 20, 10);
            const before = [profile, body].map(shape => occt.io.saveShapeBrep({ shape }));

            // Act
            extruded(profile, body);
            extruded(profile, lowestFaceOf(body));

            // Assert
            expect([profile, body].map(shape => occt.io.saveShapeBrep({ shape }))).toStrictEqual(before);
            expect(occt.shapes.face.getFaceArea({ shape: profile })).toBeCloseTo(16, 9);
            expect(volumeOf(body)).toBeCloseTo(3200, 6);
            expect(occt.shapeFix.isValid({ shape: body })).toBe(true);
        });
    });

    describe("skipUnstopped", () => {
        it("should leave out a face that is not stopped all over", () => {
            // Arrange
            const row = compound(square(2, [-10, 0, 0]), square(2, [0, 0, 0]), square(2, [10, 0, 0]));

            // Act
            const result = extruded(row, slab(10, 40, 20), { skipUnstopped: true });

            // Assert
            expect(volumeOf(result)).toBeCloseTo(40, 6);
            expect(occt.analysis.measure.tightBoundingBox({ shape: result }).min[0]).toBeCloseTo(9, 6);
        });

        it("should keep the part of a face that lies inside the body", () => {
            // Act
            const result = extruded(square(4), slab(-1, 40, 21), { skipUnstopped: true, direction: UP });

            // Assert
            expect(volumeOf(result)).toBeCloseTo(4, 6);
        });

        it("should keep what a face through the profile stops", () => {
            // Arrange
            const slope = tilted(square(40), 45, 0);

            // Act
            const result = extruded(square(4), slope, { skipUnstopped: true, direction: UP });

            // Assert
            expect(volumeOf(result)).toBeCloseTo(4 * 2, 6);
            expect(() => extruded(square(4), slope, { direction: UP })).toThrow("`until`, extended as far as its surface goes, runs through `shape` itself");
        });

        it("should refuse a profile that nothing stops at all", () => {
            // Act & Assert
            expect(() => extruded(square(4), slab(10, 4, 20), { skipUnstopped: true })).toThrow("`until` stops no part of `shape` all over, so nothing is left to extrude.");
        });
    });

    describe("what it refuses", () => {
        const wire = (): TopoDS_Shape => occt.shapes.wire.createSquareWire({ size: 4, center: [0, 0, 0], direction: UP });
        const dome = (): TopoDS_Shape => sideOf(occt.booleans.intersection({ shapes: [occt.shapes.solid.createSphere({ radius: 3, center: [0, 0, 0] }), occt.shapes.solid.createBox({ width: 10, height: 10, length: 10, center: [0, 7, 0] })], keepEdges: false }), "sphere");
        const mesh = (): TopoDS_Shape => occt.io.loadStl({ stlData: occt.io.saveShapeStl({ shape: slab(10), precision: 0.1, adjustYtoZ: false, binary: false }), asFaces: false });
        const endlessRod = (): TopoDS_Shape => wholeSurfaceOf(wallOf(rod(20, 5)));

        it.each<{ what: string; inputs: () => Inputs.OCCT.ExtrudeUntilDto<TopoDS_Shape>; reason: string; property: string }>([
            { what: "a wire for a profile", inputs: () => ({ shape: wire(), until: slab(10) }), reason: "`shape` holds no face: make a face of the outline first", property: "shape" },
            { what: "a body for a profile", inputs: () => ({ shape: slab(0), until: slab(10) }), reason: "`shape` is not flat", property: "shape" },
            { what: "a curved face for a profile", inputs: () => ({ shape: wallOf(rod(0, 2)), until: slab(10) }), reason: "`shape` is not flat", property: "shape" },
            { what: "a dome with a flat rim", inputs: () => ({ shape: dome(), until: slab(10) }), reason: "`shape` is not flat", property: "shape" },
            { what: "a wire beside the faces", inputs: () => ({ shape: compound(wire(), square(4, [9, 0, 0])), until: slab(10) }), reason: "`shape` holds a wire or an edge beside its faces", property: "shape" },
            { what: "a mesh for a profile", inputs: () => ({ shape: mesh(), until: slab(20) }), reason: "`shape` holds a mesh, which has triangles but no surface", property: "shape" },
            { what: "a profile without end", inputs: () => ({ shape: wholeSurfaceOf(square(4)), until: slab(10) }), reason: "`shape` goes on without end", property: "shape" },
            { what: "faces in different planes", inputs: () => ({ shape: compound(square(4), square(4, [0, 0, 1])), until: slab(10) }), reason: "`shape` is not flat", property: "shape" },
            { what: "a wire to end at", inputs: () => ({ shape: square(4), until: wire() }), reason: "`until` holds no face", property: "until" },
            { what: "a mesh to end at", inputs: () => ({ shape: square(4), until: compound(slab(20), mesh()) }), reason: "`until` holds a mesh, which has triangles but no surface", property: "until" },
            { what: "a curved face without end", inputs: () => ({ shape: square(4), until: endlessRod() }), reason: "`until` goes on without end: only a single flat face may", property: "until" },
            { what: "nothing to end at", inputs: () => ({ shape: square(4) }) as Inputs.OCCT.ExtrudeUntilDto<TopoDS_Shape>, reason: "`until` is missing or empty", property: "until" },
            { what: "a face in the profile's own plane", inputs: () => ({ shape: square(4), until: square(8) }), reason: "`until` lies in the plane of `shape`", property: "until" },
            { what: "a body behind the profile", inputs: () => ({ shape: square(4), until: slab(10), direction: DOWN }), reason: "`until` lies behind `shape` or in its plane, seen along `direction`", property: "until" },
            { what: "a flat face it runs along", inputs: () => ({ shape: square(4), until: occt.shapes.face.createSquareFace({ size: 4, center: [9, 0, 9], direction: [1, 0, 0] }) }), reason: "`until` is a flat face that runs along the extrusion", property: "until" },
            { what: "a round face smaller than the profile", inputs: () => ({ shape: square(8), until: occt.shapes.face.getFace({ shape: occt.shapes.solid.createSphere({ radius: 2, center: [0, 0, 10] }), index: 0 }) }), reason: "`until`, extended as far as its surface goes, does not stop all of `shape`", property: "until" },
            { what: "a direction along the profile", inputs: () => ({ shape: square(4), until: slab(10), direction: [1, 0, 0] }), reason: "`direction` runs along the plane of `shape`", property: "direction" },
            { what: "a direction that points nowhere", inputs: () => ({ shape: square(4), until: slab(10), direction: [0, 0, 0] }), reason: "`direction` is [0, 0, 0], which points nowhere.", property: "direction" },
        ])("should refuse $what", ({ inputs, reason, property }) => {
            // Act
            const refused = (): TopoDS_Shape => occt.operations.extrudeUntil(inputs());

            // Assert
            expect(refused).toThrow(reason);
            expect(refused).toThrow(expect.objectContaining({ name: "InputError", property }));
        });
    });
});
