import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../api/inputs";
import { turningPath } from "../__test__/turning-path";
import type { PathStep } from "../__test__/turning-path-types";
import { OCCTService } from "../occ-service";

type Point3 = Inputs.Base.Point3;

const LEG = 30;
const ACROSS: Point3 = [1, 0, 0];
const HALF_CIRCLE = 20 * Math.PI;
const WIDENING = (2 * 2 + 2 * 3 + 3 * 3) / 3;

describe("a pipe along lines and arcs that meet at an angle", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const line = (start: Point3, end: Point3): TopoDS_Shape => occt.shapes.edge.line({ start, end });
    const arc = (start: Point3, middle: Point3, end: Point3): TopoDS_Shape => occt.shapes.edge.arcThroughThreePoints({ start, middle, end });
    const joined = (...edges: TopoDS_Shape[]): TopoDS_Wire => occt.shapes.wire.combineEdgesAndWiresIntoAWire({ shapes: edges });
    const lineToHalfCircle = (degrees: number): TopoDS_Wire => {
        const [cosine, sine] = [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)];
        const turned = (x: number, y: number): Point3 => [x, y * cosine, y * sine];
        return joined(line([0, 0, 0], turned(LEG, 0)), arc(turned(LEG, 0), turned(LEG + 20, 20), turned(LEG + 40, 0)));
    };
    const lineToArcOf = (radius: number): TopoDS_Wire => {
        const at = (angle: number): Point3 => [LEG + radius * (1 - Math.cos(angle)), radius * Math.sin(angle), 0];
        return joined(line([0, 0, 0], at(0)), arc(at(0), at(Math.PI / 3), at(2 * Math.PI / 3)));
    };
    const stadiumOnItsCorner = (): TopoDS_Wire => joined(line([0, 0, 0], [LEG, 0, 0]), arc([LEG, 0, 0], [LEG + 10, 10, 0], [LEG, 20, 0]), line([LEG, 20, 0], [0, 20, 0]), line([0, 20, 0], [0, 0, 0]));
    const square = (size: number, center: Point3 = [0, 0, 0], direction: Point3 = ACROSS): TopoDS_Wire => occt.shapes.wire.createSquareWire({ size, center, direction });
    const circle = (radius: number, center: Point3 = [0, 0, 0], direction: Point3 = ACROSS): TopoDS_Wire => occt.shapes.wire.createCircleWire({ radius, center, direction });
    const isValid = (shape: TopoDS_Shape): boolean => occt.shapeFix.isValid({ shape });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const allFacesOf = (shape: TopoDS_Shape): number[] => occt.shapes.face.getFaces({ shape }).map((_, face) => face);
    const codeOf = (act: () => unknown): unknown => {
        try {
            return act();
        } catch (error) {
            return (error as { code: string }).code;
        }
    };

    it("should keep a circle as thick after a corner as before it, wherever on the circle the path turns to", () => {
        // Arrange
        const paths = [0, 5, 10, 15, 45, 60, 90, 135, 170, 180, 190, 300].map(lineToHalfCircle);

        // Act
        const shapes = paths.map(path => occt.operations.pipe({ shape: path, shapes: [circle(2)] }));

        // Assert
        expect(shapes.map(isValid)).toEqual(paths.map(() => true));
        expect(shapes.map(shape => volumeOf(shape) / (4 * Math.PI * (LEG + HALF_CIRCLE)))).toEqual(paths.map(() => expect.closeTo(1, 3)));
    });

    it.each([
        { what: "circle", draw: circle, area: Math.PI },
        { what: "square", draw: square, area: 1 },
    ])("should widen a $what evenly past a corner and round half a circle", ({ draw, area }) => {
        // Arrange
        const [start, end] = [draw(2), draw(3, [LEG + 40, 0, 0], [0, -1, 0])];

        // Act
        const shape = occt.operations.pipe({ shape: lineToHalfCircle(0), shapes: [start, end] });

        // Assert
        expect(isValid(shape)).toBe(true);
        expect(volumeOf(shape) / (area * WIDENING * (LEG + HALF_CIRCLE))).toBeCloseTo(1, 3);
    });

    it("should be refused where the turn into the next arc cuts away an end of the pipe", () => {
        // Arrange
        const hairpins: PathStep[][] = [
            [{ radius: 15, degrees: 40 }, { turn: 150 }, { radius: 20, degrees: 50 }],
            [{ line: 9 }, { turn: 135 }, { radius: 8, degrees: 60 }],
        ];
        const outline = occt.shapes.wire.createNGonWire({ nrCorners: 6, radius: 2, center: [0, 0, 0], direction: ACROSS });

        // Act
        const codes = hairpins.map(steps => codeOf(() => occt.operations.pipe({ shape: turningPath(occt, steps), shapes: [outline] })));

        // Assert
        expect(codes).toEqual(["occt.pipe.pieceTooShort", "occt.pipe.pieceTooShort"]);
    });

    it("should sweep a square round a closed path as walls alone, each named by the side it comes from", () => {
        // Act
        const { shape, histories: [history] } = occt.operations.pipeWithHistory({ shape: stadiumOnItsCorner(), shapes: [square(2)] });

        // Assert
        const walls = history!.facesFromEdges.flat().sort((one, other) => one - other);
        expect(isValid(shape)).toBe(true);
        expect(walls).toEqual(allFacesOf(shape));
        expect(history!.facesFromEdges.map(faces => faces.length)).toEqual([5, 5, 5, 5]);
        expect([history!.firstFaces, history!.lastFaces]).toEqual([[], []]);
    });

    it.each([0.05, 0.2, 1])("should close a ring of arcs that miss a smooth joint by %s degrees", kink => {
        // Arrange
        const arcs = Array.from({ length: 3 }).flatMap((): PathStep[] => [{ radius: LEG, degrees: 120 - kink }, { turn: kink }]);
        const path = turningPath(occt, arcs);
        const outlines = [circle(2), square(2)];

        // Act
        const shapes = outlines.map(outline => occt.operations.pipe({ shape: path, shapes: [outline] }));

        // Assert
        expect(shapes.map(isValid)).toEqual([true, true]);
        expect(shapes.map(shape => volumeOf(shape) / occt.shapes.wire.getWireLength({ shape: path }))).toEqual([4 * Math.PI, 4].map(area => expect.closeTo(area, 2)));
    });

    it.each([0.6, 0.85, 1.1])("should keep a square as thick to the end of arcs that each miss a smooth joint by %s degrees", kink => {
        // Arrange
        const arcs = [1, -1, 1, -1].map((side): PathStep => ({ radius: 25 * side, degrees: 30 * side }));
        const path = turningPath(occt, [{ line: LEG }, ...arcs.flatMap(each => [{ turn: kink }, each])]);

        // Act
        const shapes = [occt.operations.pipe({ shape: path, shapes: [square(4)] }), occt.operations.pipePolylineWireNGon({ shape: path, radius: 2, nrCorners: 4, makeSolid: true, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum.isConstantNormal, forceApproxC1: false })];

        // Assert
        const length = occt.shapes.wire.getWireLength({ shape: path });
        expect(shapes.map(isValid)).toEqual([true, true]);
        expect(shapes.map(shape => volumeOf(shape) / length)).toEqual([16, 8].map(area => expect.closeTo(area, 3)));
    });

    it("should turn a square into an arc on one edge, without a ledge between its walls", () => {
        // Arrange
        const path = turningPath(occt, [{ line: LEG }, { turn: 60 }, { radius: 20, degrees: 60 }]);

        // Act
        const shape = occt.operations.pipe({ shape: path, shapes: [square(2)] });

        // Assert
        expect(isValid(shape)).toBe(true);
        expect(allFacesOf(shape)).toHaveLength(10);
    });

    it("should keep every wall of a square standing askew where arcs miss a smooth joint by a fiftieth of a degree", () => {
        // Arrange
        const path = turningPath(occt, [{ line: 10 }, { turn: 0.02 }, { radius: 20, degrees: 1 }, { turn: 0.02 }, { radius: 20, degrees: 1 }]);
        const askew = occt.transforms.rotate({ shape: square(2), axis: ACROSS, angle: 40 });

        // Act
        const shape = occt.operations.pipe({ shape: path, shapes: [askew] });

        // Assert
        expect(isValid(shape)).toBe(true);
        expect(volumeOf(shape) / (4 * occt.shapes.wire.getWireLength({ shape: path }))).toBeCloseTo(1, 4);
    });

    it("should follow a bend tighter than the square is wide past a kink too small to see as it does without one", () => {
        // Arrange
        const paths = [0, 0.05].map(turn => turningPath(occt, [{ line: 10 }, { turn }, { radius: 1.5, degrees: 90 }, { turn }, { line: 10 }]));

        // Act
        const [smooth, kinked] = paths.map(path => volumeOf(occt.operations.pipe({ shape: path, shapes: [square(4)] }))) as [number, number];

        // Assert
        expect(kinked / smooth).toBeCloseTo(1, 3);
    });

    it("should refuse a square wider than the arc after its corner has room for", () => {
        // Act
        const codes = [1, 1.5, 1.9].map(radius => codeOf(() => occt.operations.pipe({ shape: lineToArcOf(radius), shapes: [square(4)] })));

        // Assert
        expect(codes).toEqual(["occt.pipe.pieceTooShort", "occt.pipe.brokenCorner", "occt.pipe.brokenCorner"]);
    });

    it("should widen a circle evenly along pieces that turn by less than a degree", () => {
        // Arrange
        const points = Array.from({ length: 12 }).reduce<Point3[]>((path, _, piece) => {
            const [[x, y], heading] = [path.at(-1)!, piece * 0.6 * Math.PI / 180];
            return [...path, [x + 20 * Math.cos(heading), y + 20 * Math.sin(heading), 0]];
        }, [[0, 0, 0]]);
        const [before, last] = [points.at(-2)!, points.at(-1)!];
        const profiles = [circle(2), circle(3, last, [last[0] - before[0], last[1] - before[1], 0])];

        // Act
        const shape = occt.operations.pipe({ shape: occt.shapes.wire.createPolylineWire({ points }), shapes: profiles });

        // Assert
        expect(isValid(shape)).toBe(true);
        expect(volumeOf(shape) / (240 * Math.PI * (4 + 6 + 9) / 3)).toBeCloseTo(1, 3);
    });

    describe("as a bar asked to turn with the bend of its path", () => {
        const { isFrenet, isCorrectedFrenet } = Inputs.OCCT.geomFillTrihedronEnum;
        const lineToCurve = (...through: Point3[]): TopoDS_Wire => joined(line([0, 0, 0], [LEG, 0, 0]), occt.shapes.wire.interpolatePoints({ points: [[LEG, 0, 0], ...through], periodic: false, tolerance: 1e-7 }));
        const barAlong = (shape: TopoDS_Wire, trihedronEnum: Inputs.OCCT.geomFillTrihedronEnum): { bar: TopoDS_Shape; end: Point3[] } => {
            const { shape: bar, history } = occt.operations.pipePolylineWireNGonWithHistory({ shape, radius: 1, nrCorners: 6, makeSolid: true, trihedronEnum, forceApproxC1: false });
            return { bar, end: occt.shapes.vertex.getVerticesAsPoints({ shape: occt.shapes.face.getFace({ shape: bar, index: history.lastFaces[0]! }) }) };
        };
        const apart = (corners: Point3[], others: Point3[]): number => Math.min(...corners.flatMap(corner => others.map(other => Math.hypot(...corner.map((value, axis) => value - other[axis]!)))));

        it("should end turned where a curve twists past the corner", () => {
            // Arrange
            const path = lineToCurve([33, 10, 1], [38, 19, 5], [46, 22, 14]);

            // Act
            const [turning, steady] = [isFrenet, isCorrectedFrenet].map(trihedron => barAlong(path, trihedron)) as [ReturnType<typeof barAlong>, ReturnType<typeof barAlong>];

            // Assert
            expect([turning, steady].map(({ bar }) => isValid(bar))).toEqual([true, true]);
            expect(volumeOf(turning.bar) / volumeOf(steady.bar)).toBeCloseTo(1, 4);
            expect(apart(turning.end, steady.end)).toBeGreaterThan(0.2);
        });

        it("should stay as thick where a flat curve bends one way and then the other", () => {
            // Arrange
            const path = lineToCurve([33, 10, 0], [38, 19, 0], [40, 32, 0]);

            // Act
            const { bar } = barAlong(path, isFrenet);

            // Assert
            expect(isValid(bar)).toBe(true);
            expect(volumeOf(bar) / (6 * Math.sin(Math.PI / 3) / 2 * occt.shapes.wire.getWireLength({ shape: path }))).toBeCloseTo(1, 4);
        });
    });
});
