import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import type { OCCTVoronoi } from "./voronoi";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Point = Inputs.Base.Point3;
type Report = Models.OCCT.VoronoiPerforationReport;

const PLASTIC_RATIO = 1.324717957244746;
const RECTANGLE_AREA = 2;
const L_AREA = 3;

describe("OCCT voronoi perforation", () => {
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
    const unitSquare = (): TopoDS_Face => polygonFace([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
    const rectangle = (): TopoDS_Face => polygonFace([[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]]);
    const lPoints: Point[] = [[0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]];
    const scattered = (count: number, width: number, height: number): Point[] => Array.from({ length: count }, (_, i) => [
        width * ((0.5 + (i + 1) / PLASTIC_RATIO) % 1),
        height * ((0.5 + (i + 1) / (PLASTIC_RATIO * PLASTIC_RATIO)) % 1),
        0,
    ]);
    const lattice = (perSide: number): Point[] => Array.from({ length: perSide * perSide }, (_, i) => [((i % perSide) + 0.5) / perSide, (Math.floor(i / perSide) + 0.5) / perSide, 0]);
    const areaOf = (face: TopoDS_Face): number => occt.shapes.face.getFaceArea({ shape: face });
    const sumOf = (numbers: number[]): number => occHelper.base.vector.sum({ vector: numbers });
    const wiresOf = (face: TopoDS_Face): TopoDS_Wire[] => occt.shapes.wire.getWires({ shape: face });
    const holesOf = (face: TopoDS_Face): TopoDS_Wire[] => wiresOf(face).slice(1);
    const madeHoles = (report: Report): Models.OCCT.VoronoiPerforatedCell[] => report.cells.filter(cell => cell.hole.fate === "made");
    const holeAreas = (report: Report): number[] => madeHoles(report).map(cell => cell.hole.area!);
    const distanceBetween = (first: TopoDS_Shape, second: TopoDS_Shape): number => {
        const [onFirst, onSecond] = occt.operations.closestPointsBetweenTwoShapes({ shape1: first, shape2: second });
        return occHelper.base.point.distance({ startPoint: onFirst, endPoint: onSecond });
    };
    const pairsOf = <T>(items: T[]): [T, T][] => items.flatMap((first, i) => items.slice(i + 1).map((second): [T, T] => [first, second]));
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

    describe("perforate", () => {
        it("should perforate a unit square on a 4 by 4 lattice scaled by a half into one face with sixteen holes of a sixty-fourth each", () => {
            // Act
            const panel = voronoi.perforate({ face: unitSquare(), seeds: lattice(4), scale: 0.5, margin: 0.05 });

            // Assert
            expect(occt.shapes.shape.getShapeType({ shape: panel })).toBe(Inputs.OCCT.shapeTypeEnum.face);
            expect(holesOf(panel)).toHaveLength(16);
            expect(areaOf(panel)).toBeCloseTo(1 - 16 / 64, 12);
            expect(occt.shapeFix.isValid({ shape: panel })).toBe(true);
        });

        it("should report each made hole's area as its cell's times the scale squared, the face losing exactly those areas", () => {
            // Arrange
            const scale = 0.6;

            // Act
            const { shape, report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(30, 2, 1), scale });

            // Assert
            const made = madeHoles(report);
            expect(made.map(cell => cell.hole.area)).toEqual(made.map(cell => expect.closeTo(cell.area * scale * scale, 12)));
            expect(areaOf(shape)).toBeCloseTo(RECTANGLE_AREA - sumOf(holeAreas(report)), 10);
            expect(holesOf(shape)).toHaveLength(made.length);
            expect(made.map(cell => cell.pieces)).toEqual(made.map((_, index) => [index]));
            expect(report.pieces).toEqual(made.map(cell => ({ seeds: [cell.seed], walls: [] })));
        });

        it("should scale each hole by its own factor in place of the one scale", () => {
            // Arrange
            const seeds = scattered(20, 2, 1);
            const factors = seeds.map((_, index) => index % 2 === 0 ? 0.3 : 0.6);

            // Act
            const { report } = voronoi.perforateWithReport({ face: rectangle(), seeds, factors, scale: 0.9 });

            // Assert
            expect(report.cells.map(cell => cell.hole.area)).toEqual(report.cells.map((cell, index) => expect.closeTo(cell.area * factors[index]! * factors[index]!, 12)));
        });

        it("should inset every edge of a cell, so neighbouring holes leave a bar twice the inset wide", () => {
            // Arrange
            const inset = 0.02;

            // Act
            const { shape, report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(8, 2, 1), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset });

            // Assert
            const gaps = pairsOf(holesOf(shape)).map(([first, second]) => distanceBetween(first, second));
            expect(madeHoles(report)).toHaveLength(8);
            expect(Math.min(...gaps)).toBeCloseTo(2 * inset, 10);
            expect(report.cells.every(cell => cell.hole.area! < cell.area)).toBe(true);
            expect(areaOf(shape)).toBeCloseTo(RECTANGLE_AREA - sumOf(holeAreas(report)), 10);
        });

        it("should report a hole an inset leaves nothing of as consumed, with no piece", () => {
            // Act
            const { shape, report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(3, 2, 1), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset: 0.5 });

            // Assert
            expect(report.cells.map(cell => [cell.hole, cell.pieces])).toEqual([[{ fate: "consumed" }, []], [{ fate: "consumed" }, []], [{ fate: "consumed" }, []]]);
            expect(holesOf(shape)).toEqual([]);
            expect(areaOf(shape)).toBeCloseTo(RECTANGLE_AREA, 12);
        });

        it("should round each corner by the radius, reporting the corners it had to round tighter and the smallest radius used", () => {
            // Arrange
            const radius = 0.3;

            // Act
            const { shape, report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(3, 2, 1), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset: 0.05, radius });

            // Assert
            const reduced = report.cells.filter(cell => cell.hole.reducedCorners! > 0);
            expect(reduced.length).toBeGreaterThan(0);
            expect(reduced.every(cell => cell.hole.smallestRadius! < radius)).toBe(true);
            expect(report.cells.filter(cell => cell.hole.reducedCorners === 0).every(cell => cell.hole.smallestRadius === radius)).toBe(true);
            expect(areaOf(shape)).toBeCloseTo(RECTANGLE_AREA - sumOf(holeAreas(report)), 10);
        });

        it("should keep sharp corners with no radius, reporting none reduced and a smallest radius of 0", () => {
            // Act
            const { report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(4, 2, 1) });

            // Assert
            expect(report.cells.map(cell => [cell.hole.fate, cell.hole.reducedCorners, cell.hole.smallestRadius])).toEqual(Array.from({ length: 4 }, () => ["made", 0, 0]));
        });

        it("should leave out a hole closer than the margin to the outline, reporting it too close, and keep every other hole at least the margin away", () => {
            // Arrange
            const margin = 0.1;
            const face = rectangle();

            // Act
            const { shape, report } = voronoi.perforateWithReport({ face, seeds: scattered(30, 2, 1), scale: 0.9, margin });

            // Assert
            const [outline, ...holes] = wiresOf(shape);
            const tooClose = report.cells.filter(cell => cell.hole.fate === "tooClose");
            expect(tooClose.length).toBeGreaterThan(0);
            expect(holes.length).toBeGreaterThan(0);
            expect(tooClose.every(cell => cell.pieces.length === 0 && cell.hole.area === undefined)).toBe(true);
            expect(tooClose.length + madeHoles(report).length).toBe(30);
            expect(Math.min(...holes.map(hole => distanceBetween(hole, outline!)))).toBeGreaterThanOrEqual(margin - 1e-9);
        });

        it("should keep every hole exactly the margin away from the outline, inset or scaled, and leave out every one a millionth nearer", () => {
            // Arrange
            const shrinks = [Inputs.OCCT.voronoiShrinkEnum.inset, Inputs.OCCT.voronoiShrinkEnum.scale];
            const perforatedWith = (margin: number) => shrinks.map(shrink => voronoi.perforateWithReport({ face: unitSquare(), seeds: lattice(2), shrink, inset: 0.1, scale: 0.6, margin }));

            // Act
            const atTheMargin = perforatedWith(0.1);
            const pastIt = perforatedWith(0.1 + 1e-6);

            // Assert
            expect(atTheMargin.map(({ report }) => report.cells.map(cell => cell.hole.fate))).toEqual([["made", "made", "made", "made"], ["made", "made", "made", "made"]]);
            expect(atTheMargin.flatMap(({ report }) => holeAreas(report))).toEqual(Array.from({ length: 8 }, () => expect.closeTo(0.09, 12)));
            expect(atTheMargin.map(({ shape }) => areaOf(shape))).toEqual([expect.closeTo(0.64, 12), expect.closeTo(0.64, 12)]);
            expect(pastIt.map(({ report }) => report.cells.map(cell => cell.hole.fate))).toEqual([["tooClose", "tooClose", "tooClose", "tooClose"], ["tooClose", "tooClose", "tooClose", "tooClose"]]);
            expect(pastIt.map(({ shape }) => areaOf(shape))).toEqual([expect.closeTo(1, 12), expect.closeTo(1, 12)]);
        });

        it("should report the hole of a far outweighed seed and of a dropped seed as having no cell", () => {
            // Arrange
            const seeds: Point[] = [[0.2, 0.2, 0], [1.8, 0.8, 0], [1, 0.5, 0], [5, 5, 0]];

            // Act
            const { report } = voronoi.perforateWithReport({ face: rectangle(), seeds, weights: [0, 0, 5, 0], outsideSeeds: Inputs.OCCT.voronoiOutsideSeedsEnum.drop });

            // Assert
            expect(report.cells.map(cell => [cell.state, cell.hole.fate])).toEqual([["empty", "noCell"], ["empty", "noCell"], ["built", "made"], ["dropped", "noCell"]]);
            expect(report.cells[2]?.hole.area).toBeCloseTo(RECTANGLE_AREA * 0.8 * 0.8, 12);
        });

        it("should consume the hole of a factor of 0", () => {
            // Act
            const { report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(3, 2, 1), factors: [0, 0.5, 0.5] });

            // Assert
            expect(report.cells.map(cell => cell.hole.fate)).toEqual(["consumed", "made", "made"]);
            expect(report.pieces.map(piece => piece.seeds)).toEqual([[1], [2]]);
        });

        it("should refuse a factor above 1 for a scale and an inset factor below the face's tolerance by its position, in the kernel's words", () => {
            // Act
            const aboveOne = refusalOf(() => voronoi.perforate({ face: rectangle(), seeds: scattered(3, 2, 1), factors: [0.5, 2, 0.5] }));
            const belowZero = refusalOf(() => voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(3, 2, 1), factors: [-1, 0.1, 0.1], shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset: 0.1 }));
            const tooThin = refusalOf(() => voronoi.perforate({ face: rectangle(), seeds: scattered(3, 2, 1), factors: [0.1, 0, 0.1], shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset: 0.1 }));

            // Assert
            expect(aboveOne.message).toBe("patterns.voronoi.perforate: factor 1 is not a scale from 0 to 1");
            expect(belowZero.message).toBe("patterns.voronoi.perforateWithReport: factor 0 is not an inset of at least the face's tolerance, 1e-07");
            expect(tooThin.message).toBe("patterns.voronoi.perforate: factor 1 is not an inset of at least the face's tolerance, 1e-07");
        });

        it("should keep a cell closed for a factor of a thousandth or less and open one of 0.999 or more at 0.999", () => {
            // Act
            const { report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(4, 2, 1), factors: [0.0005, 0.001, 1, 0.9995] });

            // Assert
            expect(report.cells.map(cell => cell.hole.fate)).toEqual(["consumed", "consumed", "made", "made"]);
            expect(report.cells.map(cell => cell.hole.scale)).toEqual([undefined, undefined, 0.999, 0.999]);
        });

        it("should refuse an inset setting below the face's tolerance, the default inset of 0.1 taken when none is given", () => {
            // Act
            const refused = refusalOf(() => voronoi.perforate({ face: rectangle(), seeds: scattered(3, 2, 1), shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset: 0 }));
            const { report } = voronoi.perforateWithReport({ face: rectangle(), seeds: scattered(3, 2, 1), shrink: Inputs.OCCT.voronoiShrinkEnum.inset });

            // Assert
            expect(refused.message).toBe("patterns.voronoi.perforate: the inset must be at least the face's tolerance, 1e-07");
            expect(report.cells.map(cell => cell.hole.inset)).toEqual([0.1, 0.1, 0.1]);
        });

        it("should refuse a factor list that does not give one factor a seed", () => {
            // Act
            const refused = refusalOf(() => voronoi.perforate({ face: rectangle(), seeds: scattered(3, 2, 1), factors: [0.5] }));

            // Assert
            expect(refused.message).toBe("patterns.voronoi.perforate: there must be one factor a seed, or none");
        });

        it("should refuse a scale setting of 0, 1 or beyond, naming the setting and its range", () => {
            // Act
            const refused = [0, 1, 2, 0.0005, 0.9995].map(scale => refusalOf(() => voronoi.perforate({ face: rectangle(), seeds: scattered(3, 2, 1), scale })).message);

            // Assert
            expect(new Set(refused)).toEqual(new Set(["patterns.voronoi.perforate: scale must be from 0.001 to 0.999"]));
        });

        it("should perforate a reversed face into a face that still faces its way, of the same area", () => {
            // Arrange
            const seeds = scattered(10, 2, 1);
            const reversed = occt.shapes.face.reversedFace({ shape: rectangle() });

            // Act
            const forward = voronoi.perforate({ face: rectangle(), seeds, scale: 0.5 });
            const backward = voronoi.perforate({ face: reversed, seeds, scale: 0.5 });

            // Assert
            expect(areaOf(backward)).toBeCloseTo(areaOf(forward), 12);
            expect(occt.shapes.face.normalOnUV({ shape: backward, paramU: 0.5, paramV: 0.5 })).toEqual([expect.closeTo(0, 12), expect.closeTo(0, 12), expect.closeTo(-1, 12)]);
            expect(occt.shapeFix.isValid({ shape: backward })).toBe(true);
        });

        it("should perforate an L with a round hole, keeping every hole the margin away from both its wires, with no boolean", () => {
            // Arrange
            const margin = 0.03;
            const outline = occt.shapes.wire.createPolygonWire({ points: lPoints });
            const ownHole = occt.shapes.wire.reversedWire({ shape: occt.shapes.wire.createCircleWire({ radius: 0.2, center: [0.5, 0.5, 0], direction: [0, 0, 1] }) });
            const face = occt.shapes.face.createFaceFromWires({ shapes: [outline, ownHole], planar: true });
            const seeds = scattered(60, 2, 2).filter(([x, y]) => (x < 1 || y < 1) && occHelper.base.point.distance({ startPoint: [x, y, 0], endPoint: [0.5, 0.5, 0] }) > 0.25);

            // Act
            const { shape, report } = voronoi.perforateWithReport({ face, seeds, scale: 0.6, radius: 0.01, margin });

            // Assert
            const [newOutline, keptHole, ...holes] = wiresOf(shape);
            const nearest = holes.map(hole => Math.min(distanceBetween(hole, newOutline!), distanceBetween(hole, keptHole!)));
            expect(holes).toHaveLength(madeHoles(report).length);
            expect(holes.length).toBeGreaterThan(0);
            expect(Math.min(...nearest)).toBeGreaterThanOrEqual(margin - 1e-9);
            expect(areaOf(shape)).toBeCloseTo(L_AREA - Math.PI * 0.04 - sumOf(holeAreas(report)), 7);
            expect(report.booleans).toBe(0);
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
        });

        it("should give a crossing cell's area before the face cuts it, its hole the scale squared of that", () => {
            // Arrange
            const lFace = polygonFace(lPoints);
            const seeds: Point[] = [[0.5, 0.5, 0], [1.5, 0.5, 0], [0.5, 1.5, 0]];

            // Act
            const perforated = voronoi.perforateWithReport({ face: lFace, seeds, scale: 0.5 });
            const cut = voronoi.cells2dWithReport({ face: lFace, seeds });

            // Assert
            expect(sumOf(perforated.report.cells.map(cell => cell.area))).toBeGreaterThan(L_AREA);
            expect(sumOf(cut.report.cells.map(cell => cell.area))).toBeCloseTo(L_AREA, 10);
            expect(perforated.report.cells.map(cell => cell.placement)).toEqual(["crossing", "crossing", "crossing"]);
            expect(madeHoles(perforated.report).map(cell => cell.hole.area)).toEqual(madeHoles(perforated.report).map(cell => expect.closeTo(cell.area * 0.25, 12)));
        });
    });
});
