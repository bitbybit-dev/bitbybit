import { describe, it, expect, beforeAll } from "vitest";
import { InputError } from "@bitbybit-dev/base";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import type { OCCTReactionDiffusion } from "./reaction-diffusion";
import * as Inputs from "../../../api/inputs";
import { wasReadFromKernel } from "../../../kernel-exception-reads";

const WIDTH = 60;
const HEIGHT = 40;
const PLATE_AREA = WIDTH * HEIGHT;
const SPACING = 8;

describe("OCCT reaction-diffusion patterns", () => {
    let kernel: BitbybitOcctModule;
    let occHelper: OccHelper;
    let occt: OCCTService;
    let reactionDiffusion: OCCTReactionDiffusion;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occHelper = new OccHelper(kernel);
        occt = new OCCTService(kernel, occHelper);
        reactionDiffusion = occt.patterns.reactionDiffusion;
    }, 120_000);

    const plate = (): TopoDS_Face => occt.shapes.face.createRectangleFace({ width: WIDTH, length: HEIGHT, center: [0, 0, 0], direction: [0, 0, 1] });
    const curvedFace = (): TopoDS_Face => {
        const cylinder = occt.shapes.solid.createCylinder({ radius: 10, height: 20, center: [0, 0, 0], direction: [0, 0, 1] });
        return occt.shapes.face.getFaces({ shape: cylinder }).find(face => occt.shapes.face.getFaceArea({ shape: face }) > 200 * Math.PI)!;
    };
    const facesOf = (shape: TopoDS_Shape): TopoDS_Face[] => occt.shapes.face.getFaces({ shape });
    const wiresOf = (shape: TopoDS_Shape): TopoDS_Wire[] => occt.shapes.wire.getWires({ shape });
    const areaOf = (faces: TopoDS_Face[]): number => occHelper.base.vector.sum({ vector: faces.map(face => occt.shapes.face.getFaceArea({ shape: face })) });
    const enclosedBy = (wire: TopoDS_Wire): number => occt.shapes.face.getFaceArea({ shape: occt.shapes.face.createFaceFromWire({ shape: wire, planar: true }) });
    const strayFrom = (traced: TopoDS_Shape, smooth: TopoDS_Shape): number => {
        const points = wiresOf(smooth).flatMap(wire => occt.shapes.wire.divideWireByEqualDistanceToPoints({ shape: wire, nrOfDivisions: 64, removeStartPoint: false, removeEndPoint: true }));
        return occHelper.base.vector.max({ vector: occt.operations.distancesToShapeFromPoints({ shape: traced, points }) });
    };
    const refusalOf = (act: () => unknown): Error => {
        try {
            act();
        } catch (thrown) {
            if (thrown instanceof Error) {
                return thrown;
            }
            throw thrown;
        }
        throw new Error("nothing was refused");
    };

    describe("field", () => {
        it("should give one value from 0 to 1 a grid point, 0 outside the face, and as many points inside as the report counts", () => {
            // Act
            const grid = reactionDiffusion.field({ face: plate(), spacing: SPACING });

            // Assert
            const { report } = grid;
            expect(grid.values).toHaveLength(report.columns * report.rows);
            expect(grid.inside).toHaveLength(report.columns * report.rows);
            expect(grid.values.every(value => value >= 0 && value <= 1)).toBe(true);
            expect(grid.values.filter((value, index) => !grid.inside[index] && value !== 0)).toEqual([]);
            expect(grid.inside.filter(isInside => isInside)).toHaveLength(report.insideCells);
            expect(report.insideCells).toBeGreaterThan(0.9 * PLATE_AREA / (report.step * report.step));
            expect(report.level).toBeGreaterThan(report.lowest);
            expect(report.level).toBeLessThan(report.highest);
            expect(report.steps).toBe(6000);
            expect(report.plane.normal).toEqual([0, 0, 1]);
        });

        it("should center the grid on the face and reach past each side by more than one step and at most two", () => {
            // Act
            const { report } = reactionDiffusion.field({ face: plate(), spacing: SPACING, steps: 50 });

            // Assert
            const along = (column: number, row: number): [number, number] => [report.minU + report.step * column, report.minV + report.step * row];
            const [firstU, firstV] = along(0, 0);
            const [lastU, lastV] = along(report.columns - 1, report.rows - 1);
            expect(Math.abs(firstU + lastU)).toBeLessThan(1e-9);
            expect(Math.abs(firstV + lastV)).toBeLessThan(1e-9);
            const pastSides = [lastU - firstU, lastV - firstV].sort((a, b) => a - b).map((span, index) => (span - [HEIGHT, WIDTH][index]!) / report.step);
            expect(pastSides.every(past => past > 1 && past <= 2 + 1e-9)).toBe(true);
        });

        it("should repeat the values for the same seed and change them for another", () => {
            // Act
            const valuesFor = (seed: number): number[] => reactionDiffusion.field({ face: plate(), spacing: SPACING, steps: 800, seed }).values;
            const first = valuesFor(1);
            const again = valuesFor(1);
            const other = valuesFor(2);

            // Assert
            expect(again).toEqual(first);
            expect(other.filter((value, index) => Math.abs(value - first[index]!) > 1e-6).length).toBeGreaterThan(first.length / 10);
        });

        it("should trace at a given level and read the grade preset only when affectors are given", () => {
            // Arrange
            const ungraded = reactionDiffusion.field({ face: plate(), spacing: SPACING, steps: 400 });
            const corner = occt.shapes.vertex.vertexFromPoint({ point: [-WIDTH / 2, -HEIGHT / 2, 0] });
            const near = occt.patterns.fields.affector({ shape: corner, radius: 40 });

            // Act
            const ignored = reactionDiffusion.field({ face: plate(), spacing: SPACING, steps: 400, gradePreset: Inputs.OCCT.reactionDiffusionPresetEnum.maze, level: 0.3 });
            const graded = reactionDiffusion.field({ face: plate(), spacing: SPACING, steps: 400, gradePreset: Inputs.OCCT.reactionDiffusionPresetEnum.maze, affectors: [near] });

            // Assert
            expect(ignored.values).toEqual(ungraded.values);
            expect(ignored.report.level).toBe(0.3);
            expect(graded.values).not.toEqual(ungraded.values);
        });
    });

    describe("contours", () => {
        it("should trace one closed wire an outline, as many as the report counts, the same with or without the report", () => {
            // Act
            const outlines = reactionDiffusion.contours({ face: plate(), spacing: SPACING, margin: 2 });
            const { shape, report } = reactionDiffusion.contoursWithReport({ face: plate(), spacing: SPACING, margin: 2 });

            // Assert
            const wires = wiresOf(outlines);
            expect(wires.length).toBe(report.loops - report.failed);
            expect(wires.length).toBeGreaterThan(5);
            expect(wires.every(wire => occt.shapes.wire.isWireClosed({ shape: wire }))).toBe(true);
            expect(wiresOf(shape)).toHaveLength(wires.length);
            expect(report.smallestGap).toBeGreaterThan(0);
            expect(report.smallestGap).toBeLessThanOrEqual(SPACING);
        });

        it("should trace a pattern from the custom preset with its default feed and kill", () => {
            // Act
            const { report } = reactionDiffusion.contoursWithReport({ face: plate(), spacing: SPACING, preset: Inputs.OCCT.reactionDiffusionPresetEnum.custom });

            // Assert
            expect(report.loops).toBeGreaterThan(5);
            expect(report.highest - report.lowest).toBeGreaterThan(0.1);
        });

        it("should draw polyline outlines of straight edges only", () => {
            // Act
            const outlines = reactionDiffusion.contours({ face: plate(), spacing: SPACING, curves: Inputs.OCCT.patternCurvesEnum.polyline });

            // Assert
            const edges = occt.shapes.edge.getEdges({ shape: outlines });
            expect(edges.length).toBeGreaterThan(wiresOf(outlines).length * 4);
            expect(edges.every(edge => occt.shapes.edge.isEdgeLinear({ shape: edge }))).toBe(true);
        });

        it("should keep smooth outlines within half a grid step of the traced points by default, and within a larger tolerance when given", () => {
            // Arrange
            const { shape: traced, report } = reactionDiffusion.contoursWithReport({ face: plate(), spacing: SPACING, margin: 2, curves: Inputs.OCCT.patternCurvesEnum.polyline });
            const loose = 3 * report.step;

            // Act
            const byDefault = strayFrom(traced, reactionDiffusion.contours({ face: plate(), spacing: SPACING, margin: 2 }));
            const loosely = strayFrom(traced, reactionDiffusion.contours({ face: plate(), spacing: SPACING, margin: 2, tolerance: loose }));

            // Assert
            const pointsMerged = 0.05 * report.step;
            expect(byDefault).toBeLessThanOrEqual(1.05 * 0.5 * report.step + pointsMerged);
            expect(loosely).toBeLessThanOrEqual(1.05 * loose + pointsMerged);
            expect(loosely).toBeGreaterThan(byDefault);
        });

        it("should leave out every outline enclosing less than the smallest area, counting it with the tiny ones", () => {
            // Arrange
            const polyline = Inputs.OCCT.patternCurvesEnum.polyline;
            const all = reactionDiffusion.contoursWithReport({ face: plate(), spacing: SPACING, margin: 2, curves: polyline });
            const areas = wiresOf(all.shape).map(enclosedBy).sort((a, b) => a - b);
            const middle = areas[Math.floor(areas.length / 2)]!;

            // Act
            const kept = reactionDiffusion.contoursWithReport({ face: plate(), spacing: SPACING, margin: 2, curves: polyline, minimumArea: middle });

            // Assert
            const keptAreas = wiresOf(kept.shape).map(enclosedBy);
            expect(keptAreas.length).toBeGreaterThan(0);
            expect(keptAreas.length).toBeLessThan(areas.length);
            expect(keptAreas.every(area => area >= 0.99 * middle)).toBe(true);
            expect(kept.report.tinyLoops).toBe(all.report.tinyLoops + areas.length - keptAreas.length);
        });
    });

    describe("regions", () => {
        it("should make faces of each side that together tile the face, each side reported with its own count", () => {
            // Act
            const high = reactionDiffusion.regionsWithReport({ face: plate(), spacing: SPACING, preset: Inputs.OCCT.reactionDiffusionPresetEnum.maze });
            const low = reactionDiffusion.regionsWithReport({ face: plate(), spacing: SPACING, preset: Inputs.OCCT.reactionDiffusionPresetEnum.maze, phase: Inputs.OCCT.reactionDiffusionPhaseEnum.low });

            // Assert
            expect(areaOf(facesOf(high.shape)) + areaOf(facesOf(low.shape))).toBeCloseTo(PLATE_AREA, 4);
            expect(facesOf(high.shape)).toHaveLength(high.report.regions);
            expect(facesOf(low.shape)).toHaveLength(low.report.regions);
            expect([high.report.phase, low.report.phase]).toEqual(["high", "low"]);
            expect(facesOf(high.shape).every(face => occt.shapeFix.isValid({ shape: face }))).toBe(true);
            expect(areaOf(facesOf(reactionDiffusion.regions({ face: plate(), spacing: SPACING, preset: Inputs.OCCT.reactionDiffusionPresetEnum.maze })))).toBeCloseTo(areaOf(facesOf(high.shape)), 8);
        });
    });

    describe("minimumArea", () => {
        it("should make regions and holes of only the outlines enclosing at least the smallest area, counting the others with the tiny ones", () => {
            // Arrange
            const run = { face: plate(), spacing: SPACING, margin: 2, preset: Inputs.OCCT.reactionDiffusionPresetEnum.spots, curves: Inputs.OCCT.patternCurvesEnum.polyline };
            const all = reactionDiffusion.contoursWithReport(run);
            const areas = wiresOf(all.shape).map(enclosedBy).sort((a, b) => a - b);
            const half = Math.floor(areas.length / 2);
            const minimumArea = (areas[half - 1]! + areas[half]!) / 2;

            // Act
            const regions = reactionDiffusion.regionsWithReport({ ...run, minimumArea });
            const perforated = reactionDiffusion.perforateWithReport({ ...run, minimumArea });

            // Assert
            expect(half).toBeGreaterThan(2);
            expect(areas[half]! - areas[half - 1]!).toBeGreaterThan(1e-3);
            const kept = areas.length - half;
            expect([regions.report.loops, perforated.report.loops]).toEqual([kept, kept]);
            expect([regions.report.tinyLoops, perforated.report.tinyLoops]).toEqual([all.report.tinyLoops + half, all.report.tinyLoops + half]);
            expect(facesOf(regions.shape)).toHaveLength(kept);
            expect(facesOf(regions.shape).every(face => occt.shapes.face.getFaceArea({ shape: face }) > minimumArea)).toBe(true);
            const holes = wiresOf(perforated.shape).slice(1).map(enclosedBy);
            expect(holes.length).toBeGreaterThan(0);
            expect(holes.length).toBeLessThanOrEqual(kept);
            expect(holes.every(area => area > minimumArea)).toBe(true);
        });
    });

    describe("perforate", () => {
        it("should cut the spots as holes in a new face, leaving the face passed in as it was", () => {
            // Arrange
            const face = plate();

            // Act
            const { shape, report } = reactionDiffusion.perforateWithReport({ face, spacing: SPACING, margin: 3, minimumWeb: 1 });

            // Assert
            expect(occt.shapes.shape.getShapeType({ shape })).toBe(Inputs.OCCT.shapeTypeEnum.face);
            expect(wiresOf(shape)).toHaveLength(report.holes + 1);
            expect(report.holes).toBeGreaterThan(5);
            expect(report.smallestMargin).toBeGreaterThanOrEqual(3 - 1e-6);
            expect(report.narrowestWeb).toBeGreaterThanOrEqual(1 - 1e-6);
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(wiresOf(face)).toHaveLength(1);
            expect(occt.shapes.face.getFaceArea({ shape: face })).toBeCloseTo(PLATE_AREA, 8);
            expect(wiresOf(reactionDiffusion.perforate({ face, spacing: SPACING, margin: 3, minimumWeb: 1 }))).toHaveLength(report.holes + 1);
        });

        it("should cut each hole as one circle edge when asked for circles", () => {
            // Act
            const panel = reactionDiffusion.perforate({ face: plate(), spacing: SPACING, margin: 3, circles: true });

            // Assert
            const holes = wiresOf(panel).slice(1);
            expect(holes.length).toBeGreaterThan(5);
            expect(holes.map(hole => occt.shapes.edge.getEdges({ shape: hole }).map(edge => occt.shapes.edge.isEdgeCircular({ shape: edge })))).toEqual(holes.map(() => [true]));
        });
    });

    describe("refusals", () => {
        it.each([
            "field", "contours", "contoursWithReport", "regions", "regionsWithReport", "perforate", "perforateWithReport",
        ] as const)("should refuse a face that is not planar in the kernel's words, naming %s as the method called", method => {
            // Act
            const refusal = refusalOf(() => reactionDiffusion[method]({ face: curvedFace(), spacing: SPACING }));

            // Assert
            expect(refusal.message).toBe(`patterns.reactionDiffusion.${method}: the face must be planar`);
            expect(wasReadFromKernel(refusal)).toBe(true);
        });

        it("should refuse a tolerance with polyline curves in the kernel's words, naming the method", () => {
            // Act
            const refusal = refusalOf(() => reactionDiffusion.regions({ face: plate(), spacing: SPACING, curves: Inputs.OCCT.patternCurvesEnum.polyline, tolerance: 1 }));

            // Assert
            expect(refusal.message).toBe("patterns.reactionDiffusion.regions: tolerance is read only when curves is bspline");
            expect(wasReadFromKernel(refusal)).toBe(true);
        });

        it("should refuse a shape that is not a face before the kernel runs", () => {
            // Arrange
            const edge = occt.shapes.edge.line({ start: [0, 0, 0], end: [10, 0, 0] });

            // Act
            const refusal = refusalOf(() => reactionDiffusion.field({ face: edge }));

            // Assert
            expect(refusal).toBeInstanceOf(InputError);
            expect(refusal).toEqual(expect.objectContaining({ message: "`face` is not a face.", property: "face" }));
        });

        it("should name the allowed range of a setting the kernel refuses as out of range", () => {
            // Act
            const refusal = refusalOf(() => reactionDiffusion.field({ face: plate(), spacing: SPACING, steps: 0 }));

            // Assert
            expect(refusal.message).toBe("patterns.reactionDiffusion.field: steps must be from 1 to 100000");
            expect(wasReadFromKernel(refusal)).toBe(true);
        });

        it("should refuse a setting that is not a finite number before the kernel runs", () => {
            // Act
            const refusal = refusalOf(() => reactionDiffusion.contours({ face: plate(), spacing: SPACING, margin: Number.POSITIVE_INFINITY }));

            // Assert
            expect(refusal).toBeInstanceOf(InputError);
            expect(refusal.message).toBe("`margin` is not a finite number.");
        });

        it("should refuse a spacing that leaves too few grid points on the face, naming the method", () => {
            // Act
            const refusal = refusalOf(() => reactionDiffusion.contours({ face: plate(), spacing: 500 }));

            // Assert
            expect(refusal.message).toMatch(/^patterns\.reactionDiffusion\.contours: .*lower the spacing/);
        });
    });
});
