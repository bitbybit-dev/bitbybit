import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Face, TopoDS_Shape, TopoDS_Solid } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import { wasReadFromKernel } from "../../../kernel-exception-reads";
import type { OCCTVoronoi } from "./voronoi";
import * as Inputs from "../../../api/inputs";

type Point = Inputs.Base.Point3;

const PLASTIC_CONSTANT = 1.2207440846057596;
const CUBE_SURFACE_AREA = 6;
const L_BLOCK_VOLUME = 3;
const CLOSER_THAN_PAIRING_IN_SPACE = 1e-6;
const PAIRING_DISTANCE_OF_THE_UNIT_CUBE = "1.73205e-05";

describe("OCCT voronoi in space", () => {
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

    const unitCube = (): TopoDS_Shape => occt.shapes.solid.createBox({ width: 1, length: 1, height: 1, center: [0.5, 0.5, 0.5] });
    const lBlock = (): TopoDS_Shape => occt.operations.extrude({ shape: occt.shapes.face.createPolygonFace({ points: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]] }), direction: [0, 0, 1] });
    const uBlock = (): TopoDS_Shape => occt.operations.extrude({ shape: occt.shapes.face.createPolygonFace({ points: [[0, 0, 0], [3, 0, 0], [3, 2, 0], [2, 2, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]] }), direction: [0, 0, 1] });
    const scattered = (count: number, size: Point): Point[] => Array.from({ length: count }, (_, i) => [
        size[0] * ((0.5 + (i + 1) / PLASTIC_CONSTANT) % 1),
        size[1] * ((0.5 + (i + 1) / (PLASTIC_CONSTANT * PLASTIC_CONSTANT)) % 1),
        size[2] * ((0.5 + (i + 1) / (PLASTIC_CONSTANT * PLASTIC_CONSTANT * PLASTIC_CONSTANT)) % 1),
    ]);
    const outsideTheNotch = (point: Point): boolean => point[0] < 1 || point[1] < 1;
    const solidsOf = (shape: TopoDS_Shape): TopoDS_Solid[] => occt.shapes.solid.getSolids({ shape });
    const facesOf = (shape: TopoDS_Shape): TopoDS_Face[] => occt.shapes.face.getFaces({ shape });
    const edgesOf = (shape: TopoDS_Shape): TopoDS_Edge[] => occt.shapes.edge.getEdges({ shape });
    const sumOf = (numbers: number[]): number => occHelper.base.vector.sum({ vector: numbers });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const totalVolume = (shape: TopoDS_Shape): number => sumOf(solidsOf(shape).map(volumeOf));
    const totalArea = (faces: TopoDS_Face[]): number => sumOf(occt.shapes.face.getFacesAreas({ shapes: faces }));
    const distanceBetween = (first: TopoDS_Shape, second: TopoDS_Shape): number => {
        const [onFirst, onSecond] = occt.operations.closestPointsBetweenTwoShapes({ shape1: first, shape2: second });
        return occHelper.base.point.distance({ startPoint: onFirst, endPoint: onSecond });
    };
    const nearestSeed = (point: Point, seeds: Point[]): number => occHelper.base.point.closestPointFromPointsIndex({ point, points: seeds }) - 1;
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

    describe("cells3d", () => {
        it("should split a box into one solid a seed, each holding the part nearest its own seed", () => {
            // Arrange
            const seeds = scattered(12, [1, 1, 1]);

            // Act
            const cells = voronoi.cells3d({ shape: unitCube(), seeds });

            // Assert
            const solids = solidsOf(cells);
            expect(occt.shapes.shape.getShapeType({ shape: cells })).toBe(Inputs.OCCT.shapeTypeEnum.compound);
            expect(solids.map(solid => nearestSeed(occt.shapes.solid.getSolidCenterOfMass({ shape: solid }), seeds))).toEqual(seeds.map((_, index) => index));
            expect(solids.every(solid => occt.shapeFix.isValid({ shape: solid }))).toBe(true);
        });

        it("should fill the box, the solids' volumes summing to 1 and each matching its cell's in the report, with no boolean", () => {
            // Arrange
            const seeds = scattered(40, [1, 1, 1]);

            // Act
            const { shape, report } = voronoi.cells3dWithReport({ shape: unitCube(), seeds });

            // Assert
            const volumes = solidsOf(shape).map(volumeOf);
            expect(sumOf(volumes)).toBeCloseTo(1, 10);
            expect(report.cells.map(cell => cell.volume)).toEqual(volumes.map(volume => expect.closeTo(volume, 10)));
            expect(report.cells.every(cell => cell.state === "built" && cell.placement === "inside")).toBe(true);
            expect(report.booleans).toBe(0);
        });

        it("should build each face two cells share once, the walls adding half the box's surface", () => {
            // Arrange
            const seeds = scattered(25, [1, 1, 1]);
            const cellSurfaces = sumOf(solidsOf(voronoi.cells3d({ shape: unitCube(), seeds })).map(solid => occt.shapes.solid.getSolidSurfaceArea({ shape: solid })));

            // Act
            const withWalls = voronoi.cells3dWithReport({ shape: unitCube(), seeds, output: Inputs.OCCT.voronoiCells3dOutputEnum.faces });
            const withoutWalls = voronoi.cells3d({ shape: unitCube(), seeds, output: Inputs.OCCT.voronoiCells3dOutputEnum.faces, walls: false });

            // Assert
            expect(totalArea(facesOf(withWalls.shape))).toBeCloseTo((cellSurfaces + CUBE_SURFACE_AREA) / 2, 9);
            expect(totalArea(facesOf(withoutWalls))).toBeCloseTo((cellSurfaces - CUBE_SURFACE_AREA) / 2, 9);
            expect(withWalls.report.pieces.every(piece => (piece.seeds.length === 2 && piece.walls.length === 0 && piece.seeds[0]! < piece.seeds[1]!) || (piece.seeds.length === 1 && piece.walls.length === 1))).toBe(true);
        });

        it("should number a wall by the solid's face it lies on, as getFaces numbers them, its pieces adding up to that face", () => {
            // Arrange
            const box = unitCube();
            const walls = facesOf(box);

            // Act
            const { shape, report } = voronoi.cells3dWithReport({ shape: box, seeds: scattered(20, [1, 1, 1]), output: Inputs.OCCT.voronoiCells3dOutputEnum.faces });

            // Assert
            const pieces = facesOf(shape);
            const piecesOnWall = walls.map((_, wall) => report.pieces.flatMap((piece, index) => piece.walls.includes(wall) ? [pieces[index]!] : []));
            const offTheirWall = piecesOnWall.flatMap((onWall, wall) => onWall.map(piece => distanceBetween(occt.shapes.vertex.vertexFromPoint({ point: occt.shapes.face.getFaceCenterOfMass({ shape: piece }) }), walls[wall]!)));
            expect(piecesOnWall.map(totalArea)).toEqual(walls.map(() => expect.closeTo(1, 10)));
            expect(offTheirWall).toEqual(piecesOnWall.flat().map(() => expect.closeTo(0, 10)));
        });

        it("should build every edge of the cells once, an inner edge naming the three or more cells round it", () => {
            // Arrange
            const seeds = scattered(15, [1, 1, 1]);

            // Act
            const withWalls = voronoi.cells3dWithReport({ shape: unitCube(), seeds, output: Inputs.OCCT.voronoiCells3dOutputEnum.edges });
            const withoutWalls = voronoi.cells3dWithReport({ shape: unitCube(), seeds, output: Inputs.OCCT.voronoiCells3dOutputEnum.edges, walls: false });

            // Assert
            expect(withoutWalls.report.pieces.every(piece => piece.walls.length === 0 && piece.seeds.length >= 3)).toBe(true);
            expect(withWalls.report.pieces.filter(piece => piece.walls.length === 0)).toEqual(withoutWalls.report.pieces);
            expect(edgesOf(withWalls.shape)).toHaveLength(withWalls.report.pieces.length);
            expect(edgesOf(withoutWalls.shape)).toHaveLength(withoutWalls.report.pieces.length);
        });

        it("should cut the cells crossing an L-shaped block by one boolean each, the solids still filling the block", () => {
            // Arrange
            const seeds = scattered(40, [2, 2, 1]).filter(outsideTheNotch);

            // Act
            const { shape, report } = voronoi.cells3dWithReport({ shape: lBlock(), seeds });

            // Assert
            const crossing = report.cells.filter(cell => cell.placement === "crossing").length;
            expect(report.booleans).toBe(crossing);
            expect(report.cells.filter(cell => cell.placement === "inside").length).toBe(seeds.length - crossing);
            expect(totalVolume(shape)).toBeCloseTo(L_BLOCK_VOLUME, 8);
            expect(sumOf(report.cells.map(cell => cell.volume))).toBeCloseTo(L_BLOCK_VOLUME, 8);
        });

        it("should keep a cell a U-shaped block splits in two as one piece, a compound of both solids, its volume theirs", () => {
            // Arrange
            const seeds: Point[] = [[0.5, 0.5, 0.5], [0.9, 0.9, 0.5]];
            const weightsPuttingTheBisectorOnXPlusYOf2AndAHalf = [0.88, 0];

            // Act
            const { shape, report } = voronoi.cells3dWithReport({ shape: uBlock(), seeds, weights: weightsPuttingTheBisectorOnXPlusYOf2AndAHalf });

            // Assert
            const pieces = occt.shapes.compound.getShapesOfCompound({ shape });
            const splitPiece = solidsOf(pieces[1]!).map(volumeOf);
            expect(report.cells.map(cell => cell.pieces)).toEqual([[0], [1]]);
            expect(splitPiece).toHaveLength(2);
            expect(report.cells[1]?.volume).toBeCloseTo(sumOf(splitPiece), 10);
            expect(totalVolume(shape)).toBeCloseTo(5, 10);
        });

        it("should cut the cells of a sphere by booleans, their volumes summing to the sphere's", () => {
            // Arrange
            const sphere = occt.shapes.solid.createSphere({ radius: 1, center: [0, 0, 0] });

            // Act
            const { shape, report } = voronoi.cells3dWithReport({ shape: sphere, seeds: [[0.3, 0, 0], [-0.3, 0, 0], [0, 0.3, 0.1]] });

            // Assert
            expect(report.booleans).toBe(3);
            expect(sumOf(report.cells.map(cell => cell.volume))).toBeCloseTo(volumeOf(sphere), 6);
            expect(totalVolume(shape)).toBeCloseTo(volumeOf(sphere), 6);
        });

        it("should refuse faces and edges in a block that is not convex, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.cells3d({ shape: lBlock(), seeds: [[0.5, 0.5, 0.5]], output: Inputs.OCCT.voronoiCells3dOutputEnum.faces }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells3d: faces of cells need a box or a convex solid of planar faces");
            expect(wasReadFromKernel(refused)).toBe(true);
        });

        it("should refuse a shape that holds no solid", () => {
            // Arrange
            const face = occt.shapes.face.createPolygonFace({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] });

            // Act
            const refused = refusalOf(() => voronoi.cells3dWithReport({ shape: face, seeds: [[0.5, 0.2, 0]] }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells3dWithReport: the shape must hold a solid");
        });

        it("should refuse a seed outside the solid by its position, and drop it when asked", () => {
            // Arrange
            const seeds: Point[] = [[0.2, 0.2, 0.2], [0.8, 0.8, 0.8], [3, 0, 0]];

            // Act
            const refused = refusalOf(() => voronoi.cells3d({ shape: unitCube(), seeds }));
            const { shape, report } = voronoi.cells3dWithReport({ shape: unitCube(), seeds, outsideSeeds: Inputs.OCCT.voronoiOutsideSeedsEnum.drop });

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells3d: seed 2 lies outside the solid");
            expect(report.cells[2]).toEqual({ seed: 2, state: "dropped", volume: 0, pieces: [] });
            expect(totalVolume(shape)).toBeCloseTo(1, 10);
        });

        it("should refuse seeds closer than the pairing distance in space for faces, build solids of both, and merge them when asked", () => {
            // Arrange
            const seeds: Point[] = [[0.5, 0.5, 0.5], [0.5 + CLOSER_THAN_PAIRING_IN_SPACE, 0.5, 0.5], [0.8, 0.8, 0.8]];

            // Act
            const refused = refusalOf(() => voronoi.cells3d({ shape: unitCube(), seeds, output: Inputs.OCCT.voronoiCells3dOutputEnum.faces }));
            const solids = voronoi.cells3d({ shape: unitCube(), seeds });
            const merged = voronoi.cells3dWithReport({ shape: unitCube(), seeds, output: Inputs.OCCT.voronoiCells3dOutputEnum.faces, coincidentSeeds: Inputs.OCCT.voronoiCoincidentSeedsEnum.merge });

            // Assert
            expect(refused.message).toBe(`patterns.voronoi.cells3d: seeds 0 and 1 are closer than ${PAIRING_DISTANCE_OF_THE_UNIT_CUBE}, too close to build what their cells share; coincidentSeeds: "merge" merges them`);
            expect(solidsOf(solids)).toHaveLength(3);
            expect(merged.report.cells[1]).toEqual({ seed: 1, state: "merged", mergedInto: 0, volume: 0, pieces: [] });
        });

        it("should give a heavier seed a larger power cell, and a far outweighed one an empty cell", () => {
            // Arrange
            const seeds: Point[] = [[0.25, 0.5, 0.5], [0.75, 0.5, 0.5], [0.5, 0.5, 0.9]];

            // Act
            const { report } = voronoi.cells3dWithReport({ shape: unitCube(), seeds, weights: [0.1, 0, -3] });

            // Assert
            expect(report.cells.map(cell => cell.volume)).toEqual([expect.closeTo(0.6, 12), expect.closeTo(0.4, 12), 0]);
            expect(report.cells[2]).toEqual({ seed: 2, state: "empty", volume: 0, pieces: [] });
        });

        it("should refuse a word outside its output's list in the kernel's words", () => {
            // Arrange
            const triangles: unknown = "triangles";

            // Act
            const refused = refusalOf(() => voronoi.cells3d({ shape: unitCube(), seeds: [[0.5, 0.5, 0.5]], output: triangles as Inputs.OCCT.voronoiCells3dOutputEnum }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells3d: output is solids, faces or edges");
        });
    });
});
