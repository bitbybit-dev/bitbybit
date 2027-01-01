import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../api/inputs";
import { OCCTService } from "../occ-service";

type Point3 = Inputs.Base.Point3;

const RING = 20;
const LEGS = [30, 20, 25] as const;
const MEAN_SQUARE_OF_A_SMOOTH_SWELL_FROM_2_TO_3 = 2 * 2 + 4 * 4 / 6 + 4 * 4 / 30;

describe("a pipe that goes from one profile to another", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const through = (...points: Point3[]): TopoDS_Wire => occt.shapes.wire.createPolylineWire({ points });
    const circle = (radius: number, center: Point3, direction: Point3): TopoDS_Wire => occt.shapes.wire.createCircleWire({ radius, center, direction });
    const square = (size: number, center: Point3, direction: Point3): TopoDS_Wire => occt.shapes.wire.createSquareWire({ size, center, direction });
    const codeOf = (act: () => unknown): unknown => {
        try {
            return act();
        } catch (error) {
            return (error as { code: string }).code;
        }
    };

    it.each([
        { what: "circle", draw: circle, area: Math.PI, faces: 2 },
        { what: "square", draw: square, area: 1, faces: 4 },
    ])("should widen a $what smoothly and narrow it again round a whole ring, without an end", ({ draw, area, faces }) => {
        // Arrange
        const ring = circle(RING, [0, 0, 0], [0, 0, 1]);
        const [start, half] = [0, 0.5].map(param => ({ center: occt.shapes.wire.pointOnWireAtParam({ shape: ring, param }), direction: occt.shapes.wire.tangentOnWireAtParam({ shape: ring, param }) })) as [{ center: Point3; direction: Point3 }, { center: Point3; direction: Point3 }];

        // Act
        const shape = occt.operations.pipe({ shape: ring, shapes: [draw(2, start.center, start.direction), draw(3, half.center, half.direction)] });

        // Assert
        expect(occt.shapeFix.isValid({ shape })).toBe(true);
        expect(occt.shapes.face.getFaces({ shape })).toHaveLength(faces);
        expect(occt.shapes.solid.getSolidVolume({ shape }) / (area * MEAN_SQUARE_OF_A_SMOOTH_SWELL_FROM_2_TO_3 * 2 * Math.PI * RING)).toBeCloseTo(1, 3);
    });

    describe("round sharp corners", () => {
        const pathTurning = (degrees: number, heading: Point3 = [1, 0, 0]): { path: TopoDS_Wire; end: Point3; heading: Point3; length: number } => {
            const angle = degrees * Math.PI / 180;
            const [first, second, third] = LEGS;
            const corner: Point3 = [first + second * Math.cos(angle), second * Math.sin(angle), 0];
            const end = corner.map((value, axis) => value + third * heading[axis]!) as Point3;
            return { path: through([0, 0, 0], [first, 0, 0], corner, end), end, heading, length: first + second + third };
        };
        const meanBetween = (first: number, last: number): number => (first + Math.sqrt(first * last) + last) / 3;
        const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });

        it.each([20, 90, 130].flatMap(degrees => [
            { degrees, what: "circle", draw: circle, area: Math.PI, sides: 1 },
            { degrees, what: "square", draw: square, area: 1, sides: 4 },
        ]))("should narrow a $what evenly past turns of $degrees degrees, exact and as thick as straight on", ({ degrees, draw, area, sides }) => {
            // Arrange
            const { path, end, heading, length } = pathTurning(degrees);

            // Act
            const shape = occt.operations.pipe({ shape: path, shapes: [draw(2, [0, 0, 0], [1, 0, 0]), draw(1, end, heading)] });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(occt.shapes.face.getFaces({ shape })).toHaveLength(sides * LEGS.length + 2);
            expect(volumeOf(shape) / (area * meanBetween(4, 1) * length)).toBeCloseTo(1, 6);
        });

        it.each([20, 70, 130])("should make cones between circles along a path that turns by %s degrees and leaves its plane", degrees => {
            // Arrange
            const angle = degrees * Math.PI / 180;
            const { path, end, heading, length } = pathTurning(degrees, [Math.cos(angle), 0, Math.sin(angle)]);

            // Act
            const shape = occt.operations.pipe({ shape: path, shapes: [circle(2, [0, 0, 0], [1, 0, 0]), circle(1, end, heading)] });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(occt.shapes.face.getFaces({ shape })).toHaveLength(LEGS.length + 2);
            expect(volumeOf(shape) / (Math.PI * meanBetween(4, 1) * length)).toBeCloseTo(1, 6);
        });

        it("should pass through an outline drawn at a corner", () => {
            // Arrange
            const outlines = [square(2, [0, 0, 0], [1, 0, 0]), square(1, [30, 0, 0], [1, 0, 0]), square(2, [30, 20, 0], [0, 1, 0])];

            // Act
            const shape = occt.operations.pipe({ shape: through([0, 0, 0], [30, 0, 0], [30, 20, 0]), shapes: outlines });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape) / (meanBetween(4, 1) * 50)).toBeCloseTo(1, 6);
        });

        it("should tell which walls each side of each outline swept and which caps close the ends", () => {
            // Arrange
            const { path, end, heading } = pathTurning(70);

            // Act
            const { shape, histories } = occt.operations.pipeWithHistory({ shape: path, shapes: [square(1, end, heading), square(2, [0, 0, 0], [1, 0, 0])] });

            // Assert
            const faces = occt.shapes.face.getFaces({ shape });
            const middlesOf = (indexes: readonly number[]): Point3[] => indexes.map(index => occt.shapes.face.getFaceCenterOfMass({ shape: faces[index]! }));
            expect(histories.map(({ facesFromEdges }) => facesFromEdges.map(walls => walls.length))).toEqual([[3, 3, 3, 3], [3, 3, 3, 3]]);
            expect(new Set(histories[0]!.facesFromEdges.flat()).size).toBe(12);
            expect(histories.map(({ firstFaces }) => middlesOf(firstFaces))).toEqual([0, 1].map(() => [[0, 0, 0].map(value => expect.closeTo(value, 6))]));
            expect(histories.map(({ lastFaces }) => middlesOf(lastFaces))).toEqual([0, 1].map(() => [end.map(value => expect.closeTo(value, 6))]));
        });

        it("should tell the walls of circles drawn as single edges", () => {
            // Arrange
            const { path, end, heading } = pathTurning(70);
            const shapes = [occt.shapes.edge.createCircleEdge({ radius: 2, center: [0, 0, 0], direction: [1, 0, 0] }), occt.shapes.edge.createCircleEdge({ radius: 1, center: end, direction: heading })];

            // Act
            const { histories } = occt.operations.pipeWithHistory({ shape: path, shapes });

            // Assert
            expect(histories.map(({ facesFromEdges }) => facesFromEdges.map(walls => walls.length))).toEqual([[3], [3]]);
        });
    });

    it("should have no more walls past a turn of three degrees than straight on", () => {
        // Arrange
        const pathsTurning = [0, 3].map((degrees): Point3[] => {
            const angle = degrees * Math.PI / 180;
            return [[0, 0, 0], [20, 0, 0], [20 + 20 * Math.cos(angle), 20 * Math.sin(angle), 0]];
        });

        // Act
        const shapes = pathsTurning.map(points => {
            const [, corner, end] = points as [Point3, Point3, Point3];
            const hexagon = occt.shapes.wire.createNGonWire({ radius: 2, center: end, direction: [end[0] - corner[0], end[1], 0], nrCorners: 6 });
            return occt.operations.pipe({ shape: through(...points), shapes: [square(2, [0, 0, 0], [1, 0, 0]), hexagon] });
        });

        // Assert
        const [straight, turned] = shapes.map(shape => occt.shapes.face.getFaces({ shape }).length);
        expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual([true, true]);
        expect(turned).toBe(straight);
    });

    it("should say that a profile lying along the path sweeps nothing, whichever of the two it is", () => {
        // Arrange
        const path = through([0, 0, 0], [30, 0, 0], [30, 20, 0]);
        const [standing, lying] = [square(2, [0, 0, 0], [1, 0, 0]), square(2, [30, 20, 0], [0, 0, 1])];
        const pairs: TopoDS_Shape[][] = [[standing, lying], [square(2, [0, 0, 0], [0, 0, 1]), lying]];

        // Act
        const codes = pairs.map(shapes => codeOf(() => occt.operations.pipe({ shape: path, shapes })));

        // Assert
        expect(codes).toEqual(["occt.pipe.alongPath", "occt.pipe.alongPath"]);
    });

    it("should be refused where profiles drawn off the path's ends turn it inside out", () => {
        // Arrange
        const path = through([0, 0, 0], [0, 0, 25], [40, 0, 25], [40, 0, 10]);

        // Act
        const code = codeOf(() => occt.operations.pipe({ shape: path, shapes: [square(2, [0, 5, -5], [0, 0, 1]), square(2, [40, 5, 5], [0, 0, -1])] }));

        // Assert
        expect(code).toBe("occt.pipe.brokenCorner");
    });
});
