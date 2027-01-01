import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Feature = Models.OCCT.DesignFeature;
type Hole = Models.OCCT.DesignHoleFeature;
type Shell = Models.OCCT.DesignShellFeature;
type Step = Models.OCCT.DesignStructureStep;
type Point = Inputs.Base.Point3;

const PLATE: Feature[] = [
    {
        id: "outline", type: "sketch", on: { plane: "XY" },
        pen: [{ type: "line", id: "front", to: [40, 0] }, { type: "line", id: "right", to: [40, 20] }, { type: "line", id: "back", to: [0, 20] }, { type: "close", id: "left" }],
    },
    { id: "Body", type: "extrude", profile: "outline", distance: 10 },
];
const onTop = (at: Point = [0, 0, 10], normal: Point = [0, 0, 1]): Models.OCCT.DesignHolePlacement => ({ frame: { origin: at, normal, direction: [1, 0, 0] } });
const NO_SHAPE_BEFORE = "the shape it changes was not given or could not be read";
const LOST_OPENINGS = "the faces it opens are not on the rebuilt body";

describe("holes and shells a part comes with", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const box = (from: Point, to: Point): TopoDS_Shape => occt.shapes.solid.createBoxFromCorner({ corner: from, width: to[0] - from[0], height: to[1] - from[1], length: to[2] - from[2] });
    const plate = (): TopoDS_Shape => box([0, 0, 0], [40, 20, 10]);
    const pin = (at: Point, radius: number, height: number): TopoDS_Shape => occt.shapes.solid.createCylinder({ radius, height, center: at, direction: [0, 0, 1] });
    const cut = (shape: TopoDS_Shape, ...shapes: TopoDS_Shape[]): TopoDS_Shape => occt.booleans.difference({ shape, shapes, keepEdges: false });
    const joined = (...shapes: TopoDS_Shape[]): TopoDS_Shape => occt.booleans.union({ shapes, keepEdges: false });
    const text = (shape: TopoDS_Shape): string => occt.io.saveShapeBrep({ shape });
    const faceAt = (shape: TopoDS_Shape, centre: Point): number => occt.analysis.signatures({ shape }).faces.find(face => distance3(face.centre, centre) < 1e-6)!.index;

    const bore = (more: Partial<Hole> = {}): Hole => ({ id: "bore", type: "hole", body: "Body", on: onTop(), at: [{ id: "a", x: 10, y: 5 }], diameter: 4, depth: 6, ...more });
    const shell = (more: Partial<Shell> = {}): Shell => ({ id: "shell", type: "shell", body: "Body", thickness: 2, open: [], ...more });

    const imported = (before: TopoDS_Shape, step: Step, after: TopoDS_Shape, first: Feature[] = PLATE): Models.OCCT.DesignFromStep => occt.design.fromStructure({
        parts: [{ id: "part", name: "Bracket", shape: text(after), history: { body: "Body", steps: [{ features: first, shape: text(before) }, step] } }],
        placements: [{ source: "part" }],
    });
    const lastFeatureOf = <T extends Feature>(made: Models.OCCT.DesignFromStep): T => (made.documents[0] as Models.OCCT.DesignPartDocument).features.at(-1) as T;
    const stopsOf = (made: Models.OCCT.DesignFromStep): (string | undefined)[] => made.report.histories![0]!.stops.map(({ reason }) => reason);
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const builtVolumeOf = (made: Models.OCCT.DesignFromStep): number => {
        const { parts, report } = occt.design.build({ document: made.documents[0]!, assets: Object.fromEntries(made.assets.map(asset => [asset.id, asset.data])) });
        expect(report.map(({ status }) => status)).toEqual(report.map(() => "ok"));
        return volumeOf(parts[0]!.shape);
    };

    describe("a hole", () => {
        it("should enter the face the file starts it on, so it follows that face", () => {
            // Arrange
            const drilled = cut(plate(), pin([10, 5, 4], 2, 6));

            // Act
            const made = imported(plate(), { features: [bore()], picks: [{ feature: "bore", faces: [faceAt(plate(), [20, 10, 10])] }] }, drilled);

            // Assert
            expect(stopsOf(made)).toEqual([]);
            expect(lastFeatureOf<Hole>(made)).toMatchObject({ on: { of: "Body", role: "end" }, origin: [0, 0, 10], direction: [1, 0, 0], at: [{ id: "a", x: 10, y: 5 }] });
            expect(builtVolumeOf(made)).toBeCloseTo(volumeOf(drilled), 6);
        });

        it.each<{ what: string; hole: Partial<Hole>; tool: [Point, number, number]; face: Point }>([
            { what: "starts on the far face and leads on through the plate", hole: { on: onTop([0, 0, 0], [0, 0, -1]), at: [[10, -5]] }, tool: [[10, 5, 0], 2, 6], face: [20, 10, 10] },
            { what: "is flipped from its frame", hole: { on: onTop([0, 0, 0]), flip: true }, tool: [[10, 5, 0], 2, 6], face: [20, 10, 0] },
            { what: "starts below the face it names", hole: { on: onTop([0, 0, 8]) }, tool: [[10, 5, 2], 2, 6], face: [20, 10, 10] },
        ])("should keep its frame where the hole $what", ({ hole, tool: [at, radius, height], face }) => {
            // Arrange
            const drilled = cut(plate(), pin(at, radius, height));

            // Act
            const made = imported(plate(), { features: [bore(hole)], picks: [{ feature: "bore", faces: [faceAt(plate(), face)] }] }, drilled);

            // Assert
            expect(stopsOf(made)).toEqual([]);
            expect(lastFeatureOf<Hole>(made)).toEqual(bore(hole));
            expect(builtVolumeOf(made)).toBeCloseTo(volumeOf(drilled), 6);
        });

        it("should keep its frame where a hole on the face would clear what overhangs its mouth", () => {
            // Arrange
            const stepped = joined(plate(), box([8, 0, 10], [40, 20, 14]));
            const drilled = cut(stepped, pin([8, 5, 4], 2, 6));
            const base: Feature[] = [...PLATE, {
                id: "raised", type: "sketch", on: { frame: { origin: [0, 0, 10], normal: [0, 0, 1], direction: [1, 0, 0] } }, start: [8, 0],
                pen: [{ type: "line", to: [40, 0] }, { type: "line", to: [40, 20] }, { type: "line", to: [8, 20] }, { type: "close" }],
            }, { id: "step", type: "extrude", profile: "raised", distance: 4, body: "Body", join: "add" }];
            const hole = bore({ at: [[8, 5]] });

            // Act
            const made = imported(stepped, { features: [hole], picks: [{ feature: "bore", faces: [faceAt(stepped, [4, 10, 10])] }] }, drilled, base);

            // Assert
            expect(stopsOf(made)).toEqual([]);
            expect(lastFeatureOf<Hole>(made)).toEqual(hole);
            expect(builtVolumeOf(made)).toBeCloseTo(volumeOf(drilled), 6);
        });

        it("should keep its frame without a pick, and when the shape before it was not given", () => {
            // Arrange
            const drilled = cut(plate(), pin([10, 5, 4], 2, 6));
            const steps = (picks: Step["picks"]): Step[] => [{ features: PLATE }, { features: [bore()], picks }];
            const part = (picks: Step["picks"]): Models.OCCT.DesignFromStep => occt.design.fromStructure({ parts: [{ id: "part", name: "Bracket", shape: text(drilled), history: { body: "Body", steps: steps(picks) } }], placements: [{ source: "part" }] });

            // Act
            const holes = [undefined, [{ feature: "bore", faces: [0] }]].map(picks => lastFeatureOf<Hole>(part(picks)));

            // Assert
            expect(holes).toEqual([bore(), bore()]);
        });

        it("should be repeated by a pattern once it is on its face", () => {
            // Arrange
            const row: Feature = { id: "row", type: "linearPattern", body: "Body", features: ["bore"], direction: [1, 0, 0], spacing: 10, count: 3 };
            const drilled = cut(plate(), pin([10, 5, 4], 2, 6), pin([20, 5, 4], 2, 6), pin([30, 5, 4], 2, 6));

            // Act
            const made = imported(plate(), { features: [bore(), row], picks: [{ feature: "bore", faces: [faceAt(plate(), [20, 10, 10])] }] }, drilled);

            // Assert
            expect(stopsOf(made)).toEqual([]);
            expect((made.documents[0] as Models.OCCT.DesignPartDocument).features.slice(-2)).toMatchObject([{ id: "bore", on: { of: "Body", role: "end" } }, { id: "row", features: ["bore"] }]);
        });
    });

    describe("a shell", () => {
        it("should open the one face the file names", () => {
            // Arrange
            const hollow = cut(plate(), box([2, 2, 2], [38, 18, 10]));

            // Act
            const made = imported(plate(), { features: [shell()], picks: [{ feature: "shell", faces: [faceAt(plate(), [20, 10, 10])] }] }, hollow);

            // Assert
            expect(stopsOf(made)).toEqual([]);
            expect(lastFeatureOf<Shell>(made)).toMatchObject({ thickness: 2, open: { of: "Body", role: "end", count: 1 } });
            expect(builtVolumeOf(made)).toBeCloseTo(volumeOf(hollow), 5);
        });

        it("should open every face the file names, each by its own reference where none names them all", () => {
            // Arrange
            const hollow = cut(plate(), box([2, 2, 2], [40, 18, 10]));

            // Act
            const made = imported(plate(), { features: [shell()], picks: [{ feature: "shell", faces: [faceAt(plate(), [20, 10, 10]), faceAt(plate(), [40, 10, 5])] }] }, hollow);

            // Assert
            expect(stopsOf(made)).toEqual([]);
            expect(lastFeatureOf<Shell>(made).open).toMatchObject([{ of: "Body", role: "end" }, { of: "Body", role: "side", from: "outline.right" }]);
            expect(builtVolumeOf(made)).toBeCloseTo(volumeOf(hollow), 5);
        });

        it("should open a face once where the file holds it in two pieces", () => {
            // Arrange
            const halves = occt.booleans.union({ shapes: [box([0, 0, 0], [20, 20, 10]), box([20, 0, 0], [40, 20, 10])], keepEdges: true });
            const hollow = cut(plate(), box([2, 2, 2], [38, 18, 10]));

            // Act
            const made = imported(halves, { features: [shell()], picks: [{ feature: "shell", faces: [faceAt(halves, [10, 10, 10]), faceAt(halves, [30, 10, 10])] }] }, hollow);

            // Assert
            expect(stopsOf(made)).toEqual([]);
            expect(lastFeatureOf<Shell>(made).open).toMatchObject({ of: "Body", role: "end", count: 1 });
            expect(builtVolumeOf(made)).toBeCloseTo(volumeOf(hollow), 5);
        });

        it.each<{ what: string; picks: Step["picks"] }>([
            { what: "no face", picks: [{ feature: "shell", faces: [] }] },
            { what: "a face the shape does not have", picks: [{ feature: "shell", faces: [0, 99] }] },
        ])("should say that its faces are lost when the file names $what", ({ picks }) => {
            // Act
            const made = imported(plate(), { features: [shell()], picks }, cut(plate(), box([2, 2, 2], [38, 18, 10])));

            // Assert
            expect(stopsOf(made)).toEqual([LOST_OPENINGS]);
        });

        it("should say that the shape before it is missing when the file did not give it", () => {
            // Arrange
            const hollow = text(cut(plate(), box([2, 2, 2], [38, 18, 10])));
            const steps: Step[] = [{ features: PLATE }, { features: [shell()], picks: [{ feature: "shell", faces: [0] }] }];

            // Act
            const made = occt.design.fromStructure({ parts: [{ id: "part", name: "Bracket", shape: hollow, history: { body: "Body", steps } }], placements: [{ source: "part" }] });

            // Assert
            expect(stopsOf(made)).toContain(NO_SHAPE_BEFORE);
        });
    });
});
