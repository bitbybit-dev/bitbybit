import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../api/inputs";
import type * as Models from "../api/models";
import { OCCTService } from "../occ-service";

type Point3 = Inputs.Base.Point3;

describe("sweeps and lofts of faces", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const UP: Point3 = [0, 0, 1];
    const squareAt = (center: Point3, size: number, direction = UP): TopoDS_Wire => occt.shapes.wire.createSquareWire({ size, center, direction });
    const circleAt = (center: Point3, radius: number, direction = UP): TopoDS_Wire => occt.shapes.wire.createCircleWire({ radius, center, direction });
    const faceOf = (...shapes: TopoDS_Wire[]): TopoDS_Face => occt.shapes.face.createFaceFromWires({ shapes, planar: true });
    const polyline = (...points: Point3[]): TopoDS_Wire => occt.shapes.wire.createPolylineWire({ points });
    const compoundOf = (...shapes: TopoDS_Shape[]): TopoDS_Shape => occt.shapes.compound.makeCompound({ shapes });
    const volumesOf = (shape: TopoDS_Shape): number[] => occt.shapes.solid.getSolidsVolumes({ shapes: occt.shapes.solid.getSolids({ shape }) });
    const facesOf = (shape: TopoDS_Shape): number => occt.shapes.face.getFaces({ shape }).length;
    const heightsOf = (shape: TopoDS_Shape, faces: readonly number[]): number[] => faces.map(index => occt.shapes.face.getFaceCenterOfMass({ shape: occt.shapes.face.getFace({ shape, index }) })[2]);
    const areaOf = (shape: TopoDS_Shape, faces: readonly number[]): number => faces.reduce((area, index) => area + occt.shapes.face.getFaceArea({ shape: occt.shapes.face.getFace({ shape, index }) }), 0);
    const expectNumbered = ({ facesFromEdges, firstFaces, lastFaces }: Models.OCCT.ShapeHistory, faces: number): void => {
        expect([...facesFromEdges.flat(), ...firstFaces, ...lastFaces].sort((one, other) => one - other)).toEqual(Array.from({ length: faces }, (_, face) => face));
    };

    describe("pipe", () => {
        const upward = (): TopoDS_Wire => polyline([0, 0, 0], [0, 0, 20]);

        it("should keep the holes of a face, whichever wire of it is the outline", () => {
            // Arrange
            const profile = faceOf(squareAt([0, 0, 0], 10), circleAt([2, 0, 0], 1), squareAt([-2, 0, 0], 2));

            // Act
            const { shape, histories } = occt.operations.pipeWithHistory({ shape: upward(), shapes: [profile] });

            // Assert
            const area = 100 - Math.PI - 4;
            expect(volumesOf(shape)).toEqual([expect.closeTo(area * 20, 6)]);
            expect(volumesOf(occt.operations.pipe({ shape: upward(), shapes: [profile] }))).toEqual([expect.closeTo(area * 20, 6)]);
            expect(facesOf(shape)).toBe(4 + 1 + 4 + 2);
            expectNumbered(histories[0]!, 11);
            expect(heightsOf(shape, histories[0]!.firstFaces)).toEqual([expect.closeTo(0, 6)]);
            expect(heightsOf(shape, histories[0]!.lastFaces)).toEqual([expect.closeTo(20, 6)]);
            expect(areaOf(shape, histories[0]!.lastFaces)).toBeCloseTo(area, 6);
        });

        it("should say which edge of the face each side came from, holes included", () => {
            // Arrange
            const profile = faceOf(squareAt([0, 0, 0], 10), circleAt([2, 0, 0], 1));
            const lengths = occt.shapes.edge.getEdges({ shape: profile }).map(shape => occt.shapes.edge.getEdgeLength({ shape }));

            // Act
            const { shape, histories } = occt.operations.pipeWithHistory({ shape: upward(), shapes: [profile] });

            // Assert
            expect(histories[0]!.facesFromEdges.map(faces => areaOf(shape, faces))).toEqual(lengths.map(length => expect.closeTo(length * 20, 6)));
        });

        it("should sweep every face of a compound as a solid of its own", () => {
            // Arrange
            const profile = compoundOf(faceOf(squareAt([0, 0, 0], 10), circleAt([0, 0, 0], 3)), faceOf(circleAt([20, 0, 0], 2)));

            // Act
            const { shape, histories } = occt.operations.pipeWithHistory({ shape: upward(), shapes: [profile] });

            // Assert
            expect(volumesOf(shape)).toEqual([expect.closeTo((100 - 9 * Math.PI) * 20, 6), expect.closeTo(4 * Math.PI * 20, 6)]);
            expectNumbered(histories[0]!, 7 + 3);
            expect(histories[0]!.firstFaces).toHaveLength(2);
        });

        it("should tell the outline from a hole drawn as a spline, whose loose bounds reach past it", () => {
            // Arrange
            const hole = occt.shapes.wire.interpolatePoints({ points: [[4.5, 0, 0], [0, 4.5, 0], [-4.5, 0, 0], [0, -4.5, 0]], periodic: true, tolerance: 1e-7 });
            const area = 100 - occt.shapes.face.getFaceArea({ shape: faceOf(hole) });

            // Act
            const shape = occt.operations.pipe({ shape: upward(), shapes: [faceOf(squareAt([0, 0, 0], 10), hole)] });

            // Assert
            expect(volumesOf(shape)).toEqual([expect.closeTo(area * 20, 5)]);
        });

        it.each([0, 2e-5, 0.1, 1])("should keep each hole in its outline on a path that comes back beside its start, with the profile %s below it", below => {
            // Arrange
            const path = polyline([0, 0, 0], [0, 0, 20], [20, 0, 20], [20, 0, 0]);
            const profile = faceOf(squareAt([0, 0, -below], 6), circleAt([1, 1, -below], 1));

            // Act
            const { shape, histories } = occt.operations.pipeWithHistory({ shape: path, shapes: [profile] });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumesOf(shape)).toEqual([expect.closeTo(36 * 60 - Math.PI * 56, 2)]);
            expect(heightsOf(shape, [...histories[0]!.firstFaces, ...histories[0]!.lastFaces])).toEqual([expect.closeTo(-below, 6), expect.closeTo(below, 6)]);
        });

        it("should keep two outlines beside the path as far apart along all of it", () => {
            // Arrange
            const path = polyline([0, 0, 0], [0, 0, 20], [20, 0, 20], [20, 0, 0]);
            const profile = compoundOf(faceOf(squareAt([0, 6, 0], 2)), faceOf(squareAt([0, -6, 0], 2)));

            // Act
            const shape = occt.operations.pipe({ shape: path, shapes: [profile] });

            // Assert
            const { min, max } = occt.analysis.measure.tightBoundingBox({ shape });
            expect(volumesOf(shape)).toEqual([expect.closeTo(240, 4), expect.closeTo(240, 4)]);
            expect([...min, ...max]).toEqual([-1, -7, 0, 21, 7, 21].map(side => expect.closeTo(side, 3)));
        });

        it("should leave a hollow all along a closed path", () => {
            // Arrange
            const path = circleAt([0, 0, 0], 50);
            const profile = faceOf(circleAt([50, 0, 0], 5, [0, 1, 0]), circleAt([50, 0, 0], 3, [0, 1, 0]));

            // Act
            const { shape, histories } = occt.operations.pipeWithHistory({ shape: path, shapes: [profile] });

            // Assert
            expect(volumesOf(shape)).toEqual([expect.closeTo((25 - 9) * Math.PI * 100 * Math.PI, 0)]);
            expect([histories[0]!.firstFaces, histories[0]!.lastFaces]).toEqual([[], []]);
        });
    });

    describe("loft", () => {
        const frame = (z: number, outer: number, hole: number): TopoDS_Face => faceOf(squareAt([0, 0, z], outer), squareAt([0, 0, z], hole));

        it("should run a hole through every section that has one", () => {
            // Arrange
            const sections = [frame(0, 10, 4), frame(10, 6, 2)];

            // Act
            const { shape, histories } = occt.operations.loftWithHistory({ shapes: sections, makeSolid: true });

            // Assert
            const cone = (low: number, high: number): number => (10 / 3) * (low * low + low * high + high * high);
            expect(volumesOf(shape)).toEqual([expect.closeTo(cone(10, 6) - cone(4, 2), 4)]);
            expect(volumesOf(occt.operations.loft({ shapes: sections, makeSolid: true }))).toEqual([expect.closeTo(cone(10, 6) - cone(4, 2), 4)]);
            expect(histories.map(({ firstFaces, lastFaces }) => [firstFaces.length, lastFaces.length])).toEqual([[1, 0], [0, 1]]);
            expect(areaOf(shape, histories[0]!.firstFaces)).toBeCloseTo(100 - 16, 6);
            expect(areaOf(shape, histories[1]!.lastFaces)).toBeCloseTo(36 - 4, 6);
            expect(histories[0]!.facesFromEdges).toEqual(histories[1]!.facesFromEdges);
        });

        const TILT = Math.PI / 6;
        const flipped: Point3 = [0, 0, -1];
        const corners = (z: number, first: number, step: number): TopoDS_Wire => {
            const square: Point3[] = [[-5, -5, z], [5, -5, z], [5, 5, z], [-5, 5, z]];
            return polyline(...[0, 1, 2, 3, 4].map(at => square[(first + step * at + 8) % 4]!));
        };

        it.each<{ what: string; top: () => TopoDS_Face }>([
            { what: "facing the other way", top: () => faceOf(squareAt([0, 0, 10], 10, flipped)) },
            { what: "drawn the other way round", top: () => faceOf(corners(10, 0, -1)) },
            { what: "started from the opposite corner", top: () => faceOf(corners(10, 2, 1)) },
            { what: "started from the next corner, the other way round", top: () => faceOf(corners(10, 1, -1)) },
        ])("should line up a section $what with the first", ({ top }) => {
            // Act
            const { shape, histories } = occt.operations.loftWithHistory({ shapes: [faceOf(corners(0, 0, 1)), top()], makeSolid: true });

            // Assert
            expect(volumesOf(shape)).toEqual([expect.closeTo(1000, 4)]);
            expect(facesOf(shape)).toBe(6);
            expect(new Set(histories.flatMap(({ facesFromEdges, firstFaces, lastFaces }) => [...facesFromEdges.flat(), ...firstFaces, ...lastFaces])).size).toBe(6);
        });

        it.each([1e-17, 1e-12, 1e-6])("should line up sections whose planes lean apart by no more than %s", lean => {
            // Arrange
            const leaning = faceOf(squareAt([0, 0, 10], 10, [lean, 0, 1]));

            // Act
            const shape = occt.operations.loft({ shapes: [faceOf(corners(0, 0, 1)), leaning], makeSolid: true });

            // Assert
            expect(volumesOf(shape)).toEqual([expect.closeTo(1000, 3)]);
        });

        it("should line up round sections on planes that tilt from one to the next, without a pinch", () => {
            // Arrange
            const tilted = (turn: number): TopoDS_Face => faceOf(circleAt([0, 0, 0], 5, [Math.sin(TILT) * Math.cos(turn), Math.sin(TILT) * Math.sin(turn), Math.cos(TILT)]));
            const lifted = (face: TopoDS_Face): TopoDS_Shape => occt.transforms.translate({ shape: face, translation: [0, 0, 40] });

            // Act
            const volumes = [0, 1, 2, 3, 4].map(turn => volumesOf(occt.operations.loft({ shapes: [faceOf(circleAt([0, 0, 0], 5)), lifted(tilted(turn))], makeSolid: true }))[0]! / (25 * Math.PI * 40));

            // Assert
            expect(volumes.every(share => share > 0.9 && share < 1.01)).toBe(true);
        });

        it.each<{ what: string; top: () => TopoDS_Shape }>([
            { what: "its holes listed the other way round", top: () => compoundOf(faceOf(squareAt([0, 0, 10], 20), circleAt([5, 0, 10], 2), circleAt([-5, 0, 10], 1)), faceOf(squareAt([30, 0, 10], 4))) },
            { what: "its outlines listed the other way round", top: () => compoundOf(faceOf(squareAt([30, 0, 10], 4)), faceOf(squareAt([0, 0, 10], 20), circleAt([-5, 0, 10], 1), circleAt([5, 0, 10], 2))) },
        ])("should run each hole and outline to the one in its place, in a section with $what", ({ top }) => {
            // Arrange
            const bottom = compoundOf(faceOf(squareAt([0, 0, 0], 20), circleAt([-5, 0, 0], 1), circleAt([5, 0, 0], 2)), faceOf(squareAt([30, 0, 0], 4)));

            // Act
            const shape = occt.operations.loft({ shapes: [bottom, top()], makeSolid: true });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumesOf(shape)).toEqual([expect.closeTo((400 - 5 * Math.PI) * 10, 4), expect.closeTo(160, 4)]);
        });

        it.each([[1, 3], [1, -3], [-1, 3], [-1, -3]] as const)("should turn a duct a quarter without a twist, each hole running to the one in its place: facing %s, its first hole at %s", (facing, first) => {
            // Arrange
            const sideways: Point3 = [facing, 0, 0];
            const start = faceOf(squareAt([0, 0, 0], 10), circleAt([0, 3, 0], 1), circleAt([0, -3, 0], 1));
            const end = faceOf(squareAt([20, 0, 20], 10, sideways), circleAt([20, first, 20], 1, sideways), circleAt([20, -first, 20], 1, sideways));

            // Act
            const { shape, histories } = occt.operations.loftWithHistory({ shapes: [start, end], makeSolid: true });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumesOf(shape)).toEqual([expect.closeTo((100 - 2 * Math.PI) * 20, 4)]);
            expect(new Set(histories[1]!.facesFromEdges.flat())).toEqual(new Set(histories[0]!.facesFromEdges.flat()));
        });

        it("should say which edge of a section each side came from, whichever corner that section starts at", () => {
            // Arrange
            const top = faceOf(polyline([4, 2, 10], [-4, 2, 10], [-4, -2, 10], [4, -2, 10], [4, 2, 10]));
            const lengths = occt.shapes.edge.getEdges({ shape: top }).map(shape => occt.shapes.edge.getEdgeLength({ shape }));

            // Act
            const { shape, histories } = occt.operations.loftWithHistory({ shapes: [faceOf(polyline([-4, -2, 0], [4, -2, 0], [4, 2, 0], [-4, 2, 0], [-4, -2, 0])), top], makeSolid: true });

            // Assert
            expect(volumesOf(shape)).toEqual([expect.closeTo(320, 4)]);
            expect(histories[1]!.facesFromEdges.map(faces => areaOf(shape, faces))).toEqual(lengths.map(length => expect.closeTo(length * 10, 4)));
        });

        it("should give an open skin through each outline when no solid is asked for", () => {
            // Act
            const { shape, histories } = occt.operations.loftWithHistory({ shapes: [frame(0, 10, 4), frame(10, 10, 4)], makeSolid: false });

            // Assert
            expect(volumesOf(shape)).toEqual([]);
            expect(facesOf(shape)).toBe(8);
            expect(areaOf(shape, histories[0]!.facesFromEdges.flat())).toBeCloseTo(4 * (100 + 40), 6);
        });

        it("should loft from a face to a wire, which has no hole either", () => {
            // Act
            const shape = occt.operations.loft({ shapes: [faceOf(squareAt([0, 0, 0], 10)), squareAt([0, 0, 5], 10)], makeSolid: true });

            // Assert
            expect(volumesOf(shape)).toEqual([expect.closeTo(500, 4)]);
        });

        it.each<{ what: string; second: () => TopoDS_Shape }>([
            { what: "fewer holes", second: () => faceOf(squareAt([0, 0, 10], 10)) },
            { what: "more outlines", second: () => compoundOf(frame(10, 10, 4), faceOf(squareAt([20, 0, 10], 4))) },
        ])("should refuse a section of $what than the first", ({ second }) => {
            // Act
            const act = (): TopoDS_Shape => occt.operations.loft({ shapes: [frame(0, 10, 4), second()], makeSolid: true });

            // Assert
            expect(act).toThrow("`shapes` holds profiles that do not pair up: the one at position 1 has not as many holes or separate outlines as the first. Give each profile the same number of them.");
        });
    });

    it("should refuse a face that is not flat, and say to pass its outline instead", () => {
        // Arrange
        const dome = occt.shapes.face.getFace({ shape: occt.shapes.solid.createSphere({ radius: 5, center: [0, 0, 0] }), index: 0 });
        const shapes = [dome, faceOf(squareAt([0, 0, 20], 4))];

        // Act
        const acts = [(): unknown => occt.operations.loft({ shapes, makeSolid: true }), (): unknown => occt.operations.pipe({ shape: polyline([0, 0, 0], [0, 0, 20]), shapes: [dome] })];

        // Assert
        acts.forEach(act => { expect(act).toThrow("`shapes` holds a face at position 0 that is not flat, and a sweep or loft of faces takes flat ones. Pass its outline as a wire instead."); });
    });

    it("should refuse a loose wire beside faces instead of leaving it out", () => {
        // Arrange
        const mixed = compoundOf(faceOf(squareAt([0, 0, 0], 4)), circleAt([10, 0, 0], 2));

        // Act
        const act = (): unknown => occt.operations.pipe({ shape: polyline([0, 0, 0], [0, 0, 20]), shapes: [mixed] });

        // Assert
        expect(act).toThrow("`shapes` holds a compound at position 0 with loose wires or edges beside its faces. Make a face of each wire, or pass the wires on their own.");
    });

    it("should still refuse a profile that is a solid, not faces laid out flat", () => {
        // Arrange
        const box = occt.shapes.solid.createBox({ width: 4, length: 4, height: 4, center: [0, 0, 0] });

        // Act
        const act = (): TopoDS_Shape => occt.operations.loft({ shapes: [box, squareAt([0, 0, 10], 4)], makeSolid: true });

        // Assert
        expect(act).toThrow("`shapes` holds a solid at position 0, and a loft runs only through wires, edges and faces.");
    });
});
