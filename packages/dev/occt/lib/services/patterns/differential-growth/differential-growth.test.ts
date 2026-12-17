import { describe, it, expect, beforeAll } from "vitest";
import { InputError } from "@bitbybit-dev/base";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import type { OCCTDifferentialGrowth } from "./differential-growth";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import { wasReadFromKernel } from "../../../kernel-exception-reads";

const WIDTH = 100;
const HEIGHT = 60;
const SPACING = 2;

describe("OCCT differential growth", () => {
    let kernel: BitbybitOcctModule;
    let occHelper: OccHelper;
    let occt: OCCTService;
    let growth: OCCTDifferentialGrowth;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occHelper = new OccHelper(kernel);
        occt = new OCCTService(kernel, occHelper);
        growth = occt.patterns.differentialGrowth;
    }, 120_000);

    const plate = (): TopoDS_Face => occt.shapes.face.createPolygonFace({ points: [[-WIDTH / 2, -HEIGHT / 2, 0], [WIDTH / 2, -HEIGHT / 2, 0], [WIDTH / 2, HEIGHT / 2, 0], [-WIDTH / 2, HEIGHT / 2, 0]] });
    const center = (): TopoDS_Shape => occt.shapes.vertex.vertexFromPoint({ point: [0, 0, 0] });
    const lengthOf = (shape: TopoDS_Shape): number => occt.shapes.wire.getWireLength({ shape });
    const distance = (from: Inputs.Base.Point3, to: Inputs.Base.Point3): number => occHelper.base.point.distance({ startPoint: from, endPoint: to });
    const strayFrom = (grown: TopoDS_Shape, smooth: TopoDS_Shape): number => {
        const points = occt.shapes.wire.divideWireByEqualDistanceToPoints({ shape: smooth, nrOfDivisions: 400, removeStartPoint: false, removeEndPoint: true });
        return occHelper.base.vector.max({ vector: occt.operations.distancesToShapeFromPoints({ shape: grown, points }) });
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

    describe("curve", () => {
        it("should grow a vertex into one closed wire far longer than its start circle, as long as the report says", () => {
            // Act
            const { shape, report } = growth.curveWithReport({ face: plate(), start: center(), spacing: SPACING, steps: 400 });

            // Assert
            expect(occt.shapes.shape.getShapeType({ shape })).toBe(Inputs.OCCT.shapeTypeEnum.wire);
            expect(occt.shapes.wire.isWireClosed({ shape })).toBe(true);
            expect(report.closed).toBe(true);
            expect(report.length).toBeCloseTo(lengthOf(shape), 6);
            expect(report.length).toBeGreaterThan(10 * 2 * Math.PI * SPACING);
            expect(report.straightened).toBe(false);
            expect(report.smallestGap).toBeGreaterThan(0);
            expect(lengthOf(growth.curve({ face: plate(), start: center(), spacing: SPACING, steps: 400 }))).toBeCloseTo(report.length, 9);
        });

        it("should grow an open edge into an open wire that keeps the edge's ends", () => {
            // Arrange
            const start = occt.shapes.edge.line({ start: [-30, 0, 0], end: [30, 0, 0] });

            // Act
            const { shape, report } = growth.curveWithReport({ face: plate(), start, spacing: SPACING, steps: 200 });

            // Assert
            expect(report.closed).toBe(false);
            expect(report.length).toBeGreaterThan(60);
            const ends = [occt.shapes.wire.startPointOnWire({ shape }), occt.shapes.wire.endPointOnWire({ shape })];
            expect(Math.min(distance(ends[0]!, [-30, 0, 0]), distance(ends[1]!, [-30, 0, 0]))).toBeLessThan(1e-6);
            expect(Math.min(distance(ends[0]!, [30, 0, 0]), distance(ends[1]!, [30, 0, 0]))).toBeLessThan(1e-6);
        });

        it("should stop once the grown points reach the length asked for, the smooth curve through them a little shorter, and start a vertex as a circle of the radius given", () => {
            // Act
            const stopped = growth.curveWithReport({ face: plate(), start: center(), spacing: SPACING, length: 150, curves: Inputs.OCCT.patternCurvesEnum.polyline });
            const smooth = growth.curveWithReport({ face: plate(), start: center(), spacing: SPACING, length: 150 });
            const circle = growth.curveWithReport({ face: plate(), start: center(), spacing: SPACING, steps: 1, startRadius: 10 });

            // Assert
            expect(stopped.report.stopped).toBe("length");
            expect(stopped.report.length).toBeGreaterThanOrEqual(150);
            expect(stopped.report.length).toBeLessThan(160);
            expect(smooth.report.stopped).toBe("length");
            expect(smooth.report.steps).toBe(stopped.report.steps);
            expect(smooth.report.length).toBeLessThan(stopped.report.length);
            expect(smooth.report.length).toBeGreaterThan(0.95 * stopped.report.length);
            expect(circle.report.length).toBeCloseTo(2 * Math.PI * 10, 0);
        });

        it("should repeat the curve for the same seed and change it for another", () => {
            // Act
            const reportFor = (seed: number): Models.OCCT.DifferentialGrowthReport => growth.curveWithReport({ face: plate(), start: center(), spacing: SPACING, steps: 150, seed }).report;
            const first = reportFor(1);
            const again = reportFor(1);
            const other = reportFor(2);

            // Assert
            expect(again).toEqual(first);
            expect(other.length).not.toBeCloseTo(first.length, 6);
        });

        it("should draw a polyline of one straight edge between each two of its points", () => {
            // Act
            const { shape, report } = growth.curveWithReport({ face: plate(), start: center(), spacing: SPACING, steps: 100, curves: Inputs.OCCT.patternCurvesEnum.polyline });

            // Assert
            const edges = occt.shapes.edge.getEdges({ shape });
            expect(edges).toHaveLength(report.nodes);
            expect(edges.every(edge => occt.shapes.edge.isEdgeLinear({ shape: edge }))).toBe(true);
        });

        it("should keep the smooth curve within 0.15 of the spacing of the grown points by default, and closer when a smaller tolerance is given", () => {
            // Arrange
            const grown = growth.curve({ face: plate(), start: center(), spacing: SPACING, steps: 400, curves: Inputs.OCCT.patternCurvesEnum.polyline });
            const tight = 0.04 * SPACING;

            // Act
            const byDefault = strayFrom(grown, growth.curve({ face: plate(), start: center(), spacing: SPACING, steps: 400 }));
            const tightly = strayFrom(grown, growth.curve({ face: plate(), start: center(), spacing: SPACING, steps: 400, tolerance: tight }));

            // Assert
            const nodesMerged = 0.01 * SPACING;
            expect(byDefault).toBeLessThanOrEqual(1.05 * 0.15 * SPACING + nodesMerged);
            expect(tightly).toBeLessThanOrEqual(1.05 * tight + nodesMerged);
            expect(tightly).toBeLessThan(byDefault);
        });

        it("should hardly grow where affectors set the rate to 0 everywhere, and settle", () => {
            // Arrange
            const near = occt.patterns.fields.affector({ shape: center(), radius: 200 });

            // Act
            const { report } = growth.curveWithReport({ face: plate(), start: center(), spacing: SPACING, steps: 5000, affectors: [near], from: 0, to: 0 });

            // Assert
            expect(report.stopped).toBe("settled");
            expect(report.length).toBeLessThan(2 * 2 * Math.PI * SPACING);
        });
    });

    describe("refusals", () => {
        it("should refuse a start outside the face in the kernel's words, naming the method that was called", () => {
            // Arrange
            const outside = occt.shapes.vertex.vertexFromPoint({ point: [WIDTH, 0, 0] });

            // Act
            const refusals = [
                refusalOf(() => growth.curve({ face: plate(), start: outside })),
                refusalOf(() => growth.curveWithReport({ face: plate(), start: outside })),
            ];

            // Assert
            expect(refusals.map(refusal => refusal.message)).toEqual([
                "patterns.differentialGrowth.curve: the start must lie inside the face",
                "patterns.differentialGrowth.curveWithReport: the start must lie inside the face",
            ]);
            expect(refusals.every(refusal => wasReadFromKernel(refusal))).toBe(true);
        });

        it("should refuse a missing start before the kernel runs", () => {
            // Arrange
            const missing: unknown = undefined;

            // Act
            const refusal = refusalOf(() => growth.curve({ face: plate(), start: missing as TopoDS_Shape }));

            // Assert
            expect(refusal).toBeInstanceOf(InputError);
            expect(refusal).toEqual(expect.objectContaining({ message: "`start` is missing or empty, as an operation that failed can leave it.", property: "start" }));
        });

        it("should refuse a face that is not planar, naming the method", () => {
            // Arrange
            const cylinder = occt.shapes.solid.createCylinder({ radius: 10, height: 20, center: [0, 0, 0], direction: [0, 0, 1] });
            const curved = occt.shapes.face.getFaces({ shape: cylinder }).find(face => occt.shapes.face.getFaceArea({ shape: face }) > 200 * Math.PI)!;

            // Act
            const refusal = refusalOf(() => growth.curve({ face: curved, start: center() }));

            // Assert
            expect(refusal.message).toBe("patterns.differentialGrowth.curve: the face must be planar");
            expect(wasReadFromKernel(refusal)).toBe(true);
        });

        it("should refuse a tolerance with polyline curves in the kernel's words, naming the method", () => {
            // Act
            const refusal = refusalOf(() => growth.curve({ face: plate(), start: center(), curves: Inputs.OCCT.patternCurvesEnum.polyline, tolerance: 0.5 }));

            // Assert
            expect(refusal.message).toBe("patterns.differentialGrowth.curve: tolerance is read only when curves is bspline");
            expect(wasReadFromKernel(refusal)).toBe(true);
        });

        it("should name the allowed range of a setting the kernel refuses as out of range", () => {
            // Act
            const refusal = refusalOf(() => growth.curveWithReport({ face: plate(), start: center(), steps: 0 }));

            // Assert
            expect(refusal.message).toBe("patterns.differentialGrowth.curveWithReport: steps must be from 1 to 100000");
            expect(wasReadFromKernel(refusal)).toBe(true);
        });
    });
});
