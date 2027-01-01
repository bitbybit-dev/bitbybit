import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import type { BitbybitOcctModule, ClassHandle, TopoDS_Edge, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../api/inputs";
import { OccHelper } from "../occ-helper";
import { OCCTOperations } from "./operations";
import { OCCTEdge, OCCTFace, OCCTShell, OCCTSolid, OCCTVertex, OCCTWire } from "./shapes";
import { OCCTTransforms } from "./transforms";
import { resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../api/resolved-inputs";
import { ledgerRun, namesOf } from "../../../__test__/embind-ledger";
import type { LoftSections } from "../__test__/test-types";

describe("OCCT operations unit tests", () => {
    let occt: BitbybitOcctModule;
    let operations: OCCTOperations;
    let occHelper: OccHelper;
    let wire: OCCTWire;
    let edge: OCCTEdge;
    let face: OCCTFace;
    let solid: OCCTSolid;
    let shell: OCCTShell;
    let transforms: OCCTTransforms;

    beforeAll(async () => {
        occt = await createBitbybitOcct();
        occHelper = new OccHelper(occt);
        wire = new OCCTWire(occt, occHelper);
        face = new OCCTFace(occt, occHelper);
        edge = new OCCTEdge(occt, occHelper);
        operations = new OCCTOperations(occt, occHelper);
        solid = new OCCTSolid(occt, occHelper);
        shell = new OCCTShell(occt, occHelper);
        transforms = new OCCTTransforms(occt, occHelper);
    });

    it("should get two closest points between two shapes", () => {

        const sph1 = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
        const sph2 = occHelper.entitiesService.bRepPrimAPIMakeSphere([3, 3, 3], [0, 1, 0], 1);
        const res = operations.closestPointsBetweenTwoShapes({ shape1: sph1, shape2: sph2 });
        expect(res.length).toBe(2);
        expect(res).toEqual([
            [0.5773398570788231, 0.577340634175626, 0.5773703157921182],
            [2.4226416164327524, 2.4226611251606816, 2.4226464510164636]
        ]);
    });

    it("should get five closest points between a shape and a collection of points", () => {
        const points = [
            [0, 2, 0],
            [1, 1, 1],
            [2, -2, 2],
            [-3, 3, 3],
            [4, 4, -4],
        ] as Inputs.Base.Point3[];
        const sph = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
        const res = operations.closestPointsOnShapeFromPoints({ shape: sph, points });
        expect(res.length).toBe(5);
        expect(res).toEqual([
            [-1.4997597826618576e-32, 1, 6.123233995736766e-17],
            [0.5773502691896258, 0.5773502691896257, 0.5773502691896257],
            [0.5773502691896258, -0.5773502691896257, 0.5773502691896257],
            [-0.5773502691896258, 0.5773502691896257, 0.5773502691896256],
            [0.5773502691896258, 0.5773502691896257, -0.5773502691896257]
        ]);
    });

    it("should get ten closest points between two shape and a collection of points", () => {
        const points = [
            [0, 2, 0],
            [1, 1, 1],
            [2, -2, 2],
            [-3, 3, 3],
            [4, 4, -4],
        ] as Inputs.Base.Point3[];
        const sph1 = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 10, 0], [0, 1, 0], 1);
        const sph2 = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 10], [0, 1, 0], 2);

        const res = operations.closestPointsOnShapesFromPoints({ shapes: [sph1, sph2], points });
        expect(res.length).toBe(10);
        expect(res).toEqual(
            [
                [-1.4997597826618576e-32, 9, 6.123233995736766e-17],
                [0.1097642599896904, 9.012121660092786, 0.10976425998969039],
                [0.1622214211307626, 9.026671473215425, 0.16222142113076257],
                [-0.3665083330689157, 9.144813889505864, 0.36650833306891556],
                [0.48507125007266594, 9.272393124891002, -0.4850712500726658],
                [2.4017299715812683e-16, 0.3922322702763681, 8.03883864861816],
                [0.21952851997938053, 0.21952851997938067, 8.024243320185574],
                [0.471404520791032, -0.47140452079103173, 8.114381916835873],
                [-0.733016666137831, 0.7330166661378313, 8.289627779011727],
                [0.5298129428260179, 0.5298129428260177, 8.145654700108938]
            ]
        );
    });

    it("should measure a loft between two equal spline sections as its cap times its height", () => {
        // Arrange
        const points: Inputs.Base.Point3[] = Array.from({ length: 24 }, (_, i) => {
            const t = 2 * Math.PI * i / 24;
            return [3 * Math.cos(t), 0, Math.sin(t) * (1 + 0.6 * Math.cos(t))];
        });
        const bottom = wire.interpolatePoints({ points, periodic: true, tolerance: 1e-7 });
        const top = transforms.translate({ shape: bottom, translation: [0, 5, 0] });
        const cap = face.createFaceFromWire({ shape: bottom, planar: true });

        // Act
        const loft = operations.loft({ shapes: [bottom, top], makeSolid: true });
        const volume = solid.getSolidVolume({ shape: loft });
        const centre = solid.getSolidCenterOfMass({ shape: loft });

        // Assert
        const capArea = face.getFaceArea({ shape: cap });
        const capCentre = face.getFaceCenterOfMass({ shape: cap });
        expect(volume).toBeCloseTo(capArea * 5, 6);
        expect(centre[0]).toBeCloseTo(capCentre[0], 8);
        expect(centre[1]).toBeCloseTo(2.5, 8);
        expect(centre[2]).toBeCloseTo(capCentre[2], 8);
        [bottom, top, cap, loft].forEach(s => s.delete());
    });

    it("should loft three ellipses correctly", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const res = operations.loft({ shapes: [ellipse1, ellipse2, ellipse3], makeSolid: false });
        const faces = face.getFaces({ shape: res });
        const faceOfLoft = faces[0]!;
        const area = face.getFaceArea({ shape: faceOfLoft });
        expect(area).toBeCloseTo(19.730573533020213, 10);
        const subd = new Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>(faceOfLoft);
        subd.nrDivisionsU = 3;
        subd.nrDivisionsV = 3;
        const pointsOnFace = face.subdivideToPoints(subd);
        expect(pointsOnFace).toEqual([
            [-1.4480758326328265e-16, 0, 0.9999999999999996],
            [-2.9314375490419973e-16, 1.1222576454204045, 1.9878480388174884],
            [-1.7076514842078376e-16, 2, 0.49999999999999994],
            [1.1102230246251565e-16, 0, -0.9999999864095009],
            [1.942890293094024e-16, 1.122257645420405, -1.9878480118016424],
            [4.85722573273506e-17, 2, -0.4999999932047503],
            [2.6784174176031053e-16, 0, 0.9999999999999991],
            [5.339545466727986e-16, 1.1222576454204045, 1.9878480388174875],
            [1.623017589667632e-16, 2, 0.49999999999999994]
        ]);
    });

    it("should loft three ellipses correctly by using advanced loft method", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>([ellipse1, ellipse2, ellipse3]);
        const res = operations.loftAdvanced(opt);
        const faces = face.getFaces({ shape: res });
        const faceOfLoft = faces[0]!;
        const area = face.getFaceArea({ shape: faceOfLoft });
        expect(area).toBeCloseTo(19.60871770951131, 10);
        const subd = new Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>(faceOfLoft);
        subd.nrDivisionsU = 3;
        subd.nrDivisionsV = 3;
        const pointsOnFace = face.subdivideToPoints(subd);
        expect(pointsOnFace).toEqual([
            [-1.4480758326328265e-16, 0, 0.9999999999999996],
            [-2.908864483812667e-16, 1.060683523583573, 1.9894154044367316],
            [-1.7076514842078376e-16, 2, 0.49999999999999994],
            [1.1102230246251565e-16, 0, -0.9999999864095009],
            [1.942890293094024e-16, 1.060683523583573, -1.9894153773995842],
            [4.85722573273506e-17, 2, -0.4999999932047503],
            [2.6784174176031053e-16, 0, 0.9999999999999991],
            [5.336575480145869e-16, 1.060683523583573, 1.989415404436731],
            [1.623017589667632e-16, 2, 0.49999999999999994]
        ]);
    });

    it("should loft three ellipses correctly by using advanced loft method that is closed", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>([ellipse1, ellipse2, ellipse3]);
        opt.closed = true;
        const res = operations.loftAdvanced(opt);
        const faces = face.getFaces({ shape: res });
        const faceOfLoft = faces[0]!;
        const area = face.getFaceArea({ shape: faceOfLoft });
        expect(area).toBeCloseTo(26.72602046424945, 10);
        const subd = new Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>(faceOfLoft);
        subd.nrDivisionsU = 3;
        subd.nrDivisionsV = 3;
        const pointsOnFace = face.subdivideToPoints(subd);
        expect(pointsOnFace).toEqual([
            [-1.4480758326328265e-16, 0, 0.9999999999999996],
            [-2.3256347106100894e-16, 1.7646585137649389, 1.1737689851268602],
            [-1.4480758326328265e-16, 0, 0.9999999999999996],
            [1.1102230246251565e-16, 0, -0.9999999864095009],
            [8.326672684688674e-17, 1.764658513764939, -1.1737689691747544],
            [1.1102230246251565e-16, 0, -0.9999999864095009],
            [2.6784174176031053e-16, 0, 0.9999999999999991],
            [3.3244467246878387e-16, 1.7646585137649389, 1.17376898512686],
            [2.6784174176031053e-16, 0, 0.9999999999999991]
        ]);
    });

    it("should loft three ellipses correctly by using advanced loft method that uses approxChordLength parametrisation", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>([ellipse1, ellipse2, ellipse3]);
        opt.parType = Inputs.OCCT.approxParametrizationTypeEnum.approxChordLength;
        const res = operations.loftAdvanced(opt);
        const faces = face.getFaces({ shape: res });
        const faceOfLoft = faces[0]!;
        const area = face.getFaceArea({ shape: faceOfLoft });
        expect(area).toBeCloseTo(19.730573533020213, 10);
        const subd = new Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>(faceOfLoft);
        subd.nrDivisionsU = 3;
        subd.nrDivisionsV = 3;
        const pointsOnFace = face.subdivideToPoints(subd);
        expect(pointsOnFace).toEqual([
            [-1.4480758326328265e-16, 0, 0.9999999999999996],
            [-2.9314375490419973e-16, 1.1222576454204045, 1.9878480388174884],
            [-1.7076514842078376e-16, 2, 0.49999999999999994],
            [1.1102230246251565e-16, 0, -0.9999999864095009],
            [1.942890293094024e-16, 1.122257645420405, -1.9878480118016424],
            [4.85722573273506e-17, 2, -0.4999999932047503],
            [2.6784174176031053e-16, 0, 0.9999999999999991],
            [5.339545466727986e-16, 1.1222576454204045, 1.9878480388174875],
            [1.623017589667632e-16, 2, 0.49999999999999994]
        ]);
    });

    it("should loft three ellipses correctly by using advanced loft method that uses approxIsoParametric parametrisation", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>([ellipse1, ellipse2, ellipse3]);
        opt.parType = Inputs.OCCT.approxParametrizationTypeEnum.approxIsoParametric;
        const res = operations.loftAdvanced(opt);
        const faces = face.getFaces({ shape: res });
        const faceOfLoft = faces[0]!;
        const area = face.getFaceArea({ shape: faceOfLoft });
        expect(area).toBeCloseTo(19.62793439501324, 10);
        const subd = new Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>(faceOfLoft);
        subd.nrDivisionsU = 3;
        subd.nrDivisionsV = 3;
        const pointsOnFace = face.subdivideToPoints(subd);
        expect(pointsOnFace).toEqual([
            [-1.4480758326328265e-16, 0, 0.9999999999999996],
            [-2.896151665265653e-16, 1, 1.9999999999999991],
            [-1.7076514842078376e-16, 2, 0.49999999999999994],
            [1.1102230246251565e-16, 0, -0.9999999864095009],
            [2.220446049250313e-16, 1.0000000000000004, -1.9999999728190019],
            [4.85722573273506e-17, 2, -0.4999999932047503],
            [2.6784174176031053e-16, 0, 0.9999999999999991],
            [5.356834835206212e-16, 1, 1.9999999999999982],
            [1.623017589667632e-16, 2, 0.49999999999999994]
        ]);
    });

    it("should loft three ellipses correctly by using advanced loft method and start and end vertexes", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 3, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>([ellipse1, ellipse2, ellipse3]);
        opt.startVertex = [0, 0, 0];
        opt.endVertex = [0, 4, 0];
        const res = operations.loftAdvanced(opt);
        const faces = face.getFaces({ shape: res });
        const faceOfLoft = faces[0]!;
        const area = face.getFaceArea({ shape: faceOfLoft });
        expect(area).toBeCloseTo(21.99350080665466, 8);
        const subd = new Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>(faceOfLoft);
        subd.nrDivisionsU = 3;
        subd.nrDivisionsV = 3;
        const pointsOnFace = face.subdivideToPoints(subd);
        expect(pointsOnFace).toEqual(
            [
                [0, 0, 0],
                [-2.8987003281313973e-16, 2.0073499398141568, 1.9983661266076949],
                [0, 4, 0],
                [0, 0, 0],
                [2.3592239273284567e-16, 2.0073499398141568, -1.9983660994489023],
                [0, 4, 0],
                [0, 0, 0],
                [5.353876694283919e-16, 2.0073499398141568, 1.9983661266076944],
                [0, 4, 0]
            ]
        );
    });

    it("should loft three ellipses correctly by using advanced loft method with closed and periodic interpolation enabled", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>([ellipse1, ellipse2, ellipse3]);
        opt.periodic = true;
        opt.closed = true;
        opt.nrPeriodicSections = 10;
        const res = operations.loftAdvanced(opt);
        const faces = face.getFaces({ shape: res });
        const faceOfLoft = faces[0]!;
        const area = face.getFaceArea({ shape: faceOfLoft });
        expect(area).toBeCloseTo(26.507316735517627, 8);
        const subd = new Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>(faceOfLoft);
        subd.nrDivisionsU = 3;
        subd.nrDivisionsV = 3;
        const pointsOnFace = face.subdivideToPoints(subd);

        expect(pointsOnFace).toEqual([
            [0, 0, 1],
            [0, 0, -1],
            [0, 0, 1],
            [0, 2.0293172384058327, 1.0415698822170323],
            [0, 2.0293172384058327, -1.0415698822170323],
            [0, 2.0293172384058327, 1.0415698822170323],
            [0, 0, 1],
            [0, 0, -1],
            [0, 0, 1]
        ].map(point => point.map(coordinate => expect.closeTo(coordinate, 10))));
    });

    it("should not loft three ellipses by using advanced loft method if periodic option is enabled and closed disabled", () => {
        const ellipse1 = wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] });
        const ellipse2 = wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] });
        const ellipse3 = wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] });

        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>([ellipse1, ellipse2, ellipse3]);
        opt.periodic = true;
        opt.closed = false;
        opt.nrPeriodicSections = 10;
        expect(() => operations.loftAdvanced(opt)).toThrow("Cant construct periodic non closed loft.");
    });

    it("should slice a solid shape to pieces", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeBox(1, 2, 3, [0, 0, 0]);
        const res = operations.slice({ shape: box, direction: [0, 1, 0], step: 0.1 });
        const wires = wire.getWires({ shape: res });
        const faces = face.getFaces({ shape: res });
        expect(faces.length).toBe(31);
        expect(wires.length).toBe(31);
    });

    it("should slice a solid shape to pieces", () => {
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const res = operations.slice({ shape: sphere, direction: [0, 1, 0], step: 0.1 });
        const wires = wire.getWires({ shape: res });
        const faces = face.getFaces({ shape: res });
        expect(faces.length).toBe(59);
        expect(wires.length).toBe(59);
    });

    it("should slice two compounded solid shapes to pieces", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const comp = occHelper.converterService.makeCompound({ shapes: [box, sphere] });
        const res = operations.slice({ shape: comp, direction: [0, 1, 0], step: 0.1 });
        const wires = wire.getWires({ shape: res });
        const faces = face.getFaces({ shape: res });
        expect(faces.length).toBe(118);
        expect(wires.length).toBe(118);
    });

    it("should slice two compounded solid shapes to pieces on an angle", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const comp = occHelper.converterService.makeCompound({ shapes: [box, sphere] });
        const res = operations.slice({ shape: comp, direction: [0, 1, 1], step: 0.2 });
        const wires = wire.getWires({ shape: res });
        const faces = face.getFaces({ shape: res });
        expect(faces.length).toBe(62);
        expect(wires.length).toBe(62);
    });

    it("should slice a solid that lies away from the origin", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeBox(1, 2, 3, [1000, 0, 500]);
        const res = operations.slice({ shape: box, direction: [0, 1, 0], step: 0.1 });
        expect(face.getFaces({ shape: res }).length).toBe(31);
    });

    it("should slice in a pattern of steps a solid that lies away from the origin", () => {
        const atOrigin = occHelper.entitiesService.bRepPrimAPIMakeBox(1, 2, 3, [0, 0, 0]);
        const away = occHelper.entitiesService.bRepPrimAPIMakeBox(1, 2, 3, [1000, 0, 500]);
        const expected = face.getFaces({ shape: operations.sliceInStepPattern({ shape: atOrigin, direction: [0, 1, 0], steps: [0.1, 0.3] }) }).length;
        const res = operations.sliceInStepPattern({ shape: away, direction: [0, 1, 0], steps: [0.1, 0.3] });
        expect(expected).toBeGreaterThan(0);
        expect(face.getFaces({ shape: res }).length).toBe(expected);
    });

    it("should revolve by exactly the angle given", () => {
        const outline = wire.createPolygonWire({ points: [[1, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0]] });
        const profile = face.createFaceFromWire({ shape: outline, planar: true });
        const res = operations.revolve({ shape: profile, angle: 90, direction: [0, 1, 0], copy: false });
        const xs = occHelper.shapeGettersService.getVertices({ shape: res }).map(v => occHelper.converterService.vertexToPoint({ shape: v })[0]);
        expect(Math.min(...xs)).toBeGreaterThan(-1e-9);
    });

    it("should leave the list of sections a closed loft was given as it was", () => {
        const sections = [
            wire.createEllipseWire({ center: [0, 0, 0], radiusMajor: 1, radiusMinor: 0.5, direction: [0, 1, 0] }),
            wire.createEllipseWire({ center: [0, 1, 0], radiusMajor: 2, radiusMinor: 1, direction: [0, 1, 0] }),
            wire.createEllipseWire({ center: [0, 2, 0], radiusMajor: 0.5, radiusMinor: 0.3, direction: [0, 1, 0] }),
        ];
        const opt = new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire>(sections);
        opt.closed = true;
        operations.loftAdvanced(opt);
        expect(sections).toHaveLength(3);
    });

    it("should not slice shapes when step is 0", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        expect(() => operations.slice({ shape: box, direction: [0, 1, 1], step: 0 })).toThrow("Step needs to be positive.");
    });

    it("should not slice shapes when step is lower than 0", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        expect(() => operations.slice({ shape: box, direction: [0, 1, 1], step: -0.1 })).toThrow("Step needs to be positive.");
    });

    it("should not slice shapes that are not solids", () => {
        const starWire = wire.createStarWire({ numRays: 5, innerRadius: 3, outerRadius: 5, center: [0, 0, 0], direction: [0, 1, 0], half: false });
        const starWireExtrusion = operations.extrude({ shape: starWire, direction: [0, 1, 0] });
        expect(() => operations.slice({ shape: starWireExtrusion, direction: [0, 1, 1], step: 0.1 })).toThrow("No solids found to slice.");
    });

    it("should not slice shapes that are not solids", () => {
        const starWire = wire.createStarWire({ numRays: 5, innerRadius: 3, outerRadius: 5, center: [0, 0, 0], direction: [0, 1, 0], half: false });
        expect(() => operations.slice({ shape: starWire, direction: [0, 1, 1], step: 0.1 })).toThrow("No solids found to slice.");
    });

    it("should slice two compounded solid shapes to pieces on an angle with step pattern of two numbers", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const comp = occHelper.converterService.makeCompound({ shapes: [box, sphere] });
        const res = operations.sliceInStepPattern({ shape: comp, direction: [0, 1, 1], steps: [0.1, 0.2] });
        const wires = wire.getWires({ shape: res });
        const faces = face.getFaces({ shape: res });
        expect(faces.length).toBe(82);
        expect(wires.length).toBe(82);
    });

    it("should slice two compounded solid shapes to pieces on an angle with step pattern of three numbers", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        const comp = occHelper.converterService.makeCompound({ shapes: [box, sphere] });
        const res = operations.sliceInStepPattern({ shape: comp, direction: [0, 1, 1], steps: [0.1, 0.2, 0.3] });
        const wires = wire.getWires({ shape: res });
        const faces = face.getFaces({ shape: res });
        expect(faces.length).toBe(62);
        expect(wires.length).toBe(62);
    });

    it("should not slice in pattern when the steps list is empty", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        expect(() => operations.sliceInStepPattern({ shape: box, direction: [0, 1, 1], steps: [] })).toThrow("Steps must add up to more than 0, or the slices never move along the shape.");
    });

    it("should not slice in pattern if steps property is an empty array", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 3);
        expect(() => operations.sliceInStepPattern({ shape: box, direction: [0, 1, 1], steps: [] })).toThrow("Steps must add up to more than 0, or the slices never move along the shape.");
    });

    it.each<[string, number[]]>([
        ["that move back as far as they move forward", [1, -1]],
        ["that move back further than they move forward", [1, -2]],
        ["of which none moves", [0, 0]],
        ["that make the first gap too long to move back from", [100, -100]],
    ])("should refuse steps %s instead of slicing forever", (_what, steps) => {
        // Arrange
        const box = solid.createBox({ width: 1, length: 1, height: 5, center: [0, 0, 0] });

        // Act
        const cut = (): unknown => operations.sliceInStepPattern({ shape: box, direction: [0, 1, 0], steps });

        // Assert
        expect(cut).toThrow("Steps must add up to more than 0, or the slices never move along the shape.");
        box.delete();
    });

    it("should slice with steps that move back less than they move forward", () => {
        // Arrange
        const box = solid.createBox({ width: 1, length: 1, height: 5, center: [0, 0, 0] });

        // Act
        const res = operations.sliceInStepPattern({ shape: box, direction: [0, 1, 0], steps: [2, -1] });

        // Assert
        expect(face.getFaces({ shape: res }).length).toBeGreaterThan(0);
        box.delete();
        res.delete();
    });

    it("should not slice in pattern shapes that are not solids", () => {
        const starWire = wire.createStarWire({ numRays: 5, innerRadius: 3, outerRadius: 5, center: [0, 0, 0], direction: [0, 1, 0], half: false });
        const starWireExtrusion = operations.extrude({ shape: starWire, direction: [0, 1, 0] });
        expect(() => operations.sliceInStepPattern({ shape: starWireExtrusion, direction: [0, 1, 1], steps: [0.1] })).toThrow("No solids found to slice.");
    });

    it("should not slice in pattern shapes that are not solids", () => {
        const starWire = wire.createStarWire({ numRays: 5, innerRadius: 3, outerRadius: 5, center: [0, 0, 0], direction: [0, 1, 0], half: false });
        expect(() => operations.sliceInStepPattern({ shape: starWire, direction: [0, 1, 1], steps: [0.1] })).toThrow("No solids found to slice.");
    });

    const offsetPoints = (source: TopoDS_Wire, distance: number, direction: Inputs.Base.Vector3, samples: number): Inputs.Base.Point3[] =>
        Array.from({ length: samples + 1 }, (_, index) => {
            const param = index / samples;
            const [x, y, z] = wire.pointOnWireAtParam({ shape: source, param });
            const [tx, ty, tz] = wire.tangentOnWireAtParam({ shape: source, param });
            const side: Inputs.Base.Vector3 = [direction[1] * tz - direction[2] * ty, direction[2] * tx - direction[0] * tz, direction[0] * ty - direction[1] * tx];
            const scale = distance / Math.hypot(side[0], side[1], side[2]);
            return [x + side[0] * scale, y + side[1] * scale, z + side[2] * scale];
        });

    const pointsAtFractions = (shape: TopoDS_Wire, samples: number): Inputs.Base.Point3[] =>
        Array.from({ length: samples + 1 }, (_, index) => wire.pointOnWireAtParam({ shape, param: index / samples }));

    const closeTo9 = (points: Inputs.Base.Point3[]): unknown[] => points.map(point => point.map(value => expect.closeTo(value, 9)));

    it("should move every point of a rounded 3D polyline at right angles to it and to the direction", () => {
        // Arrange
        const polyline = wire.createPolylineWire({ points: [[0, 24, -20], [-10, 20, -10], [0, 15, 0], [0, 12, 10], [20, 7, 16], [40, 25, 40], [-20, 7, 16], [-20, 7, -16]] });
        const rounded = occHelper.filletsService.fillet3DWire({ shape: polyline, radius: 5, direction: [0, 1, 0] });

        // Act
        const outward = operations.offset3DWire({ shape: rounded, direction: [0, 1, 0], offset: 2 }) as TopoDS_Wire;
        const inward = operations.offset3DWire({ shape: rounded, direction: [0, 1, 0], offset: -2 }) as TopoDS_Wire;

        // Assert
        expect(pointsAtFractions(outward, 40)).toEqual(closeTo9(offsetPoints(rounded, 2, [0, 1, 0], 40)));
        expect(pointsAtFractions(inward, 40)).toEqual(closeTo9(offsetPoints(rounded, -2, [0, 1, 0], 40)));
    });

    it("should move every point of a smooth 3D curve at right angles to it and to the direction", () => {
        // Arrange
        const curve = wire.interpolatePoints({ points: [[0, 24, -20], [-10, 20, -10], [0, 15, 0], [0, 12, 10], [20, 7, 16], [40, 25, 40], [-20, 7, 16], [-20, 7, -16]], periodic: false, tolerance: 0.1 });

        // Act
        const offset = operations.offset3DWire({ shape: curve, direction: [0, 3, 0], offset: 2 }) as TopoDS_Wire;

        // Assert
        expect(pointsAtFractions(offset, 40)).toEqual(closeTo9(offsetPoints(curve, 2, [0, 1, 0], 40)));
    });

    it("should hand back the offset edges in order where a sharp corner keeps them apart", () => {
        // Arrange
        const curve = wire.interpolatePoints({ points: [[0, 0, 0], [0, 1, 1], [2, 0.5, 1], [2, 0, 2]], periodic: false, tolerance: 0.1 });
        const joined = wire.combineEdgesAndWiresIntoAWire({ shapes: [curve, wire.createLineWire({ start: [2, 0, 2], end: [5, 0, 0] })] });

        // Act
        const offset = operations.offset3DWire({ shape: joined, direction: [0, 1, 0], offset: 0.1 });

        // Assert
        expect(Array.isArray(offset)).toBe(true);
        const edges = offset as TopoDS_Edge[];
        expect(edges).toHaveLength(2);
        expect(occHelper.edgesService.startPointOnEdge({ shape: edges[1]! }))
            .toEqual(closeTo9([[2 - 0.2 / Math.sqrt(13), 0, 2 - 0.3 / Math.sqrt(13)]])[0]);
    });

    it("should shrink a circle about the direction in its own plane, running the same way", () => {
        // Arrange
        const circle = wire.createCircleWire({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });

        // Act
        const offset = operations.offset3DWire({ shape: circle, direction: [0, 1, 0], offset: 1 }) as TopoDS_Wire;

        // Assert
        expect(wire.getWireLength({ shape: offset })).toBeCloseTo(8 * Math.PI, 12);
        expect(pointsAtFractions(offset, 4)).toEqual(closeTo9(pointsAtFractions(circle, 4).map(([x, y, z]) => [x * 0.8, y, z * 0.8])));
    });

    it("should refuse a direction of length 0", () => {
        // Arrange
        const circle = wire.createCircleWire({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });

        // Act
        const act = (): unknown => operations.offset3DWire({ shape: circle, direction: [0, 0, 0], offset: 1 });

        // Assert
        expect(act).toThrow(expect.objectContaining({ name: "InputError", property: "direction" }));
    });

    it("should fail where the wire runs along the direction, having no side to go to", () => {
        // Arrange
        const rise = wire.createPolylineWire({ points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]] });

        // Act
        const act = (): unknown => operations.offset3DWire({ shape: rise, direction: [0, 1, 0], offset: 1 });

        // Assert
        expect(act).toThrow(expect.objectContaining({ name: "KernelOperationError", code: "occt.offset.failed" }));
    });

    it("should measure distances from points to a shape", () => {
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
        const points = [
            [6, 0, 0],
            [0, 3, 0],
            [0, 7, 3],
            [0, 0, -3],
            [0, -3, 0],
            [0, 0, 5],
        ] as Inputs.Base.Point3[];

        const distances = operations.distancesToShapeFromPoints({ shape: sphere, points });
        expect(distances).toEqual([5, 2, 6.615773105863909, 2, 2, 4]);
    });

    it("should offset a square to negative direction", () => {
        const squareWire = wire.createSquareWire({ center: [0, 0, 0], size: 1, direction: [0, 0, 1] });
        const offsetRes = operations.offset({ shape: squareWire, distance: -0.1, tolerance: 1e-7 });
        const wires = wire.getWires({ shape: offsetRes });
        const wireLength = wire.getWireLength({ shape: offsetRes });
        expect(wireLength).toEqual(3.2);
        squareWire.delete();
        offsetRes.delete();
        wires.forEach(w => w.delete());
    });

    it("should offset a square to positive direction", () => {
        const squareWire = wire.createSquareWire({ center: [0, 0, 0], size: 1, direction: [0, 0, 1] });
        const offsetRes = operations.offset({ shape: squareWire, distance: 0.1, tolerance: 1e-7 });
        const wires = wire.getWires({ shape: offsetRes });
        const wireLength = wire.getWireLength({ shape: offsetRes });
        expect(wireLength).toEqual(4.628318530717959);
        squareWire.delete();
        offsetRes.delete();
        wires.forEach(w => w.delete());
    });

    it("should offset a circle by using a face to negative direction", () => {
        const circleWire = wire.createCircleWire({ center: [0, 0, 0], radius: 1, direction: [0, 0, 1] });
        const f = occHelper.facesService.createSquareFace({ size: 10, direction: [0, 0, 1], center: [0, 0, 0] });
        const fRev = face.reversedFace({ shape: f });
        const offsetRes = operations.offset({ shape: circleWire, distance: -0.1, tolerance: 1e-7, face: fRev });
        const wires = wire.getWires({ shape: offsetRes });
        const wireLengths = wires.map(w => wire.getWireLength({ shape: w }));
        expect(wireLengths).toEqual([39.2, 6.911503837897545]);
        circleWire.delete();
        f.delete();
        fRev.delete();
        offsetRes.delete();
        wires.forEach(w => w.delete());
    });

    it("should offset a circle edge by using a face to negative direction", () => {
        const circleEdge = edge.createCircleEdge({ center: [0, 0, 0], radius: 1, direction: [0, 0, 1] });
        const f = occHelper.facesService.createSquareFace({ size: 10, direction: [0, 0, 1], center: [0, 0, 0] });
        const fRev = face.reversedFace({ shape: f });
        const offsetRes = operations.offset({ shape: circleEdge, distance: -0.1, tolerance: 1e-7, face: fRev });
        const wires = wire.getWires({ shape: offsetRes });
        const wireLengths = wires.map(w => wire.getWireLength({ shape: w }));
        expect(wireLengths).toEqual([39.2, 6.911503837897545]);
        circleEdge.delete();
        f.delete();
        fRev.delete();
        offsetRes.delete();
        wires.forEach(w => w.delete());
    });

    it("should offset a circle by using a face to positive direction", () => {
        const circleWire = wire.createCircleWire({ center: [0, 0, 0], radius: 1, direction: [0, 0, 1] });
        const f = occHelper.facesService.createSquareFace({ size: 10, direction: [0, 0, 1], center: [0, 0, 0] });
        const fRev = face.reversedFace({ shape: f });
        const offsetRes = operations.offset({ shape: circleWire, distance: 0.1, tolerance: 1e-7, face: fRev });
        const wires = wire.getWires({ shape: offsetRes });
        const wireLengths = wires.map(w => wire.getWireLength({ shape: w }));
        expect(wireLengths).toEqual([40.62831853071796, 5.654866776461628]);
        circleWire.delete();
        f.delete();
        fRev.delete();
        offsetRes.delete();
        wires.forEach(w => w.delete());
    });

    it("should offset a sphere to negative direction", () => {
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
        const offsetRes = operations.offset({ shape: sphere, distance: -0.1, tolerance: 1e-7 });
        const faceAreaOriginal = face.getFaceArea({ shape: sphere });
        const faceArea = face.getFaceArea({ shape: offsetRes });
        expect(faceAreaOriginal).toEqual(12.566370614359172);
        expect(faceArea).toEqual(10.17876019763093);
        sphere.delete();
        offsetRes.delete();
    });

    it("should offset a sphere to positive direction", () => {
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
        const offsetRes = operations.offset({ shape: sphere, distance: 0.1, tolerance: 1e-7 });
        const faceAreaOriginal = face.getFaceArea({ shape: sphere });
        const faceArea = face.getFaceArea({ shape: offsetRes });
        expect(faceAreaOriginal).toEqual(12.566370614359172);
        expect(faceArea).toEqual(15.205308443374602);
        sphere.delete();
        offsetRes.delete();
    });

    it("should offset a cube to positive direction", () => {
        const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
        const offsetRes = operations.offset({ shape: sphere, distance: 0.1, tolerance: 1e-7 });
        const faceAreaOriginal = face.getFaceArea({ shape: sphere });
        const faceArea = face.getFaceArea({ shape: offsetRes });
        expect(faceAreaOriginal).toEqual(12.566370614359172);
        expect(faceArea).toEqual(15.205308443374602);
        sphere.delete();
        offsetRes.delete();
    });

    describe("offsetAdv", () => {
        it("should pass a failure of the wire offset on, releasing it, rather than offsetting the wire as a 3D shape", () => {
            // Arrange
            const circle = edge.createCircleEdge({ radius: 2, center: [0, 0, 0], direction: [0, 1, 0] });
            const failure = new Error("the kernel could not offset the wire");
            const makers: { isDeleted(): boolean }[] = [];
            let offsetsAsShape = 0;
            const wireOffset = occt.BRepOffsetAPI_MakeOffset;
            const shapeOffset = occt.BRepOffsetAPI_MakeOffsetShape;
            Reflect.set(occt, "BRepOffsetAPI_MakeOffset", new Proxy(wireOffset, {
                construct(target, args): object {
                    const maker = Reflect.construct(target, args);
                    maker.Perform = (): never => {
                        throw failure;
                    };
                    makers.push(maker);
                    return maker;
                },
            }));
            Reflect.set(occt, "BRepOffsetAPI_MakeOffsetShape", new Proxy(shapeOffset, {
                construct(target, args): object {
                    offsetsAsShape++;
                    return Reflect.construct(target, args);
                },
            }));

            // Act
            let thrown: unknown;
            try {
                operations.offsetAdv({ shape: circle, distance: 0.2, tolerance: 1e-7, joinType: Inputs.OCCT.joinTypeEnum.arc, removeIntEdges: false });
            } catch (caught) {
                thrown = caught;
            } finally {
                Reflect.set(occt, "BRepOffsetAPI_MakeOffset", wireOffset);
                Reflect.set(occt, "BRepOffsetAPI_MakeOffsetShape", shapeOffset);
            }

            // Assert
            expect(thrown).toBe(failure);
            expect(makers.map(maker => maker.isDeleted())).toEqual([true]);
            expect(offsetsAsShape).toBe(0);
        });

        it("should offset a square wire with arc join type", () => {
            const squareWire = wire.createSquareWire({ size: 2, center: [0, 0, 0], direction: [0, 1, 0] });
            const offsetRes = operations.offsetAdv({
                shape: squareWire,
                distance: 0.2,
                tolerance: 1e-7,
                joinType: Inputs.OCCT.joinTypeEnum.arc,
                removeIntEdges: false
            });
            const length = wire.getWireLength({ shape: offsetRes });
            expect(length).toBeGreaterThan(8);
            squareWire.delete();
            offsetRes.delete();
        });

        it("should offset a square wire with intersection join type", () => {
            const squareWire = wire.createSquareWire({ size: 2, center: [0, 0, 0], direction: [0, 1, 0] });
            const offsetRes = operations.offsetAdv({
                shape: squareWire,
                distance: 0.2,
                tolerance: 1e-7,
                joinType: Inputs.OCCT.joinTypeEnum.intersection,
                removeIntEdges: false
            });
            const length = wire.getWireLength({ shape: offsetRes });
            expect(length).toBeCloseTo(9.6, 1);
            squareWire.delete();
            offsetRes.delete();
        });

        it("should offset a square wire to negative direction", () => {
            const squareWire = wire.createSquareWire({ size: 2, center: [0, 0, 0], direction: [0, 1, 0] });
            const offsetRes = operations.offsetAdv({
                shape: squareWire,
                distance: -0.2,
                tolerance: 1e-7,
                joinType: Inputs.OCCT.joinTypeEnum.arc,
                removeIntEdges: false
            });
            const length = wire.getWireLength({ shape: offsetRes });
            expect(length).toBeLessThan(8);
            squareWire.delete();
            offsetRes.delete();
        });

        it("should offset a sphere with arc join type", () => {
            const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
            const offsetRes = operations.offsetAdv({
                shape: sphere,
                distance: 0.1,
                tolerance: 1e-7,
                joinType: Inputs.OCCT.joinTypeEnum.arc,
                removeIntEdges: false
            });
            const faceAreaOriginal = face.getFaceArea({ shape: sphere });
            const faceArea = face.getFaceArea({ shape: offsetRes });
            expect(faceArea).toBeGreaterThan(faceAreaOriginal);
            sphere.delete();
            offsetRes.delete();
        });

        it("should offset a circle wire using a face reference", () => {
            const circleWire = wire.createCircleWire({ center: [0, 0, 0], radius: 1, direction: [0, 1, 0] });
            const f = face.createFaceFromWire({ shape: circleWire, planar: true });
            const fRev = transforms.mirrorAlongNormal({ shape: f, origin: [0, 0, 0], normal: [1, 0, 0] });
            const offsetRes = operations.offsetAdv({
                shape: circleWire,
                face: fRev,
                distance: 0.2,
                tolerance: 1e-7,
                joinType: Inputs.OCCT.joinTypeEnum.arc,
                removeIntEdges: false
            });
            const wires = wire.getWires({ shape: offsetRes });
            const length = wire.getWireLength({ shape: wires[0]! });
            expect(length).toBeCloseTo(2 * Math.PI * 1.2, 1);
            circleWire.delete();
            f.delete();
            fRev.delete();
            offsetRes.delete();
            wires.forEach(w => w.delete());
        });

        const byZero = {
            offset: (shape: TopoDS_Shape): TopoDS_Shape => operations.offset({ shape, distance: 0, tolerance: 1e-7 }),
            offsetAdv: (shape: TopoDS_Shape): TopoDS_Shape => operations.offsetAdv({ shape, distance: 0, tolerance: 1e-7, joinType: Inputs.OCCT.joinTypeEnum.arc, removeIntEdges: false }),
        };
        const toOffset = {
            "a square wire": (): TopoDS_Shape => wire.createSquareWire({ size: 2, center: [0, 0, 0], direction: [0, 1, 0] }),
            "a box": (): TopoDS_Shape => solid.createBox({ width: 2, length: 2, height: 2, center: [0, 0, 0] }),
        };

        it.each([
            ["offset", "a square wire"],
            ["offset", "a box"],
            ["offsetAdv", "a square wire"],
            ["offsetAdv", "a box"],
        ] as const)("should answer %s by 0 of %s with the same shape in a handle of its own, so deleting the answer leaves the shape it was given alive", (method, kind) => {
            // Arrange
            const given = toOffset[kind]();

            // Act
            const answer = byZero[method](given);
            const sameShape = answer.IsSame(given);
            const sameHandle = answer.isAliasOf(given);
            answer.delete();

            // Assert
            expect([sameShape, sameHandle, given.isDeleted()]).toEqual([true, false, false]);
            given.delete();
        });

        it.each([0, 1])("should refuse an empty shape to offset by %s as an input error on the shape", distance => {
            // Arrange
            const empty = new occt.TopoDS_Shape();

            // Act
            const act = (): TopoDS_Shape => operations.offset({ shape: empty, distance, tolerance: 1e-7 });

            // Assert
            expect(act).toThrow(expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` is missing or empty, as an operation that failed can leave it." }));
        });

        it("should offset a box solid", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(2, 2, 2, [0, 0, 0]);
            const offsetRes = operations.offsetAdv({
                shape: box,
                distance: 0.1,
                tolerance: 1e-7,
                joinType: Inputs.OCCT.joinTypeEnum.arc,
                removeIntEdges: false
            });
            const volumeOriginal = solid.getSolidVolume({ shape: box });
            const volumeOffset = solid.getSolidVolume({ shape: offsetRes });
            expect(volumeOffset).toBeGreaterThan(volumeOriginal);
            box.delete();
            offsetRes.delete();
        });
    });

    describe("extrusions the kernel cannot build", () => {
        const refusalOf = (act: () => unknown): unknown => {
            try {
                act();
            } catch (failure) {
                return failure;
            }
            return undefined;
        };

        it.each([
            [[0, 0, 0], "`direction` is [0, 0, 0], and an extrusion needs a direction with some length: the shape travels along it for that length."],
            [[0, Number.NaN, 0], "`direction` is [0, NaN, 0], and the direction of an extrusion has to be finite numbers."],
            [[Number.POSITIVE_INFINITY, 0, 0], "`direction` is [Infinity, 0, 0], and the direction of an extrusion has to be finite numbers."],
        ] as [Inputs.Base.Vector3, string][])("should refuse the direction %j, naming it", (direction, message) => {
            // Arrange
            const circle = wire.createCircleWire({ radius: 1, center: [0, 0, 0], direction: [0, 1, 0] });

            // Act
            const refusals = [
                refusalOf(() => operations.extrude({ shape: circle, direction })),
                refusalOf(() => operations.extrudeShapes({ shapes: [circle], direction })),
            ];

            // Assert
            expect(refusals).toEqual([
                expect.objectContaining({ name: "InputError", property: "direction", message }),
                expect.objectContaining({ name: "InputError", property: "direction", message }),
            ]);
        });

        it("should refuse a shape that holds a solid, alone or in a compound", () => {
            // Arrange
            const box = solid.createBox({ width: 1, length: 1, height: 1, center: [0, 0, 0] });
            const square = face.createSquareFace({ size: 2, center: [5, 0, 0], direction: [0, 1, 0] });
            const mixed = occHelper.converterService.makeCompound({ shapes: [square, box] });

            // Act
            const refusals = [box, mixed].map(shape => refusalOf(() => operations.extrude({ shape, direction: [0, 1, 0] })));

            // Assert
            const refusal = expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` holds a solid, which cannot be extruded; extrude its faces, a shell or a wire instead." });
            expect(refusals).toEqual([refusal, refusal]);
        });

        it("should extrude a shell and a direction far shorter than the shape", () => {
            // Arrange
            const box = solid.createBox({ width: 2, length: 2, height: 2, center: [0, 0, 0] });
            const cup = shell.sewFaces({ shapes: face.getFaces({ shape: box }).slice(0, 5), tolerance: 1e-7 });

            // Act
            const walls = operations.extrude({ shape: cup, direction: [0, 1e-3, 0] });

            // Assert
            expect(walls.IsNull()).toBe(false);
            expect(face.getFaces({ shape: walls }).length).toBeGreaterThan(5);
        });
    });

    it("should extrude multiple shapes", () => {
        const squareFace = face.createSquareFace({ center: [0, 0, 3], size: 1, direction: [0, 0, 1] });
        const circleFace = face.createCircleFace({ center: [0, 0, 0], radius: 1, direction: [0, 0, 1] });
        const res = operations.extrudeShapes({ shapes: [squareFace, circleFace], direction: [0, 0, 1] });
        const volumes = res.map(s => {
            return solid.getSolidVolume({ shape: s });
        });
        expect(volumes).toHaveLength(2);
        expect(volumes[0]).toBeCloseTo(1, 12);
        expect(volumes[1]).toBeCloseTo(Math.PI, 12);
        squareFace.delete();
        circleFace.delete();
        res.forEach(s => s.delete());
    });

    it("should revolve the contour 90 degrees", () => {
        const circleFace = face.createCircleFace({ center: [5, 0, 0], radius: 1, direction: [0, 1, 0] });
        const res = operations.revolve({ shape: circleFace, direction: [0, 0, 1], angle: 90, copy: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(2.5 * Math.PI * Math.PI, 10);
        circleFace.delete();
        res.delete();
    });

    it("should revolve the contour 360 degress", () => {
        const circleFace = face.createCircleFace({ center: [5, 0, 0], radius: 1, direction: [0, 1, 0] });
        const res = operations.revolve({ shape: circleFace, direction: [0, 0, 1], angle: 360, copy: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(10 * Math.PI * Math.PI, 10);
        circleFace.delete();
        res.delete();
    });

    it("should revolve by a negative angle the other way round", () => {
        // Arrange
        const circleFace = face.createCircleFace({ center: [5, 0, 0], radius: 1, direction: [0, 1, 0] });

        // Act
        const res = operations.revolve({ shape: circleFace, direction: [0, 0, 1], angle: -90, copy: true });

        // Assert
        expect(solid.getSolidVolume({ shape: res })).toBeCloseTo(2.5 * Math.PI * Math.PI, 10);
        expect(operations.boundingBoxCenterOfShape({ shape: res })[1]).toBeLessThan(0);
        circleFace.delete();
        res.delete();
    });

    it("should refuse an angle of 0 rather than make a full turn", () => {
        // Arrange
        const circleFace = face.createCircleFace({ center: [5, 0, 0], radius: 1, direction: [0, 1, 0] });

        // Act
        const spin = (): unknown => operations.revolve({ shape: circleFace, direction: [0, 0, 1], angle: 0, copy: true });

        // Assert
        expect(spin).toThrow("The revolve angle must not be 0, or nothing is swept.");
        circleFace.delete();
    });

    it.each([-360, -400])("should make a full turn for an angle of %s", (angle) => {
        // Arrange
        const circleFace = face.createCircleFace({ center: [5, 0, 0], radius: 1, direction: [0, 1, 0] });

        // Act
        const res = operations.revolve({ shape: circleFace, direction: [0, 0, 1], angle, copy: true });

        // Assert
        expect(solid.getSolidVolume({ shape: res })).toBeCloseTo(10 * Math.PI * Math.PI, 8);
        circleFace.delete();
        res.delete();
    });

    it("should revolve about the Y axis when the direction is left out", () => {
        // Arrange
        const circleFace = face.createCircleFace({ center: [5, 0, 0], radius: 1, direction: [0, 0, 1] });

        // Act
        const res = operations.revolve({ shape: circleFace, angle: 90 });

        // Assert
        expect(solid.getSolidVolume({ shape: res })).toBeCloseTo(2.5 * Math.PI * Math.PI, 10);
        expect(operations.boundingBoxSizeOfShape({ shape: res })[1]).toBeCloseTo(2, 6);
        circleFace.delete();
        res.delete();
    });

    describe("an axis a hair off the profile's plane", () => {
        const profileAt = (y: number): TopoDS_Face => {
            const outline = wire.createPolygonWire({ points: [[0, y, 0], [2, y, 0], [2, y, 3], [0, y, 3]] });
            try {
                return face.createFaceFromWire({ shape: outline, planar: true });
            } finally {
                outline.delete();
            }
        };
        const facesOf = (shape: TopoDS_Shape): number => {
            const faces = face.getFaces({ shape });
            faces.forEach(item => item.delete());
            return faces.length;
        };

        it.each([1e-7, 1e-5])("should revolve an edge on an axis leaning %s out of the profile's plane as an edge on the axis", (lean) => {
            // Arrange
            const profile = profileAt(0);

            // Act
            const res = operations.revolve({ shape: profile, direction: [0, lean, 1], angle: 360, copy: true });

            // Assert
            expect(facesOf(res)).toBe(3);
            expect(solid.getSolidVolume({ shape: res })).toBeCloseTo(12 * Math.PI, 10);
            profile.delete();
            res.delete();
        });

        it("should move the axis onto the profile's plane when it misses it by a hair, and leave the profile where it was drawn", () => {
            // Arrange
            const offset = 1e-5;
            const profile = profileAt(offset);
            const vertex = new OCCTVertex(occt, occHelper);

            // Act
            const whole = operations.revolve({ shape: profile, direction: [0, 0, 1], angle: 360, copy: true });
            const quarter = operations.revolve({ shape: profile, direction: [0, 0, 1], angle: 90, copy: true });

            // Assert
            expect(facesOf(whole)).toBe(3);
            const corners = vertex.getVerticesAsPoints({ shape: quarter }).filter(point => Math.abs(point[1]) < 1);
            expect(corners.length).toBeGreaterThan(0);
            corners.forEach(point => expect(point[1]).toBe(offset));
            [profile, whole, quarter].forEach(item => item.delete());
        });

        it("should give a history on the revolved shape whose edge on the axis makes no face", () => {
            // Arrange
            const profile = profileAt(1e-5);

            // Act
            const { shape, history } = operations.revolveWithHistory({ shape: profile, direction: [0, 1e-7, 1], angle: 90, copy: false });

            // Assert
            expect(facesOf(shape)).toBe(5);
            expect(history.facesFromEdges.filter(images => images.length === 0)).toHaveLength(1);
            profile.delete();
            shape.delete();
        });

        it("should revolve about the axis as given when it leans out of the profile's plane by more than a hair", () => {
            // Arrange
            const profile = profileAt(0);

            // Act
            const res = operations.revolve({ shape: profile, direction: [0, 0.01, 1], angle: 360, copy: true });

            // Assert
            expect(facesOf(res)).toBe(4);
            profile.delete();
            res.delete();
        });

        it("should leave an axis that leans a hair but passes far from the profile's plane where it was given", () => {
            // Arrange
            const profile = profileAt(5);

            // Act
            const res = operations.revolve({ shape: profile, direction: [0, 1e-5, 1], angle: 360, copy: true });

            // Assert
            expect(Math.abs(solid.getSolidCenterOfMass({ shape: res })[1])).toBeLessThan(1e-3);
            profile.delete();
            res.delete();
        });
    });

    it("should create rotated extrusion", () => {
        const squareWire = wire.createSquareWire({ center: [0.5, 0, 0], size: 1, direction: [0, 1, 0] });
        const res = operations.rotatedExtrude({ shape: squareWire, angle: 360, height: 10, makeSolid: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(10, 3);
        squareWire.delete();
        res.delete();
    });

    it("should create rotated extrusion with shape positioned above Y=0", () => {
        const squareWire = wire.createSquareWire({ center: [0.5, 5, 0], size: 1, direction: [0, 1, 0] });
        const res = operations.rotatedExtrude({ shape: squareWire, angle: 360, height: 10, makeSolid: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(10, 3);
        
        const bbox = operations.boundingBoxOfShape({ shape: res });
        expect(bbox.min[1]).toBeCloseTo(5, 1);
        expect(bbox.max[1]).toBeCloseTo(15, 1);
        
        squareWire.delete();
        res.delete();
    });

    it("should create rotated extrusion with shape positioned below Y=0", () => {
        const squareWire = wire.createSquareWire({ center: [0.5, -3, 0], size: 1, direction: [0, 1, 0] });
        const res = operations.rotatedExtrude({ shape: squareWire, angle: 360, height: 10, makeSolid: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(10, 3);
        
        const bbox = operations.boundingBoxOfShape({ shape: res });
        expect(bbox.min[1]).toBeCloseTo(-3, 1);
        expect(bbox.max[1]).toBeCloseTo(7, 1);
        
        squareWire.delete();
        res.delete();
    });

    it("should create rotated extrusion with shape at arbitrary Y position", () => {
        const squareWire = wire.createSquareWire({ center: [0.5, 25.7, 0], size: 1, direction: [0, 1, 0] });
        const res = operations.rotatedExtrude({ shape: squareWire, angle: 360, height: 5, makeSolid: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(5.0, 1);
        
        const bbox = operations.boundingBoxOfShape({ shape: res });
        expect(bbox.min[1]).toBeCloseTo(25.7, 1);
        expect(bbox.max[1]).toBeCloseTo(30.7, 1);
        
        squareWire.delete();
        res.delete();
    });

    it("should create rotated extrusion with partial rotation at elevated position", () => {
        const squareWire = wire.createSquareWire({ center: [0.5, 10, 0], size: 1, direction: [0, 1, 0] });
        const res = operations.rotatedExtrude({ shape: squareWire, angle: 180, height: 8, makeSolid: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(7.999990663583383, 1);
        
        const bbox = operations.boundingBoxOfShape({ shape: res });
        expect(bbox.min[1]).toBeCloseTo(10, 1);
        expect(bbox.max[1]).toBeCloseTo(18, 1);
        
        squareWire.delete();
        res.delete();
    });

    it("should create rotated extrusion as surface (not solid) at elevated position", () => {
        const squareWire = wire.createSquareWire({ center: [0.5, 7, 0], size: 1, direction: [0, 1, 0] });
        const res = operations.rotatedExtrude({ shape: squareWire, angle: 360, height: 6, makeSolid: false });
        
        const faces = face.getFaces({ shape: res });
        expect(faces.length).toBeGreaterThan(0);
        
        const bbox = operations.boundingBoxOfShape({ shape: res });
        expect(bbox.min[1]).toBeCloseTo(7, 1);
        expect(bbox.max[1]).toBeCloseTo(13, 1);
        
        squareWire.delete();
        res.delete();
        faces.forEach(f => f.delete());
    });

    it("should create rotated extrusion with circle wire at negative Y position", () => {
        const circleWire = wire.createCircleWire({ center: [2, -8, 0], radius: 0.5, direction: [0, 1, 0] });
        const res = operations.rotatedExtrude({ shape: circleWire, angle: 270, height: 12, makeSolid: true });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(9.424769481063818, 1);
        
        const bbox = operations.boundingBoxOfShape({ shape: res });
        expect(bbox.min[1]).toBeCloseTo(-8, 1);
        expect(bbox.max[1]).toBeCloseTo(4, 1);
        
        circleWire.delete();
        res.delete();
    });

    it("should pipe a single profile along the backbone wire", () => {
        const interpolatedWire = wire.interpolatePoints({
            points: [
                [0, 0, 0],
                [0, 1, 0],
                [1, 2, 0],
                [1, 3, 0],
                [0, 4, 0],
            ],
            tolerance: 1e-7,
            periodic: false
        });

        const circleWire = wire.createCircleWire({ center: [0, 0, 0], radius: 0.2, direction: [0, 1, 0] });
        const res = operations.pipe({ shape: interpolatedWire, shapes: [circleWire] });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(0.5499178295992303, 10);
        interpolatedWire.delete();
        circleWire.delete();
        res.delete();
    });

    it("should pipe two profile wires along the backbone wire", () => {
        const interpolatedWire = wire.interpolatePoints({
            points: [
                [0, 0, 0],
                [0, 1, 0],
                [1, 2, 0],
                [1, 3, 0],
                [0, 4, 0],
            ],
            tolerance: 1e-7,
            periodic: false
        });

        const circleWire1 = wire.createCircleWire({ center: [0, 0, 0], radius: 0.2, direction: [0, 1, 0] });
        const circleWire2 = wire.createCircleWire({ center: [0, 4, 0], radius: 1, direction: [0, 1, 0] });

        const res = operations.pipe({ shape: interpolatedWire, shapes: [circleWire1, circleWire2] });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(2.213470624416594, 10);
        interpolatedWire.delete();
        circleWire1.delete();
        circleWire2.delete();
        res.delete();
    });

    it("should pipe interpolated wire with ngon", () => {
        const interpolatedWire = wire.interpolatePoints({
            points: [
                [0, 0, 0],
                [0, 1, 0],
                [1, 2, 0],
                [1, 3, 0],
                [0, 4, 0],
            ],
            tolerance: 1e-7,
            periodic: false
        });
        const res = operations.pipePolylineWireNGon({ shape: interpolatedWire, nrCorners: 6, radius: 0.2, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal });
        const vol = solid.getSolidVolume({ shape: res });
        const hexagonArea = 1.5 * Math.sqrt(3) * 0.2 * 0.2;
        expect(vol).toBeCloseTo(hexagonArea * wire.getWireLength({ shape: interpolatedWire }), 4);
        interpolatedWire.delete();
        res.delete();
    });

    it("should pipe interpolated wire with circular profile", () => {
        const interpolatedWire = wire.interpolatePoints({
            points: [
                [0, 0, 0],
                [0, 1, 0],
                [1, 2, 0],
                [1, 3, 0],
                [0, 4, 0],
            ],
            tolerance: 1e-7,
            periodic: false
        });
        const res = operations.pipeWireCylindrical({ shape: interpolatedWire, radius: 0.2, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal });
        const vol = solid.getSolidVolume({ shape: res });
        expect(vol).toBeCloseTo(Math.PI * 0.2 * 0.2 * wire.getWireLength({ shape: interpolatedWire }), 5);
        interpolatedWire.delete();
        res.delete();
    });

    it("should pipe interpolated profile", () => {
        const interpolatedWire = wire.interpolatePoints({
            points: [
                [0, 0, 4],
                [0, 1, 4],
                [1, 2, 4],
                [1, 3, 4],
                [0, 4, 4],
            ],
            tolerance: 1e-7,
            periodic: false
        });
        const res = operations.pipeWiresCylindrical({ shapes: [interpolatedWire], radius: 0.2, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal });
        const vols = res.map(s => solid.getSolidVolume({ shape: s }));
        expect(vols).toHaveLength(1);
        expect(vols[0]).toBeCloseTo(Math.PI * 0.2 * 0.2 * wire.getWireLength({ shape: interpolatedWire }), 5);
        res.forEach(s => s.delete());
    });

    it("should sweep a tube along lines and an arc exactly, as cylinders and a torus with flat caps", () => {
        // Arrange
        const corner = Math.sin(Math.PI / 4) * 3;
        const path = wire.combineEdgesAndWiresIntoAWire({ shapes: [
            edge.line({ start: [0, 0, 0], end: [7, 0, 0] }),
            edge.arcThroughThreePoints({ start: [7, 0, 0], middle: [7 + corner, 3 - corner, 0], end: [10, 3, 0] }),
            edge.line({ start: [10, 3, 0], end: [10, 10, 0] }),
        ] });

        // Act
        const tube = operations.pipeWireCylindrical({ shape: path, radius: 1, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isFrenet });

        // Assert
        expect(face.getFaces({ shape: tube })).toHaveLength(5);
        expect(solid.getSolidVolume({ shape: tube })).toBeCloseTo(Math.PI * (14 + 3 * Math.PI / 2), 9);
        path.delete();
        tube.delete();
    });

    it("should refuse a tube whose path bends more tightly than its radius", () => {
        // Arrange
        const path = wire.interpolatePoints({ points: [[0, 0, 0], [10, 0, 0], [10.2, 0.2, 0], [10, 0.4, 0], [0, 0.4, 0]], tolerance: 1e-7, periodic: false });

        // Act
        const act = (): TopoDS_Shape => operations.pipeWireCylindrical({ shape: path, radius: 1, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal });

        // Assert
        expect(act).toThrow(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.tooTight" }));
        path.delete();
    });

    it("should bend every corner of a polyline round the bend radius and sweep it as cylinders and a torus", () => {
        // Arrange
        const path = wire.createPolylineWire({ points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]] });

        // Act
        const tube = operations.pipeWireCylindrical({ shape: path, radius: 1, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal, bendRadius: 3 });

        // Assert
        expect(face.getFaces({ shape: tube })).toHaveLength(5);
        expect(solid.getSolidVolume({ shape: tube })).toBeCloseTo(Math.PI * (14 + 3 * Math.PI / 2), 9);
        path.delete();
        tube.delete();
    });

    it("should give a bend's wall to the corner it bends in the path's history", () => {
        // Arrange
        const path = wire.createPolylineWire({ points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]] });

        // Act
        const { shape, history } = operations.pipeWireCylindricalWithHistory({ shape: path, radius: 1, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal, bendRadius: 3 });

        // Assert
        const walls = history.facesFromEdges.flat();
        const bends = [...new Set(history.facesFromVertices.flat())];
        expect(history.facesFromEdges.map(faces => faces.length)).toEqual([1, 1]);
        expect(bends).toHaveLength(1);
        expect(walls).not.toContain(bends[0]);
        expect([...walls, ...bends, ...history.firstFaces, ...history.lastFaces].sort()).toEqual([0, 1, 2, 3, 4]);
        path.delete();
        shape.delete();
    });

    it("should refuse a bend radius the edges at a corner are too short for, naming the corners", () => {
        // Arrange
        const path = wire.createPolylineWire({ points: [[0, 0, 0], [10, 0, 0], [10, 1, 0], [0, 1, 0]] });

        // Act
        const act = (): TopoDS_Shape => operations.pipeWireCylindrical({ shape: path, radius: 0.2, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal, bendRadius: 3 });

        // Assert
        expect(act).toThrow(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.bendDoesNotFit", details: { corners: [1, 2] } }));
        path.delete();
    });

    it("should build a round tube along a straight path even with the Frenet trihedron, which OCCT sweeps without its side", () => {
        // Arrange
        const straight = wire.interpolatePoints({ points: [[0, 0, 0], [30, 40, 0], [60, 80, 0]], tolerance: 1e-7, periodic: false, startTangent: [0.6, 0.8, 0], endTangent: [0.6, 0.8, 0] });

        // Act
        const tube = operations.pipeWireCylindrical({ shape: straight, radius: 3, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isFrenet });

        // Assert
        expect(face.getFaces({ shape: tube })).toHaveLength(3);
        expect(solid.getSolidVolume({ shape: tube })).toBeCloseTo(Math.PI * 9 * 100, 3);
        straight.delete();
        tube.delete();
    });

    it("should build the same straight path as a valid tube with the discrete trihedron", () => {
        // Arrange
        const straight = wire.interpolatePoints({ points: [[0, 0, 0], [30, 40, 0], [60, 80, 0]], tolerance: 1e-7, periodic: false, startTangent: [0.6, 0.8, 0], endTangent: [0.6, 0.8, 0] });

        // Act
        const tube = operations.pipeWireCylindrical({ shape: straight, radius: 3, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isDiscreteTrihedron });

        // Assert
        expect(face.getFaces({ shape: tube })).toHaveLength(3);
        expect(solid.getSolidVolume({ shape: tube })).toBeCloseTo(Math.PI * 9 * 100, 3);
        straight.delete();
        tube.delete();
    });

    it("should refuse a polygon bar OCCT builds without its sides along a straight path", () => {
        // Arrange
        const straight = wire.interpolatePoints({ points: [[0, 0, 0], [30, 40, 0], [60, 80, 0]], tolerance: 1e-7, periodic: false, startTangent: [0.6, 0.8, 0], endTangent: [0.6, 0.8, 0] });

        // Act
        const act = (): TopoDS_Shape => operations.pipePolylineWireNGon({ shape: straight, radius: 3, nrCorners: 6, makeSolid: true, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isFrenet });

        // Assert
        expect(act).toThrow(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.notValid", details: { trihedron: "isFrenet" } }));
        straight.delete();
    });

    it("should make thick solid simple", () => {
        const box = occHelper.entitiesService.bRepPrimAPIMakeBox(1, 2, 3, [0, 0, 0]);
        const boxFaces = face.getFaces({ shape: box });
        const fRem = boxFaces.pop()!;
        fRem.delete();
        const sew = shell.sewFaces({ shapes: boxFaces, tolerance: 1e-7 });
        const res = operations.makeThickSolidSimple({ shape: sew, offset: 0.3 });
        expect(res.ShapeType()).toBe(occt.TopAbs_ShapeEnum.SOLID);
        expect(face.getFaces({ shape: res })).toHaveLength(14);
        expect(occt.ShapeIsValid(res)).toBe(true);
        expect(solid.getSolidVolume({ shape: res })).toBeCloseTo(2.593333, 6);
        box.delete();
        sew.delete();
        boxFaces.forEach(f => f.delete());
        res.delete();
    });

    it.each([0.3, -0.3])("should thicken a face by %s into a solid with its matter inside", (offset) => {
        // Arrange
        const square = face.createSquareFace({ size: 2, center: [0, 0, 0], direction: [0, 1, 0] });

        // Act
        const slab = operations.makeThickSolidSimple({ shape: square, offset });

        // Assert
        const box = operations.boundingBoxOfShape({ shape: slab });
        expect(slab.ShapeType()).toBe(occt.TopAbs_ShapeEnum.SOLID);
        expect(solid.getSolidVolume({ shape: slab })).toBeCloseTo(1.2, 9);
        expect([box.min[1], box.max[1]]).toEqual((offset > 0 ? [0, 0.3] : [-0.3, 0]).map(v => expect.closeTo(v, 6)));
    });

    describe("splitShapeWithShapes", () => {
        it("should split a face with a wire", () => {
            const squareFace = face.createSquareFace({ size: 4, center: [0, 0, 0], direction: [0, 1, 0] });
            const circleWire = wire.createCircleWire({ center: [0, 0, 0], radius: 1, direction: [0, 1, 0] });
            const splitDto = new Inputs.OCCT.SplitDto(squareFace, [circleWire]);
            const results = operations.splitShapeWithShapes(splitDto);
            expect(results.length).toBe(3);
            squareFace.delete();
            circleWire.delete();
            results.forEach(s => s.delete());
        });

        it("should split a face with multiple wires", () => {
            const squareFace = face.createSquareFace({ size: 6, center: [0, 0, 0], direction: [0, 1, 0] });
            const circleWire1 = wire.createCircleWire({ center: [-1, 0, 0], radius: 0.5, direction: [0, 1, 0] });
            const circleWire2 = wire.createCircleWire({ center: [1, 0, 0], radius: 0.5, direction: [0, 1, 0] });
            const splitDto = new Inputs.OCCT.SplitDto(squareFace, [circleWire1, circleWire2]);
            const results = operations.splitShapeWithShapes(splitDto);
            expect(results.length).toBe(5);
            squareFace.delete();
            circleWire1.delete();
            circleWire2.delete();
            results.forEach(s => s.delete());
        });

        it("should return results when splitting shapes", () => {
            const squareFace = face.createSquareFace({ size: 4, center: [0, 0, 0], direction: [0, 1, 0] });
            const lineWire = wire.createLineWire({ start: [-3, 0, 0], end: [3, 0, 0] });
            const splitDto = new Inputs.OCCT.SplitDto(squareFace, [lineWire]);
            const results = operations.splitShapeWithShapes(splitDto);
            expect(results.length).toBe(3);
            squareFace.delete();
            lineWire.delete();
            results.forEach(s => s.delete());
        });
    });

    describe("makeThickSolidByJoin", () => {
        it("should make thick solid from a solid by removing a face", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(2, 2, 2, [0, 0, 0]);
            const boxFaces = face.getFaces({ shape: box });
            const topFace = boxFaces[boxFaces.length - 1];
            const thickDto = new Inputs.OCCT.ThickSolidByJoinDto(box, [topFace as TopoDS_Shape], 0.2, 1e-3);
            const result = operations.makeThickSolidByJoin(thickDto);
            const vol = solid.getSolidVolume({ shape: result });
            expect(vol).toBeCloseTo(4.519409997776157);
            box.delete();
            boxFaces.forEach(f => f.delete());
            result.delete();
        });

        it("should make thick solid with arc join type", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(2, 2, 2, [0, 0, 0]);
            const boxFaces = face.getFaces({ shape: box });
            const topFace = boxFaces[boxFaces.length - 1];
            const thickDto = new Inputs.OCCT.ThickSolidByJoinDto(
                box, [topFace as TopoDS_Shape], 0.3, 1e-3, false, false, Inputs.OCCT.joinTypeEnum.arc, false
            );
            const resultArc = operations.makeThickSolidByJoin(thickDto);
            const volArc = solid.getSolidVolume({ shape: resultArc });
            expect(volArc).toBeCloseTo(7.187522023473766);

            box.delete();
            boxFaces.forEach(f => f.delete());
            resultArc.delete();
        });

        it("should make thick solid with intersection join type", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(2, 2, 2, [0, 0, 0]);
            const boxFaces = face.getFaces({ shape: box });
            const topFace = boxFaces[boxFaces.length - 1];
            const thickDto = new Inputs.OCCT.ThickSolidByJoinDto(
                box, [topFace as TopoDS_Shape], 0.3, 1e-3, false, false, Inputs.OCCT.joinTypeEnum.intersection, false
            );
            const resultIntersection = operations.makeThickSolidByJoin(thickDto);
            const volIntersection = solid.getSolidVolume({ shape: resultIntersection });
            expect(volIntersection).toBeCloseTo(7.547999999999998);

            box.delete();
            boxFaces.forEach(f => f.delete());
            resultIntersection.delete();
        });
    });

    describe("Bounding box operations", () => {
        it("should get bounding box properties of a box shape", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(2, 3, 4, [0, 0, 0]);
            const bbox = operations.boundingBoxOfShape({ shape: box });
            
            expect(bbox.min[0]).toBeCloseTo(-1, 5);
            expect(bbox.min[1]).toBeCloseTo(-2, 5);
            expect(bbox.min[2]).toBeCloseTo(-1.5, 5);
            expect(bbox.max[0]).toBeCloseTo(1, 5);
            expect(bbox.max[1]).toBeCloseTo(2, 5);
            expect(bbox.max[2]).toBeCloseTo(1.5, 5);
            expect(bbox.center[0]).toBeCloseTo(0, 5);
            expect(bbox.center[1]).toBeCloseTo(0, 5);
            expect(bbox.center[2]).toBeCloseTo(0, 5);
            expect(bbox.size[0]).toBeCloseTo(2, 5);
            expect(bbox.size[1]).toBeCloseTo(4, 5);
            expect(bbox.size[2]).toBeCloseTo(3, 5);
            
            box.delete();
        });

        it("should get bounding box min point of a sphere", () => {
            const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 2);
            const min = operations.boundingBoxMinOfShape({ shape: sphere });
            
            expect(min[0]).toBeCloseTo(-2, 5);
            expect(min[1]).toBeCloseTo(-2, 5);
            expect(min[2]).toBeCloseTo(-2, 5);
            
            sphere.delete();
        });

        it("should get bounding box max point of a sphere", () => {
            const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([5, 10, -3], [0, 1, 0], 1.5);
            const max = operations.boundingBoxMaxOfShape({ shape: sphere });
            
            expect(max[0]).toBeCloseTo(6.5, 5);
            expect(max[1]).toBeCloseTo(11.5, 5);
            expect(max[2]).toBeCloseTo(-1.5, 5);
            
            sphere.delete();
        });

        it("should get bounding box center of a cylinder", () => {
            const cyl = occHelper.entitiesService.bRepPrimAPIMakeCylinder([0, 0, 0], [0, 1, 0], 2, 10, 2 * Math.PI);
            const center = operations.boundingBoxCenterOfShape({ shape: cyl });
            
            expect(center[0]).toBeCloseTo(0, 5);
            expect(center[1]).toBeCloseTo(5, 5);
            expect(center[2]).toBeCloseTo(0, 5);
            
            cyl.delete();
        });

        it("should get bounding box size of a cube", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(5, 5, 5, [0, 0, 0]);
            const size = operations.boundingBoxSizeOfShape({ shape: box });
            
            expect(size[0]).toBeCloseTo(5, 5);
            expect(size[1]).toBeCloseTo(5, 5);
            expect(size[2]).toBeCloseTo(5, 5);
            
            box.delete();
        });

        it("should create a bounding box shape from a complex wire", () => {
            const points = [
                [0, 0, 0],
                [5, 10, 3],
                [-2, 5, 8],
                [3, -1, 2]
            ] as Inputs.Base.Point3[];
            const polyWire = wire.createPolylineWire({ points });
            
            const bboxShape = operations.boundingBoxShapeOfShape({ shape: polyWire });
            const volume = solid.getSolidVolume({ shape: bboxShape });
            const bbox = operations.boundingBoxOfShape({ shape: polyWire });
            
            const expectedVolume = bbox.size[0] * bbox.size[1] * bbox.size[2];
            expect(volume).toBeCloseTo(expectedVolume, 5);
            
            polyWire.delete();
            bboxShape.delete();
        });

        it("should get bounding box of compound shape with multiple solids", () => {
            const box1 = occHelper.entitiesService.bRepPrimAPIMakeBox(1, 1, 1, [0, 0, 0]);
            const box2 = occHelper.entitiesService.bRepPrimAPIMakeBox(1, 1, 1, [5, 5, 5]);
            const compound = occHelper.converterService.makeCompound({ shapes: [box1, box2] });
            
            const bbox = operations.boundingBoxOfShape({ shape: compound });

            expect(bbox.min[0]).toBeCloseTo(-0.5, 4);
            expect(bbox.min[1]).toBeCloseTo(-0.5, 4);
            expect(bbox.min[2]).toBeCloseTo(-0.5, 4);
            expect(bbox.max[0]).toBeCloseTo(5.5, 4);
            expect(bbox.max[1]).toBeCloseTo(5.5, 4);
            expect(bbox.max[2]).toBeCloseTo(5.5, 4);
            expect(bbox.size[0]).toBeCloseTo(6, 4);
            expect(bbox.size[1]).toBeCloseTo(6, 4);
            expect(bbox.size[2]).toBeCloseTo(6, 4);
            
            box1.delete();
            box2.delete();
            compound.delete();
        });

        it("should get bounding box of extruded wire", () => {
            const circleWire = wire.createCircleWire({ center: [3, 0, 0], radius: 1, direction: [0, 1, 0] });
            const extruded = operations.extrude({ shape: circleWire, direction: [0, 5, 0] });
            
            const bbox = operations.boundingBoxOfShape({ shape: extruded });
            
            expect(bbox.min[0]).toBeCloseTo(2, 5);
            expect(bbox.min[1]).toBeCloseTo(0, 5);
            expect(bbox.min[2]).toBeCloseTo(-1, 5);
            expect(bbox.max[0]).toBeCloseTo(4, 5);
            expect(bbox.max[1]).toBeCloseTo(5, 5);
            expect(bbox.max[2]).toBeCloseTo(1, 5);
            
            circleWire.delete();
            extruded.delete();
        });

        it("should get bounding box of revolved shape", () => {
            const squareFace = face.createSquareFace({ center: [5, 0, 0], size: 2, direction: [0, 1, 0] });
            const revolved = operations.revolve({ shape: squareFace, direction: [0, 1, 0], angle: 180, copy: false });
            
            const bbox = operations.boundingBoxOfShape({ shape: revolved });

            expect(bbox.min[0]).toBeCloseTo(-6, 0);
            expect(bbox.min[1]).toBeCloseTo(0, 5);
            expect(bbox.min[2]).toBeCloseTo(-6, 0);
            expect(bbox.max[0]).toBeCloseTo(6, 0);
            expect(bbox.max[1]).toBeCloseTo(0, 5);
            expect(bbox.max[2]).toBeCloseTo(1, 0);
            
            squareFace.delete();
            revolved.delete();
        });
    });

    describe("Bounding sphere operations", () => {
        it("should get bounding sphere properties of a box", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(2, 2, 2, [0, 0, 0]);
            const bsphere = operations.boundingSphereOfShape({ shape: box });
            
            expect(bsphere.center[0]).toBeCloseTo(0, 5);
            expect(bsphere.center[1]).toBeCloseTo(0, 5);
            expect(bsphere.center[2]).toBeCloseTo(0, 5);
            expect(bsphere.radius).toBeCloseTo(Math.sqrt(3), 5);
            
            box.delete();
        });

        it("should get bounding sphere center of a sphere", () => {
            const sphere = occHelper.entitiesService.bRepPrimAPIMakeSphere([3, 4, 5], [0, 1, 0], 2);
            const center = operations.boundingSphereCenterOfShape({ shape: sphere });
            
            expect(center[0]).toBeCloseTo(3, 5);
            expect(center[1]).toBeCloseTo(4, 5);
            expect(center[2]).toBeCloseTo(5, 5);
            
            sphere.delete();
        });

        it("should get bounding sphere radius of a cylinder", () => {
            const cyl = occHelper.entitiesService.bRepPrimAPIMakeCylinder([0, 0, 0], [0, 1, 0], 3, 8, 2 * Math.PI);
            const radius = operations.boundingSphereRadiusOfShape({ shape: cyl });
            
            expect(radius).toBeCloseTo(Math.sqrt(34), 2);
            
            cyl.delete();
        });

        it("should create a bounding sphere shape from a torus-like shape", () => {
            const circle = face.createCircleFace({ center: [5, 0, 0], radius: 1, direction: [0, 1, 0] });
            const torus = operations.revolve({ shape: circle, direction: [0, 1, 0], angle: 360, copy: false });
            
            const bsphereShape = operations.boundingSphereShapeOfShape({ shape: torus });
            const bsphere = operations.boundingSphereOfShape({ shape: torus });
            
            const volume = solid.getSolidVolume({ shape: bsphereShape });
            const expectedVolume = (4 / 3) * Math.PI * Math.pow(bsphere.radius, 3);
            
            expect(volume).toBeCloseTo(expectedVolume, 2);
            
            circle.delete();
            torus.delete();
            bsphereShape.delete();
        });

        it("should get bounding sphere of compound with multiple shapes", () => {
            const sphere1 = occHelper.entitiesService.bRepPrimAPIMakeSphere([0, 0, 0], [0, 1, 0], 1);
            const sphere2 = occHelper.entitiesService.bRepPrimAPIMakeSphere([10, 0, 0], [0, 1, 0], 1);
            const compound = occHelper.converterService.makeCompound({ shapes: [sphere1, sphere2] });
            
            const bsphere = operations.boundingSphereOfShape({ shape: compound });
            
            expect(bsphere.center[0]).toBeCloseTo(5, 5);
            expect(bsphere.center[1]).toBeCloseTo(0, 5);
            expect(bsphere.center[2]).toBeCloseTo(0, 5);

            expect(bsphere.radius).toBeCloseTo(Math.sqrt(38), 2);
            
            sphere1.delete();
            sphere2.delete();
            compound.delete();
        });

        it("should get bounding sphere for a wire", () => {
            const points = [
                [0, 0, 0],
                [10, 0, 0],
                [10, 10, 0],
                [0, 10, 0]
            ] as Inputs.Base.Point3[];
            const squareWire = wire.createPolylineWire({ points });
            
            const bsphere = operations.boundingSphereOfShape({ shape: squareWire });
            
            expect(bsphere.center).toEqual([5, 5, 0]);
            expect(bsphere.radius).toBeCloseTo(Math.sqrt(50), 5);
            
            squareWire.delete();
        });

        it("should compare bounding box and bounding sphere volumes", () => {
            const box = occHelper.entitiesService.bRepPrimAPIMakeBox(4, 4, 4, [-2, -2, -2]);
            
            const bboxShape = operations.boundingBoxShapeOfShape({ shape: box });
            const bsphereShape = operations.boundingSphereShapeOfShape({ shape: box });
            
            const bboxVolume = solid.getSolidVolume({ shape: bboxShape });
            const bsphereVolume = solid.getSolidVolume({ shape: bsphereShape });
            
            expect(bsphereVolume).toBeGreaterThan(bboxVolume);
            expect(bboxVolume).toBeCloseTo(64, 4);
            
            box.delete();
            bboxShape.delete();
            bsphereShape.delete();
        });
    });

    describe("a shape with nothing in it", () => {
        it("should refuse to find closest points on it", () => {
            // Arrange
            const empty = occHelper.converterService.makeCompound({ shapes: [] });

            // Act
            const act = () => operations.closestPointsOnShapeFromPoints({ shape: empty, points: [[0, 0, 0]] });

            // Assert
            expect(act).toThrow("Closest points could not be found.");
        });

        it("should refuse its bounding box, naming the input", () => {
            // Arrange
            const empty = occHelper.converterService.makeCompound({ shapes: [] });
            let refusal: unknown;

            // Act
            try {
                operations.boundingBoxOfShape({ shape: empty });
            } catch (failure) {
                refusal = failure;
            }

            // Assert
            expect(refusal).toMatchObject({ name: "InputError", property: "shape", message: "`shape` has no geometry to bound, so it has no bounding box." });
        });
    });

    describe("what a twist, a pipe, a loft and a split let go of", () => {
        type Returning = { mock: { results: { value: unknown }[] } };
        type Maker = ClassHandle & Record<string, (...args: unknown[]) => ClassHandle>;
        const returnedBy = (...spies: Returning[]): ClassHandle[] => spies.flatMap(spy => spy.mock.results.flatMap(result => result.value)) as ClassHandle[];
        const alive = (handles: ClassHandle[]): ClassHandle[] => handles.filter(handle => !handle.isDeleted());
        const madeBy = (names: string[], act: () => unknown, answers: string[] = ["Shape"]): { made: ClassHandle[]; thrown: unknown } => {
            const made: ClassHandle[] = [];
            const originals = names.map(name => [name, Reflect.get(occt, name)] as const);
            originals.forEach(([name, original]) => Reflect.set(occt, name, new Proxy(original, {
                construct(target, args): object {
                    const maker: Maker = Reflect.construct(target, args);
                    answers.forEach(answer => {
                        const answerOf = maker[answer]!.bind(maker);
                        maker[answer] = (...answerArgs: unknown[]): ClassHandle => {
                            const handle = answerOf(...answerArgs);
                            made.push(handle);
                            return handle;
                        };
                    });
                    made.push(maker);
                    return maker;
                },
            })));
            let thrown: unknown;
            try {
                act();
            } catch (failure) {
                thrown = failure;
            } finally {
                originals.forEach(([name, original]) => Reflect.set(occt, name, original));
            }
            return { made, thrown };
        };
        const thrownBy = (act: () => unknown): unknown => madeBy([], act).thrown;
        const loose = <T>(value: unknown): T => value as T;
        const failingRead = new Error("the history could not be read");
        const readThatFails = (): never => {
            throw failingRead;
        };

        afterEach(() => {
            vi.restoreAllMocks();
        });

        describe("rotatedExtrude", () => {
            const twistParts = (): Returning[] => [
                vi.spyOn(occHelper.shapeGettersService, "getWires"),
                vi.spyOn(occHelper.wiresService, "createBSpline"),
                vi.spyOn(occHelper.transformsService, "translate"),
                vi.spyOn(occHelper.transformsService, "rotate"),
            ];

            it.each([true, false])("should refuse a height of 0, which leaves the profile no length to twist along, before it builds anything (solid %s)", (makeSolid) => {
                // Arrange
                const square = wire.createSquareWire({ size: 5, center: [0, 0, 0], direction: [0, 1, 0] });

                // Act
                const plain = madeBy(["BRepOffsetAPI_MakePipeShell"], () => operations.rotatedExtrude({ shape: square, height: 0, angle: 90, makeSolid }));
                const twin = madeBy(["BRepOffsetAPI_MakePipeShell"], () => operations.rotatedExtrudeWithHistory({ shape: square, height: 0, angle: 90, makeSolid }));

                // Assert
                expect([plain.thrown, twin.thrown]).toEqual([
                    expect.objectContaining({ name: "InputError", property: "height", message: "`height` is 0, so the profile has no length to twist along: give a height other than 0." }),
                    expect.objectContaining({ name: "InputError", property: "height", message: "`height` is 0, so the profile has no length to twist along: give a height other than 0." }),
                ]);
                expect([...plain.made, ...twin.made]).toEqual([]);
            });

            it("should name a twist the kernel could not build as a failed pipe rather than pass on the kernel's own error", () => {
                // Arrange
                const upright = wire.createSquareWire({ size: 5, center: [0, 0, 0], direction: [1, 0, 0] });

                // Act
                const act = (): TopoDS_Shape => operations.rotatedExtrude({ shape: upright, height: 5, angle: 90, makeSolid: true });

                // Assert
                expect(act).toThrow(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.failed" }));
            });

            it.each([true, false])("should release the outline, the spines, the copies, the maker and its shape when the kernel could not build the twist (solid %s)", (makeSolid) => {
                // Arrange
                const upright = face.createSquareFace({ size: 5, center: [0, 0, 0], direction: [1, 0, 0] });
                const parts = twistParts();

                // Act
                const { made, thrown } = madeBy(["BRepOffsetAPI_MakePipeShell"], () => operations.rotatedExtrude({ shape: upright, height: 5, angle: 90, makeSolid }));

                // Assert
                expect(thrown).toEqual(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.failed" }));
                expect(returnedBy(...parts)).toHaveLength(5);
                expect(alive([...returnedBy(...parts), ...made])).toEqual([]);
                expect(upright.isDeleted()).toBe(false);
            });

            it("should release what it made, and never the profile it was given, when the kernel throws on a profile it cannot sweep", () => {
                // Arrange
                const point = occHelper.entitiesService.makeVertex([1, 0, 0]);
                const parts = twistParts();

                // Act
                const { made, thrown } = madeBy(["BRepOffsetAPI_MakePipeShell"], () => operations.rotatedExtrude({ shape: point, height: 5, angle: 90, makeSolid: true }));

                // Assert
                expect(thrown).toEqual(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.failed" }));
                expect(made).toHaveLength(1);
                expect(returnedBy(...parts)).toHaveLength(4);
                expect(alive([...returnedBy(...parts), ...made])).toEqual([]);
                expect(point.isDeleted()).toBe(false);
            });

            it("should release the outline it took from a face and everything else it made once the twist is built", () => {
                // Arrange
                const square = face.createSquareFace({ size: 5, center: [0, 0, 0], direction: [0, 1, 0] });
                const parts = twistParts();

                let twisted: TopoDS_Shape | undefined;

                // Act
                const { made, thrown } = madeBy(["BRepOffsetAPI_MakePipeShell"], () => {
                    twisted = operations.rotatedExtrude({ shape: square, height: 20, angle: 90, makeSolid: true });
                });

                // Assert
                expect(thrown).toBeUndefined();
                expect(solid.getSolidVolume({ shape: twisted! })).toBeCloseTo(500, 2);
                expect(returnedBy(...parts)).toHaveLength(5);
                expect(made).toHaveLength(2);
                expect(alive([...returnedBy(...parts), ...made])).toEqual([]);
                expect(square.isDeleted()).toBe(false);
            });

            it("should release everything it made, and pass the error on, when reading the twist's history fails", () => {
                // Arrange
                const square = face.createSquareFace({ size: 5, center: [0, 0, 0], direction: [0, 1, 0] });
                const parts = twistParts();
                const resolved = { shape: square, height: 20, angle: 90, makeSolid: true };

                // Act
                const { made, thrown } = madeBy(["BRepOffsetAPI_MakePipeShell"], () => occHelper.operationsService.rotatedExtrude(resolved, readThatFails));

                // Assert
                expect(thrown).toBe(failingRead);
                expect(alive([...returnedBy(...parts), ...made])).toEqual([]);
                expect(square.isDeleted()).toBe(false);
            });

            it("should say a face without any outline has none, rather than counting its holes", () => {
                // Arrange
                const square = face.createSquareFace({ size: 1, center: [0, 0, 0], direction: [0, 1, 0] });
                const unboundedPlane = occt.MakeFaceFromFaceSurface(square, 0);

                // Act
                const thrown = thrownBy(() => operations.rotatedExtrude({ shape: unboundedPlane, height: 5, angle: 90, makeSolid: true }));

                // Assert
                expect(thrown).toEqual(expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` is a face without an outline, such as an unbounded plane, and a twisted sweep follows one outline: give a bounded face, or a wire." }));
            });

            it("should refuse to close the twist of a closed outline that does not lie flat into a solid, rather than hand back a shell, and release what it made", () => {
                // Arrange
                const bentOutline = wire.createPolygonWire({ points: [[2, 0, 0], [3, 1, 1], [4, 0, 0], [3, 2, -1]] });
                const refusal = { name: "InputError", property: "shape", message: "`shape` is a closed outline that does not lie flat, so its twist cannot be capped into a solid: give a flat outline, or set `makeSolid` to false." };

                // Act
                const plain = madeBy(["BRepOffsetAPI_MakePipeShell"], () => operations.rotatedExtrude({ shape: bentOutline, height: 5, angle: 45, makeSolid: true }));
                const twin = madeBy(["BRepOffsetAPI_MakePipeShell"], () => operations.rotatedExtrudeWithHistory({ shape: bentOutline, height: 5, angle: 45, makeSolid: true }));

                // Assert
                expect([plain.thrown, twin.thrown]).toEqual([expect.objectContaining(refusal), expect.objectContaining(refusal)]);
                expect(alive([...plain.made, ...twin.made])).toEqual([]);
                expect(bentOutline.isDeleted()).toBe(false);
            });

            it("should still twist an open outline into a shell when a solid is asked for, as no open outline can close one", () => {
                // Arrange
                const openOutline = wire.createPolylineWire({ points: [[2, 0, 0], [3, 0, 1], [4, 0, 0]] });

                // Act
                const twisted = operations.rotatedExtrude({ shape: openOutline, height: 5, angle: 45, makeSolid: true });

                // Assert
                expect(occHelper.enumService.getShapeTypeEnum(twisted)).toBe(Inputs.OCCT.shapeTypeEnum.shell);
            });
        });

        describe("pipeWithBinormal", () => {
            const spine = (): TopoDS_Wire => wire.createLineWire({ start: [0, 0, 0], end: [0, 10, 0] });
            const ring = (): TopoDS_Wire => wire.createCircleWire({ radius: 1, center: [0, 0, 0], direction: [0, 1, 0] });

            it.each([
                ["a point as the profile", (): TopoDS_Shape => occHelper.entitiesService.makeVertex([0, 0, 0]), [1, 0, 0]],
                ["a solid as the profile", (): TopoDS_Shape => solid.createBox({ width: 1, length: 1, height: 1, center: [0, 0, 0] }), [1, 0, 0]],
                ["a binormal with no length", ring, [0, 0, 0]],
            ] as [string, () => TopoDS_Shape, Inputs.Base.Vector3][])("should name a pipe it could not build with %s as a failed pipe rather than pass on the kernel's exception, and release the maker", (_case, profile, binormal) => {
                // Arrange
                const path = spine();
                const given = profile();

                // Act
                const { made, thrown } = madeBy(["BRepOffsetAPI_MakePipeShell"], () => occHelper.operationsService.pipeWithBinormal(path, given, binormal));

                // Assert
                expect(thrown).toEqual(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.failed" }));
                expect(made).toHaveLength(1);
                expect(alive(made)).toEqual([]);
                expect([path.isDeleted(), given.isDeleted()]).toEqual([false, false]);
            });
        });

        describe("loft and loftAdvanced", () => {
            const circleEdge = (radius: number, height: number): TopoDS_Edge => edge.createCircleEdge({ radius, center: [0, height, 0], direction: [0, 1, 0] });
            const circleWire = (radius: number, height: number): TopoDS_Wire => wire.createCircleWire({ radius, center: [0, height, 0], direction: [0, 1, 0] });
            const advanced = (inputs: Partial<Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge>>): Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge> =>
                ({ ...new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge>(), ...inputs });
            const sectionsMadeBy = (): Returning[] => [
                vi.spyOn(occHelper.entitiesService, "bRepBuilderAPIMakeWire"),
                vi.spyOn(occHelper.entitiesService, "makeVertex"),
                vi.spyOn(occHelper.wiresService, "interpolatePoints"),
            ];

            it("should release the wires it makes of the edges it lofts through, and never the edges", () => {
                // Arrange
                const sections = [circleEdge(2, 0), circleEdge(1, 5)];
                const made = sectionsMadeBy();

                // Act
                const lofted = operations.loft({ shapes: sections, makeSolid: true });

                // Assert
                expect(solid.getSolidVolume({ shape: lofted })).toBeCloseTo(Math.PI * 5 * (4 + 2 + 1) / 3, 3);
                expect(returnedBy(...made)).toHaveLength(2);
                expect(alive(returnedBy(...made))).toEqual([]);
                expect(sections.map(section => section.isDeleted())).toEqual([false, false]);
            });

            it("should release the wires it makes of edges for a periodic loft, and the periodic sections", () => {
                // Arrange
                const sections = [circleEdge(2, 0), circleEdge(1, 5), circleEdge(2, 10)];
                const made = sectionsMadeBy();

                // Act
                const lofted = operations.loftAdvanced(advanced({ shapes: sections, makeSolid: true, closed: true, periodic: true }));

                // Assert
                expect(lofted.isDeleted()).toBe(false);
                expect(returnedBy(...made).length).toBeGreaterThan(3);
                expect(alive(returnedBy(...made))).toEqual([]);
                expect(sections.map(section => section.isDeleted())).toEqual([false, false, false]);
            });

            it("should loft through edges as it lofts through the wires they make, as the sections promise", () => {
                // Arrange
                const throughEdges = advanced({ shapes: [circleEdge(2, 0), circleEdge(1, 5)], makeSolid: true });
                const throughWires = advanced({ shapes: [circleWire(2, 0), circleWire(1, 5)], makeSolid: true });

                // Act
                const fromEdges = operations.loftAdvanced(throughEdges);
                const fromWires = operations.loftAdvanced(throughWires);

                // Assert
                expect(solid.getSolidVolume({ shape: fromEdges })).toBeCloseTo(solid.getSolidVolume({ shape: fromWires }), 9);
            });

            it("should release the end points, the sections it made, the maker and its shape when reading the history of a loft fails", () => {
                // Arrange
                const made = sectionsMadeBy();
                const pointed = resolveDto(Inputs.OCCT.LoftAdvancedDto, { shapes: [circleWire(2, 5)], makeSolid: true, startVertex: [0, 0, 0], endVertex: [0, 10, 0] }) as Resolved.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge>;
                const periodic = resolveDto(Inputs.OCCT.LoftAdvancedDto, { shapes: [circleEdge(2, 0), circleEdge(1, 5), circleEdge(2, 10)], makeSolid: true, closed: true, periodic: true }) as Resolved.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge>;
                const plain = { shapes: [circleEdge(2, 0), circleEdge(1, 5)], makeSolid: true };

                // Act
                const runs = [
                    madeBy(["BRepOffsetAPI_ThruSections"], () => occHelper.operationsService.loftAdvanced(pointed, readThatFails)),
                    madeBy(["BRepOffsetAPI_ThruSections"], () => occHelper.operationsService.loftAdvanced(periodic, readThatFails)),
                    madeBy(["BRepOffsetAPI_ThruSections"], () => occHelper.operationsService.loft(plain, readThatFails)),
                ];

                // Assert
                expect(runs.map(run => run.thrown)).toEqual([failingRead, failingRead, failingRead]);
                expect(runs.map(run => run.made.length)).toEqual([2, 2, 2]);
                expect(alive([...returnedBy(...made), ...runs.flatMap(run => run.made)])).toEqual([]);
            });
        });

        describe("splitShapeWithShapes and splitShapeWithShapesWithHistory", () => {
            const cube = (): TopoDS_Shape => solid.createBox({ width: 10, length: 10, height: 10, center: [5, 5, 5] });
            const knifeThrough = (): TopoDS_Shape => face.createRectangleFace({ width: 20, length: 20, center: [5, 5, 5], direction: [1, 0, 0] });
            const knifeAside = (): TopoDS_Shape => face.createRectangleFace({ width: 20, length: 20, center: [50, 5, 5], direction: [1, 0, 0] });
            const recordingListCompounds = (): { made: ClassHandle[]; stop: () => void } => {
                const made: ClassHandle[] = [];
                const original: unknown = Reflect.get(occt, "BitListOfShapesToCompound");
                const toCompound = (original as (...args: unknown[]) => ClassHandle).bind(occt);
                Reflect.set(occt, "BitListOfShapesToCompound", (...args: unknown[]): ClassHandle => {
                    const compound = toCompound(...args);
                    made.push(compound);
                    return compound;
                });
                return { made, stop: (): void => void Reflect.set(occt, "BitListOfShapesToCompound", original) };
            };

            it("should refuse a split whose shapes cut nothing off the shape, as it has no pieces to follow", () => {
                // Arrange
                const box = cube();
                const knife = knifeAside();

                // Act
                const thrown = thrownBy(() => operations.splitShapeWithShapesWithHistory({ shape: box, shapes: [knife], localFuzzyTolerance: 1e-7, nonDestructive: false }));

                // Assert
                expect(thrown).toEqual(expect.objectContaining({ name: "InputError", property: "shapes", message: "`shapes` cut nothing off `shape`, so there are no pieces to follow: give shapes that cut through it." }));
            });

            it("should refuse a missing shape to split as an input error, and leave no builder alive", () => {
                // Act
                const run = madeBy(["BOPAlgo_Builder"], () => operations.splitShapeWithShapes({ shape: loose(undefined), shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive: false }));

                // Assert
                expect(run.thrown).toEqual(expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` is missing or empty, as an operation that failed can leave it." }));
                expect(alive(run.made)).toEqual([]);
            });

            it("should leave no builder alive when the shape to split was deleted", () => {
                // Arrange
                const deleted = cube();
                deleted.delete();

                // Act
                const run = madeBy(["BOPAlgo_Builder"], () => operations.splitShapeWithShapes({ shape: deleted, shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive: false }));

                // Assert
                expect(run.thrown).toEqual(expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` was deleted, so nothing of it is left to work on." }));
                expect(alive(run.made)).toEqual([]);
            });

            it.each([false, true])("should refuse an empty shape to split as an input error, as its history twin does (nonDestructive %s)", nonDestructive => {
                // Arrange
                const empty = new occt.TopoDS_Shape();

                // Act
                const thrown = thrownBy(() => operations.splitShapeWithShapes({ shape: empty, shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive }));

                // Assert
                expect(thrown).toEqual(expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` is missing or empty, as an operation that failed can leave it." }));
            });

            it("should release the builder and pass the error on when the split itself fails", () => {
                // Arrange
                const failure = new Error("the kernel could not split the shape");
                vi.spyOn(occt.BOPAlgo_Builder.prototype, "Perform").mockImplementation(() => {
                    throw failure;
                });

                // Act
                const run = madeBy(["BOPAlgo_Builder"], () => operations.splitShapeWithShapes({ shape: cube(), shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive: false }));

                // Assert
                expect(run.thrown).toBe(failure);
                expect(run.made).toHaveLength(1);
                expect(alive(run.made)).toEqual([]);
            });

            it("should release the builder, what it modified and the compound of it, and hand back only the pieces", () => {
                // Arrange
                const pieces = vi.spyOn(occHelper.shapeGettersService, "getShapesOfCompound");
                let split: TopoDS_Shape[] = [];

                const compounds = recordingListCompounds();

                // Act
                const run = madeBy(["BOPAlgo_Builder"], () => {
                    split = operations.splitShapeWithShapes({ shape: cube(), shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive: false });
                }, ["Modified"]);
                compounds.stop();

                // Assert
                expect(run.thrown).toBeUndefined();
                expect(split).toHaveLength(2);
                expect([run.made.length, compounds.made.length]).toEqual([2, 1]);
                expect(alive([...run.made, ...compounds.made])).toEqual([]);
                expect(returnedBy(pieces).map((piece, index) => piece === split[index] && !piece.isDeleted())).toEqual([true, true]);
            });

            it("should release the builder and its whole result when the cutters' pieces are kept too", () => {
                // Arrange
                let split: TopoDS_Shape[] = [];

                // Act
                const { made, thrown } = madeBy(["BOPAlgo_Builder"], () => {
                    split = operations.splitShapeWithShapes({ shape: cube(), shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive: true });
                });

                // Assert
                expect(thrown).toBeUndefined();
                expect(split.length).toBeGreaterThan(2);
                expect(made).toHaveLength(2);
                expect(alive(made)).toEqual([]);
            });

            it("should release the builder and the loose pieces once the history twin has put them in its compound", () => {
                // Arrange
                const pieces = vi.spyOn(occHelper.shapeGettersService, "getShapesOfCompound");
                const compound = vi.spyOn(occHelper.converterService, "makeCompound");
                let shape: TopoDS_Shape | undefined;

                // Act
                const { made, thrown } = madeBy(["BOPAlgo_Builder"], () => {
                    shape = operations.splitShapeWithShapesWithHistory({ shape: cube(), shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive: false }).shape;
                }, []);

                // Assert
                expect(thrown).toBeUndefined();
                expect(returnedBy(pieces)).toHaveLength(2);
                expect(alive([...made, ...returnedBy(pieces)])).toEqual([]);
                expect(returnedBy(compound).map(made => made === shape && !made.isDeleted())).toEqual([true]);
            });

            it("should release the builder, the pieces and the compound, and pass the error on, when reading the split's history fails", () => {
                // Arrange
                const pieces = vi.spyOn(occHelper.shapeGettersService, "getShapesOfCompound");
                const compound = vi.spyOn(occHelper.converterService, "makeCompound");
                const historyOfBuilder: unknown = Reflect.get(occt, "HistoryOfBuilder");
                Reflect.set(occt, "HistoryOfBuilder", readThatFails);

                // Act
                const run = madeBy(["BOPAlgo_Builder"], () => operations.splitShapeWithShapesWithHistory({ shape: cube(), shapes: [knifeThrough()], localFuzzyTolerance: 1e-7, nonDestructive: false }), []);
                Reflect.set(occt, "HistoryOfBuilder", historyOfBuilder);

                // Assert
                expect(run.thrown).toBe(failingRead);
                expect([run.made.length, returnedBy(pieces).length, returnedBy(compound).length]).toEqual([1, 2, 1]);
                expect(alive([...run.made, ...returnedBy(pieces), ...returnedBy(compound)])).toEqual([]);
            });
        });

        describe("pipePolylineWireNGon", () => {
            const straight = (): TopoDS_Wire => wire.createLineWire({ start: [0, 0, 0], end: [0, 10, 0] });
            const bent = (): TopoDS_Wire => wire.createWireFromEdge({ shape: edge.arcThroughThreePoints({ start: [0, 0, 0], middle: [3, 7, 0], end: [10, 10, 0] }) });
            const barParts = (): Returning[] => [
                vi.spyOn(occHelper.wiresService, "createNGonWire"),
                vi.spyOn(occHelper.wiresService, "reversedWire"),
                vi.spyOn(occHelper.facesService, "createFaceFromWire"),
            ];
            const bar = (makeSolid: boolean, shape = bent()): Resolved.OCCT.PipePolygonWireNGonDto<TopoDS_Wire> =>
                ({ shape, radius: 0.5, nrCorners: 6, makeSolid, forceApproxC1: false, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isCorrectedFrenet });

            it.each([[true, 3], [false, 2]])("should release the n-gon, its reversal, its face and the maker once a bar along a bend is built (solid %s)", (makeSolid, parts) => {
                // Arrange
                const made = barParts();
                const inputs = bar(makeSolid);
                let pipe: TopoDS_Shape | undefined;

                // Act
                const run = madeBy(["BRepOffsetAPI_MakePipe"], () => {
                    pipe = operations.pipePolylineWireNGon(inputs);
                });

                // Assert
                expect(run.thrown).toBeUndefined();
                expect(pipe!.isDeleted()).toBe(false);
                expect([returnedBy(...made).length, run.made.length]).toEqual([parts, 2]);
                expect(alive([...returnedBy(...made), ...run.made])).toEqual([]);
                expect(inputs.shape.isDeleted()).toBe(false);
            });

            it("should release everything it made, and pass the error on, when reading the bar's history fails", () => {
                // Arrange
                const made = barParts();
                const inputs = bar(true);

                // Act
                const run = madeBy(["BRepOffsetAPI_MakePipe"], () => occHelper.operationsService.pipePolylineWireNGon(inputs, readThatFails));

                // Assert
                expect(run.thrown).toBe(failingRead);
                expect([returnedBy(...made).length, run.made.length]).toEqual([3, 2]);
                expect(alive([...returnedBy(...made), ...run.made])).toEqual([]);
            });

            it("should release everything it made, and pass the error on, when reading the history of a bar along straight pieces fails", () => {
                // Arrange
                const made = barParts();
                const mitred = vi.spyOn(occt, "PipeMitred");

                // Act
                const thrown = thrownBy(() => occHelper.operationsService.pipePolylineWireNGon(bar(true, straight()), readThatFails));

                // Assert
                const swept = mitred.mock.results.map(({ value }) => (value as { shape: TopoDS_Shape }).shape);
                mitred.mockRestore();
                expect(thrown).toBe(failingRead);
                expect([returnedBy(...made).length, swept.length]).toEqual([3, 1]);
                expect(alive([...returnedBy(...made), ...swept])).toEqual([]);
            });
        });
    });

    describe("the spines, sections, corners and steps a sweep, a loft and a slice are handed", () => {
        const loose = <T>(value: unknown): T => value as T;
        const ring = (): TopoDS_Wire => wire.createCircleWire({ radius: 1, center: [0, 0, 0], direction: [0, 1, 0] });
        const upright = (): TopoDS_Wire => wire.createLineWire({ start: [0, 0, 0], end: [0, 10, 0] });
        const deletedUpright = (): TopoDS_Wire => {
            const gone = upright();
            gone.delete();
            return gone;
        };
        const deletedBox = (): TopoDS_Shape => {
            const gone = solid.createBox({ width: 2, length: 2, height: 2, center: [0, 0, 0] });
            gone.delete();
            return gone;
        };
        const asPlainShape = <T extends TopoDS_Shape>(shape: T): T => loose<T>(occt.BRepBuilderAPI_Copy_Shape(shape, false));
        const circleEdge = (radius: number, height: number): TopoDS_Edge => edge.createCircleEdge({ radius, center: [0, height, 0], direction: [0, 1, 0] });
        const advanced = (inputs: Partial<Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge>>): Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge> =>
            ({ ...new Inputs.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge>(), ...inputs });
        const refusalOf = (act: () => unknown): unknown => {
            try {
                act();
            } catch (failure) {
                return failure;
            }
            return undefined;
        };
        const emptyOrDeleted: [string, () => TopoDS_Shape, string][] = [
            ["an empty shape", (): TopoDS_Shape => new occt.TopoDS_Shape(), "`shape` is missing or empty, as an operation that failed can leave it."],
            ["a deleted shape", deletedBox, "`shape` was deleted, so nothing of it is left to work on."],
        ];
        const sweeps: [string, (spine: TopoDS_Wire, profiles: TopoDS_Shape[]) => TopoDS_Shape][] = [
            ["pipe", (shape, shapes): TopoDS_Shape => operations.pipe({ shape, shapes })],
            ["pipeWithHistory", (shape, shapes): TopoDS_Shape => operations.pipeWithHistory({ shape, shapes }).shape],
        ];

        describe.each(sweeps)("%s", (method, sweep) => {
            it.each([
                ["an empty wire", (): TopoDS_Wire => new occt.TopoDS_Wire(), "`shape` is missing or empty, as an operation that failed can leave it."],
                ["a deleted wire", deletedUpright, "`shape` was deleted, so nothing of it is left to work on."],
                ["no wire at all", (): TopoDS_Wire => loose<TopoDS_Wire>(undefined), "`shape` is missing or empty, as an operation that failed can leave it."],
            ] as [string, () => TopoDS_Wire, string][])(`should refuse ${method} along %s as an input error on the shape before the kernel sweeps, leaving alive nothing it made`, (_spine, spineOf, message) => {
                // Arrange
                const spine = spineOf();
                const profiles = [ring()];

                // Act
                const run = ledgerRun(() => sweep(spine, profiles));

                // Assert
                expect(run.thrown).toEqual(expect.objectContaining({ name: "InputError", property: "shape", message }));
                expect(namesOf(run.leaked)).toEqual([]);
            });

            it(`should refuse ${method} along a solid as an input error naming the shape`, () => {
                // Arrange
                const block = loose<TopoDS_Wire>(solid.createBox({ width: 1, length: 1, height: 1, center: [0, 0, 0] }));
                const profiles = [ring()];

                // Act
                const refused = refusalOf(() => sweep(block, profiles));

                // Assert
                expect(refused).toEqual(expect.objectContaining({ name: "InputError", property: "shape", message: "`shape` is a solid, and a pipe follows a wire." }));
            });

            it(`should refuse ${method} with no profile as an input error naming the list`, () => {
                // Act
                const refused = refusalOf(() => sweep(upright(), []));

                // Assert
                expect(refused).toEqual(expect.objectContaining({ name: "InputError", property: "shapes", message: "`shapes` is empty, so there is nothing to sweep along `shape`." }));
            });

            it(`should sweep with ${method} along a wire handed as a plain shape as it sweeps along the wire`, () => {
                // Arrange
                const path = upright();

                // Act
                const alongPlainShape = sweep(asPlainShape(path), [ring()]);
                const alongWire = sweep(path, [ring()]);

                // Assert
                expect([solid.getSolidVolume({ shape: alongPlainShape }), solid.getSolidVolume({ shape: alongWire })]).toEqual([expect.closeTo(10 * Math.PI, 6), expect.closeTo(10 * Math.PI, 6)]);
            });

            it(`should sweep with ${method} an edge handed as a plain shape as it sweeps the edge`, () => {
                // Arrange
                const circle = circleEdge(1, 0);

                // Act
                const ofPlainShape = sweep(upright(), [asPlainShape(circle)]);
                const ofEdge = sweep(upright(), [circle]);

                // Assert
                expect([solid.getSolidVolume({ shape: ofPlainShape }), solid.getSolidVolume({ shape: ofEdge })]).toEqual([expect.closeTo(10 * Math.PI, 6), expect.closeTo(10 * Math.PI, 6)]);
            });
        });

        it.each([
            ["loft", (shapes: LoftSections): TopoDS_Shape => operations.loft({ shapes, makeSolid: true })],
            ["loftWithHistory", (shapes: LoftSections): TopoDS_Shape => operations.loftWithHistory({ shapes, makeSolid: true }).shape],
            ["loftAdvanced", (shapes: LoftSections): TopoDS_Shape => operations.loftAdvanced(advanced({ shapes, makeSolid: true }))],
            ["loftAdvancedWithHistory", (shapes: LoftSections): TopoDS_Shape => operations.loftAdvancedWithHistory(advanced({ shapes, makeSolid: true })).shape],
        ] as [string, (shapes: LoftSections) => TopoDS_Shape][])("should loft with %s through circle edges handed as plain shapes as through the edges", (_method, loft) => {
            // Arrange
            const sections = [circleEdge(2, 0), circleEdge(1, 5)];

            // Act
            const throughPlainShapes = loft(sections.map(section => asPlainShape(section)));
            const throughEdges = loft(sections);

            // Assert
            expect([solid.getSolidVolume({ shape: throughPlainShapes }), solid.getSolidVolume({ shape: throughEdges })]).toEqual([expect.closeTo(Math.PI * 5 * (4 + 2 + 1) / 3, 3), expect.closeTo(Math.PI * 5 * (4 + 2 + 1) / 3, 3)]);
        });

        it("should loft periodically through circle edges handed as plain shapes as through the edges", () => {
            // Arrange
            const sections = [circleEdge(2, 0), circleEdge(1, 5), circleEdge(2, 10)];
            const periodic = (shapes: LoftSections): TopoDS_Shape => operations.loftAdvanced(advanced({ shapes, makeSolid: true, closed: true, periodic: true }));

            // Act
            const throughPlainShapes = periodic(sections.map(section => asPlainShape(section)));
            const throughEdges = periodic(sections);

            // Assert
            expect(occHelper.operationsService.boundingBoxOfShape({ shape: throughPlainShapes })).toEqual(occHelper.operationsService.boundingBoxOfShape({ shape: throughEdges }));
        });

        it.each([
            ["loftAdvanced", (shapes: LoftSections, maxUDegree: number): TopoDS_Shape => operations.loftAdvanced(advanced({ shapes, makeSolid: true, maxUDegree }))],
            ["loftAdvancedWithHistory", (shapes: LoftSections, maxUDegree: number): TopoDS_Shape => operations.loftAdvancedWithHistory(advanced({ shapes, makeSolid: true, maxUDegree })).shape],
        ] as [string, (shapes: LoftSections, maxUDegree: number) => TopoDS_Shape][])("should refuse %s a degree above 25, below 0 or a part of one as an input error on maxUDegree, leaving alive nothing it made", (_method, loft) => {
            // Arrange
            const sections = [circleEdge(2, 0), circleEdge(1, 5), circleEdge(2, 10)];

            // Act
            const runs = [26, -1, 2.5].map(maxUDegree => ledgerRun(() => loft(sections, maxUDegree)));

            // Assert
            expect(runs.map(run => [run.thrown, namesOf(run.leaked)])).toEqual([26, -1, 2.5].map(maxUDegree => [
                expect.objectContaining({ name: "InputError", property: "maxUDegree", message: `\`maxUDegree\` must be a whole number from 0 to 25; it is ${maxUDegree}.` }),
                [],
            ]));
        });

        it("should loft through sections at the highest degree it takes, 25, and at 0, which leaves the kernel's own limit", () => {
            // Arrange
            const sections = [circleEdge(2, 0), circleEdge(1, 5), circleEdge(2, 10)];

            // Act
            const lofts = [25, 0].map(maxUDegree => operations.loftAdvanced(advanced({ shapes: sections, makeSolid: true, maxUDegree })));

            // Assert
            expect(lofts.map(loft => solid.getSolidVolume({ shape: loft }) > 0)).toEqual([true, true]);
        });

        it.each([
            ["pipePolylineWireNGon", (nrCorners: number): unknown => operations.pipePolylineWireNGon({ shape: upright(), radius: 0.5, nrCorners })],
            ["pipePolylineWireNGonWithHistory", (nrCorners: number): unknown => operations.pipePolylineWireNGonWithHistory({ shape: upright(), radius: 0.5, nrCorners })],
        ] as [string, (nrCorners: number) => unknown][])("should refuse %s fewer than 3 corners, more than 1000 or a part of one as an input error on nrCorners", (_method, bar) => {
            // Act
            const refusals = [2, 1001, 6.5].map(nrCorners => refusalOf(() => bar(nrCorners)));

            // Assert
            expect(refusals).toEqual([
                expect.objectContaining({ name: "InputError", property: "nrCorners", message: "`nrCorners` must be a whole number from 3 to 1000; it is 2." }),
                expect.objectContaining({ name: "InputError", property: "nrCorners", message: "`nrCorners` must be a whole number from 3 to 1000; it is 1001." }),
                expect.objectContaining({ name: "InputError", property: "nrCorners", message: "`nrCorners` must be a whole number from 3 to 1000; it is 6.5." }),
            ]);
        });

        it("should sweep a bar of 1000 corners, as many as it takes, with a flat side for each", () => {
            // Act
            const bar = operations.pipePolylineWireNGon({ shape: upright(), radius: 0.5, nrCorners: 1000, makeSolid: true });

            // Assert
            expect(face.getFaces({ shape: bar })).toHaveLength(1002);
        });

        it.each([
            ["slice", (shape: TopoDS_Shape): unknown => operations.slice({ shape, step: 1, direction: [0, 1, 0] })],
            ["sliceInStepPattern", (shape: TopoDS_Shape): unknown => operations.sliceInStepPattern({ shape, steps: [1, 2], direction: [0, 1, 0] })],
            ["rotatedExtrude", (shape: TopoDS_Shape): unknown => operations.rotatedExtrude({ shape, height: 5, angle: 30, makeSolid: true })],
        ] as [string, (shape: TopoDS_Shape) => unknown][])("should refuse %s an empty or a deleted shape as an input error on the shape, leaving alive nothing it made", (_method, act) => {
            // Arrange
            const shapes = emptyOrDeleted.map(([, shapeOf]) => shapeOf());

            // Act
            const runs = shapes.map(shape => ledgerRun(() => act(shape)));

            // Assert
            expect(runs.map(run => [run.thrown, namesOf(run.leaked)])).toEqual(emptyOrDeleted.map(([, , message]) => [expect.objectContaining({ name: "InputError", property: "shape", message }), []]));
        });

        it("should refuse a slice step that is not a number as it refuses a step of 0", () => {
            // Arrange
            const box = solid.createBox({ width: 2, length: 2, height: 2, center: [0, 0, 0] });

            // Act
            const act = (): unknown => operations.slice({ shape: box, step: Number.NaN, direction: [0, 1, 0] });

            // Assert
            expect(act).toThrow("Step needs to be positive.");
        });

        it("should refuse a step pattern holding a step that is not a number as an input error on steps", () => {
            // Arrange
            const box = solid.createBox({ width: 2, length: 2, height: 2, center: [0, 0, 0] });

            // Act
            const refused = refusalOf(() => operations.sliceInStepPattern({ shape: box, steps: [0.5, Number.NaN], direction: [0, 1, 0] }));

            // Assert
            expect(refused).toEqual(expect.objectContaining({ name: "InputError", property: "steps", message: "`steps` holds NaN at position 1; each is a finite number." }));
        });

        it.each([
            ["shape1", (box: TopoDS_Shape, other: TopoDS_Shape): unknown => operations.closestPointsBetweenTwoShapes({ shape1: other, shape2: box })],
            ["shape2", (box: TopoDS_Shape, other: TopoDS_Shape): unknown => operations.closestPointsBetweenTwoShapes({ shape1: box, shape2: other })],
        ] as [string, (box: TopoDS_Shape, other: TopoDS_Shape) => unknown][])("should refuse the closest points to an empty or a deleted %s as an input error naming it", (property, act) => {
            // Arrange
            const box = solid.createBox({ width: 2, length: 2, height: 2, center: [0, 0, 0] });
            const others = emptyOrDeleted.map(([, shapeOf]) => shapeOf());

            // Act
            const refusals = others.map(other => refusalOf(() => act(box, other)));

            // Assert
            expect(refusals).toEqual(emptyOrDeleted.map(([, , message]) => expect.objectContaining({ name: "InputError", property, message: message.replace("`shape`", `\`${property}\``) })));
        });

        it.each([
            ["an empty face", (): TopoDS_Face => new occt.TopoDS_Face(), "`face` is missing or empty, as an operation that failed can leave it."],
            ["a deleted face", (): TopoDS_Face => {
                const gone = face.createCircleFace({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });
                gone.delete();
                return gone;
            }, "`face` was deleted, so nothing of it is left to work on."],
        ] as [string, () => TopoDS_Face, string][])("should refuse to offset a wire on %s as an input error on the face, leaving alive nothing it made", (_face, faceOf, message) => {
            // Arrange
            const given = faceOf();
            const circle = ring();

            // Act
            const run = ledgerRun(() => operations.offset({ shape: circle, face: given, distance: 0.1, tolerance: 1e-7 }));

            // Assert
            expect(run.thrown).toEqual(expect.objectContaining({ name: "InputError", property: "face", message }));
            expect(namesOf(run.leaked)).toEqual([]);
        });
    });
});
