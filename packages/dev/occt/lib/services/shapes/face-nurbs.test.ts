import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import { BaseBitByBit, InputError } from "@bitbybit-dev/base";

describe("OCCT faces on NURBS surfaces", () => {
    let occt: OCCTService;
    let kernel: BitbybitOcctModule;
    const base = new BaseBitByBit();

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const TOP = 5;
    const thrownBy = (action: () => unknown): Error => {
        try {
            action();
        } catch (error) {
            expect(error).toBeInstanceOf(Error);
            return error as Error;
        }
        throw new Error("expected a refusal, but nothing was thrown");
    };
    const box = (): TopoDS_Shape => occt.shapes.solid.createBox({ width: 10, length: 10, height: 10, center: [0, 0, 0] });
    const faceOf = (shape: TopoDS_Shape, index: number): TopoDS_Face => occt.shapes.face.getFace({ shape, index });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const saddle = (): Inputs.Base.NurbsSurface => base.nurbs.surface.create({
        degreeU: 3,
        degreeV: 2,
        poles: [0, 1, 2, 3, 4].map(i => [0, 1, 2, 3].map((j): Inputs.Base.Point3 => [i * 2, j * 3, (i - 2) * (j - 1.5)])),
    });
    const bicubicTopOf = (shape: TopoDS_Shape): Inputs.Base.NurbsSurface => {
        const { surface } = occt.shapes.face.nurbsSurfaceOf({ shape: faceOf(shape, TOP), convert: true });
        const bicubic = base.nurbs.surface.elevateDegree({ surface, degreeU: 3, degreeV: 3 });
        return base.nurbs.surface.refine({ surface: bicubic, poleCountU: 6, poleCountV: 6 });
    };
    const domed = (surface: Inputs.Base.NurbsSurface, height: number): Inputs.Base.NurbsSurface => {
        const inner = [1, 2, 3, 4].flatMap(i => [1, 2, 3, 4].map((j): [number, number] => [i, j]));
        return base.nurbs.surface.movePoles({ surface, poleIndexes: inner, translations: inner.map((): Inputs.Base.Vector3 => [0, 0, height]) });
    };

    describe("fromNurbsSurface", () => {
        it("should make a face that covers the whole surface and reads back as the same net", () => {
            // Arrange
            const surface = saddle();

            // Act
            const face = occt.shapes.face.fromNurbsSurface({ surface });

            // Assert
            expect(occt.shapes.face.nurbsSurfaceOf({ shape: face })).toEqual({ surface: { ...surface, periodicU: false, periodicV: false }, kind: "bspline", untrimmed: true });
        });

        it("should keep the weights and the periodic direction of a surface that closes on itself", () => {
            // Arrange
            const cylinder = occt.shapes.solid.createCylinder({ radius: 4, height: 6, center: [0, 0, 0], direction: [0, 0, 1] });
            const { surface } = occt.shapes.face.nurbsSurfaceOf({ shape: faceOf(cylinder, 0), convert: true });

            // Act
            const face = occt.shapes.face.fromNurbsSurface({ surface });

            // Assert
            expect(surface.periodicU).toBe(true);
            expect(surface.weights).toBeDefined();
            expect(occt.shapes.face.nurbsSurfaceOf({ shape: face })).toEqual({ surface, kind: "bspline", untrimmed: true });
        });

        it("should refuse a surface of degree 0 as the surface, before making anything", () => {
            // Arrange
            const surface = { ...saddle(), degreeU: 0 };

            // Act
            const refused = thrownBy(() => occt.shapes.face.fromNurbsSurface({ surface }));

            // Assert
            expect(refused).toEqual(expect.objectContaining({ name: "InputError", property: "surface", message: expect.stringContaining("`surface.degreeU` must be a whole number from 1 to 25; it is 0.") }));
        });

        it("should refuse knots too close to tell apart as the surface, before making anything", () => {
            // Arrange
            const surface = { ...saddle(), knotsU: [0, 1e-14, 1], multiplicitiesU: [4, 1, 4] };

            // Act
            const refused = thrownBy(() => occt.shapes.face.fromNurbsSurface({ surface }));

            // Assert
            expect(refused).toEqual(expect.objectContaining({ name: "InputError", property: "surface", message: expect.stringContaining("`surface.knotsU[1]` is 1e-14") }));
        });
    });

    describe("nurbsSurfaceOf", () => {
        it("should convert the flat top of a box when asked, as a net of its four corners over the whole face", () => {
            // Arrange
            const top = faceOf(box(), TOP);

            // Act
            const read = occt.shapes.face.nurbsSurfaceOf({ shape: top, convert: true });

            // Assert
            expect(read.kind).toBe("plane");
            expect(read.untrimmed).toBe(true);
            expect(read.surface.degreeU).toBe(1);
            expect(read.surface.degreeV).toBe(1);
            expect(read.surface.poles.flat()).toHaveLength(4);
            expect(read.surface.poles.flat()).toEqual(expect.arrayContaining([[-5, -5, 5], [5, -5, 5], [-5, 5, 5], [5, 5, 5]]));
            expect(read.surface.weights).toBeUndefined();
        });

        it("should refuse a cylinder wall unless asked to convert it, naming itself", () => {
            // Arrange
            const cylinder = occt.shapes.solid.createCylinder({ radius: 4, height: 6, center: [0, 0, 0], direction: [0, 0, 1] });
            const wall = faceOf(cylinder, 0);

            // Act
            const refused = thrownBy(() => occt.shapes.face.nurbsSurfaceOf({ shape: wall }));

            // Assert
            expect(refused.message).toBe("shapes.face.nurbsSurfaceOf: the face's surface is a cylinder, not a B-spline, and converting it was not asked for");
        });

        it("should report a round face as trimmed", () => {
            // Arrange
            const disc = occt.shapes.face.createCircleFace({ radius: 3, center: [0, 0, 0], direction: [0, 0, 1] });

            // Act
            const read = occt.shapes.face.nurbsSurfaceOf({ shape: disc, convert: true });

            // Assert
            expect(read).toEqual(expect.objectContaining({ kind: "plane", untrimmed: false }));
        });

        it("should refuse a shape that is not a face", () => {
            // Act
            const refused = thrownBy(() => occt.shapes.face.nurbsSurfaceOf({ shape: box(), convert: true }));

            // Assert
            expect(refused).toEqual(expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` is a solid, not a face." }));
        });
    });

    describe("replaceSurface", () => {
        it("should dome the top of a box into a larger valid solid, leaving the box as it was", () => {
            // Arrange
            const shape = box();
            const surface = domed(bicubicTopOf(shape), 2);

            // Act
            const result = occt.shapes.face.replaceSurface({ shape, index: TOP, surface });

            // Assert
            expect(occt.shapeFix.isValid({ shape: result })).toBe(true);
            expect(volumeOf(result)).toBeGreaterThan(1010);
            expect(volumeOf(shape)).toBeCloseTo(1000, 9);
            expect(occt.shapes.face.getFaces({ shape: result })).toHaveLength(6);
        });

        it("should keep the volume when the surface is the face's own, refined exactly", () => {
            // Arrange
            const shape = box();
            const surface = bicubicTopOf(shape);

            // Act
            const result = occt.shapes.face.replaceSurface({ shape, index: TOP, surface });

            // Assert
            expect(Math.abs(volumeOf(result) - 1000) / 1000).toBeLessThan(1e-9);
        });

        it("should place the face where the NURBS preview of the surface puts it", () => {
            // Arrange
            const shape = box();
            const surface = domed(bicubicTopOf(shape), 2);
            const fractions = base.vector.spanLinearItems({ min: 0, max: 1, nrItems: 5 });
            const [uMin, uMax] = [surface.knotsU[0]!, surface.knotsU[surface.knotsU.length - 1]!];
            const [vMin, vMax] = [surface.knotsV[0]!, surface.knotsV[surface.knotsV.length - 1]!];
            const result = occt.shapes.face.replaceSurface({ shape, index: TOP, surface });
            const top = faceOf(result, TOP);

            // Act
            const gaps = fractions.flatMap(fu => fractions.map(fv => base.vector.dist({
                first: occt.shapes.face.pointOnUV({ shape: top, paramU: fu, paramV: fv }),
                second: base.nurbs.surface.pointAt({ surface, u: base.math.lerp({ start: uMin, end: uMax, t: fu }), v: base.math.lerp({ start: vMin, end: vMax, t: fv }) }),
            })));

            // Assert
            expect(base.vector.max({ vector: gaps })).toBeLessThan(0.01);
        });

        it("should refuse a surface whose corner leaves the face's edges, naming itself", () => {
            // Arrange
            const shape = box();
            const surface = base.nurbs.surface.movePoles({ surface: bicubicTopOf(shape), poleIndexes: [[0, 0]], translations: [[0, 0, 1]] });

            // Act
            const refused = thrownBy(() => occt.shapes.face.replaceSurface({ shape, index: TOP, surface }));

            // Assert
            expect(refused.message).toMatch(/^shapes\.face\.replaceSurface: the new surface leaves (edge|vertex) \d+ by /);
        });

        it("should refuse a face that does not cover its whole surface", () => {
            // Arrange
            const shape = occt.shapes.solid.createCylinder({ radius: 4, height: 6, center: [0, 0, 0], direction: [0, 0, 1] });
            const surface = saddle();

            // Act
            const refused = thrownBy(() => occt.shapes.face.replaceSurface({ shape, index: 1, surface }));

            // Assert
            expect(refused.message).toBe("shapes.face.replaceSurface: face 1 is trimmed: its boundary is not one loop along the bounds of its surface's parameters");
        });

        it.each([
            ["a tolerance of 0", { tolerance: 0 }, "tolerance"],
            ["an index below 0", { index: -1 }, "index"],
            ["a surface without poles", { surface: { ...saddle(), poles: [] } }, "surface"],
        ])("should refuse %s before the kernel runs", (_, change, property) => {
            // Arrange
            const shape = box();
            const inputs = { shape, index: TOP, surface: saddle(), ...change };

            // Act
            const refused = thrownBy(() => occt.shapes.face.replaceSurface(inputs));

            // Assert
            expect(refused).toBeInstanceOf(InputError);
            expect(refused).toEqual(expect.objectContaining({ property }));
        });
    });

    describe("replaceSurfaceWithHistory", () => {
        it("should give the same shape as replaceSurface with one history in which each face lists the face it became", () => {
            // Arrange
            const shape = box();
            const surface = domed(bicubicTopOf(shape), 2);

            // Act
            const { shape: result, histories } = occt.shapes.face.replaceSurfaceWithHistory({ shape, index: TOP, surface });

            // Assert
            expect(volumeOf(result)).toBeCloseTo(volumeOf(occt.shapes.face.replaceSurface({ shape, index: TOP, surface })), 9);
            expect(histories).toHaveLength(1);
            expect(histories[0]!.faces).toEqual([[0], [1], [2], [3], [4], [5]]);
        });

        it("should name itself when it refuses a surface that leaves the face's edges", () => {
            // Arrange
            const shape = box();
            const surface = base.nurbs.surface.movePoles({ surface: bicubicTopOf(shape), poleIndexes: [[0, 0]], translations: [[0, 0, 1]] });

            // Act
            const refused = thrownBy(() => occt.shapes.face.replaceSurfaceWithHistory({ shape, index: TOP, surface }));

            // Assert
            expect(refused.message).toMatch(/^shapes\.face\.replaceSurfaceWithHistory: the new surface leaves /);
        });
    });

    describe("refitNurbs", () => {
        it("should rebuild a cylinder wall closely and say how far it strays", () => {
            // Arrange
            const cylinder = occt.shapes.solid.createCylinder({ radius: 4, height: 6, center: [0, 0, 0], direction: [0, 0, 1] });
            const wall = faceOf(cylinder, 0);

            // Act
            const { face, deviation } = occt.shapes.face.refitNurbs({ shape: wall, samplesU: 24, samplesV: 4 });

            // Assert
            expect(deviation).toBeGreaterThan(0);
            expect(deviation).toBeLessThan(1e-3);
            expect(occt.shapes.face.getFaceArea({ shape: face })).toBeCloseTo(occt.shapes.face.getFaceArea({ shape: wall }), 2);
        });

        it("should stray further through fewer samples", () => {
            // Arrange
            const cylinder = occt.shapes.solid.createCylinder({ radius: 4, height: 6, center: [0, 0, 0], direction: [0, 0, 1] });
            const wall = faceOf(cylinder, 0);

            // Act
            const coarse = occt.shapes.face.refitNurbs({ shape: wall, samplesU: 6, samplesV: 2 });
            const fine = occt.shapes.face.refitNurbs({ shape: wall, samplesU: 24, samplesV: 2 });

            // Assert
            expect(coarse.deviation).toBeGreaterThan(fine.deviation * 10);
        });

        it("should approximate within the degrees it is given", () => {
            // Arrange
            const face = occt.shapes.face.fromNurbsSurface({ surface: saddle() });

            // Act
            const { face: refit, deviation } = occt.shapes.face.refitNurbs({ shape: face, interpolate: false, degreeMin: 2, degreeMax: 4, tolerance: 1e-3 });

            // Assert
            expect(deviation).toBeLessThan(1e-2);
            expect(occt.shapes.face.nurbsSurfaceOf({ shape: refit }).surface.degreeU).toBeLessThanOrEqual(4);
        });

        it.each([
            ["one sample along U", { samplesU: 1 }, "samplesU"],
            ["a highest degree below the lowest when approximating", { interpolate: false, degreeMin: 5, degreeMax: 3 }, "degreeMax"],
        ])("should refuse %s", (_, change, property) => {
            // Arrange
            const face = occt.shapes.face.fromNurbsSurface({ surface: saddle() });

            // Act
            const refused = thrownBy(() => occt.shapes.face.refitNurbs({ shape: face, ...change }));

            // Assert
            expect(refused).toBeInstanceOf(InputError);
            expect(refused).toEqual(expect.objectContaining({ property }));
        });
    });
});
