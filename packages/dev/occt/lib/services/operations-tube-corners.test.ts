import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { BitbybitOcctModule, TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../api/inputs";
import type * as Models from "../api/models";
import { OCCTService } from "../occ-service";

type Point3 = Inputs.Base.Point3;
type Sweep = (shape: TopoDS_Wire, makeSolid?: boolean) => TopoDS_Shape;
type SweepWithHistory = (shape: TopoDS_Wire) => Models.OCCT.ShapeWithHistory<TopoDS_Shape>;

const RADIUS = 1;
const SIDES = 6;
const TRIHEDRON = { trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal, forceApproxC1: false };
const AREA = { tube: Math.PI, bar: SIDES * Math.sin(2 * Math.PI / SIDES) / 2 };
const AROUND = { tube: 2 * Math.PI, bar: SIDES };
const FACES_AROUND = { tube: 1, bar: SIDES };
const KINDS = ["tube", "bar"] as const;

const degreesOn = (degrees: number): Point3 => [30 + 20 * Math.cos(degrees * Math.PI / 180), 20 * Math.sin(degrees * Math.PI / 180), 0];

const PATHS: readonly { what: string; points: Point3[]; length: number }[] = [
    { what: "a right angle", points: [[0, 0, 0], [30, 0, 0], [30, 20, 0]], length: 50 },
    { what: "right angles in space", points: [[0, 0, 0], [20, 0, 0], [20, 20, 0], [20, 20, 20]], length: 60 },
    { what: "a turn of 130 degrees", points: [[0, 0, 0], [30, 0, 0], degreesOn(130)], length: 50 },
    { what: "a turn of one degree", points: [[0, 0, 0], [30, 0, 0], degreesOn(1)], length: 50 },
    { what: "a closed frame", points: [[0, 0, 0], [15, 0, 0], [15, 20, 0], [-15, 20, 0], [-15, 0, 0], [0, 0, 0]], length: 100 },
];

describe("round tubes and bars along a path with sharp corners", () => {
    let occ: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        occ = await createBitbybitOcct();
        occt = new OCCTService(occ);
    }, 120_000);

    const polyline = (points: Point3[]): TopoDS_Wire => occt.shapes.wire.createPolylineWire({ points });
    const sweeps: Record<typeof KINDS[number], Sweep> = {
        tube: (shape, makeSolid = true) => occt.operations.pipeWireCylindrical({ shape, radius: RADIUS, makeSolid, ...TRIHEDRON }),
        bar: (shape, makeSolid = true) => occt.operations.pipePolylineWireNGon({ shape, radius: RADIUS, nrCorners: SIDES, makeSolid, ...TRIHEDRON }),
    };
    const sweepsWithHistory: Record<typeof KINDS[number], SweepWithHistory> = {
        tube: shape => occt.operations.pipeWireCylindricalWithHistory({ shape, radius: RADIUS, makeSolid: true, ...TRIHEDRON }),
        bar: shape => occt.operations.pipePolylineWireNGonWithHistory({ shape, radius: RADIUS, nrCorners: SIDES, makeSolid: true, ...TRIHEDRON }),
    };
    const isValid = (shape: TopoDS_Shape): boolean => occt.shapeFix.isValid({ shape });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const areaOf = (shape: TopoDS_Shape): number => occt.shapes.shell.getShellSurfaceArea({ shape });
    const areaOfFaces = (shape: TopoDS_Shape, faces: readonly number[]): number => {
        const areas = occt.shapes.face.getFacesAreas({ shapes: occt.shapes.face.getFaces({ shape }) });
        return faces.reduce((sum, face) => sum + areas[face]!, 0);
    };
    const piecesOf = (path: TopoDS_Wire): number[] => occt.shapes.edge.getEdgesLengths({ shapes: occt.shapes.edge.getEdges({ shape: path }) });
    const facesOf = (shape: TopoDS_Shape): number => occt.shapes.face.getFaces({ shape }).length;
    const helix = (turns: number, perTurn: number): Point3[] => Array.from({ length: turns * perTurn + 1 }, (_, point) => {
        const angle = 2 * Math.PI * point / perTurn;
        return [20 * Math.cos(angle), 20 * Math.sin(angle), 5 * point / perTurn];
    });
    const lineTo = (...pieces: TopoDS_Shape[]): TopoDS_Wire => occt.shapes.wire.combineEdgesAndWiresIntoAWire({
        shapes: [occt.shapes.edge.line({ start: [0, 0, 0], end: [30, 0, 0] }), ...pieces],
    });
    const arcTo = (middle: Point3, end: Point3): TopoDS_Shape => occt.shapes.edge.arcThroughThreePoints({ start: [30, 0, 0], middle, end });
    const lineToArc = (): TopoDS_Wire => lineTo(arcTo([30 + 20 * (1 - Math.SQRT1_2), 20 * Math.SQRT1_2, 0], [50, 20, 0]));
    const lineToArcOutOfPlane = (): TopoDS_Wire => lineTo(arcTo([30, 20 * Math.SQRT1_2, 20 * (1 - Math.SQRT1_2)], [30, 20, 20]));
    const lineToLongArc = (): TopoDS_Wire => lineTo(arcTo([50 + 20 * Math.SQRT1_2, 20 * Math.SQRT1_2, 0], [50, -20, 0]));
    const liftedArcToLine = (): TopoDS_Wire => {
        const lifted = (angle: number): Point3 => [4 * Math.sin(angle), 4 * (1 - Math.cos(angle)) * Math.cos(0.5), 4 * (1 - Math.cos(angle)) * Math.sin(0.5)];
        const [start, middle, corner] = [0, Math.PI / 6, Math.PI / 3].map(lifted) as [Point3, Point3, Point3];
        const end: Point3 = [corner[0] + 2.25, corner[1] + 3.42, corner[2] + 2.03];
        return occt.shapes.wire.combineEdgesAndWiresIntoAWire({
            shapes: [occt.shapes.edge.arcThroughThreePoints({ start, middle, end: corner }), occt.shapes.edge.line({ start: corner, end })],
        });
    };
    const lineAndArcBack = (): TopoDS_Wire => lineTo(arcTo([15, 15, 0], [0, 0, 0]));
    const lineToSpline = (): TopoDS_Wire => lineTo(occt.shapes.wire.interpolatePoints({ points: [[30, 0, 0], [33, 10, 1], [38, 19, 3], [46, 26, 5]], periodic: false, tolerance: 1e-7 }));
    const CURVED: readonly { what: string; path: () => TopoDS_Wire }[] = [
        { what: "an arc in the plane of the corner", path: lineToArc },
        { what: "an arc that leaves the plane of the corner", path: lineToArcOutOfPlane },
        { what: "an arc of three quarters of a turn", path: lineToLongArc },
        { what: "a spline", path: lineToSpline },
    ];
    const lengthOf = (path: TopoDS_Wire): number => occt.shapes.wire.getWireLength({ shape: path });
    const codeOf = (act: () => unknown): unknown => {
        try {
            return act();
        } catch (error) {
            return (error as { code: string }).code;
        }
    };

    it.each(PATHS.flatMap(path => KINDS.map(kind => ({ ...path, kind }))))("should keep a $kind as thick after $what as before it, as a solid and as a shell", ({ points, length, kind }) => {
        // Arrange
        const path = polyline(points);

        // Act
        const [solid, shell] = [true, false].map(makeSolid => sweeps[kind](path, makeSolid)) as [TopoDS_Shape, TopoDS_Shape];

        // Assert
        expect([solid, shell].map(isValid)).toEqual([true, true]);
        expect(volumeOf(solid)).toBeCloseTo(AREA[kind] * length, 4);
        expect(areaOf(shell)).toBeCloseTo(AROUND[kind] * length, 4);
    });

    it("should measure no distance from the corners of a round tube to the walls that meet there", () => {
        // Arrange
        const { face, edge } = occt.shapes;
        const walls = face.getFaces({ shape: sweeps.tube(polyline(PATHS[1]!.points)) });

        // Act
        const distances = walls.flatMap(wall => edge.getEdges({ shape: wall }).flatMap(side => occt.operations.distancesToShapeFromPoints({
            shape: wall,
            points: edge.divideEdgeByParamsToPoints({ shape: side, nrOfDivisions: 12, removeStartPoint: false, removeEndPoint: false }),
        })));

        // Assert
        expect(Math.max(...distances)).toBeLessThan(1e-6);
    });

    it.each(KINDS)("should sweep a %s along a finely drawn curve", kind => {
        // Arrange
        const points = helix(2, 100);

        // Act
        const shape = sweeps[kind](polyline(points));

        // Assert
        const length = 2 * 100 * Math.hypot(...[0, 1, 2].map(axis => points[1]![axis]! - points[0]![axis]!));
        expect(isValid(shape)).toBe(true);
        expect(volumeOf(shape) / (AREA[kind] * length)).toBeCloseTo(1, 5);
        expect(facesOf(shape)).toBe(200 * FACES_AROUND[kind] + 2);
    });

    it.each(KINDS)("should name the walls of every leg of a %s, the outline at every vertex and the two caps", kind => {
        // Act
        const { shape, history } = sweepsWithHistory[kind](polyline(PATHS[1]!.points));

        // Assert
        const around = FACES_AROUND[kind];
        const named = [...history.facesFromEdges.flat(), ...history.firstFaces, ...history.lastFaces];
        expect(history.facesFromEdges.map(walls => walls.length)).toEqual([around, around, around]);
        expect(new Set(history.edgesFromVertices.map(outline => outline.length))).toEqual(new Set([around]));
        expect(new Set(history.edgesFromVertices.map(outline => outline.join())).size).toBe(4);
        expect(history.firstFaces).toEqual([0]);
        expect(history.lastFaces).toEqual([3 * around + 1]);
        expect(named.sort((one, other) => one - other)).toEqual(Array.from({ length: facesOf(shape) }, (_, face) => face));
    });

    it("should number the faces of a bar as the kernel's plain sweep of its outline does", () => {
        // Arrange
        const path = polyline(PATHS[0]!.points);
        const outline = occt.shapes.wire.reversedWire({ shape: occt.shapes.wire.createNGonWire({ radius: RADIUS, center: [0, 0, 0], direction: [1, 0, 0], nrCorners: SIDES }) });
        const maker = new occ.BRepOffsetAPI_MakePipe(path, occt.shapes.face.createFaceFromWire({ shape: outline, planar: true }), occ.GeomFill_Trihedron.IsConstantNormal, false);
        const middlesOf = (shape: TopoDS_Shape): Point3[] => occt.shapes.face.getFacesCentersOfMass({ shapes: occt.shapes.face.getFaces({ shape }) });

        const nearestTo = (point: Point3, others: Point3[]): number => {
            const distances = others.map(other => Math.hypot(...point.map((value, axis) => value - other[axis]!)));
            return distances.indexOf(Math.min(...distances));
        };

        // Act
        const [middles, plain] = [sweeps.bar(path), maker.Shape()].map(middlesOf) as [Point3[], Point3[]];

        // Assert
        maker.delete();
        expect(middles.map(point => nearestTo(point, plain))).toEqual(plain.map((_, face) => face));
    });

    it.each(CURVED.flatMap(({ what, path }) => KINDS.map(kind => ({ what, path, kind }))))("should keep a $kind as thick past the corner where a line meets $what, and leave its walls open when asked", ({ path, kind }) => {
        // Arrange
        const along = path();

        // Act
        const [solid, shell] = [true, false].map(makeSolid => sweeps[kind](along, makeSolid)) as [TopoDS_Shape, TopoDS_Shape];

        // Assert
        const { SOLID, SHELL } = occ.TopAbs_ShapeEnum;
        expect([solid.ShapeType(), shell.ShapeType()]).toEqual([SOLID, SHELL]);
        expect([solid, shell].map(isValid)).toEqual([true, true]);
        expect(volumeOf(solid) / (AREA[kind] * lengthOf(along))).toBeCloseTo(1, 2);
        expect(facesOf(solid) - facesOf(shell)).toBe(2);
        expect(areaOf(solid) - areaOf(shell)).toBeCloseTo(2 * AREA[kind], 4);
    });

    it.each(CURVED.slice(0, 3))("should name every face of a tube past the corner where a line meets $what, by the piece of the path it runs along", ({ path }) => {
        // Arrange
        const along = path();

        // Act
        const { shape, history } = sweepsWithHistory.tube(along);

        // Assert
        const named = [...history.facesFromEdges.flat(), ...history.facesFromVertices.flat(), ...history.firstFaces, ...history.lastFaces];
        const areaAlong = (piece: number): number => areaOfFaces(shape, history.facesFromEdges[piece]!) / (AROUND.tube * piecesOf(along)[piece]!);
        expect([history.facesFromEdges.length, history.facesFromVertices.length, history.firstFaces.length, history.lastFaces.length]).toEqual([2, 4, 1, 1]);
        expect(new Set(named)).toEqual(new Set(Array.from({ length: facesOf(shape) }, (_, face) => face)));
        expect([areaAlong(0), areaAlong(1)]).toEqual([expect.closeTo(1, 1), expect.closeTo(1, 1)]);
    });

    it("should leave a tube open where an arc hardly turns into a line, and name the wall of each", () => {
        // Arrange
        const path = liftedArcToLine();

        // Act
        const { shape, history } = occt.operations.pipeWireCylindricalWithHistory({ shape: path, radius: RADIUS, makeSolid: false, ...TRIHEDRON });

        // Assert
        const walls = history.facesFromEdges.map(faces => areaOfFaces(shape, faces));
        expect(isValid(shape)).toBe(true);
        expect(occt.shapes.shape.isClosed({ shape })).toBe(false);
        expect(walls.map((area, piece) => area / (AROUND.tube * piecesOf(path)[piece]!))).toEqual([expect.closeTo(1, 1), expect.closeTo(1, 1)]);
        expect([history.firstFaces, history.lastFaces]).toEqual([[], []]);
    });

    it("should close the walls of a tube on themselves along a closed path with an arc in it", () => {
        // Arrange
        const path = lineAndArcBack();

        // Act
        const [solid, shell] = [true, false].map(makeSolid => sweeps.tube(path, makeSolid)) as [TopoDS_Shape, TopoDS_Shape];

        // Assert
        expect([solid, shell].map(isValid)).toEqual([true, true]);
        expect(occt.shapes.shape.isClosed({ shape: shell })).toBe(true);
        expect(volumeOf(solid) / (AREA.tube * lengthOf(path))).toBeCloseTo(1, 1);
        expect(areaOf(shell)).toBeCloseTo(areaOf(solid), 6);
    });

    it.each([
        { what: "in the middle", points: [[0, 0, 0], [20, 0, 0], [20.03, 0.04, 0], [20.03, 15, 0]] },
        { what: "at the start", points: [[-0.01, 0.02, 0], [0, 0, 0], [20, 0, 0], [20, 15, 0]] },
        { what: "at the end", points: [[0, 0, 0], [20, 0, 0], [20, 15, 0], [20.01, 15.01, 0.01]] },
    ] satisfies { what: string; points: Point3[] }[])("should carry a tube, a bar and a pipe past a piece $what too short to see", ({ points }) => {
        // Arrange
        const path = polyline(points);
        const square = occt.shapes.wire.createSquareWire({ size: 2, center: points[0]!, direction: [0, 1, 2].map(axis => points[1]![axis]! - points[0]![axis]!) as Point3 });

        // Act
        const swept = [sweeps.tube(path), sweeps.bar(path), occt.operations.pipe({ shape: path, shapes: [square] })];

        // Assert
        expect(swept.map(isValid)).toEqual([true, true, true]);
        expect(swept.map(shape => volumeOf(shape) / lengthOf(path))).toEqual([AREA.tube, AREA.bar, 4].map(area => expect.closeTo(area, 1)));
    });

    it.each([1, -1])("should bend a tube round the bend radius where a line meets an arc, with the arc turning to the side %d", (side) => {
        // Arrange
        const [line, arc, bend] = [20, 15, 3];
        const middle = arc * Math.SQRT1_2;
        const path = occt.shapes.wire.combineEdgesAndWiresIntoAWire({
            shapes: [
                occt.shapes.edge.line({ start: [0, 0, 0], end: [line, 0, 0] }),
                occt.shapes.edge.arcThroughThreePoints({ start: [line, 0, 0], middle: [line - side * (arc - middle), middle, 0], end: [line - side * arc, arc, 0] }),
            ],
        });
        const trimmed = Math.asin(bend / (arc - side * bend));
        const run = Math.sqrt((arc - side * bend) ** 2 - bend ** 2) - arc;
        const bentLength = line + side * run + bend * (Math.PI / 2 + side * trimmed) + arc * (Math.PI / 2 - trimmed);

        // Act
        const { shape, history } = occt.operations.pipeWireCylindricalWithHistory({ shape: path, radius: RADIUS, makeSolid: true, bendRadius: bend, ...TRIHEDRON });

        // Assert
        expect(isValid(shape)).toBe(true);
        expect(facesOf(shape)).toBe(5);
        expect(volumeOf(shape) / (AREA.tube * bentLength)).toBeCloseTo(1, 6);
        expect(history.facesFromEdges.map(faces => faces.length)).toEqual([1, 1]);
        expect(new Set(history.facesFromVertices.flat()).size).toBe(1);
    });

    it("should say when a straight piece is too short for the corners at its ends, for a tube, a bar and a pipe", () => {
        // Arrange
        const step = (height: number): TopoDS_Wire => polyline([[0, 0, 0], [20, 0, 0], [20, height, 0], [0, height, 0]]);
        const circle = occt.shapes.wire.createCircleWire({ radius: RADIUS, center: [0, 0, 0], direction: [1, 0, 0] });
        const ways: ((path: TopoDS_Wire) => TopoDS_Shape)[] = [sweeps.tube, sweeps.bar, path => occt.operations.pipe({ shape: path, shapes: [circle] })];

        // Act
        const refusals = ways.map(sweep => codeOf(() => sweep(step(0.9 * 2 * RADIUS * Math.sin(Math.PI / 3)))));
        const swept = ways.map(sweep => sweep(step(1.01 * 2 * RADIUS)));

        // Assert
        expect(refusals).toEqual(["occt.pipe.pieceTooShort", "occt.pipe.pieceTooShort", "occt.pipe.pieceTooShort"]);
        expect(swept.map(isValid)).toEqual([true, true, true]);
    });
});
