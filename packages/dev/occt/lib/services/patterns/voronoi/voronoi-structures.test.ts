import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import { wasReadFromKernel } from "../../../kernel-exception-reads";
import type { OCCTVoronoi } from "./voronoi";
import * as Inputs from "../../../api/inputs";

type Point = Inputs.Base.Point3;

const LATTICE_CELL_FACE = 0.25;
const INNER_FACES_OF_THE_LATTICE = 12;
const WALL_FACES_OF_THE_LATTICE = 24;
const LATTICE_CELLS = 8;
const LATTICE_CELL_VOLUME = 0.125;
const FACES_OF_A_LATTICE_CELL = 6;
const INNER_FACES_OF_A_LATTICE_CELL = 3;

describe("OCCT voronoi frames, beams, foam and compsolids", () => {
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
    const rectangle = (): TopoDS_Face => occt.shapes.face.createPolygonFace({ points: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]] });
    const lattice = (): Point[] => [0.25, 0.75].flatMap(x => [0.25, 0.75].flatMap(y => [0.25, 0.75].map((z): Point => [x, y, z])));
    const sumOf = (numbers: number[]): number => occHelper.base.vector.sum({ vector: numbers });
    const distance = (startPoint: Point, endPoint: Point): number => occHelper.base.point.distance({ startPoint, endPoint });
    const facesOf = (shape: TopoDS_Shape): TopoDS_Face[] => occt.shapes.face.getFaces({ shape });
    const totalArea = (shape: TopoDS_Shape): number => sumOf(occt.shapes.face.getFacesAreas({ shapes: facesOf(shape) }));
    const solidsOf = (shape: TopoDS_Shape): TopoDS_Shape[] => occt.shapes.solid.getSolids({ shape });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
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

    describe("frames3d", () => {
        it("should frame every face of a cubic lattice once, each window a face scaled by the scale, so the frames hold a face's area less its window's", () => {
            // Arrange
            const scale = 0.5;

            // Act
            const frames = voronoi.frames3d({ shape: unitCube(), seeds: lattice(), scale });

            // Assert
            expect(facesOf(frames)).toHaveLength(INNER_FACES_OF_THE_LATTICE + WALL_FACES_OF_THE_LATTICE);
            expect(totalArea(frames)).toBeCloseTo((INNER_FACES_OF_THE_LATTICE + WALL_FACES_OF_THE_LATTICE) * LATTICE_CELL_FACE * (1 - scale * scale), 10);
        });

        it("should inset every window's edges by the inset, leave the walls out when asked, and report each frame's window", () => {
            // Arrange
            const inset = 0.05;

            // Act
            const { shape, report } = voronoi.frames3dWithReport({ shape: unitCube(), seeds: lattice(), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset, walls: false });

            // Assert
            const window = (0.5 - 2 * inset) * (0.5 - 2 * inset);
            expect(report.pieces).toHaveLength(INNER_FACES_OF_THE_LATTICE);
            expect(report.pieces.every(piece => piece.window && piece.inset === inset && piece.seeds.length === 2 && piece.walls.length === 0)).toBe(true);
            expect(totalArea(shape)).toBeCloseTo(INNER_FACES_OF_THE_LATTICE * (LATTICE_CELL_FACE - window), 10);
        });

        it("should make each cell of a cubic lattice a hollow wall, its inside the cell scaled by 1 less the share and each window a tunnel toward the centroid", () => {
            // Arrange
            const scale = 0.5;
            const thickness = 0.2;

            // Act
            const { shape, report } = voronoi.frames3dWithReport({ shape: unitCube(), seeds: lattice(), scale, wall: Inputs.OCCT.voronoiWallEnum.scale, thickness });

            // Assert
            const solids = solidsOf(shape);
            const hollowCell = LATTICE_CELL_VOLUME * (1 - scale * scale) * (1 - Math.pow(1 - thickness, 3));
            expect(solids).toHaveLength(LATTICE_CELLS);
            expect(solids.every(solid => occt.shapeFix.isValid({ shape: solid }))).toBe(true);
            expect(solids.map(volumeOf)).toEqual(solids.map(() => expect.closeTo(hollowCell, 10)));
            expect(report.pieces.map(piece => [piece.seeds, piece.hollow, piece.windows, piece.closedWindows])).toEqual(lattice().map((_, seed) => [[seed], true, FACES_OF_A_LATTICE_CELL, 0]));
        });

        it("should leave the faces on the solid's boundary without windows with walls off, so each corner cell opens only toward its three neighbours", () => {
            // Arrange
            const scale = 0.5;
            const thickness = 0.2;

            // Act
            const { shape, report } = voronoi.frames3dWithReport({ shape: unitCube(), seeds: lattice(), scale, wall: Inputs.OCCT.voronoiWallEnum.scale, thickness, walls: false });

            // Assert
            const hollowCell = LATTICE_CELL_VOLUME * (1 - Math.pow(1 - thickness, 3)) * (1 - scale * scale / 2);
            expect(solidsOf(shape).map(volumeOf)).toEqual(lattice().map(() => expect.closeTo(hollowCell, 10)));
            expect(report.pieces.every(piece => piece.windows === INNER_FACES_OF_A_LATTICE_CELL && piece.closedWindows === 0)).toBe(true);
        });

        it("should inset each cell's faces by the wall inset for its inside, each tunnel a frustum between the window and the inside's face inset alike, and keep every cell inside its own", () => {
            // Arrange
            const inset = 0.05;
            const wallInset = 0.05;

            // Act
            const cells = voronoi.frames3d({ shape: unitCube(), seeds: lattice(), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset, wall: Inputs.OCCT.voronoiWallEnum.inset, wallInset });

            // Assert
            const side = 0.5;
            const outerWindow = Math.pow(side - 2 * inset, 2);
            const innerWindow = Math.pow(side - 2 * wallInset - 2 * inset, 2);
            const tunnel = wallInset / 3 * (outerWindow + innerWindow + Math.sqrt(outerWindow * innerWindow));
            const solids = solidsOf(cells);
            expect(solids.every(solid => occt.shapeFix.isValid({ shape: solid }))).toBe(true);
            expect(solids.map(volumeOf)).toEqual(solids.map(() => expect.closeTo(LATTICE_CELL_VOLUME - Math.pow(side - 2 * wallInset, 3) - FACES_OF_A_LATTICE_CELL * tunnel, 10)));
            solids.forEach((solid, seed) => {
                const { min, max } = occt.operations.boundingBoxOfShape({ shape: solid });
                const centre = lattice()[seed]!;
                expect([...min, ...max]).toEqual([...centre.map(value => expect.closeTo(value - side / 2, 6)), ...centre.map(value => expect.closeTo(value + side / 2, 6))]);
            });
        });

        it("should leave two neighbouring hollow cells touching face to face, sharing no volume", () => {
            // Arrange
            const cells = solidsOf(voronoi.frames3d({ shape: unitCube(), seeds: lattice(), scale: 0.5, wall: Inputs.OCCT.voronoiWallEnum.scale, thickness: 0.2 }));

            // Act
            const common = occt.booleans.intersection({ shapes: [cells[0]!, cells[1]!], keepEdges: false });

            // Assert
            expect(sumOf(solidsOf(common).map(volumeOf))).toBeCloseTo(0, 10);
        });

        it("should refuse rounded windows on a wall, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.frames3d({ shape: unitCube(), seeds: lattice(), radius: 0.01, wall: Inputs.OCCT.voronoiWallEnum.scale }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.frames3d: the windows of a wall have sharp corners: the radius must be 0");
            expect(wasReadFromKernel(refused)).toBe(true);
        });

        it("should refuse a wall inset below the solid's tolerance, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.frames3d({ shape: unitCube(), seeds: lattice(), wall: Inputs.OCCT.voronoiWallEnum.inset, wallInset: 0 }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.frames3d: the wall inset must be at least the solid's tolerance, 1e-07");
        });

        it("should refuse a wall's share of a whole cell with its allowed range", () => {
            // Act
            const refused = refusalOf(() => voronoi.frames3d({ shape: unitCube(), seeds: lattice(), wall: Inputs.OCCT.voronoiWallEnum.scale, thickness: 1 }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.frames3d: thickness must be from 0.001 to 0.999");
        });

        it("should keep a face whole where its two cells' sizes average a thousandth or less, and window the rest by their mean", () => {
            // Arrange
            const sizes = [0.0005, 0.0005, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6];

            // Act
            const { report } = voronoi.frames3dWithReport({ shape: unitCube(), seeds: lattice(), sizes, walls: false });

            // Assert
            const between = (first: number, second: number) => report.pieces.find(piece => piece.seeds[0] === first && piece.seeds[1] === second);
            expect(between(0, 1)).toMatchObject({ window: false });
            expect(between(0, 2)).toMatchObject({ window: true, scale: expect.closeTo(0.30025, 12) });
            expect(between(2, 3)).toMatchObject({ window: true, scale: 0.6 });
        });

        it("should refuse a solid that is not convex, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.frames3d({ shape: lBlock(), seeds: [[0.5, 0.5, 0.5], [1.5, 0.5, 0.5]] }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.frames3d: frames need a box or a convex solid of planar faces");
            expect(wasReadFromKernel(refused)).toBe(true);
        });
    });

    describe("beams2d", () => {
        it("should put a beam on every edge of two cells in a rectangle once, with a sphere at each node, the graph naming both", () => {
            // Arrange
            const radius = 0.02;

            // Act
            const { shape, report } = voronoi.beams2dWithReport({ face: rectangle(), seeds: [[0.5, 0.5, 0], [1.5, 0.5, 0]], radius });

            // Assert
            const lengths = report.struts.map(([from, to]) => distance(report.nodes[from]!, report.nodes[to]!));
            const solids = solidsOf(shape);
            expect(report.nodes).toHaveLength(6);
            expect(lengths).toEqual(report.struts.map(() => expect.closeTo(1, 12)));
            expect(report.radii).toEqual(report.struts.map(() => radius));
            expect(solids).toHaveLength(report.struts.length + report.nodes.length);
            expect(solids.slice(0, report.struts.length).map(volumeOf)).toEqual(lengths.map(length => expect.closeTo(Math.PI * radius * radius * length, 10)));
            expect(report.skippedCurves).toBe(0);
        });

        it("should give a beam the mean of its cells' sizes, a wall beam its one cell's, and each node its widest beam", () => {
            // Act
            const { report } = voronoi.beams2dWithReport({ face: rectangle(), seeds: [[0.5, 0.5, 0], [1.5, 0.5, 0]], sizes: [0.1, 0.3], build: Inputs.OCCT.voronoiBeamBuildEnum.graph });

            // Assert
            const radiusBetween = (seeds: number[]) => report.pieces.filter(piece => piece.strut !== undefined && piece.seeds.join() === seeds.join()).map(piece => piece.radius);
            expect(radiusBetween([0, 1])).toEqual([expect.closeTo(0.2, 12)]);
            expect(new Set(radiusBetween([0]))).toEqual(new Set([0.1]));
            expect(new Set(radiusBetween([1]))).toEqual(new Set([0.3]));
            expect(Math.max(...report.nodeRadii)).toBe(0.3);
        });

        it("should build only the edges with build graph, square prisms with four sides, and no spheres with a node radius of 0", () => {
            // Arrange
            const radius = 0.02;
            const seeds: Point[] = [[0.5, 0.5, 0], [1.5, 0.5, 0]];

            // Act
            const graph = voronoi.beams2d({ face: rectangle(), seeds, build: Inputs.OCCT.voronoiBeamBuildEnum.graph });
            const prisms = voronoi.beams2d({ face: rectangle(), seeds, radius, sides: 4, nodeRadius: 0 });

            // Assert
            expect(solidsOf(graph)).toHaveLength(0);
            expect(occt.shapes.edge.getEdges({ shape: graph })).toHaveLength(7);
            expect(solidsOf(prisms).map(volumeOf)).toEqual(Array.from({ length: 7 }, () => expect.closeTo(2 * radius * radius, 10)));
        });

        it("should give the curved pieces of a face's boundary no beam, counting them", () => {
            // Arrange
            const outline = occt.shapes.wire.createPolygonWire({ points: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]] });
            const hole = occt.shapes.wire.reversedWire({ shape: occt.shapes.wire.createCircleWire({ radius: 0.2, center: [1, 0.5, 0], direction: [0, 0, 1] }) });
            const face = occt.shapes.face.createFaceFromWires({ shapes: [outline, hole], planar: true });

            // Act
            const { report } = voronoi.beams2dWithReport({ face, seeds: [[0.4, 0.5, 0], [1.6, 0.5, 0]], build: Inputs.OCCT.voronoiBeamBuildEnum.graph });

            // Assert
            expect(report.skippedCurves).toBeGreaterThan(0);
            expect(report.booleans).toBeGreaterThan(0);
        });

        it("should refuse 2 sides in the kernel's words and a radius below a ten-millionth naming its range", () => {
            // Act
            const twoSides = refusalOf(() => voronoi.beams2d({ face: rectangle(), seeds: [[0.5, 0.5, 0]], sides: 2 }));
            const thin = refusalOf(() => voronoi.beams2dWithReport({ face: rectangle(), seeds: [[0.5, 0.5, 0]], radius: 1e-9 }));

            // Assert
            expect(twoSides.message).toBe("patterns.voronoi.beams2d: sides is 0 for a cylinder, or 3 to 12");
            expect(thin.message).toBe("patterns.voronoi.beams2dWithReport: radius must be at least 1e-7");
        });
    });

    describe("beams3d", () => {
        it("should put a beam on every edge of two cells in a cube once, the struts' lengths adding up to the cells' edges", () => {
            // Arrange
            const radius = 0.01;

            // Act
            const { shape, report } = voronoi.beams3dWithReport({ shape: unitCube(), seeds: [[0.25, 0.5, 0.5], [0.75, 0.5, 0.5]], radius, nodeRadius: 0 });

            // Assert
            const lengths = report.struts.map(([from, to]) => distance(report.nodes[from]!, report.nodes[to]!));
            expect(report.nodes).toHaveLength(12);
            expect(report.struts).toHaveLength(20);
            expect(sumOf(lengths)).toBeCloseTo(16, 12);
            expect(sumOf(solidsOf(shape).map(volumeOf))).toBeCloseTo(Math.PI * radius * radius * 16, 10);
        });

        it("should refuse a solid that is not convex, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.beams3d({ shape: lBlock(), seeds: [[0.5, 0.5, 0.5], [1.5, 0.5, 0.5]] }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.beams3d: beams in space need a box or a convex solid of planar faces");
        });
    });

    describe("foam", () => {
        it("should make a cubic lattice into one valid solid with a void a cell, each its cell scaled, the solid losing exactly the voids", () => {
            // Arrange
            const scale = 0.5;

            // Act
            const { shape, report } = voronoi.foamWithReport({ shape: unitCube(), seeds: lattice(), scale });

            // Assert
            const voidVolume = Math.pow(0.5 * scale, 3);
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(solidsOf(shape)).toHaveLength(1);
            expect(report.cells.map(cell => [cell.voidFate, cell.scale])).toEqual(lattice().map(() => ["made", scale]));
            expect(report.cells.map(cell => cell.void)).toEqual(lattice().map(() => expect.closeTo(voidVolume, 12)));
            expect(volumeOf(shape)).toBeCloseTo(1 - LATTICE_CELLS * voidVolume, 10);
        });

        it("should keep every void the skin away from the solid's outside", () => {
            // Arrange
            const skin = 0.2;

            // Act
            const { report } = voronoi.foamWithReport({ shape: unitCube(), seeds: lattice(), scale: 0.5, skin });

            // Assert
            expect(report.skin).toBe(skin);
            expect(report.cells.map(cell => cell.void)).toEqual(lattice().map(() => expect.closeTo(Math.pow(0.375 - skin, 3), 12)));
        });

        it("should inset every face of a cell by the inset, so two voids are twice the inset apart and the skin is the inset", () => {
            // Arrange
            const inset = 0.1;

            // Act
            const { shape, report } = voronoi.foamWithReport({ shape: unitCube(), seeds: lattice(), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset });

            // Assert
            expect(report.skin).toBe(inset);
            expect(report.cells.map(cell => cell.inset)).toEqual(lattice().map(() => inset));
            expect(volumeOf(shape)).toBeCloseTo(1 - LATTICE_CELLS * Math.pow(0.5 - 2 * inset, 3), 10);
        });

        it("should keep a cell solid for a size of a thousandth or less", () => {
            // Act
            const { report } = voronoi.foamWithReport({ shape: unitCube(), seeds: lattice(), sizes: [0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] });

            // Assert
            expect(report.cells[0]).toMatchObject({ voidFate: "closed", void: null });
            expect(report.cells.slice(1).every(cell => cell.voidFate === "made")).toBe(true);
        });

        it("should give a void only to a cell wholly inside a ball, the ball losing exactly that void", () => {
            // Arrange
            const ball = occt.shapes.solid.createSphere({ radius: 1, center: [0, 0, 0] });
            const seeds: Point[] = [[0, 0, 0], [0.8, 0, 0], [-0.8, 0, 0], [0, 0.8, 0], [0, -0.8, 0], [0, 0, 0.8], [0, 0, -0.8]];

            // Act
            const { shape, report } = voronoi.foamWithReport({ shape: ball, seeds, scale: 0.5 });

            // Assert
            expect(report.cells.map(cell => cell.voidFate)).toEqual(["made", "notInside", "notInside", "notInside", "notInside", "notInside", "notInside"]);
            expect(report.cells[0]!.void).toBeCloseTo(Math.pow(0.4, 3), 12);
            expect(volumeOf(shape)).toBeCloseTo((4 / 3) * Math.PI - Math.pow(0.4, 3), 4);
        });

        it("should open the voids of a cubic lattice into each other through a window in every shared face, one solid whose voids make one shell", () => {
            // Arrange
            const scale = 0.6;
            const windowScale = 0.5;

            // Act
            const { shape, report } = voronoi.foamWithReport({ shape: unitCube(), seeds: lattice(), scale, windows: Inputs.OCCT.voronoiWindowsEnum.scale, windowScale });

            // Assert
            const voidVolume = LATTICE_CELL_VOLUME * Math.pow(scale, 3);
            const tunnel = windowScale * windowScale * LATTICE_CELL_VOLUME / 6 * (1 - Math.pow(scale, 3));
            expect(solidsOf(shape)).toHaveLength(1);
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(report.windows).toBe(INNER_FACES_OF_THE_LATTICE);
            expect(report.wallWindows).toBe(0);
            expect(report.cells.map(cell => [cell.windows, cell.void])).toEqual(lattice().map(() => [INNER_FACES_OF_A_LATTICE_CELL, expect.closeTo(voidVolume, 12)]));
            expect(report.pieces.map(piece => piece.seeds)).toEqual([[], lattice().map((_, seed) => seed)]);
            expect(volumeOf(shape)).toBeCloseTo(1 - LATTICE_CELLS * (voidVolume + INNER_FACES_OF_A_LATTICE_CELL * tunnel), 10);
        });

        it("should also open every void through the solid's own faces with wall windows", () => {
            // Arrange
            const scale = 0.6;
            const windowScale = 0.5;

            // Act
            const { shape, report } = voronoi.foamWithReport({ shape: unitCube(), seeds: lattice(), scale, windows: Inputs.OCCT.voronoiWindowsEnum.scale, windowScale, wallWindows: true });

            // Assert
            const tunnel = windowScale * windowScale * LATTICE_CELL_VOLUME / 6 * (1 - Math.pow(scale, 3));
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(report.wallWindows).toBe(WALL_FACES_OF_THE_LATTICE);
            expect(report.cells.every(cell => cell.windows === FACES_OF_A_LATTICE_CELL)).toBe(true);
            expect(volumeOf(shape)).toBeCloseTo(1 - LATTICE_CELLS * (LATTICE_CELL_VOLUME * Math.pow(scale, 3) + FACES_OF_A_LATTICE_CELL * tunnel), 10);
        });

        it("should refuse seeds closer than the pairing distance for open-cell foam, saying how to merge them, and merge them when asked", () => {
            // Arrange
            const seeds: Point[] = [...lattice(), [0.25, 0.25, 0.250001]];

            // Act
            const refused = refusalOf(() => voronoi.foam({ shape: unitCube(), seeds, windows: Inputs.OCCT.voronoiWindowsEnum.scale }));
            const { report } = voronoi.foamWithReport({ shape: unitCube(), seeds, windows: Inputs.OCCT.voronoiWindowsEnum.scale, coincidentSeeds: Inputs.OCCT.voronoiCoincidentSeedsEnum.merge });

            // Assert
            expect(refused.message).toMatch(/^patterns\.voronoi\.foam: seeds 0 and 8 are closer than .*; coincidentSeeds: "merge" merges them$/);
            expect(report.cells[8]).toMatchObject({ state: "merged", mergedInto: 0 });
            expect(report.windows).toBe(INNER_FACES_OF_THE_LATTICE);
        });

        it("should refuse a window inset below the solid's tolerance, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.foam({ shape: unitCube(), seeds: lattice(), windows: Inputs.OCCT.voronoiWindowsEnum.inset, windowInset: 0 }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.foam: the window inset must be at least the solid's tolerance, 1e-07");
        });

        it("should refuse inset voids with no skin, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.foam({ shape: unitCube(), seeds: lattice(), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset: 0.1, skin: 0 }));

            // Assert
            expect(refused.message).toMatch(/^patterns\.voronoi\.foam: the skin of inset voids must be at least the solid's tolerance, /);
        });
    });

    describe("compSolid", () => {
        it("should build a cubic lattice as one valid compsolid whose cells share every inner face", () => {
            // Act
            const cells = voronoi.compSolid({ shape: unitCube(), seeds: lattice() });

            // Assert
            const solids = solidsOf(cells);
            expect(occt.shapes.shape.getShapeType({ shape: cells })).toBe(Inputs.OCCT.shapeTypeEnum.compSolid);
            expect(occt.shapeFix.isValid({ shape: cells })).toBe(true);
            expect(solids).toHaveLength(LATTICE_CELLS);
            const uses = solids.flatMap(solid => facesOf(solid));
            const distinct = uses.filter((face, index) => uses.findIndex(other => occt.shapes.shape.isSame({ shape: face, otherShape: other })) === index);
            const usesOf = (face: TopoDS_Face): number => uses.filter(other => occt.shapes.shape.isSame({ shape: face, otherShape: other })).length;
            expect(solids.map(solid => facesOf(solid).length)).toEqual(solids.map(() => 6));
            expect(distinct).toHaveLength(INNER_FACES_OF_THE_LATTICE + WALL_FACES_OF_THE_LATTICE);
            expect(distinct.filter(face => usesOf(face) === 2)).toHaveLength(INNER_FACES_OF_THE_LATTICE);
            expect(sumOf(solids.map(volumeOf))).toBeCloseTo(1, 12);
        });

        it("should refuse a solid that is not convex, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => voronoi.compSolid({ shape: lBlock(), seeds: [[0.5, 0.5, 0.5], [1.5, 0.5, 0.5]] }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.compSolid: a compsolid of cells needs a box or a convex solid of planar faces");
        });
    });
});
