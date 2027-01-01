import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { BaseBitByBit } from "@bitbybit-dev/base";
import { distance3, polar2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { OCCTService } from "../../occ-service";
import { partsWithHistories } from "../../__test__/parts-with-histories";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Feature = Models.OCCT.DesignFeature;
type Step = Models.OCCT.DesignStructureStep;
type Corner = readonly [number, number];
type SketchConstraint = NonNullable<Models.OCCT.DesignSketchFeature["constraints"]>[number];

const MIRRORED: Inputs.Base.TransformMatrix = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 60, 0, 0, 1];
const PLATE: readonly Corner[] = [[0, 0], [40, 0], [40, 20], [0, 20]];
const BOSS: readonly Corner[] = [[5, 5], [15, 5], [15, 15], [5, 15]];
const SQUARED: readonly SketchConstraint[] = [{ type: "coincident", of: ["side0.start", "origin"] }, { type: "horizontal", of: ["side0"] }, { type: "vertical", of: ["side1"] }, { type: "horizontal", of: ["side2"] }, { type: "vertical", of: ["last"] }];
const NO_FEATURES = "it came without features";
const NO_SHAPE_BEFORE = "the shape it changes was not given or could not be read";
const DIFFERS = "its features make another shape than the file holds";
const LOST_COLOURS = "the colours of single faces cannot be kept on the rebuilt body";

describe("parts that come with the features they were made of", () => {
    let occ: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        occ = await createBitbybitOcct();
        occt = new OCCTService(occ);
    }, 120_000);

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const prism = (corners: readonly Corner[], from: number, to: number): TopoDS_Shape => {
        const face = occt.shapes.face.createPolygonFace({ points: corners.map(([x, y]): Inputs.Base.Point3 => [x, y, from]) });
        return occt.operations.extrude({ shape: face, direction: [0, 0, to - from] });
    };

    const pin = (at: Corner, radius: number, from: number, to: number): TopoDS_Shape =>
        occt.shapes.solid.createCylinder({ radius, height: to - from, center: [at[0], at[1], from], direction: [0, 0, 1] });

    const joined = (shapes: TopoDS_Shape[], keepEdges = false): TopoDS_Shape => occt.booleans.union({ shapes, keepEdges });

    const cut = (shape: TopoDS_Shape, shapes: TopoDS_Shape[]): TopoDS_Shape => occt.booleans.difference({ shape, shapes, keepEdges: false });

    const plate = (): TopoDS_Shape => prism(PLATE, 0, 10);

    const halves = (): TopoDS_Shape => joined([prism([[0, 0], [20, 0], [20, 20], [0, 20]], 0, 10), prism([[20, 0], [40, 0], [40, 20], [20, 20]], 0, 10)], true);

    const thirds = (): TopoDS_Shape => joined([[0, 10], [10, 30], [30, 40]].map(([from, to]) => prism([[from!, 0], [to!, 0], [to!, 20], [from!, 20]], 0, 10)), true);

    const column = (x: number): Corner[] => [[x, 0], [x + 10, 0], [x + 10, 20], [x, 20]];

    const movedBy = (x: number): Inputs.Base.TransformMatrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];

    const text = (shape: TopoDS_Shape): string => occt.io.saveShapeBrep({ shape });

    const placedPlate = (): string => text(occt.shapes.solid.createBox({ width: 40, height: 20, length: 10, center: [20, 10, 5] }))
        .replace("\nLocations 0\n", "\nLocations 1\n1\n1 0 0 100\n0 1 0 0\n0 0 1 0\n").replace(/\n\+1 0\s*$/, "\n+1 1 ");

    const outline = (id: string, corners: readonly Corner[], z: number): Models.OCCT.DesignSketchFeature => ({
        id, type: "sketch", on: { frame: { origin: [0, 0, z], normal: [0, 0, 1], direction: [1, 0, 0] } }, start: [...corners[0]!],
        pen: [...corners.slice(1).map((to, index) => ({ type: "line" as const, id: `side${index}`, to: [...to] as [number, number] })), { type: "close", id: "last" }],
    });

    const pads = (distance: number): Feature[] => [outline("outline", PLATE, 0), { id: "Body", type: "extrude", profile: "outline", distance }];

    const partedPads = (): Feature[] => [outline("outline", [[0, 0], [20, 0], [40, 0], [40, 20], [20, 20], [0, 20]], 0), pads(10)[1]!];

    const arcPads = (turn: number): Feature[] => {
        const [start, over, across, under] = [0, 90, 180, 270].map(degrees => polar2(10, new BaseBitByBit().math.degToRad({ number: degrees + turn })));
        return [
            { id: "outline", type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } }, start: start!, pen: [{ type: "threePointArc", id: "one", through: over!, to: across! }, { type: "threePointArc", id: "other", through: under!, to: start! }] },
            pads(10)[1]!,
        ];
    };

    const heldPads = (constraints: SketchConstraint[], guides?: Models.OCCT.DesignLoop[]): Feature[] => [{ ...outline("outline", PLATE, 0), ...guides === undefined ? {} : { guides }, constraints }, pads(10)[1]!];

    const drills = (...at: Corner[]): Feature[] => [
        { id: "bores", type: "sketch", on: { frame: { origin: [0, 0, 10], normal: [0, 0, 1], direction: [1, 0, 0] } }, loops: at.map(([x, y], index) => ({ pen: [{ type: "circle", id: `bore${index}`, centre: [x, y], radius: 2 }] })) },
        { id: "drill", type: "extrude", profile: "bores", through: true, flip: true, body: "Body", join: "cut" },
    ];

    const boss: Feature[] = [outline("square", BOSS, 10), { id: "boss", type: "extrude", profile: "square", distance: 5, body: "Body", join: "add" }];

    const rounds = (id: string, radius: number): Feature => ({ id, type: "fillet", body: "Body", edges: [], radius });

    const unlike = (feature: object): Feature => feature as Feature;

    const imported = (steps: Step[], shape: TopoDS_Shape, more: Partial<Models.OCCT.DesignStructurePart> = {}): Models.OCCT.DesignFromStep =>
        occt.design.fromStructure({ parts: [{ id: "part", name: "Bracket", shape: text(shape), history: { body: "Body", steps }, ...more }], placements: [{ source: "part" }] });

    const partIn = (made: Models.OCCT.DesignFromStep, index = 0): Models.OCCT.DesignPartDocument =>
        made.documents.filter((document): document is Models.OCCT.DesignPartDocument => document.kind !== "assembly")[index]!;

    const kinds = (made: Models.OCCT.DesignFromStep, index = 0): string[] => partIn(made, index).features.map(({ id, type }) => `${id} ${type}`);

    const stopsIn = (made: Models.OCCT.DesignFromStep): unknown => made.report.histories?.map(({ steps, kept, stops }) => ({ steps, kept, stops }));

    const built = (document: Models.OCCT.DesignPartDocument, made: Models.OCCT.DesignFromStep): Models.OCCT.DesignBuildResult<TopoDS_Shape> =>
        occt.design.build({ document, assets: Object.fromEntries(made.assets.map(asset => [asset.id, asset.data])) });

    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });

    const expectSameShape = (made: Models.OCCT.DesignFromStep, shape: TopoDS_Shape, index = 0): void => {
        const document = partIn(made, index);
        const result = built(document, made);
        expect(occt.design.validate({ document })).toEqual([]);
        expect(result.report.map(({ status }) => status)).toEqual(document.features.map(() => "ok"));
        const [own, given] = [result.parts[0]!.shape, shape].map(each => occt.operations.boundingBoxOfShape({ shape: each }));
        expect(volumeOf(result.parts[0]!.shape)).toBeCloseTo(volumeOf(shape), 4);
        expect(distance3(own!.min, given!.min) + distance3(own!.max, given!.max)).toBeLessThan(1e-3);
    };

    const edgeAt = (shape: TopoDS_Shape, midpoint: Inputs.Base.Point3): number =>
        occt.analysis.signatures({ shape }).edges.find(edge => distance3(edge.midpoint, midpoint) < 1e-6)!.index;

    const faceAt = (shape: TopoDS_Shape, centre: Inputs.Base.Point3): number =>
        occt.analysis.signatures({ shape }).faces.find(face => distance3(face.centre, centre) < 1e-6)!.index;

    const faceFacing = (shape: TopoDS_Shape, z: number, up: 1 | -1): number =>
        occt.analysis.signatures({ shape }).faces.find(face => Math.abs(face.centre[2] - z) < 1e-6 && face.normal[2] * up > 0.99)!.index;

    const rounded = (shape: TopoDS_Shape, edge: number, radius: number): TopoDS_Shape => occt.fillets.filletEdges({ shape, indexes: [edge], radius });

    const ring = (turn: number): Corner[] => [0, 120, 240].map(angle => {
        return polar2(12, new BaseBitByBit().math.degToRad({ number: angle + turn }));
    });
    const disc = (at: Corner[], radius = 2): TopoDS_Shape => cut(pin([0, 0], 20, 0, 5), at.map(corner => pin(corner, radius, -1, 6)));
    const discSteps = (at: Corner[]): Step[] => [{
        features: [
            { id: "round", type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } }, loops: [{ pen: [{ type: "circle", id: "rim", centre: [0, 0], radius: 20 }] }, ...at.map((centre, index) => ({ pen: [{ type: "circle" as const, id: `hole${index}`, centre: [...centre] as [number, number], radius: 2 }] }))] },
            { id: "Body", type: "extrude", profile: "round", distance: 5 },
        ],
    }];

    describe("features that make the shape the file holds", () => {
        it("should make a part of its features alone, with no shape to import", () => {
            // Arrange
            const drilled = cut(plate(), [pin([10, 10], 2, -1, 11), pin([30, 10], 2, -1, 11)]);
            const steps: Step[] = [{ name: "Pad", features: pads(10), shape: text(plate()) }, { name: "Pocket", features: drills([10, 10], [30, 10]) }];

            // Act
            const made = imported(steps, drilled, { color: "#336699" });

            // Assert
            expect(kinds(made)).toEqual(["outline sketch", "Body extrude", "bores sketch", "drill extrude"]);
            expect(partIn(made).parts).toEqual([{ id: "part", name: "Bracket", body: "Body", appearance: { color: "#336699" } }]);
            expect([made.assets, partIn(made).assets]).toEqual([[], undefined]);
            expect(made.report).toEqual({ parts: 1, assemblies: 0, components: 0, notes: [], histories: [{ part: "part", document: made.root, steps: 2, kept: 2, stops: [] }] });
            expectSameShape(made, drilled);
        });

        it("should round the edge the file counts on its own shape, whatever number it has on the rebuilt one", () => {
            // Arrange
            const edge = edgeAt(plate(), [40, 0, 5]);
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { features: [rounds("round", 3)], picks: [{ feature: "round", edges: [edge] }] }];
            const round = rounded(plate(), edge, 3);

            // Act
            const made = imported(steps, round);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 2, stops: [] }]);
            expectSameShape(made, round);
        });

        it("should round one edge the file holds in two pieces, and one of its pieces alone", () => {
            // Arrange
            const pieces = [edgeAt(halves(), [10, 0, 10]), edgeAt(halves(), [30, 0, 10])];
            const round = rounded(plate(), edgeAt(plate(), [20, 0, 10]), 3);
            const steps = (edges: number[]): Step[] => [{ features: pads(10), shape: text(halves()) }, { features: [rounds("round", 3)], picks: [{ feature: "round", edges }] }];

            // Act
            const [both, first] = [imported(steps(pieces), round), imported(steps([pieces[0]!]), round)];

            // Assert
            expect([stopsIn(both), stopsIn(first)]).toEqual([[{ steps: 2, kept: 2, stops: [] }], [{ steps: 2, kept: 2, stops: [] }]]);
            expectSameShape(both, round);
            expectSameShape(first, round);
        });

        it("should round the edges the rebuilt body holds in more pieces than the file does", () => {
            // Arrange
            const cornered = rounded(plate(), edgeAt(plate(), [40, 20, 5]), 3);
            const front = edgeAt(cornered, [20, 0, 10]);
            const steps: Step[] = [
                { shape: text(thirds()) },
                { features: [rounds("corner", 3)], picks: [{ feature: "corner", edges: [edgeAt(thirds(), [40, 20, 5])] }], shape: text(cornered) },
                { features: [rounds("front", 2)], picks: [{ feature: "front", edges: [front] }] },
            ];
            const round = rounded(cornered, front, 2);

            // Act
            const made = imported(steps, round);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 2, stops: [{ step: 0, reason: NO_FEATURES }] }]);
            expect(partIn(made).features[2]).toMatchObject({ id: "front", edges: { count: 3 } });
            expectSameShape(made, round);
        });

        it("should round every edge of a picked face but those its neighbour runs smoothly into", () => {
            // Arrange
            const edge = edgeAt(plate(), [40, 0, 5]);
            const once = rounded(plate(), edge, 3);
            const top = occt.analysis.signatures({ shape: once }).faces.find(face => face.normal[2] > 0.99)!.index;
            const round = occt.fillets.filletEdges({ shape: once, indexes: occt.select.edges.ofFaces({ shape: once, indexes: [top] }), radius: 1 });
            const steps: Step[] = [
                { features: pads(10), shape: text(plate()) },
                { features: [rounds("round", 3)], picks: [{ feature: "round", edges: [edge] }], shape: text(once) },
                { features: [rounds("soften", 1)], picks: [{ feature: "soften", edges: [edgeAt(once, [37, 0, 5])], faces: [top] }] },
            ];

            // Act
            const made = imported(steps, round);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 3, stops: [] }]);
            expectSameShape(made, round);
        });

        it("should draw a sketch on the face the file attaches it to, so it moves with that face", () => {
            // Arrange
            const whole = joined([plate(), prism(BOSS, 10, 15)]);
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { features: boss, picks: [{ feature: "square", faces: [faceAt(plate(), [20, 10, 10])] }] }];

            // Act
            const made = imported(steps, whole);

            // Assert
            const document = partIn(made);
            const sketch = document.features[2] as Models.OCCT.DesignSketchFeature;
            const higher = { ...document, features: document.features.map(feature => feature.id === "Body" ? { ...feature, distance: 20 } as Feature : feature) };
            expect(sketch.on).toEqual({ face: expect.objectContaining({ of: "Body", role: "end", count: 1 }) as unknown, origin: [0, 0, 10], direction: [1, 0, 0] });
            expectSameShape(made, whole);
            expect(occt.operations.boundingBoxOfShape({ shape: built(higher, made).parts[0]!.shape }).max[2]).toBeCloseTo(25, 3);
        });

        it("should keep a sketch where it stands when the face it is attached to is curved, gone or in another plane", () => {
            // Arrange
            const whole = joined([plate(), prism(BOSS, 10, 15)]);
            const drum = pin([0, 0], 5, 0, 10);
            const side = occt.analysis.signatures({ shape: drum }).faces.find(face => face.type === Inputs.OCCT.surfaceTypeEnum.cylinder)!.index;
            const on = (face: number, shape: TopoDS_Shape): Step[] => [{ features: pads(10), shape: text(shape) }, { features: boss, picks: [{ feature: "square", faces: [face] }] }];

            // Act
            const made = [imported(on(side, drum), whole), imported(on(99, plate()), whole), imported(on(faceAt(plate(), [20, 0, 5]), plate()), whole)];

            // Assert
            expect(made.map(each => partIn(each).features[2])).toEqual(made.map(() => boss[0]));
            expect(made.map(stopsIn)).toEqual(made.map(() => [{ steps: 2, kept: 2, stops: [] }]));
        });

        it("should keep a sketch where it stands when it is drawn off the face it is attached to", () => {
            // Arrange
            const above: Feature[] = [outline("square", BOSS, 12), { id: "pocket", type: "extrude", profile: "square", distance: -5, body: "Body", join: "cut" }];
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { features: above, picks: [{ feature: "square", faces: [faceAt(plate(), [20, 10, 10])] }] }];
            const pocketed = cut(plate(), [prism(BOSS, 7, 12)]);

            // Act
            const made = imported(steps, pocketed);

            // Assert
            expect(partIn(made).features[2]).toEqual(above[0]);
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 2, stops: [] }]);
            expectSameShape(made, pocketed);
        });

        it("should draw a sketch on a face the rebuilt body holds whole where the file holds two", () => {
            // Arrange
            const steps: Step[] = [{ features: pads(10), shape: text(halves()) }, { features: boss, picks: [{ feature: "square", faces: [faceAt(halves(), [10, 10, 10])] }] }];

            // Act
            const made = imported(steps, joined([plate(), prism(BOSS, 10, 15)]));

            // Assert
            expect(partIn(made).features[2]).toMatchObject({ on: { face: { of: "Body", role: "end" } } });
        });

        it("should keep what holds a sketch where it is drawn, with its guides, so a size changes the body", () => {
            // Arrange
            const width: SketchConstraint = { id: "width", type: "length", of: ["side0"], value: 40 };
            const held = heldPads([width, ...SQUARED, { type: "on", of: ["middle.end", "side1"] }], [{ start: [0, 0], pen: [{ type: "line", id: "middle", to: [40, 10] }] }]);

            // Act
            const made = imported([{ features: held }], plate());

            // Assert
            const document = partIn(made);
            const wider = { ...document, features: document.features.map(feature => feature.type === "sketch" ? { ...feature, constraints: [{ ...width, value: 60 }, ...SQUARED] } : feature) };
            expect(document.features[0]).toEqual(held[0]);
            expect(made.report.histories).toEqual([{ part: "part", document: made.root, steps: 1, kept: 1, stops: [] }]);
            expectSameShape(made, plate());
            expect(volumeOf(built(wider, made).parts[0]!.shape)).toBeCloseTo(12000, 4);
        });

        it("should keep a sketch as it is drawn, and name it, when what is said to hold it does not hold there or says nothing of it", () => {
            // Arrange
            const elsewhere = heldPads([{ type: "length", of: ["side0"], value: 41 }, ...SQUARED]);
            const against = heldPads([{ type: "length", of: ["side0"], value: 40 }, { type: "length", of: ["side2"], value: 30 }, ...SQUARED]).map((feature, index) => index === 0 ? { ...feature, name: "Outline" } : feature);
            const ofNothing = heldPads([{ type: "length", of: ["gone"], value: 40 }]);
            const guides: Models.OCCT.DesignLoop[] = [{ pen: [{ type: "circle", id: "mark", centre: [40, 0], radius: 3 }] }];
            const withoutDirection = heldPads([{ type: "angle", of: ["side0.start", "mark.centre", "side1.start"], value: 90 }], guides);

            // Act
            const made = [elsewhere, against, ofNothing, withoutDirection].map(features => imported([{ features }], plate()));

            // Assert
            expect(made.map(({ report }) => report.histories?.map(({ kept, stops, unconstrained }) => ({ kept, stops, unconstrained })))).toEqual([
                [{ kept: 1, stops: [], unconstrained: ["outline"] }], [{ kept: 1, stops: [], unconstrained: ["Outline"] }], [{ kept: 1, stops: [], unconstrained: ["outline"] }], [{ kept: 1, stops: [], unconstrained: ["outline"] }],
            ]);
            expect(made.map(each => partIn(each).features[0])).toEqual([outline("outline", PLATE, 0), { ...outline("outline", PLATE, 0), name: "Outline" }, outline("outline", PLATE, 0), { ...outline("outline", PLATE, 0), guides }]);
            made.forEach(each => { expectSameShape(each, plate()); });
        });

        it("should keep the points of a sketch, whether what is said to hold them holds there or not", () => {
            // Arrange
            const points: Models.OCCT.DesignSketchPoint[] = [{ id: "left", at: [10, 10] }, { id: "right", at: [30, 10] }];
            const spotted = (apart: number): Feature[] => {
                const [sketch, ...pad] = heldPads([{ type: "distanceX", of: ["left", "right"], value: apart }]);
                return [{ ...sketch, points } as Feature, ...pad];
            };

            // Act
            const made = [20, 21].map(apart => imported([{ features: spotted(apart) }], plate()));

            // Assert
            expect(made.map(each => [partIn(each).features[0], each.report.histories?.[0]?.unconstrained])).toEqual([[spotted(20)[0], undefined], [{ ...outline("outline", PLATE, 0), points }, ["outline"]]]);
            made.forEach(each => { expectSameShape(each, plate()); });
        });

        it("should not name a sketch that went with the steps before a ready shape", () => {
            // Arrange
            const loosened = heldPads([{ type: "length", of: ["side0"], value: 41 }]);
            const whole = joined([plate(), prism(BOSS, 10, 15)]);

            // Act
            const made = imported([{ features: loosened }, { shape: text(plate()) }, { features: boss }], whole);

            // Assert
            expect(made.report.histories).toEqual([{ part: "part", document: made.root, steps: 3, kept: 1, stops: [{ step: 1, reason: NO_FEATURES }] }]);
        });

        it("should keep suppressed features, which change nothing", () => {
            // Arrange
            const asleep = boss.map(feature => ({ ...feature, suppressed: true }));
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { features: asleep, picks: [{ feature: "square", faces: [faceAt(plate(), [20, 10, 10])] }] }];

            // Act
            const made = imported(steps, plate());

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 2, stops: [] }]);
            expect(partIn(made).features.slice(2)).toEqual(asleep);
        });

        it("should round the rim of a cone picked by its side, whose seam and tip are no edges to round", () => {
            // Arrange
            const cone = occt.shapes.solid.createCone({ radius1: 10, radius2: 0, height: 20, angle: 360, center: [0, 0, 0], direction: [0, 0, 1] });
            const { faces, edges } = occt.analysis.signatures({ shape: cone });
            const side = faces.find(face => face.type === Inputs.OCCT.surfaceTypeEnum.cone)!.index;
            const round = rounded(cone, edges.find(edge => edge.type === Inputs.OCCT.curveTypeEnum.circle)!.index, 1);
            const turned: Feature[] = [
                { id: "half", type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [0, -1, 0], direction: [1, 0, 0] } }, start: [0, 0], pen: [{ type: "line", id: "base", to: [10, 0] }, { type: "line", id: "slope", to: [0, 20] }, { type: "close", id: "axis" }] },
                { id: "Body", type: "revolve", profile: "half", axis: { origin: [0, 0, 0], direction: [0, 0, 1] }, angle: 360 },
            ];
            const steps: Step[] = [{ features: turned, shape: text(cone) }, { features: [rounds("round", 1)], picks: [{ feature: "round", faces: [side] }] }];

            // Act
            const made = imported(steps, round);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 2, stops: [] }]);
            expectSameShape(made, round);
        });

        it("should tell apart faces in one plane by where the picked one lies", () => {
            // Arrange
            const towers = (): TopoDS_Shape => joined([plate(), prism([[0, 0], [10, 0], [10, 20], [0, 20]], 10, 20), prism([[30, 0], [40, 0], [40, 20], [30, 20]], 10, 20)]);
            const drilled = (): TopoDS_Shape => cut(towers(), [pin([35, 10], 2, 15, 21)]);
            const whole = joined([drilled(), prism([[32, 2], [38, 2], [38, 5], [32, 5]], 20, 23)]);
            const tower = (id: string, x: number): Feature[] => [outline(`${id}Outline`, [[x, 0], [x + 10, 0], [x + 10, 20], [x, 20]], 10), { id, type: "extrude", profile: `${id}Outline`, distance: 10, body: "Body", join: "add" }];
            const steps: Step[] = [
                { features: [...pads(10), ...tower("left", 0), ...tower("right", 30)], shape: text(towers()) },
                { features: [{ id: "bore", type: "sketch", on: { frame: { origin: [0, 0, 20], normal: [0, 0, 1], direction: [1, 0, 0] } }, pen: [{ type: "circle", id: "c", centre: [35, 10], radius: 2 }] }, { id: "drill", type: "extrude", profile: "bore", distance: -5, body: "Body", join: "cut" }], shape: text(drilled()) },
                { features: [outline("tab", [[32, 2], [38, 2], [38, 5], [32, 5]], 20), { id: "raise", type: "extrude", profile: "tab", distance: 3, body: "Body", join: "add" }], picks: [{ feature: "tab", step: 0, faces: [faceAt(towers(), [35, 10, 20])] }] },
            ];

            // Act
            const made = imported(steps, whole);

            // Assert
            const tab = partIn(made).features.find(({ id }) => id === "tab") as Models.OCCT.DesignSketchFeature;
            expect(tab.on).toMatchObject({ face: { of: "right", role: "end" } });
            expectSameShape(made, whole);
        });

        it("should draw a sketch on what later steps left of its face, not on a face that looks the other way in the same plane", () => {
            // Arrange
            const block = (id: string, from: number, to: number, distance: number, join: "add" | "cut"): Feature[] =>
                [outline(`${id}Outline`, [[from, 0], [to, 0], [to, 20], [from, 20]], 10), { id, type: "extrude", profile: `${id}Outline`, distance, body: "Body", join }];
            const whole = joined([prism(PLATE, 0, 5), prism([[0, 0], [5, 0], [5, 20], [0, 20]], 5, 10), prism([[10, 0], [30, 0], [30, 20], [10, 20]], 10, 15), prism([[1, 1], [4, 1], [4, 4], [1, 4]], 10, 12)]);
            const steps: Step[] = [
                { features: pads(10), shape: text(plate()) },
                { features: [...block("lower", 5, 40, -5, "cut"), ...block("lid", 10, 30, 5, "add")] },
                { features: [outline("tab", [[1, 1], [4, 1], [4, 4], [1, 4]], 10), { id: "raise", type: "extrude", profile: "tab", distance: 2, body: "Body", join: "add" }], picks: [{ feature: "tab", step: 0, faces: [faceAt(plate(), [20, 10, 10])] }] },
            ];

            // Act
            const made = imported(steps, whole);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 3, stops: [] }]);
            expect(partIn(made).features.find(({ id }) => id === "tab")).toMatchObject({ on: { face: { of: "Body", role: "end" } } });
        });

        it("should leave a sketch where it stands when its own face is gone and another one lies in the same plane", () => {
            // Arrange
            const tower = (id: string, x: number): Feature[] => [outline(`${id}Outline`, column(x), 10), { id, type: "extrude", profile: `${id}Outline`, distance: 10, body: "Body", join: "add" }];
            const towers = joined([plate(), prism(column(0), 10, 20), prism(column(30), 10, 20)]);
            const lowered = cut(towers, [prism(column(0), 16, 21)]);
            const tab: Corner[] = [[2, 5], [8, 5], [8, 15], [2, 15]];
            const whole = cut(lowered, [prism(tab, 12, 20)]);
            const steps: Step[] = [
                { features: [...pads(10), ...tower("left", 0), ...tower("right", 30)], shape: text(towers) },
                { features: [outline("low", column(0), 21), { id: "lower", type: "extrude", profile: "low", distance: -5, body: "Body", join: "cut" }], shape: text(lowered) },
                { features: [outline("tab", tab, 20), { id: "hollow", type: "extrude", profile: "tab", distance: -8, body: "Body", join: "cut" }], picks: [{ feature: "tab", step: 0, faces: [faceAt(towers, [5, 10, 20])] }] },
            ];

            // Act
            const made = imported(steps, whole);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 3, stops: [] }]);
            expect(partIn(made).features.find(({ id }) => id === "tab")).toEqual(outline("tab", tab, 20));
        });

        it.each<[string, Feature, number, number, object]>([
            ["ahead of its sketch", { id: "column", type: "extrude", profile: "square", body: "Body", join: "add" }, 10, 20, { of: "roof", role: "start" }],
            ["behind its sketch, turning it round", { id: "column", type: "extrude", profile: "square", body: "Body", join: "add" }, 20, 10, { of: "Body", role: "end" }],
        ])("should end an extrude at the face the file names %s, so it follows that face", (_, column, from, at, face) => {
            // Arrange
            const [post, roof] = [prism([[0, 0], [5, 0], [5, 20], [0, 20]], 10, 20), prism(PLATE, 20, 25)];
            const frame = joined([plate(), post, roof]);
            const whole = joined([frame, prism(BOSS, 10, 20)]);
            const shed: Feature[] = [
                outline("postOutline", [[0, 0], [5, 0], [5, 20], [0, 20]], 10), { id: "post", type: "extrude", profile: "postOutline", distance: 10, body: "Body", join: "add" },
                outline("roofOutline", PLATE, 20), { id: "roof", type: "extrude", profile: "roofOutline", distance: 5, body: "Body", join: "add" },
            ];
            const steps: Step[] = [{ features: [...pads(10), ...shed], shape: text(frame) }, { features: [outline("square", BOSS, from), column], picks: [{ feature: "column", faces: [faceFacing(frame, at, from === 10 ? -1 : 1)] }] }];

            // Act
            const made = imported(steps, whole);

            // Assert
            const { until, flip } = partIn(made).features.at(-1) as Models.OCCT.DesignExtrudeFeature;
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 2, stops: [] }]);
            expect([until, flip]).toEqual([expect.objectContaining({ ...face, count: 1 }), from === 10 ? undefined : true]);
            expectSameShape(made, whole);
        });

        it("should end a cut at a curved face the file names", () => {
            // Arrange
            const slot: Corner[] = [[19, 5], [21, 5], [21, 15], [19, 15]];
            const bored = cut(plate(), [occt.shapes.solid.createCylinder({ radius: 2, height: 22, center: [20, -1, 5], direction: [0, 1, 0] })]);
            const whole = cut(bored, [prism(slot, 5, 11)]);
            const wall = occt.analysis.signatures({ shape: bored }).faces.find(({ type }) => type === Inputs.OCCT.surfaceTypeEnum.cylinder)!.index;
            const bore: Feature[] = [
                { id: "round", type: "sketch", on: { frame: { origin: [20, 0, 5], normal: [0, 1, 0], direction: [1, 0, 0] } }, pen: [{ type: "circle", id: "rim", centre: [0, 0], radius: 2 }] },
                { id: "bore", type: "extrude", profile: "round", through: true, symmetric: true, body: "Body", join: "cut" },
            ];
            const steps: Step[] = [
                { features: [...pads(10), ...bore], shape: text(bored) },
                { features: [outline("slotOutline", slot, 10), { id: "slot", type: "extrude", profile: "slotOutline", flip: true, body: "Body", join: "cut" }], picks: [{ feature: "slot", faces: [wall] }] },
            ];

            // Act
            const made = imported(steps, whole);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 2, stops: [] }]);
            expect(partIn(made).features.at(-1)).toMatchObject({ flip: true, until: { of: "bore", role: "side" } });
            expectSameShape(made, whole);
        });

        it("should end a cut at a curved face the file names as it was before a later cut took half of it", () => {
            // Arrange
            const slot: Corner[] = [[9, 5], [11, 5], [11, 15], [9, 15]];
            const across = (x: number): TopoDS_Shape => occt.shapes.solid.createCylinder({ radius: 2, height: 22, center: [x, -1, 5], direction: [0, 1, 0] });
            const bored = cut(plate(), [across(10)]);
            const shorter = cut(bored, [prism([[-1, 8], [41, 8], [41, 21], [-1, 21]], -1, 11)]);
            const whole = cut(shorter, [prism(slot, 5, 11)]);
            const wall = occt.analysis.signatures({ shape: bored }).faces.find(({ type }) => type === Inputs.OCCT.surfaceTypeEnum.cylinder)!.index;
            const steps: Step[] = [
                { features: [...pads(10), { id: "round", type: "sketch", on: { frame: { origin: [10, 0, 5], normal: [0, 1, 0], direction: [1, 0, 0] } }, pen: [{ type: "circle", id: "rim", centre: [0, 0], radius: 2 }] }, { id: "bore", type: "extrude", profile: "round", through: true, symmetric: true, body: "Body", join: "cut" }], shape: text(bored) },
                { features: [outline("half", [[-1, 8], [41, 8], [41, 21], [-1, 21]], 10), { id: "shorten", type: "extrude", profile: "half", through: true, flip: true, body: "Body", join: "cut" }], shape: text(shorter) },
                { features: [outline("slotOutline", slot, 10), { id: "slot", type: "extrude", profile: "slotOutline", flip: true, body: "Body", join: "cut" }], picks: [{ feature: "slot", step: 0, faces: [wall] }] },
            ];

            // Act
            const made = imported(steps, whole);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 3, stops: [] }]);
            expect(partIn(made).features.at(-1)).toMatchObject({ until: { of: "bore", role: "side" } });
            expectSameShape(made, whole);
        });

        it.each<[string, Feature, () => TopoDS_Shape]>([
            ["pocket", { id: "sink", type: "pocket", profile: "square", body: "Body", distance: 4 }, () => cut(plate(), [prism(BOSS, 6, 11)])],
            ["boss", { id: "rise", type: "boss", profile: "square", body: "Body", distance: 5 }, () => joined([plate(), prism(BOSS, 10, 15)])],
        ])("should keep a %s, which its sketch has to be on a face for", (_, feature, shape) => {
            // Arrange
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { features: [outline("square", BOSS, 10), feature], picks: [{ feature: "square", faces: [faceAt(plate(), [20, 10, 10])] }] }];

            // Act
            const made = imported(steps, shape());

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 2, stops: [] }]);
            expectSameShape(made, shape());
        });

        it("should bevel an edge as it rounds one, and read step shapes from bytes", () => {
            // Arrange
            const edge = edgeAt(plate(), [40, 0, 5]);
            const shape = plate();
            const bevelled = occt.fillets.chamferEdges({ shape, indexes: [edge], distance: 2 });
            const bytes = occt.io.saveShapeBrepBinary({ shape, withTriangulation: false });
            const buffer = new ArrayBuffer(bytes.length);
            new Uint8Array(buffer).set(bytes);
            const bevel: Step = { features: [{ id: "bevel", type: "chamfer", body: "Body", edges: [], distance: 2 }], picks: [{ feature: "bevel", edges: [edge] }] };

            // Act
            const made = [bytes, buffer].map(file => imported([{ features: pads(10), shape: file }, bevel], bevelled));

            // Assert
            expect(made.map(stopsIn)).toEqual(made.map(() => [{ steps: 2, kept: 2, stops: [] }]));
            made.forEach(each => expectSameShape(each, bevelled));
        });

        it("should count a face the shape holds twice once, as colours do", () => {
            // Arrange
            const shape = plate();
            const twice = occt.shapes.compound.makeCompound({ shapes: [occt.shapes.face.getFace({ shape, index: 0 }), shape] });
            const steps: Step[] = [{ features: pads(10), shape: text(twice) }, { features: boss, picks: [{ feature: "square", faces: [faceAt(shape, [20, 10, 10])] }] }];

            // Act
            const made = imported(steps, joined([plate(), prism(BOSS, 10, 15)]));

            // Assert
            expect(faceAt(shape, [20, 10, 10])).toBeGreaterThan(0);
            expect(partIn(made).features[2]).toMatchObject({ on: { face: { of: "Body", role: "end" } } });
        });

        it("should keep the features of parts in inches, when the documents are in inches too", () => {
            // Arrange
            const parts = [{ id: "part", shape: text(plate()), history: { body: "Body", steps: [{ features: pads(10) }] } }];
            const unit = Inputs.Base.unitOfLengthEnum.inch;

            // Act
            const made = occt.design.fromStructure({ parts, placements: [{ source: "part" }], unit, millimetresPerUnit: new BaseBitByBit().math.millimetresPerUnit({ unit }) });

            // Assert
            expect(partIn(made).units).toEqual({ length: "in" });
            expect(stopsIn(made)).toEqual([{ steps: 1, kept: 1, stops: [] }]);
            expectSameShape(made, plate());
        });

        it("should say of a part that is only placed mirrored that its features are not kept", () => {
            // Arrange
            const parts = [{ id: "part", shape: text(plate()), history: { body: "Body", steps: [{ features: pads(10), shape: text(plate()) }, { features: boss }] } }];

            // Act
            const made = occt.design.fromStructure({ parts, placements: [{ source: "part", matrix: MIRRORED }] });

            // Assert
            expect(made.report.histories).toEqual([{ part: "part", document: partIn(made).id, steps: 2, kept: 0, stops: [{ step: 1, reason: "a mirrored or scaled copy keeps its shape alone" }] }]);
        });

        it("should place what the file moves as a whole once, when the placement states it too", () => {
            // Arrange
            const moved = placedPlate();
            const parts = [{ id: "part", shape: moved, unplaced: true, history: { body: "Body", steps: [{ features: pads(10) }] } }];

            // Act
            const made = occt.design.fromStructure({ parts, placements: [{ source: "part" }] });

            // Assert
            expect(occt.operations.boundingBoxOfShape({ shape: occt.io.loadBrep({ brepData: moved }) }).min[0]).toBeCloseTo(100, 5);
            expect(stopsIn(made)).toEqual([{ steps: 1, kept: 1, stops: [] }]);
            expectSameShape(made, plate());
        });

        it("should start from the shape after a step where the file places it, whatever the part's own does", () => {
            // Arrange
            const right = (corners: readonly Corner[]): Corner[] => corners.map(([x, y]) => [x + 100, y]);
            const whole = joined([prism(right(PLATE), 0, 10), prism(right(BOSS), 10, 15)]);
            const raised: Feature[] = [outline("square", right(BOSS), 10), { id: "boss", type: "extrude", profile: "square", distance: 5, body: "Body", join: "add" }];

            // Act
            const made = imported([{ shape: placedPlate() }, { features: raised }], whole, { unplaced: true });

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 1, stops: [{ step: 0, reason: NO_FEATURES }] }]);
            expectSameShape(made, whole);
        });

        it("should build an assembly whose parts begin at a step, each from its own shape", () => {
            // Arrange
            const given = partsWithHistories(occt);
            const begins = (id: string, height: number): Models.OCCT.DesignStructurePart => {
                const block = prism(PLATE, 0, height);
                return { id, shape: text(cut(block, [pin([30, 10], 2, -1, height + 1)])), history: { body: "Body", steps: [{ shape: text(block) }, { features: drills([30, 10]).map(feature => feature.type === "sketch" ? { ...feature, on: { frame: { origin: [0, 0, height], normal: [0, 0, 1], direction: [1, 0, 0] } } } : feature) }] } };
            };
            const parts = [...given.parts, begins("low", 6), begins("tall", 14)];

            // Act
            const made = occt.design.fromStructure({ parts, placements: parts.map(({ id }, index) => ({ source: id, matrix: movedBy(50 * index) })) });

            // Assert
            const documents = new Map(made.documents.map(document => [document.id!, document]));
            const assembly = occt.design.build({ document: documents.get(made.root)!, documents: made.documents, assets: Object.fromEntries(made.assets.map(({ id, data }) => [id, data])) });
            expect(made.report.histories?.map(({ kept }) => kept)).toEqual([3, 2, 0, 4, 4, 1, 1]);
            expect(assembly.report.map(({ status }) => status)).toEqual(assembly.report.map(() => "ok"));
            expect(assembly.parts.map(({ shape }) => volumeOf(shape))).toEqual(parts.map(({ shape }) => expect.closeTo(volumeOf(occt.io.loadBrep({ brepData: shape as string })), 3) as unknown));
        });

        it("should put the colours of single faces on the faces of the rebuilt body", () => {
            // Arrange
            const whole = joined([plate(), prism(BOSS, 10, 15)]);
            const [top, side, end] = [faceAt(whole, [10, 10, 15]), faceAt(whole, [20, 0, 5]), faceAt(whole, [0, 10, 5])];
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { features: boss }];

            // Act
            const made = imported(steps, whole, { color: "#aaaaaa", faces: [{ indexes: [top], color: "#ff0000" }, { indexes: [side, end], color: "#0000ff", opacity: 0.5 }] });

            // Assert
            const coloured = built(partIn(made), made).parts[0]!;
            const signatures = occt.analysis.signatures({ shape: coloured.shape }).faces;
            expect(coloured.appearance?.faces.map(({ indexes, color, opacity }) => [indexes.map(index => signatures[index]!.centre.map(value => Math.round(value))), color, opacity])).toEqual([
                [[[10, 10, 15]], "#ff0000", undefined],
                ...[[20, 0, 5], [0, 10, 5]].map(centre => [[centre], "#0000ff", 0.5]),
            ]);
        });

        it("should give each colour a part is placed in the features, and a mirrored copy the shape alone", () => {
            // Arrange
            const parts = [{ id: "part", name: "Bracket", shape: text(plate()), history: { body: "Body", steps: [{ features: pads(10) }] } }];

            // Act
            const made = occt.design.fromStructure({ parts, placements: [{ source: "part" }, { source: "part", color: "#ff0000" }, { source: "part", matrix: MIRRORED }] });

            // Assert
            expect([0, 1, 2].map(index => kinds(made, index))).toEqual([["outline sketch", "Body extrude"], ["outline sketch", "Body extrude"], ["shape import"]]);
            expect(made.report.histories?.map(({ document, kept, stops }) => [document, kept, stops])).toEqual([
                ...[0, 1].map(index => [partIn(made, index).id, 1, []]),
                [partIn(made, 2).id, 0, [{ step: 0, reason: "a mirrored or scaled copy keeps its shape alone" }]],
            ]);
            expect(partIn(made, 0).features).toEqual(partIn(made, 1).features);
            expect(partIn(made, 0).features[0]).not.toBe(partIn(made, 1).features[0]);
        });

        it("should leave what it made for the build after it, which makes nothing again", () => {
            // Arrange
            const fresh = new OCCTService(occ);
            const shape = text(joined([plate(), prism(BOSS, 10, 15)]));
            const made = fresh.design.fromStructure({ parts: [{ id: "part", shape, history: { body: "Body", steps: [{ features: pads(10), shape: text(plate()) }, { features: boss }] } }], placements: [{ source: "part" }] });

            // Act
            const result = fresh.design.build({ document: partIn(made) });

            // Assert
            expect(result.report.map(({ cached }) => cached)).toEqual([true, true, true, true]);
        });
    });

    describe("steps whose features cannot be kept", () => {
        const whole = (): TopoDS_Shape => joined([plate(), prism(BOSS, 10, 15)]);

        it("should start the body from the shape after a step without features, and keep those after it", () => {
            // Arrange
            const steps: Step[] = [{ name: "Loft", reason: "a loft is not read yet", shape: text(plate()) }, { features: boss, picks: [{ feature: "square", faces: [faceAt(plate(), [20, 10, 10])] }] }];

            // Act
            const made = imported(steps, whole());

            // Assert
            expect(kinds(made)).toEqual(["Body import", "square sketch", "boss extrude"]);
            expect(partIn(made).features[1]).toMatchObject({ on: { face: { of: "Body", role: "face" } } });
            expect(partIn(made).assets?.map(({ id }) => id)).toEqual(made.assets.map(({ id }) => id));
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 1, stops: [{ step: 0, name: "Loft", reason: "a loft is not read yet" }] }]);
            expectSameShape(made, whole());
        });

        it("should start from the shape after a step whose bored wall lies on a surface without an end", () => {
            // Arrange
            const bored = cut(plate(), [pin([25, 10], 3, -1, 11), pin([28, 10], 3, -1, 11)]);
            const ribbed = joined([bored, prism([[0, 0], [3, 0], [3, 3], [0, 3]], 10, 12)]);
            const whole = joined([ribbed, prism(BOSS, 10, 15)]);

            // Act
            const made = imported([{ features: pads(10), shape: text(plate()) }, { shape: text(ribbed) }, { features: boss }], whole);

            // Assert
            expect(text(ribbed)).toMatch(/\n10 \S+ \S+ -2e\+100 2e\+100\s*\n/);
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 1, stops: [{ step: 1, reason: NO_FEATURES }] }]);
            expectSameShape(made, whole);
        });

        it("should start from the shape after the step that makes another shape than the file holds", () => {
            // Arrange
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { name: "Pad", features: [outline("low", BOSS, 10), { id: "lower", type: "extrude", profile: "low", distance: 4, body: "Body", join: "add" }], shape: text(whole()) }, { features: drills([30, 10]) }];
            const drilled = cut(whole(), [pin([30, 10], 2, -1, 11)]);

            // Act
            const made = imported(steps, drilled);

            // Assert
            expect(kinds(made)).toEqual(["Body import", "bores sketch", "drill extrude"]);
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 1, stops: [{ step: 1, name: "Pad", reason: DIFFERS }] }]);
            expectSameShape(made, drilled);
        });

        it("should start from the shape after the step that makes as much in another place, though only a later one shows it", () => {
            // Arrange
            const moved: Corner[] = BOSS.map(([x, y]) => [x + 20, y]);
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { name: "Boss", features: [outline("square", moved, 10), boss[1]!], shape: text(whole()) }, { features: drills([20, 17]) }];
            const drilled = cut(whole(), [pin([20, 17], 2, -1, 11)]);

            // Act
            const made = imported(steps, drilled);

            // Assert
            expect(kinds(made)).toEqual(["Body import", "bores sketch", "drill extrude"]);
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 1, stops: [{ step: 1, name: "Boss", reason: DIFFERS }] }]);
            expectSameShape(made, drilled);
        });

        it("should name the step that cut as much elsewhere, not the right one after it that shows it", () => {
            // Arrange
            const pocketsOf = (spots: readonly Corner[]): Corner[][] => spots.map(([x, y]) => [[x, y], [x + 5, y], [x + 5, y + 4], [x, y + 4]]);
            const pocket = (id: string, corners: readonly Corner[]): Feature[] => [outline(`${id}Outline`, corners, 5), { id, type: "extrude", profile: `${id}Outline`, distance: 6, body: "Body", join: "cut" }];
            const [there, instead] = [pocketsOf([[5, 3], [30, 13]]), pocketsOf([[5, 13], [30, 3]])];
            const slot: Corner[] = [[8, 3], [14, 3], [14, 7], [8, 7]];
            const pocketed = cut(plate(), there.map(corners => prism(corners, 5, 11)));
            const slotted = cut(pocketed, [prism(slot, 5, 11)]);
            const drilled = cut(slotted, [pin([20, 10], 2, -1, 11)]);
            const steps: Step[] = [
                { features: pads(10), shape: text(plate()) },
                { name: "Pockets", features: instead.flatMap((corners, index) => pocket(`pocket${index}`, corners)), shape: text(pocketed) },
                { name: "Slot", features: pocket("slot", slot), shape: text(slotted) },
                { features: drills([20, 10]) },
            ];

            // Act
            const made = imported(steps, drilled);

            // Assert
            expect(kinds(made)).toEqual(["Body import", "slotOutline sketch", "slot extrude", "bores sketch", "drill extrude"]);
            expect(stopsIn(made)).toEqual([{ steps: 4, kept: 2, stops: [{ step: 1, name: "Pockets", reason: DIFFERS }] }]);
            expectSameShape(made, drilled);
        });

        it("should name the step that made another shape before the one that fails because of it, and start after each", () => {
            // Arrange
            const lower: Step = { name: "Pad", features: pads(9), shape: text(plate()) };
            const rim = edgeAt(plate(), [20, 0, 10]);
            const round: Step = { name: "Round", features: [rounds("round", 2)], picks: [{ feature: "round", edges: [rim] }], shape: text(rounded(plate(), rim, 2)) };
            const drilled = cut(rounded(plate(), rim, 2), [pin([30, 10], 2, -1, 11)]);
            const tooRound: Step = { ...round, features: [rounds("round", 200)] };

            // Act
            const [kept, both] = [round, tooRound].map(step => imported([lower, step, { features: drills([30, 10]) }], drilled));

            // Assert
            expect(kinds(kept!)).toEqual(["Body import", "round fillet", "bores sketch", "drill extrude"]);
            expect(stopsIn(kept!)).toEqual([{ steps: 3, kept: 2, stops: [{ step: 0, name: "Pad", reason: DIFFERS }] }]);
            expect(kinds(both!)).toEqual(["Body import", "bores sketch", "drill extrude"]);
            expect(both!.report.histories).toMatchObject([{ steps: 3, kept: 1, stops: [{ step: 0, name: "Pad", reason: DIFFERS }, { step: 1, name: "Round" }] }]);
            [kept!, both!].forEach(each => expectSameShape(each, drilled));
        });

        it("should pass over a step that fails and changed nothing in the file either, and stop at one that did", () => {
            // Arrange
            const [bores, drill] = drills([30, 10]);
            const upwards: Feature[] = [bores!, unlike({ ...drill, flip: false })];
            const stepsWith = (shape: TopoDS_Shape, features = upwards): Step[] => [{ features: pads(10), shape: text(plate()) }, { name: "Air", features, shape: text(shape) }, { features: boss }];
            const drilled = cut(plate(), [pin([30, 10], 2, -1, 11)]);

            // Act
            const idle = imported(stepsWith(plate()), whole());
            const undone = imported(stepsWith(plate(), [{ id: "away", type: "transform", body: "Body", translate: [100, 0, 0] }, ...upwards]), whole());
            const stopped = imported(stepsWith(drilled), joined([drilled, prism(BOSS, 10, 15)]));

            // Assert
            expect(kinds(idle)).toEqual(["outline sketch", "Body extrude", "bores sketch", "square sketch", "boss extrude"]);
            expect(kinds(undone)).toEqual(["outline sketch", "Body extrude", "square sketch", "boss extrude"]);
            [idle, undone].forEach(each => {
                expect(stopsIn(each)).toEqual([{ steps: 3, kept: 3, stops: [] }]);
                expectSameShape(each, whole());
            });
            expect(stopped.report.histories).toMatchObject([{ steps: 3, kept: 1, stops: [{ step: 1, name: "Air" }] }]);
        });

        it("should go on from the next shape when that after a failed step cannot be read", () => {
            // Arrange
            const steps: Step[] = [{ shape: "not a shape" }, { features: boss, shape: text(whole()) }, { features: drills([30, 10]) }];
            const drilled = cut(whole(), [pin([30, 10], 2, -1, 11)]);

            // Act
            const made = imported(steps, drilled);

            // Assert
            expect(kinds(made)).toEqual(["Body import", "bores sketch", "drill extrude"]);
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 1, stops: [{ step: 0, reason: NO_FEATURES }, { step: 1, reason: NO_SHAPE_BEFORE }] }]);
        });

        it("should keep the shape alone when the last step cannot be kept, as it does for a part without a history", () => {
            // Arrange
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { name: "Scale" }];

            // Act
            const made = imported(steps, whole(), { faces: [{ indexes: [0], color: "#ff0000" }] });

            // Assert
            expect(partIn(made).features).toEqual([{ id: "shape", type: "import", asset: made.assets[0]!.id, format: "brep-binary", child: 0 }]);
            expect(partIn(made).parts?.[0]?.appearance?.faces).toEqual([{ faces: { of: "shape", role: "face", from: "0" }, color: "#ff0000" }]);
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 0, stops: [{ step: 1, name: "Scale", reason: NO_FEATURES }] }]);
        });

        it("should keep the shape alone when a coloured face is in pieces on it and whole on the rebuilt body", () => {
            // Arrange
            const steps: Step[] = [{ features: pads(10) }];

            // Act
            const [plain, coloured] = [imported(steps, halves()), imported(steps, halves(), { faces: [{ indexes: [faceAt(halves(), [10, 10, 10])], color: "#ff0000" }] })];

            // Assert
            expect(stopsIn(plain)).toEqual([{ steps: 1, kept: 1, stops: [] }]);
            expect(kinds(coloured)).toEqual(["shape import"]);
            expect(stopsIn(coloured)).toEqual([{ steps: 1, kept: 0, stops: [{ step: 0, reason: LOST_COLOURS }] }]);
        });

        it("should colour a face the rebuilt body has whole when every piece of it has that colour", () => {
            // Arrange
            const pieces = [faceAt(halves(), [10, 10, 10]), faceAt(halves(), [30, 10, 10])];

            // Act
            const made = imported([{ features: pads(10) }], halves(), { faces: [{ indexes: pieces, color: "#ff0000" }] });

            // Assert
            const coloured = built(partIn(made), made).parts[0]!;
            const { faces } = occt.analysis.signatures({ shape: coloured.shape });
            expect(stopsIn(made)).toEqual([{ steps: 1, kept: 1, stops: [] }]);
            expect(coloured.appearance?.faces.map(({ indexes, color }) => [indexes.map(index => faces[index]!.centre.map(value => Math.round(value))), color])).toEqual([[[[20, 10, 10]], "#ff0000"]]);
        });

        it("should colour every piece the rebuilt body has of a face with a colour", () => {
            // Arrange
            const side = faceAt(plate(), [20, 0, 5]);

            // Act
            const made = imported([{ features: partedPads() }], plate(), { faces: [{ indexes: [side], color: "#ff0000" }] });

            // Assert
            const coloured = built(partIn(made), made).parts[0]!;
            const { faces } = occt.analysis.signatures({ shape: coloured.shape });
            expect(stopsIn(made)).toEqual([{ steps: 1, kept: 1, stops: [] }]);
            expect(coloured.appearance?.faces.flatMap(({ indexes }) => indexes.map(index => faces[index]!.centre.map(value => Math.round(value))))).toEqual(expect.arrayContaining([[10, 0, 5], [30, 0, 5]]));
            expect(coloured.appearance?.faces.flatMap(({ indexes }) => indexes)).toHaveLength(2);
        });

        it.each<[string, () => TopoDS_Shape, () => Feature[], Inputs.Base.Point3]>([
            ["flat", () => joined([prism(PLATE, 0, 5), prism(PLATE, 5, 10)], true), () => partedPads(), [20, 0, 2.5]],
            ["round", () => occt.design.build({ document: { schemaVersion: 1, features: arcPads(0) } }).parts[0]!.shape, () => arcPads(90), [0, 20 / Math.PI, 5]],
        ])("should keep the shape alone when a coloured %s face is as large as one of the rebuilt body that lies partly elsewhere", (_, stored, features, centre) => {
            // Arrange
            const shape = stored();

            // Act
            const [plain, coloured] = [imported([{ features: features() }], shape), imported([{ features: features() }], shape, { faces: [{ indexes: [faceAt(shape, centre)], color: "#ff0000" }] })];

            // Assert
            expect(stopsIn(plain)).toEqual([{ steps: 1, kept: 1, stops: [] }]);
            expect(stopsIn(coloured)).toEqual([{ steps: 1, kept: 0, stops: [{ step: 0, reason: LOST_COLOURS }] }]);
        });

        it("should keep the shape alone when the kernel fails while it colours the rebuilt body", () => {
            // Arrange
            const [stored, side] = [plate(), faceAt(plate(), [20, 0, 5])];
            vi.spyOn(occt.shapes.face, "subdivideToPoints").mockImplementation(() => {
                throw new Error("no points");
            });

            // Act
            const made = imported([{ features: partedPads() }], stored, { faces: [{ indexes: [side], color: "#ff0000" }] });

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 1, kept: 0, stops: [{ step: 0, reason: LOST_COLOURS }] }]);
        });

        it("should keep the shape alone when the documents are in another unit than the file", () => {
            // Arrange
            const parts = [{ id: "part", shape: text(plate()), history: { body: "Body", steps: [{ features: pads(10) }] } }];

            // Act
            const made = occt.design.fromStructure({ parts, placements: [{ source: "part" }], unit: Inputs.Base.unitOfLengthEnum.inch });

            // Assert
            expect(kinds(made)).toEqual(["shape import"]);
            expect(stopsIn(made)).toEqual([{ steps: 1, kept: 0, stops: [{ step: 0, reason: "the documents are in another unit than the file, and features are not scaled" }] }]);
        });

        it("should repeat a hole from step to step, and say when the hole it repeats is part of the shape the features start from", () => {
            // Arrange
            const row: Feature = { id: "row", type: "linearPattern", body: "Body", features: ["drill"], direction: [1, 0, 0], spacing: 10, count: 3 };
            const drilled = (...at: number[]): TopoDS_Shape => cut(plate(), at.map(x => pin([x, 10], 2, -1, 11)));
            const steps: Step[] = [{ features: pads(10), shape: text(plate()) }, { features: drills([10, 10]), shape: text(drilled(10)) }, { name: "Row", features: [row], shape: text(drilled(10, 20, 30)) }];

            // Act
            const [whole, late, unknown] = [
                imported(steps, drilled(10, 20, 30)),
                imported([...steps.slice(0, 2), { name: "Loft", shape: text(drilled(10)) }, steps[2]!], drilled(10, 20, 30)),
                imported([...steps.slice(0, 2), { features: [{ ...row, features: ["lost"] }] }], drilled(10, 20, 30)),
            ];

            // Assert
            expect(kinds(whole)).toEqual(["outline sketch", "Body extrude", "bores sketch", "drill extrude", "row linearPattern"]);
            expect(stopsIn(whole)).toEqual([{ steps: 3, kept: 3, stops: [] }]);
            expectSameShape(whole, drilled(10, 20, 30));
            expect(stopsIn(late)).toEqual([{ steps: 4, kept: 0, stops: [{ step: 2, name: "Loft", reason: NO_FEATURES }, { step: 3, name: "Row", reason: "a step it repeats is part of the shape the features start from" }] }]);
            expect(unknown.report.histories![0]!.stops[0]!.reason).toBe("features/0: \"lost\" is not an earlier feature that changes a body");
        });

        it("should say why it repeats nothing when what it repeats started the body, was passed over, comes later or is no list", () => {
            // Arrange
            const twin = (features: unknown): Step => ({ name: "Twin", features: [unlike({ id: "twin", type: "mirror", body: "Body", features, plane: { origin: [0, 0, 0], normal: [1, 0, 0] } })] });
            const pad: Step = { features: pads(10), shape: text(plate()) };
            const idle: Step = { features: [rounds("round", 1)], picks: [{ feature: "round", edges: [99] }], shape: text(plate()) };
            const reasonOf = (steps: readonly Step[]): string => imported([...steps], cut(plate(), [pin([10, 10], 2, -1, 11)])).report.histories![0]!.stops.find(({ name }) => name === "Twin")!.reason;

            // Act
            const reasons = [
                [pad, { name: "Loft", shape: text(plate()) }, twin(["Body"])],
                [pad, idle, twin(["round"])],
                [pad, twin(["drill"]), { features: drills([10, 10]) }],
                [pad, twin("Body")],
                [pad, twin(null)],
            ].map(reasonOf);

            // Assert
            const list = "features: features is a list of the features to repeat; leave it out to repeat the whole body";
            expect(reasons).toEqual(["a step it repeats is part of the shape the features start from", "a step it repeats was passed over", "features/0: \"drill\" is not an earlier feature that changes a body", list, list]);
        });

        it.each<[string, Step, string]>([
            ["a feature the format does not know", { features: [unlike({ id: "x", type: "melt" })] }, "type: \"melt\" is not a feature type"],
            ["a feature that names no body", { features: [{ id: "x", type: "extrude", profile: "outline", distance: 5, body: "Other", join: "add" }] }, "\"Other\""],
            ["a feature the kernel cannot make", { features: [rounds("huge", 30)], picks: [{ feature: "huge", edges: [0] }] }, "fillet"],
            ["an edge that is nowhere on the shape before", { features: [rounds("round", 1)], picks: [{ feature: "round", edges: [99] }] }, "the edges it takes are not on the rebuilt body"],
            ["a face that is nowhere on the shape before", { features: [rounds("round", 1)], picks: [{ feature: "round", faces: [99] }] }, "the edges it takes are not on the rebuilt body"],
            ["no edge at all", { features: [rounds("round", 1)], picks: [{ feature: "round" }] }, "it takes no edge where two faces meet at an angle"],
            ["a sketch on a picked face that is drawn wrong", { features: [unlike({ ...outline("wrong", BOSS, 10), start: "here" })], picks: [{ feature: "wrong", faces: [0] }] }, "start: "],
            ["an extrude to a face that is nowhere on the shape before", { features: [outline("square", BOSS, 10), { id: "boss", type: "extrude", profile: "square", body: "Body", join: "add" }], picks: [{ feature: "boss", faces: [99] }] }, "the face it ends at is not on the rebuilt body"],
            ["an extrude that names no face to end at", { features: [outline("square", BOSS, 10), { id: "boss", type: "extrude", profile: "square", body: "Body", join: "add" }], picks: [{ feature: "boss", edges: [0] }] }, "the face it ends at is not on the rebuilt body"],
            ["an extrude whose face stops it neither way", { features: [outline("square", BOSS, 10), { id: "boss", type: "extrude", profile: "square", body: "Body", join: "add" }], picks: [{ feature: "boss", faces: [0] }] }, "the face runs along the extrude, so the extrude never meets it"],
            ["picks for a feature that takes none", { features: [{ id: "x", type: "transform", body: "Body", translate: [1, 0, 0] }], picks: [{ feature: "x", faces: [0] }] }, "a transform takes no picks"],
        ])("should say why it stops at %s", (_, step, reason) => {
            // Act
            const made = imported([{ features: pads(10), shape: text(plate()) }, { ...step, shape: text(whole()) }, { features: drills([30, 10]) }], cut(whole(), [pin([30, 10], 2, -1, 11)]));

            // Assert
            const [stop] = made.report.histories![0]!.stops;
            expect([stop!.step, kinds(made)]).toEqual([1, ["Body import", "bores sketch", "drill extrude"]]);
            expect(stop!.reason).toContain(reason);
            expect(stop!.reason).not.toContain("/features/");
        });

        it("should name the step that turns its holes, and keep the one after it", () => {
            // Arrange
            const knob: Feature[] = [
                { id: "seat", type: "sketch", on: { frame: { origin: [0, 0, 5], normal: [0, 0, 1], direction: [1, 0, 0] } }, pen: [{ type: "circle", id: "edge", centre: [0, 0], radius: 4 }] },
                { id: "knob", type: "extrude", profile: "seat", distance: 6, body: "Body", join: "add" },
            ];
            const steps: Step[] = [{ name: "Disc", ...discSteps(ring(0))[0], shape: text(disc(ring(20))) }, { name: "Knob", features: knob }];
            const whole = joined([disc(ring(20)), pin([0, 0], 4, 5, 11)]);

            // Act
            const made = imported(steps, whole);

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 2, kept: 1, stops: [{ step: 0, name: "Disc", reason: DIFFERS }] }]);
            expectSameShape(made, whole);
        });

        it("should pass over the steps before one without features, whose shape holds them", () => {
            // Arrange
            const steps: Step[] = [{ features: [unlike({ id: "x", type: "melt" })], shape: text(plate()) }, { name: "Loft", shape: text(whole()) }, { features: drills([30, 10]) }];

            // Act
            const made = imported(steps, cut(whole(), [pin([30, 10], 2, -1, 11)]));

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 3, kept: 1, stops: [{ step: 1, name: "Loft", reason: NO_FEATURES }] }]);
        });

        it("should keep a step that makes the body itself after one that has no body to give", () => {
            // Arrange
            const flat = occt.shapes.face.createPolygonFace({ points: PLATE.map(([x, y]): Inputs.Base.Point3 => [x, y, 0]) });
            const after = (step: Step): Step[] => [step, { features: pads(10) }];

            // Act
            const made = [imported(after({ name: "Datum" }), plate()), imported(after({ name: "Profile", shape: text(flat) }), plate())];

            // Assert
            expect(made.map(stopsIn)).toEqual(["Datum", "Profile"].map(name => [{ steps: 2, kept: 1, stops: [{ step: 0, name, reason: NO_FEATURES }] }]));
            expect(made.map(each => kinds(each))).toEqual(made.map(() => ["outline sketch", "Body extrude"]));
        });

        it("should refuse a step that reads the file the body starts from, which no document holds under that name", () => {
            // Arrange
            const steps: Step[] = [{ shape: text(plate()) }, { features: [{ id: "again", type: "import", asset: "start", format: "brep-binary" }, { id: "both", type: "boolean", body: "Body", tools: ["again"], operation: "union" }] }];

            // Act
            const made = imported(steps, plate());

            // Assert
            expect(made.report.histories![0]!.stops[1]!.reason).toContain("asset: \"start\" is not one of the document's assets");
            expect(occt.design.validate({ document: partIn(made) })).toEqual([]);
        });

        it("should say that a body has no shape yet when a fillet comes first, and that features make no body", () => {
            // Act
            const made = [imported([{ features: [rounds("round", 1)], picks: [{ feature: "round", edges: [0] }] }], plate()), imported([{ features: [outline("outline", PLATE, 0)] }], plate())];

            // Assert
            expect(made.map(each => each.report.histories![0]!.stops[0]!.reason)).toEqual([NO_SHAPE_BEFORE, "its features make no body"]);
        });

        it("should stop at a trap of the kernel instead of keeping the shape", () => {
            // Arrange
            const RuntimeError = Reflect.get(WebAssembly, "RuntimeError") as new (message: string) => Error;
            const shape = plate();
            vi.spyOn(occ, "VolumePropertiesOfEach").mockImplementation(() => { throw new RuntimeError("memory access out of bounds"); });

            // Act
            const importing = (): unknown => imported([{ features: pads(10) }], shape);

            // Assert
            expect(importing).toThrow(RuntimeError);
        });
    });

    describe("what tells a rebuilt body from the one in the file", () => {
        it("should see holes turned about the middle, which leave volume, area and centre as they are", () => {
            // Act
            const [right, turned] = [imported(discSteps(ring(0)), disc(ring(0))), imported(discSteps(ring(0)), disc(ring(20)))];

            // Assert
            expect([stopsIn(right), stopsIn(turned)]).toEqual([[{ steps: 1, kept: 1, stops: [] }], [{ steps: 1, kept: 0, stops: [{ step: 0, reason: DIFFERS }] }]]);
        });

        it("should see sides that wave between the same corners, which leave the volume and the centre as they are", () => {
            // Arrange
            const side = (y: number): TopoDS_Shape => occt.shapes.wire.createBezier({ points: [[0, y, 0], [40 / 3, y + 5, 0], [80 / 3, y - 5, 0], [40, y, 0]], closed: false });
            const end = (x: number): TopoDS_Shape => occt.shapes.wire.createLineWire({ start: [x, 0, 0], end: [x, 20, 0] });
            const face = occt.shapes.face.createFaceFromWire({ shape: occt.shapes.wire.combineEdgesAndWiresIntoAWire({ shapes: [side(0), end(40), side(20), end(0)] }), planar: true });

            // Act
            const made = imported([{ features: pads(10) }], occt.operations.extrude({ shape: face, direction: [0, 0, 10] }));

            // Assert
            expect(stopsIn(made)).toEqual([{ steps: 1, kept: 0, stops: [{ step: 0, reason: DIFFERS }] }]);
        });

        it("should see a side of a small window bent in a large sheet, whichever of the two holds the bend", () => {
            // Arrange
            const sheet: Corner[] = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]];
            const windows: Corner[][] = [[[495, 495], [505, 495], [505, 505], [495, 505]], [[495, 495], [497.5, 494], [502.5, 496], [505, 495], [505, 505], [495, 505]]];
            const cutBy = (window: Corner[]): Step[] => [{ features: [outline("outline", sheet, 0), { id: "Body", type: "extrude", profile: "outline", distance: 5 }, outline("window", window, 0), { id: "opening", type: "extrude", profile: "window", distance: 5, body: "Body", join: "cut" }] }];
            const stored = windows.map(window => cut(prism(sheet, 0, 5), [prism(window, -1, 6)]));

            // Act
            const made = windows.map(window => stored.map(shape => imported(cutBy(window), shape).report.histories![0]!.kept));

            // Assert
            expect(made).toEqual([[1, 0], [0, 1]]);
        });

        it("should see a solid that turns the other way round between the same ends", () => {
            // Arrange
            const square = (radius: number, z: number, first: number): Feature => {
                const corners: Corner[] = [[-radius, -radius], [radius, -radius], [radius, radius], [-radius, radius]];
                const points = corners.map((_, index) => [...corners[(index + first) % 4]!, z]);
                return { id: `at${z}`, type: "operation", operation: "occt.shapes.wire.createPolygonWire", params: { points } };
            };
            const loft = (first: number): Feature[] => [
                square(5, 0, 0), square(5, 30, first),
                { id: "Body", type: "operation", operation: "occt.operations.loft", params: { shapes: [{ body: "at0" }, { body: "at30" }], makeSolid: true } },
            ];
            const turned = (first: number): TopoDS_Shape => occt.design.build({ document: { schemaVersion: 1, up: "z", features: loft(first), parts: [{ id: "part", name: "Part", body: "Body" }] } }).parts[0]!.shape;

            // Act
            const made = [1, 3].map(given => [1, 3].map(first => imported([{ features: loft(first) }], turned(given)).report.histories![0]!.kept));

            // Assert
            expect(volumeOf(turned(1))).toBeCloseTo(volumeOf(turned(3)), 6);
            expect(made).toEqual([[1, 0], [0, 1]]);
        });

        it("should see sides that wave the other way about the same middle, in the same direction there, whole or in pieces", () => {
            // Arrange
            const side = (id: string, y: number, by: number): Feature => ({
                id, type: "operation", operation: "occt.shapes.wire.createBezier",
                params: { points: [0, -0.8, 1.2, -1.2, 0.8, 0].map((height, index) => [8 * index, y + by * height, 0]), closed: false },
            });
            const end = (id: string, x: number): Feature => ({ id, type: "operation", operation: "occt.shapes.wire.createLineWire", params: { start: [x, 0, 0], end: [x, 20, 0] } });
            const waved = (by: number): Feature[] => [
                side("low", 0, by), end("right", 40), side("high", 20, by), end("left", 0),
                { id: "loop", type: "operation", operation: "occt.shapes.wire.combineEdgesAndWiresIntoAWire", params: { shapes: ["low", "right", "high", "left"].map(body => ({ body })) } },
                { id: "face", type: "operation", operation: "occt.shapes.face.createFaceFromWire", params: { shape: { body: "loop" }, planar: true } },
                { id: "Body", type: "operation", operation: "occt.operations.extrude", params: { shape: { body: "face" }, direction: [0, 0, 10] } },
            ];
            const shapeOf = (by: number): TopoDS_Shape => occt.design.build({ document: { schemaVersion: 1, up: "z", features: waved(by), parts: [{ id: "part", name: "Part", body: "Body" }] } }).parts[0]!.shape;
            const inHalves = (shape: TopoDS_Shape): TopoDS_Shape => joined([[-1, 17], [17, 41]].map(([from, to]) => occt.booleans.intersection({ shapes: [shape, prism([[from!, -9], [to!, -9], [to!, 29], [from!, 29]], -1, 11)], keepEdges: false })), true);

            // Act
            const made = [4, -4].map(given => [4, -4].map(by => imported([{ features: waved(by) }], shapeOf(given)).report.histories![0]!.kept));
            const halved = [4, -4].map(given => imported([{ features: waved(4) }], inHalves(shapeOf(given))).report.histories![0]!.kept);

            // Assert
            expect(volumeOf(shapeOf(4))).toBeCloseTo(volumeOf(shapeOf(-4)), 6);
            expect(made).toEqual([[1, 0], [0, 1]]);
            expect(halved).toEqual([1, 0]);
        });

        it("should tell a solid from its shell, from its loose faces, and from itself with a face or an edge beside it", () => {
            // Arrange
            const solid = plate();
            const faces = occt.shapes.face.getFaces({ shape: solid });
            const given = [
                occt.shapes.shell.sewFaces({ shapes: faces, tolerance: 1e-7 }),
                occt.shapes.compound.makeCompound({ shapes: faces }),
                occt.shapes.compound.makeCompound({ shapes: [solid, faces[0]!, faces[0]!.Reversed()] }),
                occt.shapes.compound.makeCompound({ shapes: [solid, occt.shapes.edge.line({ start: [0, 0, 0], end: [40, 0, 0] })] }),
            ];

            // Act
            const made = given.map(shape => imported([{ features: pads(10) }], shape));

            // Assert
            expect(made.map(stopsIn)).toEqual(made.map(() => [{ steps: 1, kept: 0, stops: [{ step: 0, reason: DIFFERS }] }]));
        });

        it.each<[string, Inputs.Base.unitOfLengthEnum, number]>([
            ["millimetres", Inputs.Base.unitOfLengthEnum.millimetre, 1],
            ["metres", Inputs.Base.unitOfLengthEnum.metre, 1000],
        ])("should see a small hole and a small rounding on a part of many metres, in %s", (_, unit, millimetresPerUnit) => {
            // Arrange
            const [length, width, height] = [12_000, 400, 10].map(size => size / millimetresPerUnit) as [number, number, number];
            const [radius, wider, middle] = [4, 4.05, 200].map(size => size / millimetresPerUnit) as [number, number, number];
            const beam: Corner[] = [[0, 0], [length, 0], [length, width], [0, width]];
            const at: Corner = [length / 2, middle];
            const pad: Feature[] = [outline("outline", beam, 0), { id: "Body", type: "extrude", profile: "outline", distance: height }];
            const hole: Feature[] = [
                { id: "spot", type: "sketch", on: { frame: { origin: [0, 0, height], normal: [0, 0, 1], direction: [1, 0, 0] } }, pen: [{ type: "circle", id: "rim", centre: [...at], radius }] },
                { id: "drill", type: "extrude", profile: "spot", through: true, flip: true, body: "Body", join: "cut" },
            ];
            const drilled = (size: number): TopoDS_Shape => cut(prism(beam, 0, height), [pin(at, size, -height, 2 * height)]);
            const corner = rounded(prism(beam, 0, height), edgeAt(prism(beam, 0, height), [length, 0, height / 2]), 0.5 / millimetresPerUnit);
            const keptOf = (features: Feature[], shape: TopoDS_Shape): number =>
                occt.design.fromStructure({ parts: [{ id: "part", shape: text(shape), history: { body: "Body", steps: [{ features }] } }], placements: [{ source: "part" }], unit, millimetresPerUnit }).report.histories![0]!.kept;

            // Act
            const kept = [keptOf([...pad, ...hole], drilled(radius)), keptOf([...pad, ...hole], drilled(wider)), keptOf(pad, corner)];

            // Assert
            expect(kept).toEqual([1, 0, 0]);
        });

        it("should pass over a freeform face that swells by a hair, and see one that swells by more", () => {
            // Arrange
            const base: Corner[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
            const spots: Corner[][] = [10, 70].map(x => [[x, 40], [x + 20, 40], [x + 20, 60], [x, 60]]);
            const towers: Feature[] = spots.flatMap((spot, index): Feature[] => [outline(`foot${index}`, spot, 60), { id: `tower${index}`, type: "extrude", profile: `foot${index}`, distance: 10, body: "Body", join: "add" }]);
            const features: Feature[] = [outline("outline", base, 0), { id: "Body", type: "extrude", profile: "outline", distance: 60 }, ...towers];
            const { surface: surfaces } = new BaseBitByBit().nurbs;
            const swollen = (shape: TopoDS_Shape, x: number, by: number): TopoDS_Shape => {
                const index = faceAt(shape, [x, 50, 70]);
                const flat = surfaces.elevateDegree({ surface: occt.shapes.face.nurbsSurfaceOf({ shape: occt.shapes.face.getFace({ shape, index }), convert: true }).surface, degreeU: 3, degreeV: 3 });
                const surface = surfaces.movePoles({ surface: surfaces.refine({ surface: flat, poleCountU: 5, poleCountV: 5 }), poleIndexes: [[2, 2]], translations: [[0, 0, by]] });
                return occt.shapes.face.replaceSurface({ shape, index, surface });
            };
            const upAndDown = (by: number): TopoDS_Shape => swollen(swollen(joined([prism(base, 0, 60), ...spots.map(spot => prism(spot, 60, 70))]), 20, by), 80, -by);

            // Act
            const made = [0.05, 0.4].map(by => imported([{ features }], upAndDown(by)).report.histories![0]!.kept);

            // Assert
            expect(made).toEqual([1, 0]);
        });

        it("should see a piece the features do not make, and holes a hundredth wider", () => {
            // Arrange
            const apart = joined([plate(), prism([[60, 0], [61, 0], [61, 1], [60, 1]], 0, 1)], true);

            // Act
            const made = [imported([{ features: pads(10) }], apart), imported(discSteps(ring(0)), disc(ring(0), 2.02))];

            // Assert
            expect(made.map(each => each.report.histories![0]!.stops[0]!.reason)).toEqual([DIFFERS, DIFFERS]);
        });
    });

    describe("histories that are not what they should be", () => {
        it.each<[string, unknown, string]>([
            ["without a body", { steps: [{}] }, "names its `body`"],
            ["whose body is no name", { body: "my body", steps: [{}] }, "names its `body`"],
            ["without steps", { body: "Body", steps: [] }, "is a list of `steps`"],
            ["whose steps are no objects", { body: "Body", steps: ["Pad"] }, "is a list of `steps`"],
            ["whose features are no list", { body: "Body", steps: [{ features: "Pad" }] }, "The features of step 0 of \"part\" are a list"],
            ["whose step has a shape that is no file", { body: "Body", steps: [{ shape: 5 }] }, "The shape of step 0 of \"part\" is a BREP file"],
            ["whose step is named by a number", { body: "Body", steps: [{ name: 5 }] }, "The name and the reason of step 0"],
            ["whose features are null", { body: "Body", steps: [{ features: null }] }, "The features of step 0 of \"part\" are a list"],
            ["whose steps have a gap", { body: "Body", steps: new Array(2) }, "is a list of `steps`"],
            ["whose picks are null", { body: "Body", steps: [{ picks: null }] }, "The picks of step 0 of \"part\" are a list"],
            ["whose picks are no list", { body: "Body", steps: [{ picks: {} }] }, "The picks of step 0 of \"part\" are a list"],
            ["whose pick names no feature of its step", { body: "Body", steps: [{ features: [{ id: "a" }], picks: [{ feature: "b" }] }] }, "names \"b\", which is no feature of the step"],
            ["with two picks for one feature", { body: "Body", steps: [{ features: [{ id: "a" }], picks: [{ feature: "a" }, { feature: "a" }] }] }, "two picks for \"a\""],
            ["whose pick counts below 0", { body: "Body", steps: [{ features: [{ id: "a" }], picks: [{ feature: "a", edges: [-1] }] }] }, "whole numbers from 0"],
            ["whose pick counts a later step", { body: "Body", steps: [{ features: [{ id: "a" }], picks: [{ feature: "a", step: 0 }] }] }, "an earlier step, not of 0"],
        ])("should refuse a history %s", (_, history, message) => {
            // Arrange
            const parts = [{ id: "part", shape: text(plate()), history: history as Models.OCCT.DesignStructureHistory }];

            // Act
            const importing = (): unknown => occt.design.fromStructure({ parts, placements: [{ source: "part" }] });

            // Assert
            expect(importing).toThrow(message);
        });

        it("should give the documents the ids they have without a history, however its steps are told", () => {
            // Arrange
            const whole = joined([plate(), prism(BOSS, 10, 15)]);
            const steps = (reason: string): Step[] => [{ reason, shape: text(plate()) }, { features: boss }];

            // Act
            const ids = [imported(steps("a"), whole), imported(steps("b"), whole), imported([], whole, { history: undefined }), imported(steps("a"), plate())].map(made => made.root);

            // Assert
            expect([ids[1] === ids[0], ids[2] === ids[0], ids[3] === ids[0]]).toEqual([true, true, false]);
        });
    });
});
