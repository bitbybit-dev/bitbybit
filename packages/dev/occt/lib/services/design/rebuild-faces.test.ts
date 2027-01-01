import { beforeAll, describe, expect, it } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Feature = Models.OCCT.DesignFeature;
type Step = Models.OCCT.DesignStructureStep;
type Pick = Models.OCCT.DesignStructurePick;
type Point = Inputs.Base.Point3;

const TOP: Point = [20, 10, 10];

describe("the faces that sketches and holes of a history stand on", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const box = (from: Point, to: Point): TopoDS_Shape => occt.shapes.solid.createBoxFromCorner({ corner: from, width: to[0] - from[0], height: to[1] - from[1], length: to[2] - from[2] });
    const joined = (...shapes: TopoDS_Shape[]): TopoDS_Shape => occt.booleans.union({ shapes, keepEdges: false });
    const text = (shape: TopoDS_Shape): string => occt.io.saveShapeBrep({ shape });
    const faceAt = (shape: TopoDS_Shape, centre: Point): number => occt.analysis.signatures({ shape }).faces.find(face => distance3(face.centre, centre) < 1e-6)!.index;
    const plate = (): TopoDS_Shape => box([0, 0, 0], [40, 20, 10]);
    const lidded = (): TopoDS_Shape => joined(plate(), box([5, 5, 10], [15, 15, 17]));

    const outline = (id: string, from: Point, to: Point, name?: string): Feature => ({
        id, ...name === undefined ? {} : { name }, type: "sketch", on: { frame: { origin: from, normal: [0, 0, 1], direction: [1, 0, 0] } },
        pen: [{ type: "line", to: [to[0] - from[0], 0] }, { type: "line", to: [to[0] - from[0], to[1] - from[1]] }, { type: "line", to: [0, to[1] - from[1]] }, { type: "close" }],
    });
    const plateStep = (): Step => ({ features: [outline("base", [0, 0, 0], [40, 20, 10]), { id: "Body", type: "extrude", profile: "base", distance: 10 }], shape: text(plate()) });
    const lidStep = (pick?: Omit<Pick, "feature">): Step => ({
        features: [outline("lid", [5, 5, 17], [15, 15, 17], "Lid outline"), { id: "raise", type: "extrude", profile: "lid", distance: -7, body: "Body", join: "add" }],
        ...pick === undefined ? {} : { picks: [{ feature: "lid", ...pick }] },
    });

    const imported = (steps: Step[], shape: TopoDS_Shape, parameters: Inputs.OCCT.DesignFromStructureDto["parameters"] = {}): Models.OCCT.DesignFromStep =>
        occt.design.fromStructure({ parts: [{ id: "part", name: "Bracket", shape: text(shape), history: { body: "Body", steps } }], placements: [{ source: "part" }], parameters });
    const partIn = (made: Models.OCCT.DesignFromStep): Models.OCCT.DesignPartDocument =>
        made.documents.find((document): document is Models.OCCT.DesignPartDocument => document.kind !== "assembly")!;
    const placeOf = (made: Models.OCCT.DesignFromStep, sketch: string): unknown => partIn(made).features.flatMap(feature => feature.id === sketch && "on" in feature ? [feature.on] : [])[0];
    const heightOf = (made: Models.OCCT.DesignFromStep, change: (feature: Feature) => Feature, parameters: Record<string, number> = {}): number => {
        const document = partIn(made);
        const [part] = occt.design.build({ document: { ...document, features: document.features.map(change) }, parameters }).parts;
        return Number(occt.operations.boundingBoxOfShape({ shape: part!.shape }).max[2].toFixed(4));
    };
    const thicker = (feature: Feature): Feature => feature.id === "Body" ? { ...feature, distance: 14 } as Feature : feature;

    it("should let a sketch stand off the face it came with, so that it moves with the body", () => {
        // Act
        const made = imported([plateStep(), lidStep({ faces: [faceAt(plate(), TOP)], offset: 7 })], lidded());

        // Assert
        expect(made.report.histories).toStrictEqual([{ part: "part", document: made.root, steps: 2, kept: 2, stops: [] }]);
        expect(placeOf(made, "lid")).toStrictEqual({ face: expect.objectContaining({ of: "Body", role: "end" }), offset: 7, origin: [5, 5, 17], direction: [1, 0, 0] });
        expect(heightOf(made, thicker)).toBe(21);
    });

    it("should read the offset from a parameter", () => {
        // Act
        const made = imported([plateStep(), lidStep({ faces: [faceAt(plate(), TOP)], offset: "gap" })], lidded(), { gap: 7 });

        // Assert
        expect(placeOf(made, "lid")).toMatchObject({ offset: "gap" });
        expect(partIn(made).parameters).toStrictEqual({ gap: 7 });
        expect(heightOf(made, thicker, { gap: 9 })).toBe(23);
    });

    it.each<[what: string, pick: (top: number) => Omit<Pick, "feature">]>([
        ["an offset that is not its distance from the face", top => ({ faces: [top], offset: 6 })],
        ["a face it does not lie on, without an offset", top => ({ faces: [top] })],
        ["a pick with no face", () => ({})],
        ["a face the shape does not have", () => ({ faces: [99], offset: 7 })],
    ])("should leave a sketch in its own frame and name it when it comes with %s", (_what, pick) => {
        // Act
        const made = imported([plateStep(), lidStep(pick(faceAt(plate(), TOP)))], lidded());

        // Assert
        expect(made.report.histories).toStrictEqual([{ part: "part", document: made.root, steps: 2, kept: 2, stops: [], unattached: ["Lid outline"] }]);
        expect(placeOf(made, "lid")).toStrictEqual({ frame: { origin: [5, 5, 17], normal: [0, 0, 1], direction: [1, 0, 0] } });
        expect(heightOf(made, thicker)).toBe(17);
    });

    it("should name no sketch that came without a pick, nor one that a finished shape replaces", () => {
        // Act
        const free = imported([plateStep(), lidStep()], lidded());
        const replaced = imported([plateStep(), { ...lidStep({}), shape: text(lidded()) }, { name: "Block", reason: "unknown", shape: text(joined(lidded(), box([20, 5, 10], [30, 15, 12]))) }], joined(lidded(), box([20, 5, 10], [30, 15, 12])));

        // Assert
        expect(free.report.histories![0]).not.toHaveProperty("unattached");
        expect(replaced.report.histories).toMatchObject([{ kept: 0 }]);
        expect(replaced.report.histories![0]).not.toHaveProperty("unattached");
    });

    it("should name a hole that stays in its frame by its own name, and not one that takes its face", () => {
        // Arrange
        const hole = (id: string, at: Point, name?: string): Feature => ({ id, ...name === undefined ? {} : { name }, type: "hole", body: "Body", on: { frame: { origin: at, normal: [0, 0, 1], direction: [1, 0, 0] } }, at: [[0, 0]], diameter: 4, depth: 3 });
        const drilled = occt.booleans.difference({ shape: plate(), shapes: [occt.shapes.solid.createCylinder({ radius: 2, height: 3, center: [10, 10, 7], direction: [0, 0, 1] }), occt.shapes.solid.createCylinder({ radius: 2, height: 3, center: [30, 10, 7], direction: [0, 0, 1] })], keepEdges: false });
        const top = faceAt(plate(), TOP);

        // Act
        const made = imported([plateStep(), { features: [hole("first", [10, 10, 10]), hole("second", [30, 10, 10], "Bore")], picks: [{ feature: "first", faces: [top] }, { feature: "second" }] }], drilled);

        // Assert
        expect(made.report.histories).toMatchObject([{ kept: 2, unattached: ["Bore"] }]);
        expect(placeOf(made, "first")).toMatchObject({ of: "Body", role: "end" });
    });

    it("should refuse an offset that is no number and no expression, and one for a feature that takes none", () => {
        // Arrange
        const withOffset = (feature: string, offset: unknown): Step => ({ ...lidStep(), picks: [{ feature, faces: [0], offset } as Pick] });

        // Act
        const attempts = [["lid", true], ["lid", Number.NaN], ["raise", 2]].map(([feature, offset]) => () => imported([plateStep(), withOffset(String(feature), offset)], lidded()));

        // Assert
        expect(attempts[0]).toThrow("The offset a pick of step 1 of \"part\" gives is a number or an expression");
        expect(attempts[1]).toThrow("The offset a pick of step 1 of \"part\" gives is a number or an expression");
        expect(attempts[2]).toThrow("Only a sketch stands off its face: the pick of step 1 of \"part\" for \"raise\" gives an offset");
    });
});
