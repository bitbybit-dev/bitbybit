import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { TopoDS_Edge, TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../api/inputs";
import { OCCTService } from "../occ-service";

type Point3 = Inputs.Base.Point3;

const SIDE = 4;
const RADIUS = 2;
const AREA = { square: SIDE * SIDE, circle: Math.PI * RADIUS * RADIUS };

const PATHS: readonly { what: string; points: Point3[]; length: number }[] = [
    { what: "a right angle", points: [[0, 0, 0], [30, 0, 0], [30, 20, 0]], length: 50 },
    { what: "a half turn of a right angle", points: [[0, 0, 0], [30, 0, 0], [50, 20, 0]], length: 30 + Math.hypot(20, 20) },
    { what: "a sharp angle", points: [[0, 0, 0], [30, 0, 0], [10, 20, 0]], length: 30 + Math.hypot(20, 20) },
    { what: "right angles in space", points: [[0, 0, 0], [30, 0, 0], [30, 20, 0], [30, 20, 25]], length: 75 },
    ...[1, 3].map((degrees): { what: string; points: Point3[]; length: number } => {
        const angle = degrees * Math.PI / 180;
        return { what: `a turn of ${degrees} degrees`, points: [[0, 0, 0], [30, 0, 0], [30 + 30 * Math.cos(angle), 30 * Math.sin(angle), 0]], length: 60 };
    }),
    { what: "a closed frame", points: [[0, 0, 0], [15, 0, 0], [15, 20, 0], [-15, 20, 0], [-15, 0, 0], [0, 0, 0]], length: 100 },
];

describe("a pipe along a path with sharp corners", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const polyline = (...points: Point3[]): TopoDS_Wire => occt.shapes.wire.createPolylineWire({ points });
    const across: Point3 = [1, 0, 0];
    const profiles = {
        square: (): TopoDS_Wire => polyline([0, -SIDE / 2, -SIDE / 2], [0, SIDE / 2, -SIDE / 2], [0, SIDE / 2, SIDE / 2], [0, -SIDE / 2, SIDE / 2], [0, -SIDE / 2, -SIDE / 2]),
        circle: (): TopoDS_Wire => occt.shapes.wire.createCircleWire({ radius: RADIUS, center: [0, 0, 0], direction: across }),
    };
    const joined = (...edges: TopoDS_Shape[]): TopoDS_Wire => occt.shapes.wire.combineEdgesAndWiresIntoAWire({ shapes: edges });
    const leg = (): TopoDS_Edge => occt.shapes.edge.line({ start: [0, 0, 0], end: [30, 0, 0] });
    const arc = (start: Point3, middle: Point3, end: Point3): TopoDS_Edge => occt.shapes.edge.arcThroughThreePoints({ start, middle, end });
    const outOfPlane = (): TopoDS_Wire => {
        const up = (angle: number): Point3 => [30, 40 * Math.sin(angle), 40 * (1 - Math.cos(angle))];
        return joined(leg(), arc(up(0), up(Math.PI / 6), up(Math.PI / 3)));
    };
    const lineAndArc = (): TopoDS_Wire => joined(leg(), arc([30, 0, 0], [50, 20, 0], [70, 0, 0]));
    const arcsApart = (firstRadius: number, firstDegrees: number, turn: number, secondRadius: number, secondDegrees: number, lift: number): TopoDS_Wire => {
        const along = (radius: number, angle: number): [number, number] => [radius * Math.sin(angle), radius * (1 - Math.cos(angle))];
        const [firstAngle, secondAngle] = [firstDegrees, secondDegrees].map(degrees => degrees * Math.PI / 180) as [number, number];
        const flat = (angle: number): Point3 => [...along(firstRadius, angle), 0];
        const corner = flat(firstAngle);
        const heading = firstAngle + turn * Math.PI / 180;
        const lifted = (angle: number): Point3 => {
            const [ahead, aside] = along(secondRadius, angle);
            const [across, up] = [aside * Math.cos(lift), aside * Math.sin(lift)];
            return [corner[0] + ahead * Math.cos(heading) - across * Math.sin(heading), corner[1] + ahead * Math.sin(heading) + across * Math.cos(heading), up];
        };
        return joined(arc(flat(0), flat(firstAngle / 2), corner), arc(corner, lifted(secondAngle / 2), lifted(secondAngle)));
    };
    const ringFrom = (first: number): TopoDS_Wire => {
        const corners: Point3[] = [[0, -SIDE / 2, -SIDE / 2], [0, SIDE / 2, -SIDE / 2], [0, SIDE / 2, SIDE / 2], [0, -SIDE / 2, SIDE / 2]];
        return polyline(...[0, 1, 2, 3, 4].map(step => corners[(first + step) % corners.length]!));
    };
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const refusalOf = (act: () => unknown): unknown => {
        try {
            return act();
        } catch (error) {
            return error;
        }
    };

    it.each([
        { what: "that is the path itself", corners: [[0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0]] as Point3[], ends: [[0, 20, 0], [0, 0, 0]] as Point3[] },
        { what: "lying beside the first corner, in its plane", corners: [[20, 0, 0], [30, 0, 0], [30, -10, 0], [20, -10, 0]] as Point3[], ends: [] },
        { what: "lying in the plane of the first corner, on a path that leaves it later", corners: [[0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0]] as Point3[], ends: [[30, 20, 25]] as Point3[] },
        { what: "lying in the plane of the path, above it", corners: [[0, 0, 3], [30, 0, 3], [30, 20, 3], [0, 20, 3]] as Point3[], ends: [[0, 20, 0]] as Point3[] },
    ])("should refuse a profile $what, as a wire and as a face", ({ corners, ends }) => {
        // Arrange
        const path = polyline([0, 0, 0], [30, 0, 0], [30, 20, 0], ...ends);
        const outline = occt.shapes.wire.createPolygonWire({ points: corners });
        const filled = occt.shapes.face.createFaceFromWire({ shape: outline, planar: true });

        // Act
        const refusals = [outline, filled].map(profile => refusalOf(() => occt.operations.pipe({ shape: path, shapes: [profile] })));

        // Assert
        const alongPath = expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.alongPath" });
        expect(refusals).toEqual([alongPath, alongPath]);
    });

    it.each([
        { what: "at a corner, across the leg before it and along the arc after it", center: [30, 0, 0] as Point3, direction: [1, 0, 0] as Point3 },
        { what: "at a corner, along the leg before it and across the arc after it", center: [30, 0, 0] as Point3, direction: [0, 1, 0] as Point3 },
        { what: "between the start and the corner", center: [12, 0, 0] as Point3, direction: [1, 0, 0] as Point3 },
        { what: "on the arc", center: [30, 40 * Math.sin(Math.PI / 6), 40 * (1 - Math.cos(Math.PI / 6))] as Point3, direction: [0, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)] as Point3 },
    ])("should sweep the whole path from a profile that stands $what", ({ center, direction }) => {
        // Arrange
        const profile = occt.shapes.wire.createSquareWire({ size: SIDE, center, direction });

        // Act
        const swept = occt.operations.pipe({ shape: outOfPlane(), shapes: [profile] });

        // Assert
        expect(occt.shapeFix.isValid({ shape: swept })).toBe(true);
        expect(volumeOf(swept) / (AREA.square * (30 + 40 * Math.PI / 3))).toBeCloseTo(1, 4);
    });

    it("should sweep a profile that lies in the plane of the corner after the one it starts across", () => {
        // Arrange
        const path = polyline([0, -10, 0], [0, 0, 0], [10, 0, 0], [10, 0, 10]);
        const beside = occt.shapes.wire.createPolygonWire({ points: [[-10, 0, -10], [0, 0, -10], [0, 0, 0], [-10, 0, 0]] });

        // Act
        const swept = occt.operations.pipe({ shape: path, shapes: [beside] });

        // Assert
        expect(occt.shapeFix.isValid({ shape: swept })).toBe(true);
        expect(volumeOf(swept)).toBeCloseTo(5000, 6);
    });

    it.each(PATHS.flatMap(path => (["square", "circle"] as const).map(outline => ({ ...path, outline }))))("should keep a $outline as thick after $what as before it", ({ points, length, outline }) => {
        // Act
        const shape = occt.operations.pipe({ shape: polyline(...points), shapes: [profiles[outline]()] });

        // Assert
        expect(occt.shapeFix.isValid({ shape })).toBe(true);
        expect(volumeOf(shape)).toBeCloseTo(AREA[outline] * length, 4);
    });

    it("should close a frame from a profile square to its last piece as from one square to its first", () => {
        // Arrange
        const frame = polyline([0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0], [0, 0, 0]);
        const rounded = joined(leg(), arc([30, 0, 0], [40, 10, 0], [30, 20, 0]), occt.shapes.edge.line({ start: [30, 20, 0], end: [0, 20, 0] }), occt.shapes.edge.line({ start: [0, 20, 0], end: [0, 0, 0] }));
        const directions: Point3[] = [[1, 0, 0], [0, 1, 0]];

        // Act
        const shapes = [frame, rounded].flatMap(shape => directions.map(direction => occt.operations.pipe({ shape, shapes: [occt.shapes.wire.createSquareWire({ size: SIDE, center: [0, 0, 0], direction })] })));

        // Assert
        expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual(shapes.map(() => true));
        expect(shapes.map(volumeOf)).toEqual([100, 100, 80 + 10 * Math.PI, 80 + 10 * Math.PI].map(length => expect.closeTo(AREA.square * length, 2)));
    });

    it("should name every leg an edge of the profile sweeps, and one cap at each end", () => {
        // Act
        const { shape, histories } = occt.operations.pipeWithHistory({ shape: polyline(...PATHS[0]!.points), shapes: [profiles.square()] });

        // Assert
        const [history] = histories;
        expect(history!.facesFromEdges.map(faces => faces.length)).toEqual([2, 2, 2, 2]);
        expect([...history!.facesFromEdges.flat(), ...history!.firstFaces, ...history!.lastFaces].sort((one, other) => one - other)).toEqual(Array.from({ length: occt.shapes.face.getFaces({ shape }).length }, (_, face) => face));
        expect([history!.firstFaces.length, history!.lastFaces.length]).toEqual([1, 1]);
    });

    it("should carry the hole of a face round every corner", () => {
        // Arrange
        const profile = occt.shapes.face.createFaceFromWires({ shapes: [profiles.square(), occt.shapes.wire.createCircleWire({ radius: 1, center: [0, 0, 0], direction: across })], planar: true });

        // Act
        const shapes = PATHS.map(({ points }) => occt.operations.pipe({ shape: polyline(...points), shapes: [profile] }));

        // Assert
        expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual(PATHS.map(() => true));
        expect(shapes.map(volumeOf)).toEqual(PATHS.map(({ length }) => expect.closeTo((SIDE * SIDE - Math.PI) * length, 4)));
    });

    it("should go from one profile to the next past a corner", () => {
        // Arrange
        const end = occt.shapes.wire.createSquareWire({ size: SIDE, center: [30, 20, 0], direction: [0, 1, 0] });

        // Act
        const shape = occt.operations.pipe({ shape: polyline(...PATHS[0]!.points), shapes: [profiles.square(), end] });

        // Assert
        expect(occt.shapeFix.isValid({ shape })).toBe(true);
        expect(volumeOf(shape)).toBeCloseTo(AREA.square * 50, 4);
    });

    it.each(["square", "circle"] as const)("should narrow a %s evenly along the path and past its corner", kind => {
        // Arrange
        const at = { center: [30, 20, 0] as Point3, direction: [0, 1, 0] as Point3 };
        const half = { square: () => occt.shapes.wire.createSquareWire({ size: SIDE / 2, ...at }), circle: () => occt.shapes.wire.createCircleWire({ radius: RADIUS / 2, ...at }) };

        // Act
        const shape = occt.operations.pipe({ shape: polyline(...PATHS[0]!.points), shapes: [profiles[kind](), half[kind]()] });

        // Assert
        expect(occt.shapeFix.isValid({ shape })).toBe(true);
        expect(volumeOf(shape) / (AREA[kind] * (1 + 1 / 2 + 1 / 4) / 3 * 50)).toBeCloseTo(1, 3);
    });

    it("should sweep a profile drawn beside the path as far beside it all along, whichever piece it stands across", () => {
        // Arrange
        const beside = occt.shapes.wire.createCircleWire({ radius: 1, center: [50, 0, 5], direction: across });

        // Act
        const shape = occt.operations.pipe({ shape: polyline([0, 0, 0], [0, 0, 10], [100, 0, 10]), shapes: [beside] });

        // Assert
        expect(occt.shapeFix.isValid({ shape })).toBe(true);
        expect(volumeOf(shape)).toBeCloseTo(Math.PI * (5 + 95), 4);
    });

    it("should say that a piece is too short for a profile drawn farther beside the path than the piece is long", () => {
        // Arrange
        const away = occt.shapes.wire.createCircleWire({ radius: 1, center: [50, 0, -20], direction: across });

        // Act
        const refusal = refusalOf(() => occt.operations.pipe({ shape: polyline([0, 0, 0], [0, 0, 10], [100, 0, 10]), shapes: [away] }));

        // Assert
        expect(refusal).toEqual(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.pieceTooShort" }));
    });

    describe("along many short straight pieces", () => {
        const turning = (pieces: number, degrees: number, length = 1): Point3[] => {
            const headings = Array.from({ length: pieces }, (_, piece) => piece * degrees * Math.PI / 180);
            return headings.reduce<Point3[]>((points, heading) => {
                const [x, y] = points.at(-1)!;
                return [...points, [x + length * Math.cos(heading), y + length * Math.sin(heading), 0]];
            }, [[0, 0, 0]]);
        };
        const arcsTurning = (pieces: number, degrees: number, each: number): TopoDS_Edge[] => {
            const radians = Math.PI / 180;
            const from = (start: Point3, heading: number, angle: number): Point3 => [start[0] + 20 * (Math.sin(heading + angle) - Math.sin(heading)), start[1] - 20 * (Math.cos(heading + angle) - Math.cos(heading)), 0];
            const headings = Array.from({ length: pieces }, (_, piece) => piece * (each + degrees) * radians);
            const starts = headings.reduce<Point3[]>((points, heading) => [...points, from(points.at(-1)!, heading, each * radians)], [[0, 0, 0]]);
            return headings.map((heading, piece) => arc(starts[piece]!, from(starts[piece]!, heading, each * radians / 2), starts[piece + 1]!));
        };
        const acrossBothEnds = (points: Point3[], draw: (center: Point3, direction: Point3) => TopoDS_Wire): TopoDS_Wire[] => {
            const [first, second, beforeLast, last] = [points[0]!, points[1]!, points.at(-2)!, points.at(-1)!];
            return [draw(first, [second[0] - first[0], second[1] - first[1], 0]), draw(last, [last[0] - beforeLast[0], last[1] - beforeLast[1], 0])];
        };
        const square = (center: Point3, direction: Point3): TopoDS_Wire => occt.shapes.wire.createSquareWire({ size: SIDE, center, direction });
        const circle = (center: Point3, direction: Point3): TopoDS_Wire => occt.shapes.wire.createCircleWire({ radius: RADIUS, center, direction });
        const hexagon = (center: Point3, direction: Point3): TopoDS_Wire => occt.shapes.wire.createNGonWire({ radius: RADIUS, center, direction, nrCorners: 6 });
        const codeOfBlend = (points: Point3[], from: TopoDS_Wire, to: TopoDS_Wire): unknown => refusalOf(() => occt.operations.pipe({ shape: polyline(...points), shapes: [from, to] }));

        it.each([0.05, 0.3, 0.6, 0.9, 1.8, 5.4])("should keep one profile as thick to the end where every piece turns by %s degrees", degrees => {
            // Arrange
            const path = polyline(...turning(60, degrees));

            // Act
            const shapes = (["square", "circle"] as const).map(outline => ({ outline, shape: occt.operations.pipe({ shape: path, shapes: [profiles[outline]()] }) }));

            // Assert
            expect(shapes.map(({ shape }) => occt.shapeFix.isValid({ shape }))).toEqual([true, true]);
            expect(shapes.map(({ outline, shape }) => volumeOf(shape) / (AREA[outline] * 60))).toEqual([expect.closeTo(1, 5), expect.closeTo(1, 5)]);
        });

        it.each([1.8, 9])("should go from one outline to another where pieces longer than it is wide turn by %s degrees", degrees => {
            // Arrange
            const points = turning(8, degrees, 9);
            const path = polyline(...points);

            // Act
            const shapes = [square, circle].map(outline => occt.operations.pipe({ shape: path, shapes: acrossBothEnds(points, outline) }));

            // Assert
            expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual([true, true]);
            expect(shapes.map((shape, index) => volumeOf(shape) / ([AREA.square, AREA.circle][index]! * 72))).toEqual([expect.closeTo(1, 2), expect.closeTo(1, 2)]);
        });

        it.each([0.3, 1.2])("should go from one circle to another where the pieces turn by no more than %s degrees", degrees => {
            // Arrange
            const points = turning(3, degrees);

            // Act
            const shape = occt.operations.pipe({ shape: polyline(...points), shapes: acrossBothEnds(points, circle) });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape) / (AREA.circle * 3)).toBeCloseTo(1, 3);
        });

        it("should go from one circle to another round a right angle, past a kink too small to see", () => {
            // Arrange
            const points: Point3[] = [[0, 0, 0], [15, 0, 0], [30, 0.005, 0], [30, 20, 0]];

            // Act
            const shape = occt.operations.pipe({ shape: polyline(...points), shapes: acrossBothEnds(points, circle) });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape) / (AREA.circle * 50)).toBeCloseTo(1, 2);
        });

        it("should go from one outline to another along pieces far shorter than it is wide", () => {
            // Arrange
            const turns = [0.3, 0.8, 3].map(degrees => turning(40, degrees));

            // Act
            const shapes = turns.map(points => occt.operations.pipe({ shape: polyline(...points), shapes: acrossBothEnds(points, square) }));

            // Assert
            expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual([true, true, true]);
            expect(shapes.map(shape => volumeOf(shape) / (AREA.square * 40))).toEqual([1, 1, 1].map(whole => expect.closeTo(whole, 3)));
        });

        it("should go from a square to a hexagon along a tight fold of short pieces as along a straight line", () => {
            // Arrange
            const [straight, folded] = [0, 8].map(degrees => turning(12, degrees, 0.5)) as [Point3[], Point3[]];

            // Act
            const shapes = [straight, folded].map(points => occt.operations.pipe({ shape: polyline(...points), shapes: [acrossBothEnds(points, square)[0]!, acrossBothEnds(points, hexagon)[1]!] }));

            // Assert
            expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual([true, true]);
            expect(volumeOf(shapes[1]!) / volumeOf(shapes[0]!)).toBeCloseTo(1, 3);
        });

        it("should say that a piece is too short to go from one outline to another round the sharp corner beside it", () => {
            // Arrange
            const points: Point3[] = [[0, 0, 0], [30, 0, 0], [30, 1, 0]];

            // Act
            const refusal = codeOfBlend(points, acrossBothEnds(points, square)[0]!, acrossBothEnds(points, hexagon)[1]!);

            // Assert
            expect(refusal).toEqual(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.pieceTooShort" }));
        });

        it("should carry an outline round arcs that meet at less than a degree, as thick at the last as at the first", () => {
            // Arrange
            const arcs = joined(...arcsTurning(8, 0.9, 15));

            // Act
            const shapes = (["square", "circle"] as const).map(outline => ({ outline, shape: occt.operations.pipe({ shape: arcs, shapes: [profiles[outline]()] }) }));

            // Assert
            expect(shapes.map(({ shape }) => occt.shapeFix.isValid({ shape }))).toEqual([true, true]);
            expect(shapes.map(({ outline, shape }) => volumeOf(shape) / (AREA[outline] * occt.shapes.wire.getWireLength({ shape: arcs })))).toEqual([expect.closeTo(1, 3), expect.closeTo(1, 3)]);
        });

        it("should keep every wall of a square where an arc leaves its plane at a fraction of a degree, as where they meet smoothly", () => {
            // Arrange
            const bend = (degrees: number): TopoDS_Wire => {
                const [sine, cosine] = [Math.sin(degrees * Math.PI / 180), Math.cos(degrees * Math.PI / 180)];
                const at = (angle: number): Point3 => {
                    const [ahead, aside] = [40 * Math.sin(angle), 40 * (1 - Math.cos(angle))];
                    return [30 + ahead * cosine - 0.6 * aside * sine, ahead * sine + 0.6 * aside * cosine, 0.8 * aside];
                };
                return joined(leg(), arc(at(0), at(Math.PI / 6), at(Math.PI / 3)));
            };

            // Act
            const shapes = [0, 0.1].map(degrees => occt.operations.pipe({ shape: bend(degrees), shapes: [profiles.square()] }));

            // Assert
            expect(shapes.map(shape => occt.shapes.face.getFaces({ shape }).length)).toEqual([10, 10]);
            expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual([true, true]);
            expect(shapes.map(shape => volumeOf(shape) / (AREA.square * (30 + 40 * Math.PI / 3)))).toEqual([expect.closeTo(1, 3), expect.closeTo(1, 3)]);
        });
    });

    describe("where a line meets an arc at an angle", () => {
        const length = 30 + 20 * Math.PI;

        it.each([
            { what: "an arc of a quarter turn", path: () => joined(leg(), arc([30, 0, 0], [30 + 20 * (1 - Math.SQRT1_2), 20 * Math.SQRT1_2, 0], [50, 20, 0])), along: 30 + 10 * Math.PI },
            { what: "an arc of half a turn", path: lineAndArc, along: length },
            { what: "an arc of half a turn drawn from its far end", path: () => joined(leg(), arc([70, 0, 0], [50, 20, 0], [30, 0, 0])), along: length },
            { what: "an arc of three quarters of a turn", path: () => joined(leg(), arc([30, 0, 0], [50 + 20 * Math.SQRT1_2, 20 * Math.SQRT1_2, 0], [50, -20, 0])), along: 30 + 30 * Math.PI },
            { what: "the two ends of a half circle, closed by a line", path: () => joined(occt.shapes.edge.line({ start: [-20, 0, 0], end: [20, 0, 0] }), arc([20, 0, 0], [0, 20, 0], [-20, 0, 0])), along: 40 + 20 * Math.PI },
        ])("should keep an outline with corners as thick after it as before, whichever corner it starts from: $what", ({ path, along }) => {
            // Act
            const shapes = [0, 1, 2, 3].map(first => occt.operations.pipe({ shape: path(), shapes: [ringFrom(first)] }));

            // Assert
            expect(shapes.map(shape => occt.shapeFix.isValid({ shape }))).toEqual([true, true, true, true]);
            expect(shapes.map(shape => volumeOf(shape) / (AREA.square * along))).toEqual(shapes.map(() => expect.closeTo(1, 3)));
        });

        const unnamedOf = ({ shape, histories: [history] }: ReturnType<typeof occt.operations.pipeWithHistory>): { area: number; offTheHalvingPlane: Point3[] } => {
            const named = new Set([...history!.facesFromEdges.flat(), ...history!.facesFromVertices.flat(), ...history!.firstFaces, ...history!.lastFaces]);
            const ledges = occt.shapes.face.getFaces({ shape }).filter((_, face) => !named.has(face));
            const corners = ledges.flatMap(ledge => occt.shapes.vertex.getVerticesAsPoints({ shape: ledge }));
            return { area: ledges.reduce((sum, ledge) => sum + occt.shapes.face.getFaceArea({ shape: ledge }), 0), offTheHalvingPlane: corners.filter(([x, y]) => Math.abs(x + y - 30) > 1e-6) };
        };

        it("should sweep a whole circle as well as one drawn as three arcs, and name every face of both but the thin ledges on the plane that halves the corner", () => {
            // Arrange
            const at = (degrees: number): Point3 => [0, RADIUS * Math.cos(degrees * Math.PI / 180), RADIUS * Math.sin(degrees * Math.PI / 180)];
            const arcs = [0, 120, 240].map(from => occt.shapes.edge.arcThroughThreePoints({ start: at(from), middle: at(from + 60), end: at(from + 120) }));

            // Act
            const pipes = [profiles.circle(), joined(...arcs)].map(profile => occt.operations.pipeWithHistory({ shape: lineAndArc(), shapes: [profile] }));

            // Assert
            expect(pipes.map(({ shape }) => occt.shapeFix.isValid({ shape }))).toEqual([true, true]);
            expect(pipes.map(({ shape }) => volumeOf(shape) / (AREA.circle * length))).toEqual([expect.closeTo(1, 3), expect.closeTo(1, 3)]);
            expect(pipes.map(({ histories: [history] }) => history!.facesFromEdges.map(walls => walls.length >= 2))).toEqual([[true], [true, true, true]]);
            expect(pipes.map(unnamedOf).flatMap(({ offTheHalvingPlane }) => offTheHalvingPlane)).toEqual([]);
            expect(Math.max(...pipes.map(pipe => unnamedOf(pipe).area))).toBeLessThan(AREA.circle / 25);
        });

        it("should name every face of a bar where its arc leaves the plane of the corner, but the thin ledges on the plane that halves it", () => {
            // Act
            const pipe = occt.operations.pipeWithHistory({ shape: outOfPlane(), shapes: [profiles.square()] });

            // Assert
            const { shape, histories: [history] } = pipe;
            const { area, offTheHalvingPlane } = unnamedOf(pipe);
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape) / (AREA.square * (30 + 40 * Math.PI / 3))).toBeCloseTo(1, 3);
            expect(history!.facesFromEdges.filter(walls => walls.length < 2)).toEqual([]);
            expect(offTheHalvingPlane).toEqual([]);
            expect(area).toBeLessThan(AREA.square / 100);
        });

        it.each([2.4, 2.5])("should say that no pipe turns straight back on itself where two arcs meet in a point, with the path turned %s radians", angle => {
            // Arrange
            const turned = (x: number, y: number): Point3 => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), 0];
            const reach = 9 * Math.SQRT1_2;
            const cusp = joined(
                arc(turned(-9, -9), turned(reach - 9, -reach), [0, 0, 0]),
                arc([0, 0, 0], turned(9 - reach, -reach), turned(9, -9)),
            );
            const circle = occt.shapes.wire.createCircleWire({ radius: 1, center: turned(-9, -9), direction: turned(1, 0) });

            // Act
            const refusal = refusalOf(() => occt.operations.pipe({ shape: cusp, shapes: [circle] }));

            // Assert
            expect(refusal).toEqual(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.brokenCorner" }));
        });

        it("should carry a profile with an inner corner to where the arc leaves the plane, and past it", () => {
            // Arrange
            const angle = polyline([0, -2, -2], [0, 3, -2], [0, 3, 0], [0, 0, 0], [0, 0, 4], [0, -2, 4], [0, -2, -2]);

            // Act
            const shape = occt.operations.pipe({ shape: outOfPlane(), shapes: [angle] });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape) / (18 * 30 + 18 * 40 * Math.PI / 3)).toBeCloseTo(1, 1);
        });

        it("should carry a star round the corner between two arcs that leave the plane of each other", () => {
            // Arrange
            const star = polyline(...Array.from({ length: 11 }, (_, point): Point3 => {
                const [reach, angle] = [point % 2 === 0 ? RADIUS : RADIUS / 3, point * Math.PI / 5];
                return [0, reach * Math.cos(angle), reach * Math.sin(angle)];
            }));
            const path = arcsApart(15, 40, 20, 20, 50, 0.9);

            // Act
            const shape = occt.operations.pipe({ shape: path, shapes: [star] });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape) / (5 * RADIUS * RADIUS / 3 * Math.sin(Math.PI / 5) * occt.shapes.wire.getWireLength({ shape: path }))).toBeCloseTo(1, 2);
        });

        it("should say that an arc between two corners is too short for them", () => {
            // Arrange
            const path = joined(leg(), arc([30, 0, 0], [30.05, 1, 0], [30, 2, 0]), occt.shapes.edge.line({ start: [30, 2, 0], end: [0, 2, 0] }));

            // Act
            const refusal = refusalOf(() => occt.operations.pipe({ shape: path, shapes: [profiles.circle()] }));

            // Assert
            expect(refusal).toEqual(expect.objectContaining({ name: "KernelOperationError", code: "occt.pipe.pieceTooShort" }));
        });
    });
});
