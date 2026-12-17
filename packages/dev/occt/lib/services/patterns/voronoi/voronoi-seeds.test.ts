import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import type { OCCTVoronoi } from "./voronoi";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Point = Inputs.Base.Point3;

const ROUNDING = 1e-9;

describe("OCCT voronoi seeds", () => {
    let kernel: BitbybitOcctModule;
    let occHelper: OccHelper;
    let occt: OCCTService;
    let voronoi: OCCTVoronoi;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occHelper = new OccHelper(kernel);
        occt = new OCCTService(kernel, occHelper);
        voronoi = occt.patterns.voronoi;
    }, 120_000);

    const rectangle = (): TopoDS_Face => occt.shapes.face.createPolygonFace({ points: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]] });
    const unitSquare = (): TopoDS_Face => occt.shapes.face.createPolygonFace({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] });
    const unitCube = (): TopoDS_Shape => occt.shapes.solid.createBox({ width: 1, length: 1, height: 1, center: [0.5, 0.5, 0.5] });
    const ball = (): TopoDS_Shape => occt.shapes.solid.createSphere({ radius: 1, center: [0, 0, 0] });
    const vertexAt = (x: number, y: number, z: number): TopoDS_Shape => occt.shapes.vertex.vertexFromXYZ({ x, y, z });
    const affectorOf = (shape: TopoDS_Shape, more: Partial<Inputs.OCCT.PatternAffectorDto<TopoDS_Shape>> = {}): Models.OCCT.PatternAffector<TopoDS_Shape> => occt.patterns.fields.affector({ shape, ...more });
    const distance = (startPoint: Point, endPoint: Point): number => occHelper.base.point.distance({ startPoint, endPoint });
    const pairsOf = <T>(items: T[]): [T, T][] => items.flatMap((first, i) => items.slice(i + 1).map((second): [T, T] => [first, second]));
    const nearestPair = (points: Point[]): number => Math.min(...pairsOf(points).map(([first, second]) => distance(first, second)));
    const standardDeviation = (values: number[]): number => {
        const mean = values.reduce((total, value) => total + value, 0) / values.length;
        return Math.sqrt(values.reduce((total, value) => total + (value - mean) * (value - mean), 0) / values.length);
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

    describe("seeds2d", () => {
        it("should place the number of random seeds asked for inside the face, the same seed giving the same seeds", () => {
            // Act
            const first = voronoi.seeds2d({ face: rectangle(), count: 50, seed: 4 });
            const again = voronoi.seeds2d({ face: rectangle(), count: 50, seed: 4 });
            const other = voronoi.seeds2d({ face: rectangle(), count: 50, seed: 5 });

            // Assert
            expect(first).toHaveLength(50);
            expect(first.every(([x, y, z]) => x >= 0 && x <= 2 && y >= 0 && y <= 1 && Math.abs(z) < ROUNDING)).toBe(true);
            expect(again).toEqual(first);
            expect(other).not.toEqual(first);
        });

        it("should place grid seeds the spacing apart, and move them by the jitter", () => {
            // Arrange
            const spacing = 0.25;

            // Act
            const grid = voronoi.seeds2d({ face: rectangle(), method: Inputs.OCCT.voronoiSeedMethodEnum.grid, spacing });
            const jittered = voronoi.seeds2d({ face: rectangle(), method: Inputs.OCCT.voronoiSeedMethodEnum.grid, spacing, jitter: 0.4 });

            // Assert
            const steps = grid.flatMap(([x, y]) => [(x - grid[0]![0]) / spacing, (y - grid[0]![1]) / spacing]);
            expect(steps.every(step => Math.abs(step - Math.round(step)) < ROUNDING)).toBe(true);
            expect(nearestPair(grid)).toBeCloseTo(spacing, 12);
            expect(jittered).toHaveLength(grid.length);
            expect(jittered).not.toEqual(grid);
        });

        it("should keep Poisson seeds at least the spacing apart, and closer only as near an affector as its field allows", () => {
            // Arrange
            const maxSpacing = 0.2;
            const minSpacing = 0.05;
            const corner = affectorOf(vertexAt(0, 0, 0));
            const spacingAt = (point: Point): number => maxSpacing - (maxSpacing - minSpacing) * Math.max(0, 1 - distance(point, [0, 0, 0]));

            // Act
            const even = voronoi.seeds2d({ face: rectangle(), method: Inputs.OCCT.voronoiSeedMethodEnum.poisson, maxSpacing, seed: 2 });
            const graded = voronoi.seeds2d({ face: rectangle(), method: Inputs.OCCT.voronoiSeedMethodEnum.poisson, maxSpacing, minSpacing, affectors: [corner], fieldResolution: 0, seed: 2 });

            // Assert
            expect(nearestPair(even)).toBeGreaterThanOrEqual(maxSpacing * (1 - ROUNDING));
            expect(pairsOf(graded).every(([first, second]) => distance(first, second) >= Math.min(spacingAt(first), spacingAt(second)) * (1 - ROUNDING))).toBe(true);
            expect(graded.filter(point => distance(point, [0, 0, 0]) < 0.5).length).toBeGreaterThan(even.filter(point => distance(point, [0, 0, 0]) < 0.5).length);
        });

        it("should even the cells out by relaxing the seeds", () => {
            // Arrange
            const placed = { face: unitSquare(), count: 30, seed: 9 };

            // Act
            const scattered = voronoi.seeds2d(placed);
            const relaxed = voronoi.seeds2d({ ...placed, relax: 20 });

            // Assert
            const areasOf = (seeds: Point[]): number[] => voronoi.cells2dWithReport({ face: unitSquare(), seeds }).report.cells.map(cell => cell.area);
            expect(relaxed).toHaveLength(scattered.length);
            expect(standardDeviation(areasOf(relaxed))).toBeLessThan(standardDeviation(areasOf(scattered)) / 2);
        });

        it("should refuse a field resolution of 1 and a least spacing above the largest, in the kernel's words", () => {
            // Act
            const resolution = refusalOf(() => voronoi.seeds2d({ face: rectangle(), fieldResolution: 1 }));
            const spacings = refusalOf(() => voronoi.seeds2d({ face: rectangle(), method: Inputs.OCCT.voronoiSeedMethodEnum.poisson, maxSpacing: 0.2, minSpacing: 0.3 }));

            // Assert
            expect(resolution.message).toBe("patterns.voronoi.seeds2d: fieldResolution is 0 for the exact field, or 2 to 256");
            expect(spacings.message).toBe("patterns.voronoi.seeds2d: minSpacing is above maxSpacing");
        });

        it("should refuse more relaxing rounds and a larger jitter than allowed, naming each setting's range", () => {
            // Act
            const rounds = refusalOf(() => voronoi.seeds2d({ face: rectangle(), relax: 101 }));
            const jitter = refusalOf(() => voronoi.seeds2d({ face: rectangle(), method: Inputs.OCCT.voronoiSeedMethodEnum.grid, jitter: 1.5 }));

            // Assert
            expect(rounds.message).toBe("patterns.voronoi.seeds2d: relax must be from 0 to 100");
            expect(jitter.message).toBe("patterns.voronoi.seeds2d: jitter must be from 0 to 1");
        });
    });

    describe("seeds3d", () => {
        it("should place random seeds inside a cube and inside a ball, which is tested point by point", () => {
            // Act
            const inCube = voronoi.seeds3d({ shape: unitCube(), count: 40, seed: 1 });
            const inBall = voronoi.seeds3d({ shape: ball(), count: 40, seed: 1 });

            // Assert
            expect(inCube).toHaveLength(40);
            expect(inCube.flat().every(coordinate => coordinate >= 0 && coordinate <= 1)).toBe(true);
            expect(inBall).toHaveLength(40);
            expect(inBall.every(point => distance(point, [0, 0, 0]) <= 1 + ROUNDING)).toBe(true);
        });

        it("should place grid seeds in a cube the spacing apart", () => {
            // Arrange
            const spacing = 0.25;

            // Act
            const grid = voronoi.seeds3d({ shape: unitCube(), method: Inputs.OCCT.voronoiSeedMethodEnum.grid, spacing });

            // Assert
            expect(grid.length).toBeGreaterThan(0);
            expect(nearestPair(grid)).toBeCloseTo(spacing, 12);
        });
    });
});
