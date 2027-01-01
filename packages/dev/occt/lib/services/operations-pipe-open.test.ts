import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../api/inputs";
import { turningPath } from "../__test__/turning-path";
import type { PathStep } from "../__test__/turning-path-types";
import { OCCTService } from "../occ-service";

type Point3 = Inputs.Base.Point3;

const LEG = 30;
const BEND = 20;
const BEND_ANGLE = 1.2;
const MOST_OF_A_CIRCLE = 5.2;
const RADIANS = Math.PI / 180;

describe("a pipe of an outline that cannot be filled", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const line = (start: Point3, end: Point3): TopoDS_Shape => occt.shapes.edge.line({ start, end });
    const arc = (start: Point3, middle: Point3, end: Point3): TopoDS_Shape => occt.shapes.edge.arcThroughThreePoints({ start, middle, end });
    const through = (points: Point3[]): TopoDS_Wire => occt.shapes.wire.createPolylineWire({ points });
    const onCircle = (angle: number, radius = 1): Point3 => [0, radius * Math.cos(angle), radius * Math.sin(angle)];
    const arcAcross = (from: number, span: number, radius = 1): TopoDS_Shape => arc(onCircle(from, radius), onCircle(from + span / 2, radius), onCircle(from + span, radius));
    const lineToBend = (degrees: number): TopoDS_Wire => {
        const [cosine, sine] = [Math.cos(degrees * RADIANS), Math.sin(degrees * RADIANS)];
        const at = (angle: number): Point3 => {
            const [along, aside] = [BEND * Math.sin(angle), BEND * (1 - Math.cos(angle))];
            return [LEG + along * cosine - aside * sine, along * sine + aside * cosine, 0];
        };
        return occt.shapes.wire.combineEdgesAndWiresIntoAWire({ shapes: [line([0, 0, 0], at(0)), arc(at(0), at(BEND_ANGLE / 2), at(BEND_ANGLE))] });
    };
    const finelyDrawnRise = (pieces: number): Point3[] => Array.from({ length: pieces + 1 }, (_, piece): Point3 => {
        const turned = 1.5 * piece / pieces;
        return [BEND * Math.sin(turned), BEND * (1 - Math.cos(turned)), 15 * piece / pieces];
    });
    const lengthOf = (points: Point3[]): number => points.slice(1).reduce((sum, point, index) => sum + Math.hypot(...point.map((value, axis) => value - points[index]![axis]!)), 0);
    const facesOf = (shape: TopoDS_Shape): TopoDS_Shape[] => occt.shapes.face.getFaces({ shape });
    const areaOf = (shape: TopoDS_Shape): number => occt.shapes.face.getFacesAreas({ shapes: facesOf(shape) }).reduce((sum, area) => sum + area, 0);
    const lookAt = (shape: TopoDS_Shape): { kind: string; valid: boolean; faces: number } => ({ kind: occt.shapes.shape.getShapeType({ shape }), valid: occt.shapeFix.isValid({ shape }), faces: facesOf(shape).length });
    const codeOf = (act: () => unknown): unknown => {
        try {
            return act();
        } catch (error) {
            return (error as { code: string }).code;
        }
    };

    it("should be walls as wide after a right angle as before it", () => {
        // Arrange
        const path = through([[0, 0, 0], [LEG, 0, 0], [LEG, 20, 0]]);
        const [flat, upright, angle] = [line([0, -1, 0], [0, 1, 0]), line([0, 0, -1], [0, 0, 1]), through([[0, -1, 1], [0, -1, -1], [0, 1, -1]])];

        // Act
        const shapes = [flat, upright, angle].map(outline => occt.operations.pipe({ shape: path, shapes: [outline] }));

        // Assert
        expect(shapes.map(lookAt)).toEqual([2, 2, 4].map(faces => ({ kind: "shell", valid: true, faces })));
        expect(shapes.map(areaOf)).toEqual([100, 100, 204].map(area => expect.closeTo(area, 6)));
    });

    it("should follow a finely drawn curve in space, whatever part of a circle the outline is", () => {
        // Arrange
        const points = finelyDrawnRise(100);
        const across = occt.shapes.wire.createCircleWire({ radius: 1, center: points[0]!, direction: points[1]!.map((value, axis) => value - points[0]![axis]!) as Point3 });
        const spans = [0.25, 0.8];
        const outlines = spans.map(span => occt.shapes.edge.arcFromCircleAndTwoAngles({ circle: occt.shapes.edge.getEdge({ shape: across, index: 0 }), alphaAngle1: 40, alphaAngle2: 40 + 360 * span, sense: true }));

        // Act
        const shapes = outlines.map(outline => occt.operations.pipe({ shape: through(points), shapes: [outline] }));

        // Assert
        expect(shapes.map(lookAt)).toEqual(spans.map(() => ({ kind: "shell", valid: true, faces: 100 })));
        expect(areaOf(shapes[1]!) / (2 * Math.PI * 0.8 * lengthOf(points))).toBeCloseTo(1, 2);
    });

    it("should follow it as well where the outline leans along the curve, as far as the first piece leaves room", () => {
        // Arrange
        const outlines = [Math.PI, 300 * RADIANS].map(span => arcAcross((Math.PI - span) / 2, span));

        // Act
        const shapes = outlines.map(outline => occt.operations.pipe({ shape: through(finelyDrawnRise(40)), shapes: [outline] }));
        const code = codeOf(() => occt.operations.pipe({ shape: through(finelyDrawnRise(100)), shapes: [outlines[0]!] }));

        // Assert
        expect(shapes.map(lookAt)).toEqual([40, 40].map(faces => ({ kind: "shell", valid: true, faces })));
        expect(code).toBe("occt.pipe.pieceTooShort");
    });

    it("should stay open walls round a closed path", () => {
        // Arrange
        const path = through([[0, 0, 0], [15, 0, 0], [15, 20, 0], [-15, 20, 0], [-15, 0, 0], [0, 0, 0]]);

        // Act
        const { shape, histories: [history] } = occt.operations.pipeWithHistory({ shape: path, shapes: [line([0, -1, 0], [0, 1, 0])] });

        // Assert
        expect(lookAt(shape)).toEqual({ kind: "shell", valid: true, faces: 5 });
        expect(areaOf(shape)).toBeCloseTo(200, 6);
        expect([history!.firstFaces, history!.lastFaces]).toEqual([[], []]);
    });

    it.each([
        { what: "straight on", draw: (): TopoDS_Wire => through([[0, 0, 0], [LEG, 0, 0]]), pieces: 1 },
        { what: "round a right angle", draw: (): TopoDS_Wire => through([[0, 0, 0], [LEG, 0, 0], [LEG, 20, 0]]), pieces: 2 },
        { what: "from a line into an arc at an angle", draw: (): TopoDS_Wire => lineToBend(60), pieces: 2 },
    ])("should be the walls alone $what, of a closed outline that does not lie flat", ({ draw, pieces }) => {
        // Arrange
        const outline = through([[0, 1, 0], [0.3, 0, 1], [0, -1, 0], [0.3, 0, -1], [0, 1, 0]]);

        // Act
        const shape = occt.operations.pipe({ shape: draw(), shapes: [outline] });

        // Assert
        expect(lookAt(shape)).toEqual({ kind: "shell", valid: true, faces: 4 * pieces });
    });

    it("should be mitred where a line meets an arc at an angle, whether its sides are straight or not", () => {
        // Arrange
        const outlines = [line([0, -1, 0], [0, 1, 0]), arcAcross(0.4, Math.PI / 2), arcAcross(25 * RADIANS, Math.PI)];

        // Act
        const shapes = outlines.map(outline => occt.operations.pipe({ shape: lineToBend(60), shapes: [outline] }));

        // Assert
        expect(shapes.map(lookAt)).toEqual(outlines.map(() => ({ kind: "shell", valid: true, faces: 2 })));
        expect(areaOf(shapes[0]!) / (2 * (LEG + BEND * BEND_ANGLE))).toBeCloseTo(1, 2);
    });

    it("should be rounded where no mitre holds", () => {
        // Arrange
        const path = turningPath(occt, [{ line: 10 }, { turn: 120 }, { radius: BEND, degrees: 12 }, { turn: 120 }, { line: 10 }]);
        const outline = occt.transforms.rotate({ shape: through([[0, -1, 1], [0, -1, -1], [0, 1, -1]]), axis: [1, 0, 0], angle: 40 });

        // Act
        const shape = occt.operations.pipe({ shape: path, shapes: [outline] });

        // Assert
        expect(lookAt(shape)).toMatchObject({ kind: "shell", valid: true });
        expect(lookAt(shape).faces).toBeGreaterThan(2 * 3);
    });

    it("should go straight on past a turn too slight to narrow it by half a percent, where nothing else holds", () => {
        // Act
        const shape = occt.operations.pipe({ shape: lineToBend(5), shapes: [arcAcross(0, 300 * RADIANS)] });

        // Assert
        expect(lookAt(shape)).toEqual({ kind: "shell", valid: true, faces: 2 });
    });

    it("should be refused where the corners leave no room for a rounding and nothing else holds", () => {
        // Arrange
        const paths = [3, 7].map((turn): TopoDS_Wire => {
            const kink: PathStep[] = [{ turn }, { radius: BEND, degrees: 1 }];
            return turningPath(occt, [{ line: 10 }, ...kink, ...kink, ...kink]);
        });
        const outlines = [0, 40].map(degrees => arcAcross(degrees * RADIANS, 300 * RADIANS));

        // Act
        const codes = paths.flatMap(path => outlines.map(outline => codeOf(() => occt.operations.pipe({ shape: path, shapes: [outline] }))));

        // Assert
        expect(codes).toEqual(codes.map(() => "occt.pipe.tinyCorners"));
    });

    it("should be refused when it stands along the path, past a corner too", () => {
        // Act
        const code = codeOf(() => occt.operations.pipe({ shape: lineToBend(60), shapes: [arc([-1, 0, 0], [0, 1, 0], [1, 0, 0])] }));

        // Assert
        expect(code).toBe("occt.pipe.alongPath");
    });

    it("should be refused at a sharp turn where nothing holds, never handed back broken", () => {
        // Act
        const code = codeOf(() => occt.operations.pipe({ shape: lineToBend(60), shapes: [arcAcross(0, 300 * RADIANS)] }));

        // Assert
        expect(code).toBe("occt.pipe.brokenCorner");
    });

    it("should widen from one arc to another round a right angle", () => {
        // Arrange
        const start = arcAcross(0, MOST_OF_A_CIRCLE);
        const end = arc([LEG + 2, 20, 0], [LEG + 2 * Math.cos(MOST_OF_A_CIRCLE / 2), 20, 2 * Math.sin(MOST_OF_A_CIRCLE / 2)], [LEG + 2 * Math.cos(MOST_OF_A_CIRCLE), 20, 2 * Math.sin(MOST_OF_A_CIRCLE)]);

        // Act
        const shape = occt.operations.pipe({ shape: through([[0, 0, 0], [LEG, 0, 0], [LEG, 20, 0]]), shapes: [start, end] });

        // Assert
        expect(lookAt(shape)).toEqual({ kind: "shell", valid: true, faces: 3 });
    });
});
