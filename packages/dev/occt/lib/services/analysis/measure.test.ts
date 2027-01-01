import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import { readKernelException } from "../../kernel-exception";
import * as Inputs from "../../api/inputs";
import { BaseBitByBit, InputError } from "@bitbybit-dev/base";

describe("OCCT boxes and nearest points", () => {
    let occt: OCCTService;
    let kernel: BitbybitOcctModule;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const close = (values: number[], digits = 9): unknown[] => values.map(value => expect.closeTo(value, digits));
    const loose = <T>(value: unknown): T => value as T;
    const thrownBy = (action: () => unknown): InputError => {
        try {
            action();
        } catch (error) {
            expect(error).toBeInstanceOf(InputError);
            return error as InputError;
        }
        throw new Error("expected an InputError, but nothing was thrown");
    };
    const messageOf = (action: () => unknown): string => {
        try {
            action();
        } catch (error) {
            const read = readKernelException(kernel, error);
            return read instanceof Error ? read.message : String(read);
        }
        return "nothing thrown";
    };
    const tenBox = (): TopoDS_Shape => occt.shapes.solid.createBox({ width: 10, length: 10, height: 10, center: [5, 5, 5], originOnCenter: true });
    const meshTriangle = (): TopoDS_Shape => {
        const stl = "solid t\nfacet normal 0 0 1\nouter loop\nvertex 1 2 3\nvertex 4 2 3\nvertex 1 6 3\nendloop\nendfacet\nendsolid t\n";
        return kernel.ReadStlFromBytes(new TextEncoder().encode(stl), false);
    };
    const QUARTER_TURN_DIRECTION: Inputs.Base.Vector3 = [Math.SQRT1_2, Math.SQRT1_2, 0];

    describe("tightBoundingBox", () => {
        it("should box a ball of radius 3 at its exact size", () => {
            // Arrange
            const ball = occt.shapes.solid.createSphere({ radius: 3, center: [1, 2, 3] });

            // Act
            const box = occt.analysis.measure.tightBoundingBox({ shape: ball });

            // Assert
            expect(box.min).toEqual(close([-2, -1, 0]));
            expect(box.max).toEqual(close([4, 5, 6]));
            expect(box.center).toEqual(close([1, 2, 3]));
            expect(box.size).toEqual(close([6, 6, 6]));
        });

        it("should box a face that carries only a mesh by the mesh's nodes", () => {
            // Arrange
            const mesh = meshTriangle();

            // Act
            const box = occt.analysis.measure.tightBoundingBox({ shape: mesh });

            // Assert
            expect(box.min).toEqual(close([1, 2, 3]));
            expect(box.max).toEqual(close([4, 6, 3]));
        });

        it("should refuse a shape with nothing to bound, and a missing one", () => {
            // Arrange
            const empty = occt.shapes.compound.makeCompound({ shapes: [] });

            // Act
            const nothing = thrownBy(() => occt.analysis.measure.tightBoundingBox({ shape: empty }));
            const missing = thrownBy(() => occt.analysis.measure.tightBoundingBox({ shape: loose<TopoDS_Shape>(undefined) }));

            // Assert
            expect(nothing.message).toBe("`shape` has no geometry to bound, so it has no bounding box.");
            expect(nothing.property).toBe("shape");
            expect(missing.property).toBe("shape");
        });
    });

    describe("boundingBoxInFrame", () => {
        it("should box a 10 box seen from a frame turned 45 degrees about z", () => {
            // Arrange
            const frame: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 1, 0] };

            // Act
            const box = occt.analysis.measure.boundingBoxInFrame({ shape: tenBox(), frame });

            // Assert
            expect(box.halfSizes).toEqual(close([5 * Math.SQRT2, 5 * Math.SQRT2, 5]));
            expect(box.frame.origin).toEqual(close([5, 5, 5]));
            expect(box.frame.normal).toEqual(close([0, 0, 1]));
            expect(box.frame.direction).toEqual(close(QUARTER_TURN_DIRECTION));
        });

        it("should give the same box wherever the frame's origin is and however long its axes are", () => {
            // Arrange
            const atOrigin = occt.analysis.measure.boundingBoxInFrame({ shape: tenBox(), frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 1, 0] } });

            // Act
            const elsewhere = occt.analysis.measure.boundingBoxInFrame({ shape: tenBox(), frame: { origin: [1, 2, 3], normal: [0, 0, 7], direction: [3, 3, 5] } });

            // Assert
            expect(elsewhere.halfSizes).toEqual(close(atOrigin.halfSizes));
            expect(elsewhere.frame.origin).toEqual(close(atOrigin.frame.origin));
            expect(elsewhere.frame.direction).toEqual(close(QUARTER_TURN_DIRECTION));
        });

        it("should keep the axes of a frame lined up with the world, giving the tight box", () => {
            // Arrange
            const ball = occt.shapes.solid.createSphere({ radius: 3, center: [1, 2, 3] });

            // Act
            const box = occt.analysis.measure.boundingBoxInFrame({ shape: ball, frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });

            // Assert
            expect(box.halfSizes).toEqual(close([3, 3, 3]));
            expect(box.frame.origin).toEqual(close([1, 2, 3]));
        });

        it("should refuse a frame that is not one, and a shape with nothing to bound", () => {
            // Act
            const noNormal = thrownBy(() => occt.analysis.measure.boundingBoxInFrame({ shape: tenBox(), frame: { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] } }));
            const missing = thrownBy(() => occt.analysis.measure.boundingBoxInFrame({ shape: tenBox(), frame: loose<Inputs.Base.Frame>(undefined) }));
            const nothing = thrownBy(() => occt.analysis.measure.boundingBoxInFrame({ shape: occt.shapes.compound.makeCompound({ shapes: [] }), frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } }));

            // Assert
            expect(noNormal.message).toBe("`frame` is not a frame: its `normal` has no length.");
            expect(missing.property).toBe("frame");
            expect(nothing.property).toBe("shape");
        });
    });

    describe("massProperties", () => {
        const weighed = (shape: TopoDS_Shape, density?: number): Inputs.Base.MassProperties => occt.analysis.measure.massProperties({ shape, density });
        const inertiaOfBox = (mass: number, [x, y, z]: Inputs.Base.Vector3, digits: number): Record<string, unknown> =>
            Object.fromEntries(Object.entries({ xx: y * y + z * z, yy: x * x + z * z, zz: x * x + y * y, xy: 0, xz: 0, yz: 0 }).map(([name, squares]) => [name, expect.closeTo(mass * squares / 12, digits)]));

        it("should give a box's volume, its mass by the density, its middle and its inertia about that middle", () => {
            // Arrange
            const box = occt.shapes.solid.createBox({ width: 2, length: 5, height: 3, center: [7, 8, 9], originOnCenter: true });

            // Act
            const result = weighed(box, 4);

            // Assert
            expect(result).toEqual({ volume: expect.closeTo(30, 9) as unknown, mass: expect.closeTo(120, 9) as unknown, center: close([7, 8, 9]), inertia: inertiaOfBox(120, [2, 3, 5], 6) });
        });

        it("should weigh a ball exactly, which no mesh of it does", () => {
            // Act
            const { mass, inertia } = weighed(occt.shapes.solid.createSphere({ radius: 3, center: [1, 2, 3] }));

            // Assert
            const exact = 4 / 3 * Math.PI * 27;
            expect(mass).toBeCloseTo(exact, 6);
            expect([inertia.xx, inertia.yy, inertia.zz, inertia.xy, inertia.xz, inertia.yz]).toEqual(close([...Array<number>(3).fill(2 / 5 * exact * 9), 0, 0, 0], 4));
        });

        it("should agree with the mesh of a turned block about the products of its inertia too", () => {
            // Arrange
            const box = occt.shapes.solid.createBox({ width: 2, length: 5, height: 3, center: [7, 8, 9], originOnCenter: true });
            const turned = occt.transforms.rotate({ shape: box, axis: [1, 2, 3], angle: 40 });
            const { mesh, transforms } = new BaseBitByBit();
            const standing = mesh.extrude({ outline: [[6, -11.5], [8, -11.5], [8, -6.5], [6, -6.5]], depth: 3 });
            const toBox = [...transforms.translationXYZ({ translation: [0, 6.5, 0] }), ...transforms.rotationCenterAxis({ center: [0, 0, 0], axis: [1, 2, 3], angle: 40 })];

            // Act
            const byShape = weighed(turned, 4);

            // Assert
            const byMesh = mesh.massProperties({ mesh: mesh.transformMesh({ mesh: standing, transformation: toBox }), density: 4 });
            const { xx, yy, zz, xy, xz, yz } = byMesh.inertia;
            expect(Math.abs(xy)).toBeGreaterThan(1);
            expect(byShape.center).toEqual(close(byMesh.center, 5));
            expect([byShape.inertia.xx, byShape.inertia.yy, byShape.inertia.zz, byShape.inertia.xy, byShape.inertia.xz, byShape.inertia.yz]).toEqual(close([xx, yy, zz, xy, xz, yz], 3));
        });

        it("should weigh the solids of a compound together and leave out what has no volume", () => {
            // Arrange
            const cube = (x: number): TopoDS_Shape => occt.shapes.solid.createBox({ width: 1, length: 1, height: 1, center: [x, 0, 0], originOnCenter: true });
            const face = occt.shapes.face.createRectangleFace({ width: 50, length: 50, center: [40, 0, 0], direction: [0, 1, 0] });
            const pair = occt.shapes.compound.makeCompound({ shapes: [cube(-2), cube(2), face] });

            // Act
            const { volume, center, inertia } = weighed(pair);

            // Assert
            expect(volume).toBeCloseTo(2, 9);
            expect(center).toEqual(close([0, 0, 0]));
            expect([inertia.xx, inertia.yy, inertia.zz]).toEqual(close([2 / 6, 2 / 6 + 8, 2 / 6 + 8], 6));
        });

        it("should weigh a part of a millimeter in a model in meters as it weighs a large one", () => {
            // Arrange
            const grain = occt.shapes.solid.createBox({ width: 0.002, length: 0.005, height: 0.003, center: [0.7, 0.8, 0.9], originOnCenter: true });

            // Act
            const { mass, center, inertia } = weighed(grain, 1e9);

            // Assert
            expect(mass).toBeCloseTo(30, 6);
            expect(center).toEqual(close([0.7, 0.8, 0.9]));
            expect(inertia).toEqual(inertiaOfBox(30, [0.002, 0.003, 0.005], 10));
        });

        it("should weigh a solid that is inside out like any other", () => {
            // Arrange
            const turnedOut = tenBox().Reversed();

            // Act
            const { volume, inertia } = weighed(turnedOut);

            // Assert
            expect(volume).toBeCloseTo(1000, 6);
            expect(inertia).toEqual(inertiaOfBox(1000, [10, 10, 10], 4));
        });

        it("should weigh each solid of a compound on its own, one that is inside out too", () => {
            // Arrange
            const cube = occt.shapes.solid.createBox({ width: 1, length: 1, height: 1, center: [0, 0, 0], originOnCenter: true });
            const bar = occt.shapes.solid.createBox({ width: 2, length: 1, height: 1, center: [10, 0, 0], originOnCenter: true }).Reversed();

            // Act
            const { volume, center, inertia } = weighed(occt.shapes.compound.makeCompound({ shapes: [cube, bar] }));

            // Assert
            const along = 1 / 6 + (20 / 3) ** 2 + 2 * 5 / 12 + 2 * (10 / 3) ** 2;
            expect(volume).toBeCloseTo(3, 9);
            expect(center).toEqual(close([20 / 3, 0, 0], 7));
            expect([inertia.xx, inertia.yy, inertia.zz]).toEqual(close([0.5, along, along], 5));
        });

        it("should leave out the room inside a hollow solid", () => {
            // Arrange
            const cube = (size: number): TopoDS_Shape => occt.shapes.solid.createBox({ width: size, length: size, height: size, center: [0, 0, 0], originOnCenter: true });
            const hollow = occt.booleans.difference({ shape: cube(4), shapes: [cube(2)], keepEdges: false });

            // Act
            const { volume, inertia } = weighed(hollow);

            // Assert
            const turned = 64 * 16 / 6 - 8 * 4 / 6;
            expect(volume).toBeCloseTo(56, 9);
            expect([inertia.xx, inertia.yy, inertia.zz]).toEqual(close([turned, turned, turned], 5));
        });

        it("should refuse what has no volume, a density that is not above zero and a missing shape", () => {
            // Arrange
            const face = occt.shapes.face.createRectangleFace({ width: 1, length: 1, center: [0, 0, 0], direction: [0, 1, 0] });

            // Act
            const flat = thrownBy(() => weighed(face));
            const weightless = thrownBy(() => weighed(tenBox(), 0));
            const missing = thrownBy(() => weighed(loose<TopoDS_Shape>(undefined)));

            // Assert
            expect(flat.message).toBe("`shape` holds no solid, so it has no volume to weigh.");
            expect(weightless.property).toBe("density");
            expect(missing.property).toBe("shape");
        });
    });

    describe("extrema", () => {
        it("should find a ball 4 from a box's face, each side's (u, v) as fractions of its face", () => {
            // Arrange
            const box = tenBox();
            const ball = occt.shapes.solid.createSphere({ radius: 1, center: [15, 5, 5] });

            // Act
            const pairs = occt.analysis.measure.extrema({ shapeA: box, shapeB: ball });

            // Assert
            expect(pairs).toHaveLength(1);
            const [pair] = pairs;
            expect(pair!.distance).toBeCloseTo(4, 9);
            expect(pair!.pointA).toEqual(close([10, 5, 5]));
            expect(pair!.pointB).toEqual(close([14, 5, 5]));
            expect([pair!.supportA, pair!.supportB]).toEqual([Inputs.OCCT.shapeTypeEnum.face, Inputs.OCCT.shapeTypeEnum.face]);
            expect(occt.shapes.face.getFaceCenterOfMass({ shape: occt.shapes.face.getFace({ shape: box, index: pair!.indexA }) })).toEqual(close([10, 5, 5]));
            expect(pair!.indexB).toBe(0);
            expect([pair!.uA, pair!.vA]).toEqual(close([0.5, 0.5]));
            expect([pair!.uB, pair!.vB]).toEqual(close([0.5, 0.5]));
        });

        it("should place each point on its face at the (u, v) it reports", () => {
            // Arrange
            const box = tenBox();
            const ball = occt.shapes.solid.createSphere({ radius: 1, center: [13, 2, 7] });

            // Act
            const [pair] = occt.analysis.measure.extrema({ shapeA: ball, shapeB: box });

            // Assert
            const ballFace = occt.shapes.face.getFace({ shape: ball, index: pair!.indexA });
            const boxFace = occt.shapes.face.getFace({ shape: box, index: pair!.indexB });
            expect(pair!.pointB).toEqual(close([10, 2, 7]));
            expect(occt.shapes.face.pointOnUV({ shape: ballFace, paramU: pair!.uA, paramV: pair!.vA })).toEqual(close(pair!.pointA));
            expect(occt.shapes.face.pointOnUV({ shape: boxFace, paramU: pair!.uB, paramV: pair!.vB })).toEqual(close(pair!.pointB));
        });

        it.each([
            { name: "running forward", center: [12, 12, 3] as Inputs.Base.Point3, nearest: [10, 10, 3], orientation: Inputs.OCCT.topAbsOrientationEnum.forward },
            { name: "running reversed", center: [-2, 12, 3] as Inputs.Base.Point3, nearest: [0, 10, 3], orientation: Inputs.OCCT.topAbsOrientationEnum.reversed },
        ])("should find a ball beside an edge $name nearest the edge, at a fraction along the edge as it runs", ({ center, nearest, orientation }) => {
            // Arrange
            const box = tenBox();
            const ball = occt.shapes.solid.createSphere({ radius: 1, center });

            // Act
            const [pair] = occt.analysis.measure.extrema({ shapeA: box, shapeB: ball });

            // Assert
            const edge = occt.shapes.edge.getEdge({ shape: box, index: pair!.indexA });
            const start = occt.shapes.edge.startPointOnEdge({ shape: edge });
            expect(occt.shapes.shape.getOrientation({ shape: edge })).toBe(orientation);
            expect(pair!.supportA).toBe(Inputs.OCCT.shapeTypeEnum.edge);
            expect(pair!.pointA).toEqual(close(nearest));
            expect(pair!.distance).toBeCloseTo(2 * Math.SQRT2 - 1, 9);
            expect(pair!.uA).toBeCloseTo(Math.hypot(nearest[0]! - start[0], nearest[1]! - start[1], nearest[2]! - start[2]) / 10, 9);
            expect(pair!.vA).toBe(0);
            expect(occt.shapes.edge.frameOnEdgeAtParam({ shape: edge, param: pair!.uA }).origin).toEqual(close(nearest));
        });

        it("should measure an edge given on its own at a fraction along it as it runs, the way it was turned", () => {
            // Arrange
            const line = occt.shapes.edge.line({ start: [0, 0, 0], end: [10, 0, 0] });
            const turned = occt.shapes.edge.reversedEdge({ shape: line });
            const vertex = occt.shapes.vertex.vertexFromPoint({ point: [3, 4, 0] });

            // Act
            const [forward] = occt.analysis.measure.extrema({ shapeA: line, shapeB: vertex });
            const [backward] = occt.analysis.measure.extrema({ shapeA: turned, shapeB: vertex });

            // Assert
            expect(forward!.pointA).toEqual(close([3, 0, 0]));
            expect([forward!.supportA, forward!.indexA, forward!.uA]).toEqual([Inputs.OCCT.shapeTypeEnum.edge, 0, expect.closeTo(0.3, 9)]);
            expect([forward!.supportB, forward!.indexB, forward!.uB, forward!.vB]).toEqual([Inputs.OCCT.shapeTypeEnum.vertex, 0, 0, 0]);
            expect(backward!.uA).toBeCloseTo(0.7, 9);
        });

        it("should report a box inside another as one pair on a vertex of the inner box, the outer's index -1", () => {
            // Arrange
            const outer = tenBox();
            const inner = occt.shapes.solid.createBox({ width: 2, length: 2, height: 2, center: [5, 5, 5], originOnCenter: true });

            // Act
            const pairs = occt.analysis.measure.extrema({ shapeA: outer, shapeB: inner });

            // Assert
            expect(pairs).toHaveLength(1);
            const [pair] = pairs;
            const vertex = occt.shapes.vertex.getVertices({ shape: inner })[pair!.indexB]!;
            expect(pair!.distance).toBe(0);
            expect([pair!.supportA, pair!.supportB]).toEqual([Inputs.OCCT.shapeTypeEnum.vertex, Inputs.OCCT.shapeTypeEnum.vertex]);
            expect(pair!.indexA).toBe(-1);
            expect(pair!.pointA).toEqual(close(pair!.pointB));
            expect(occt.shapes.vertex.vertexToPoint({ shape: vertex })).toEqual(close(pair!.pointB));
            expect([pair!.uA, pair!.vA, pair!.uB, pair!.vB]).toEqual([0, 0, 0, 0]);
        });

        it("should give every nearest pair between two boxes 2 apart", () => {
            // Arrange
            const left = tenBox();
            const right = occt.shapes.solid.createBox({ width: 10, length: 10, height: 10, center: [17, 5, 5], originOnCenter: true });

            // Act
            const pairs = occt.analysis.measure.extrema({ shapeA: left, shapeB: right });

            // Assert
            expect(pairs.length).toBeGreaterThan(1);
            pairs.forEach(pair => {
                expect(pair.distance).toBeCloseTo(2, 9);
                expect(pair.pointA[0]).toBeCloseTo(10, 9);
                expect([pair.pointB[0] - pair.pointA[0], pair.pointB[1] - pair.pointA[1], pair.pointB[2] - pair.pointA[2]]).toEqual(close([2, 0, 0]));
            });
        });

        it("should refuse missing shapes, and shapes whose distance cannot be measured", () => {
            // Arrange
            const empty = occt.shapes.compound.makeCompound({ shapes: [] });

            // Act
            const missingA = thrownBy(() => occt.analysis.measure.extrema({ shapeA: loose<TopoDS_Shape>(undefined), shapeB: tenBox() }));
            const missingB = thrownBy(() => occt.analysis.measure.extrema({ shapeA: tenBox(), shapeB: loose<TopoDS_Shape>(undefined) }));
            const unmeasurable = messageOf(() => occt.analysis.measure.extrema({ shapeA: empty, shapeB: tenBox() }));

            // Assert
            expect(missingA.property).toBe("shapeA");
            expect(missingB.property).toBe("shapeB");
            expect(unmeasurable).toBe("Standard_DomainError: ExtremaBetween: the distance could not be computed");
        });
    });
});
