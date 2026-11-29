import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import { wasReadFromKernel } from "../../../kernel-exception-reads";
import type { OCCTVoronoi } from "./voronoi";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Point = Inputs.Base.Point3;

const PLASTIC_RATIO = 1.324717957244746;
const RECTANGLE_AREA = 2;
const RECTANGLE_PERIMETER = 6;
const L_AREA = 3;
const CLOSER_THAN_PAIRING = 1e-7;
const PAIRING_DISTANCE_OF_THE_RECTANGLE = "2.23607e-06";
const PAIRING_DISTANCE_OF_THE_UNIT_SQUARE = "1.41421e-06";

describe("OCCT voronoi in the plane", () => {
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

    const polygonFace = (points: Point[]): TopoDS_Face => occt.shapes.face.createPolygonFace({ points });
    const rectangle = (): TopoDS_Face => polygonFace([[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]]);
    const square = (side: number): TopoDS_Face => polygonFace([[0, 0, 0], [side, 0, 0], [side, side, 0], [0, side, 0]]);
    const lShape = (): TopoDS_Face => polygonFace([[0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]]);
    const scattered = (count: number, width: number, height: number): Point[] => Array.from({ length: count }, (_, i) => [
        width * ((0.5 + (i + 1) / PLASTIC_RATIO) % 1),
        height * ((0.5 + (i + 1) / (PLASTIC_RATIO * PLASTIC_RATIO)) % 1),
        0,
    ]);
    const outsideTheNotch = (point: Point): boolean => point[0] < 1 || point[1] < 1;
    const seedsInTheL = (count: number): Point[] => scattered(count, 2, 2).filter(outsideTheNotch);
    const facesOf = (shape: TopoDS_Shape): TopoDS_Face[] => occt.shapes.face.getFaces({ shape });
    const edgesOf = (shape: TopoDS_Shape): TopoDS_Edge[] => occt.shapes.edge.getEdges({ shape });
    const areaOf = (face: TopoDS_Face): number => occt.shapes.face.getFaceArea({ shape: face });
    const sumOf = (numbers: number[]): number => occHelper.base.vector.sum({ vector: numbers });
    const totalArea = (shape: TopoDS_Shape): number => sumOf(facesOf(shape).map(areaOf));
    const totalLength = (edges: TopoDS_Edge[]): number => sumOf(occt.shapes.edge.getEdgesLengths({ shapes: edges }));
    const perimeterOf = (face: TopoDS_Face): number => totalLength(edgesOf(face));
    const centroidOf = (face: TopoDS_Face): Point => occt.shapes.face.getFaceCenterOfMass({ shape: face });
    const middleOf = (edge: TopoDS_Edge): Point => occt.shapes.edge.pointOnEdgeAtParam({ shape: edge, param: 0.5 });
    const nearestSeed = (point: Point, seeds: Point[]): number => occHelper.base.point.closestPointFromPointsIndex({ point, points: seeds }) - 1;
    const normalOf = (face: TopoDS_Face): Inputs.Base.Vector3 => occt.shapes.face.normalOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });
    const distanceBetween = (first: TopoDS_Shape, second: TopoDS_Shape): number => {
        const [onFirst, onSecond] = occt.operations.closestPointsBetweenTwoShapes({ shape1: first, shape2: second });
        return occHelper.base.point.distance({ startPoint: onFirst, endPoint: onSecond });
    };
    const piecesWithWall = (report: Models.OCCT.VoronoiReport2d, wall: number): number[] => report.pieces.flatMap((piece, index) => piece.walls.includes(wall) ? [index] : []);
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

    describe("cells2d", () => {
        it("should split a rectangle face into one face a seed, each face the part nearest its own seed", () => {
            // Arrange
            const seeds = scattered(12, 2, 1);

            // Act
            const cells = voronoi.cells2d({ face: rectangle(), seeds });

            // Assert
            const faces = facesOf(cells);
            expect(occt.shapes.shape.getShapeType({ shape: cells })).toBe(Inputs.OCCT.shapeTypeEnum.compound);
            expect(faces.map(face => nearestSeed(centroidOf(face), seeds))).toEqual(seeds.map((_, index) => index));
            expect(faces.every(face => occt.shapeFix.isValid({ shape: face }))).toBe(true);
        });

        it("should tile the rectangle, the faces' areas summing to its area and each matching its cell's in the report", () => {
            // Arrange
            const seeds = scattered(40, 2, 1);

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: rectangle(), seeds });

            // Assert
            const areas = facesOf(shape).map(areaOf);
            expect(sumOf(areas)).toBeCloseTo(RECTANGLE_AREA, 10);
            expect(report.cells.map(cell => cell.area)).toEqual(areas.map(area => expect.closeTo(area, 10)));
            expect(report.booleans).toBe(0);
        });

        it("should report every built cell inside a convex face with its centroid, one piece of its own seed and no wall", () => {
            // Arrange
            const seeds = scattered(5, 2, 1);

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: rectangle(), seeds });

            // Assert
            expect(report.cells.map(cell => [cell.seed, cell.state, cell.placement, cell.pieces])).toEqual(seeds.map((_, index) => [index, "built", "inside", [index]]));
            expect(report.cells.map(cell => cell.centroid)).toEqual(facesOf(shape).map(face => centroidOf(face).map(value => expect.closeTo(value, 9))));
            expect(report.pieces).toEqual(seeds.map((_, index) => ({ seeds: [index], walls: [] })));
        });

        it("should build each edge two cells share once, with the walls closing the cells adding half the rectangle's perimeter", () => {
            // Arrange
            const seeds = scattered(30, 2, 1);
            const cellPerimeters = sumOf(facesOf(voronoi.cells2d({ face: rectangle(), seeds })).map(perimeterOf));

            // Act
            const withWalls = voronoi.cells2d({ face: rectangle(), seeds, output: Inputs.OCCT.voronoiCells2dOutputEnum.edges });
            const withoutWalls = voronoi.cells2d({ face: rectangle(), seeds, output: Inputs.OCCT.voronoiCells2dOutputEnum.edges, walls: false });

            // Assert
            expect(totalLength(edgesOf(withWalls))).toBeCloseTo((cellPerimeters + RECTANGLE_PERIMETER) / 2, 9);
            expect(totalLength(edgesOf(withoutWalls))).toBeCloseTo((cellPerimeters - RECTANGLE_PERIMETER) / 2, 9);
        });

        it("should name an inner edge by its two seeds in increasing order and a wall piece by its one seed and its wall", () => {
            // Arrange
            const seeds = scattered(20, 2, 1);

            // Act
            const { report } = voronoi.cells2dWithReport({ face: rectangle(), seeds, output: Inputs.OCCT.voronoiCells2dOutputEnum.edges });

            // Assert
            const inner = report.pieces.filter(piece => piece.walls.length === 0);
            const onWalls = report.pieces.filter(piece => piece.walls.length > 0);
            expect(inner.every(piece => piece.seeds.length === 2 && piece.seeds[0]! < piece.seeds[1]!)).toBe(true);
            expect(onWalls.every(piece => piece.seeds.length === 1 && piece.walls.length === 1)).toBe(true);
            expect(new Set(onWalls.flatMap(piece => piece.walls))).toEqual(new Set([0, 1, 2, 3]));
            expect(report.cells.flatMap(cell => cell.pieces).length).toBe(2 * inner.length + onWalls.length);
        });

        it("should number a wall by the face's edge it lies along, as getEdges numbers them, its pieces adding up to that edge", () => {
            // Arrange
            const face = rectangle();
            const walls = edgesOf(face);

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face, seeds: scattered(25, 2, 1), output: Inputs.OCCT.voronoiCells2dOutputEnum.edges });

            // Assert
            const pieces = edgesOf(shape);
            const piecesOnWall = walls.map((_, wall) => piecesWithWall(report, wall).map(index => pieces[index]!));
            expect(piecesOnWall.map(totalLength)).toEqual(walls.map(wall => expect.closeTo(occt.shapes.edge.getEdgeLength({ shape: wall }), 9)));
            expect(piecesOnWall.flatMap((onWall, wall) => onWall.map(piece => distanceBetween(occt.shapes.vertex.vertexFromPoint({ point: middleOf(piece) }), walls[wall]!)))).toEqual(piecesOnWall.flat().map(() => expect.closeTo(0, 9)));
        });

        it("should split a face standing in another plane, each cell on that plane around its own seed", () => {
            // Arrange
            const standing = occt.shapes.face.createRectangleFace({ width: 4, length: 2, center: [0, 3, 0], direction: [0, 1, 0] });
            const seeds = scattered(9, 4, 2).map(([x, y]): Point => [x - 2, 3, y - 1]);

            // Act
            const faces = facesOf(voronoi.cells2d({ face: standing, seeds }));

            // Assert
            const centroids = faces.map(centroidOf);
            expect(sumOf(faces.map(areaOf))).toBeCloseTo(8, 10);
            expect(centroids.map(centroid => centroid[1])).toEqual(seeds.map(() => expect.closeTo(3, 12)));
            expect(centroids.map(centroid => nearestSeed(centroid, seeds))).toEqual(seeds.map((_, index) => index));
        });

        it("should project seeds off the face's plane onto it along its normal, giving the cells of their shadows", () => {
            // Arrange
            const seeds = scattered(10, 2, 1);
            const lifted = seeds.map(([x, y], index): Point => [x, y, index % 2 === 0 ? 3 : -7]);

            // Act
            const onThePlane = voronoi.cells2dWithReport({ face: rectangle(), seeds });
            const offThePlane = voronoi.cells2dWithReport({ face: rectangle(), seeds: lifted });

            // Assert
            expect(offThePlane.report.cells.map(cell => cell.area)).toEqual(onThePlane.report.cells.map(cell => expect.closeTo(cell.area, 12)));
            expect(offThePlane.report.cells.every(cell => cell.centroid?.[2] === 0)).toBe(true);
        });

        it("should give a heavier seed a larger power cell than it has unweighted", () => {
            // Arrange
            const seeds: Point[] = [[0.5, 0.5, 0], [1.5, 0.5, 0]];

            // Act
            const even = voronoi.cells2dWithReport({ face: rectangle(), seeds });
            const weighted = voronoi.cells2dWithReport({ face: rectangle(), seeds, weights: [0.2, 0] });

            // Assert
            expect(even.report.cells.map(cell => cell.area)).toEqual([expect.closeTo(1, 12), expect.closeTo(1, 12)]);
            expect(weighted.report.cells.map(cell => cell.area)).toEqual([expect.closeTo(1.1, 12), expect.closeTo(0.9, 12)]);
        });

        it("should report a far outweighed seed as empty, with no face, no placement and no centroid", () => {
            // Arrange
            const seeds: Point[] = [[0.2, 0.2, 0], [1.8, 0.8, 0], [1, 0.5, 0]];

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: rectangle(), seeds, weights: [0, 0, 5] });

            // Assert
            expect(report.cells.slice(0, 2)).toEqual([{ seed: 0, state: "empty", area: 0, pieces: [] }, { seed: 1, state: "empty", area: 0, pieces: [] }]);
            expect(report.cells[2]?.area).toBeCloseTo(RECTANGLE_AREA, 12);
            expect(facesOf(shape)).toHaveLength(1);
        });

        it("should refuse a weight list that does not give one weight a seed, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: rectangle(), seeds: scattered(3, 2, 1), weights: [0, 1] }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells2d: there must be one weight a seed, or none");
            expect(wasReadFromKernel(refused)).toBe(true);
        });

        it("should refuse a seed outside the face by its position, and drop it when asked, reporting it dropped", () => {
            // Arrange
            const seeds: Point[] = [...scattered(3, 2, 1), [5, 5, 0]];

            // Act
            const refused = refusalOf(() => voronoi.cells2dWithReport({ face: rectangle(), seeds }));
            const { shape, report } = voronoi.cells2dWithReport({ face: rectangle(), seeds, outsideSeeds: Inputs.OCCT.voronoiOutsideSeedsEnum.drop });

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells2dWithReport: seed 3 lies outside the face");
            expect(report.cells[3]).toEqual({ seed: 3, state: "dropped", area: 0, pieces: [] });
            expect(totalArea(shape)).toBeCloseTo(RECTANGLE_AREA, 10);
        });

        it("should refuse seeds closer than the pairing distance for edges, naming the distance, and build faces of both", () => {
            // Arrange
            const seeds: Point[] = [[0.5, 0.5, 0], [0.5 + CLOSER_THAN_PAIRING, 0.5, 0], [1.5, 0.5, 0]];

            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: rectangle(), seeds, output: Inputs.OCCT.voronoiCells2dOutputEnum.edges }));
            const faces = voronoi.cells2d({ face: rectangle(), seeds });

            // Assert
            expect(refused.message).toBe(`patterns.voronoi.cells2d: seeds 0 and 1 are closer than ${PAIRING_DISTANCE_OF_THE_RECTANGLE}, too close to build what their cells share; coincidentSeeds: "merge" merges them`);
            expect(facesOf(faces)).toHaveLength(3);
        });

        it("should refuse two seeds at one point even for faces, and merge the later into the earlier when asked", () => {
            // Arrange
            const seeds: Point[] = [[0.5, 0.5, 0], [1.5, 0.5, 0], [0.5, 0.5, 0]];

            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: rectangle(), seeds }));
            const { shape, report } = voronoi.cells2dWithReport({ face: rectangle(), seeds, coincidentSeeds: Inputs.OCCT.voronoiCoincidentSeedsEnum.merge });

            // Assert
            expect(refused.message).toMatch(/^patterns\.voronoi\.cells2d: seeds 0 and 2 coincide/);
            expect(report.cells[2]).toEqual({ seed: 2, state: "merged", mergedInto: 0, area: 0, pieces: [] });
            expect(report.cells.map(cell => cell.area)).toEqual([expect.closeTo(1, 12), expect.closeTo(1, 12), 0]);
            expect(facesOf(shape)).toHaveLength(2);
        });

        it("should merge seeds closer than the pairing distance into the first of them, so edges can be built", () => {
            // Arrange
            const seeds: Point[] = [[1.5, 0.5, 0], [0.5, 0.5, 0], [1.5 + CLOSER_THAN_PAIRING, 0.5, 0]];

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: rectangle(), seeds, output: Inputs.OCCT.voronoiCells2dOutputEnum.edges, walls: false, coincidentSeeds: Inputs.OCCT.voronoiCoincidentSeedsEnum.merge });

            // Assert
            expect(report.cells.map(cell => [cell.state, cell.mergedInto])).toEqual([["built", undefined], ["built", undefined], ["merged", 0]]);
            expect(report.pieces).toEqual([{ seeds: [0, 1], walls: [] }]);
            expect(totalLength(edgesOf(shape))).toBeCloseTo(1, 12);
        });

        it("should cut the cells crossing an L-shaped face by one boolean each, the faces still tiling the L", () => {
            // Arrange
            const seeds = seedsInTheL(60);

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: lShape(), seeds });

            // Assert
            const crossing = report.cells.filter(cell => cell.placement === "crossing").length;
            expect(report.booleans).toBe(crossing);
            expect(crossing).toBeGreaterThan(0);
            expect(report.cells.filter(cell => cell.placement === "inside").length).toBe(seeds.length - crossing);
            expect(totalArea(shape)).toBeCloseTo(L_AREA, 9);
            expect(sumOf(report.cells.map(cell => cell.area))).toBeCloseTo(L_AREA, 9);
            expect(facesOf(shape).every(face => occt.shapeFix.isValid({ shape: face }))).toBe(true);
        });

        it("should keep a cell the L splits in two as one cell of two faces", () => {
            // Arrange
            const seeds: Point[] = [[0.5, 0.5, 0], [0.9, 0.9, 0]];
            const weightsPuttingTheBisectorOnXPlusYOf2AndAHalf = [0.88, 0];
            const cornerTriangleArea = 0.125;
            const centreOfTheTwoCornerTriangles = 4 / 3;

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: lShape(), seeds, weights: weightsPuttingTheBisectorOnXPlusYOf2AndAHalf });

            // Assert
            expect(report.cells.map(cell => cell.pieces)).toEqual([[0], [1, 2]]);
            expect(report.cells.map(cell => cell.placement)).toEqual(["crossing", "crossing"]);
            expect(facesOf(shape).map(areaOf)).toEqual([expect.closeTo(L_AREA - 2 * cornerTriangleArea, 10), expect.closeTo(cornerTriangleArea, 10), expect.closeTo(cornerTriangleArea, 10)]);
            expect(report.cells.map(cell => cell.area)).toEqual([expect.closeTo(L_AREA - 2 * cornerTriangleArea, 10), expect.closeTo(2 * cornerTriangleArea, 10)]);
            expect(report.cells[1]?.centroid).toEqual([expect.closeTo(centreOfTheTwoCornerTriangles, 10), expect.closeTo(centreOfTheTwoCornerTriangles, 10), expect.closeTo(0, 10)]);
            expect(report.pieces).toEqual([{ seeds: [0], walls: [] }, { seeds: [1], walls: [] }, { seeds: [1], walls: [] }]);
        });

        it("should give a reversed face's cells facing the way it faces, of the same areas", () => {
            // Arrange
            const seeds = seedsInTheL(20);
            const reversed = occt.shapes.face.reversedFace({ shape: lShape() });

            // Act
            const forward = voronoi.cells2dWithReport({ face: lShape(), seeds });
            const backward = voronoi.cells2dWithReport({ face: reversed, seeds });

            // Assert
            expect(normalOf(facesOf(forward.shape)[0]!)).toEqual([expect.closeTo(0, 12), expect.closeTo(0, 12), expect.closeTo(1, 12)]);
            expect(facesOf(backward.shape).map(face => normalOf(face)[2])).toEqual(seeds.map(() => expect.closeTo(-1, 12)));
            expect(backward.report.cells.map(cell => cell.area)).toEqual(forward.report.cells.map(cell => expect.closeTo(cell.area, 10)));
            expect(backward.report.booleans).toBe(forward.report.booleans);
        });

        it("should tile a face with a round hole, leaving the hole empty", () => {
            // Arrange
            const outer = occt.shapes.wire.createPolygonWire({ points: [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]] });
            const hole = occt.shapes.wire.reversedWire({ shape: occt.shapes.wire.createCircleWire({ radius: 1, center: [2, 2, 0], direction: [0, 0, 1] }) });
            const plate = occt.shapes.face.createFaceFromWires({ shapes: [outer, hole], planar: true });
            const seeds = scattered(80, 4, 4).filter(([x, y]) => occHelper.base.point.distance({ startPoint: [x, y, 0], endPoint: [2, 2, 0] }) > 1.05);

            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: plate, seeds });

            // Assert
            expect(totalArea(shape)).toBeCloseTo(16 - Math.PI, 7);
            expect(report.booleans).toBeGreaterThan(0);
            expect(facesOf(shape).every(face => occt.shapeFix.isValid({ shape: face }))).toBe(true);
        });

        it("should refuse a face that is not planar, in the kernel's words", () => {
            // Arrange
            const cylinder = occt.shapes.solid.createCylinder({ radius: 1, height: 2, center: [0, 0, 0], direction: [0, 1, 0] });
            const curved = facesOf(cylinder).find(face => occt.shapes.face.getFaceArea({ shape: face }) > 2 * Math.PI)!;

            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: curved, seeds: [[0, 1, 1]] }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells2d: the face must be planar");
        });

        it("should refuse a word outside an output's list in the kernel's words, naming the setting", () => {
            // Arrange
            const solids: unknown = "solids";

            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: rectangle(), seeds: scattered(3, 2, 1), output: solids as Inputs.OCCT.voronoiCells2dOutputEnum }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.cells2d: output is faces or edges");
        });

        it("should give an empty compound and an empty report for no seeds", () => {
            // Act
            const { shape, report } = voronoi.cells2dWithReport({ face: rectangle(), seeds: [] });

            // Assert
            expect(report).toEqual({ cells: [], pieces: [], booleans: 0 });
            expect(facesOf(shape)).toEqual([]);
        });
    });

    describe("inputs refused before the kernel", () => {
        it("should refuse a shape that is not a face", () => {
            // Arrange
            const box = occt.shapes.solid.createBox({ width: 1, length: 1, height: 1, center: [0, 0, 0] });
            const notAFace: unknown = box;

            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: notAFace as TopoDS_Face, seeds: [[0, 0, 0]] }));

            // Assert
            expect(refused).toBeInstanceOf(InputError);
            expect(refused.message).toBe("`face` is not a face.");
        });

        it("should refuse a missing face, naming it", () => {
            // Arrange
            const missing: unknown = undefined;

            // Act
            const refused = refusalOf(() => voronoi.delaunay2d({ face: missing as TopoDS_Face, seeds: [[0, 0, 0]] }));

            // Assert
            expect(refused).toBeInstanceOf(InputError);
            expect(refused.message).toBe("`face` is missing or empty, as an operation that failed can leave it.");
        });

        it("should refuse a seed of two numbers by its position, since flattened it would shift every seed after it", () => {
            // Arrange
            const flatSeed: unknown = [0.5, 0.5];
            const seeds = [[0.2, 0.2, 0], flatSeed, [1.5, 0.5, 0]] as Point[];

            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: rectangle(), seeds }));

            // Assert
            expect(refused).toBeInstanceOf(InputError);
            expect(refused.message).toBe("`seeds` holds something other than a point at position 1; each is three finite numbers.");
        });

        it("should refuse weights that are not a list of numbers", () => {
            // Arrange
            const weights: unknown = "heavy";

            // Act
            const refused = refusalOf(() => voronoi.cells2d({ face: rectangle(), seeds: [[0.5, 0.5, 0]], weights: weights as number[] }));

            // Assert
            expect(refused).toBeInstanceOf(InputError);
            expect(refused.message).toBe("`weights` is not a list of numbers.");
        });
    });

    describe("delaunay2d", () => {
        const quadrilateral: Point[] = [[0.2, 0.2, 0], [0.8, 0.3, 0], [0.7, 0.8, 0], [0.25, 0.75, 0]];
        const QUADRILATERAL_AREA = 0.2775;

        it("should join four seeds in a square by their hull's four edges and one diagonal, each edge running from seed to seed", () => {
            // Act
            const { shape, report } = voronoi.delaunay2dWithReport({ face: square(1), seeds: quadrilateral });

            // Assert
            const edges = edgesOf(shape);
            const ends = edges.map(edge => [occt.shapes.edge.startPointOnEdge({ shape: edge }), occt.shapes.edge.endPointOnEdge({ shape: edge })]);
            expect(report.pieces.map(piece => piece.seeds)).toHaveLength(5);
            expect(ends).toEqual(report.pieces.map(piece => piece.seeds.map(seed => quadrilateral[seed]!.map(value => expect.closeTo(value, 12)))));
            expect(report.pieces.every(piece => piece.walls.length === 0)).toBe(true);
            expect(report.booleans).toBe(0);
        });

        it("should give triangles of three seeds each that cover the seeds' hull", () => {
            // Act
            const { shape, report } = voronoi.delaunay2dWithReport({ face: square(1), seeds: quadrilateral, output: Inputs.OCCT.voronoiDelaunayOutputEnum.triangles });

            // Assert
            expect(report.pieces.map(piece => piece.seeds.length)).toEqual([3, 3]);
            expect(totalArea(shape)).toBeCloseTo(QUADRILATERAL_AREA, 12);
            expect(facesOf(shape).map(face => normalOf(face)[2])).toEqual([expect.closeTo(1, 12), expect.closeTo(1, 12)]);
        });

        it("should give delaunay2d the same edges as its twin", () => {
            // Act
            const edges = voronoi.delaunay2d({ face: square(1), seeds: quadrilateral });

            // Assert
            expect(totalLength(edgesOf(edges))).toBeCloseTo(totalLength(edgesOf(voronoi.delaunay2dWithReport({ face: square(1), seeds: quadrilateral }).shape)), 12);
            expect(edgesOf(edges)).toHaveLength(5);
        });

        it("should leave apart seeds whose cells meet only in an L's notch, reading the L through booleans", () => {
            // Arrange
            const seeds: Point[] = [[1.6, 0.8, 0], [0.8, 1.6, 0], [0.7, 0.7, 0]];

            // Act
            const inTheL = voronoi.delaunay2dWithReport({ face: lShape(), seeds });
            const inTheSquare = voronoi.delaunay2dWithReport({ face: square(2), seeds });
            const trianglesInTheL = voronoi.delaunay2dWithReport({ face: lShape(), seeds, output: Inputs.OCCT.voronoiDelaunayOutputEnum.triangles });

            // Assert
            expect(inTheL.report.pieces.map(piece => piece.seeds)).toEqual([[0, 2], [1, 2]]);
            expect(inTheL.report.booleans).toBeGreaterThan(0);
            expect(inTheSquare.report.pieces.map(piece => piece.seeds).sort()).toEqual([[0, 1], [0, 2], [1, 2]]);
            expect(trianglesInTheL.report.pieces).toEqual([]);
        });

        it("should join the projections of seeds off the face's plane", () => {
            // Arrange
            const lifted = quadrilateral.map(([x, y], index): Point => [x, y, index + 1]);

            // Act
            const edges = edgesOf(voronoi.delaunay2d({ face: square(1), seeds: lifted }));

            // Assert
            expect(edges.flatMap(edge => [occt.shapes.edge.startPointOnEdge({ shape: edge })[2], occt.shapes.edge.endPointOnEdge({ shape: edge })[2]])).toEqual(Array.from({ length: 10 }, () => 0));
        });

        it("should refuse seeds closer than the pairing distance, and merge them when asked", () => {
            // Arrange
            const seeds: Point[] = [...quadrilateral, [0.2 + CLOSER_THAN_PAIRING, 0.2, 0]];

            // Act
            const refused = refusalOf(() => voronoi.delaunay2d({ face: square(1), seeds }));
            const { report } = voronoi.delaunay2dWithReport({ face: square(1), seeds, coincidentSeeds: Inputs.OCCT.voronoiCoincidentSeedsEnum.merge });

            // Assert
            expect(refused.message).toBe(`patterns.voronoi.delaunay2d: seeds 0 and 4 are closer than ${PAIRING_DISTANCE_OF_THE_UNIT_SQUARE}, too close to build what their cells share; coincidentSeeds: "merge" merges them`);
            expect(report.cells[4]).toEqual({ seed: 4, state: "merged", mergedInto: 0, area: 0, pieces: [] });
            expect(report.pieces).toHaveLength(5);
        });

        it("should refuse a seed outside the face, and drop it when asked", () => {
            // Arrange
            const seeds: Point[] = [...quadrilateral, [3, 3, 0]];

            // Act
            const refused = refusalOf(() => voronoi.delaunay2dWithReport({ face: square(1), seeds }));
            const { report } = voronoi.delaunay2dWithReport({ face: square(1), seeds, outsideSeeds: Inputs.OCCT.voronoiOutsideSeedsEnum.drop });

            // Assert
            expect(refused.message).toBe("patterns.voronoi.delaunay2dWithReport: seed 4 lies outside the face");
            expect(report.cells[4]?.state).toBe("dropped");
            expect(report.pieces).toHaveLength(5);
        });
    });
});
