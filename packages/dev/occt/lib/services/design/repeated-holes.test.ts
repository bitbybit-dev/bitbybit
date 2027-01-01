import { describe, it, expect, beforeAll } from "vitest";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import { OccHelper } from "../../occ-helper";
import type * as Models from "../../api/models";
import { DesignCache } from "./cache";
import { runDesign } from "./runner";
import type { DesignRunContext } from "./state";

type Document = Models.OCCT.DesignPartDocument;
type Feature = Models.OCCT.DesignFeature;
type Hole = Models.OCCT.DesignHoleFeature;
type Built = Models.OCCT.DesignBuildResult<TopoDS_Shape>;

const plate: readonly Feature[] = [
    {
        id: "base", type: "sketch", on: { plane: "XY" },
        pen: [{ type: "hLine", id: "front", length: 100 }, { type: "vLine", id: "right", length: 40 }, { type: "hLine", id: "back", length: -100 }, { type: "close", id: "left" }],
    },
    { id: "plate", type: "extrude", profile: "base", distance: "height" },
];

const PLATE = 100 * 40 * 10;
const DEPTH = 4;
const BORE = Math.PI * 4 * DEPTH;

const bore = (more: Partial<Hole> = {}): Hole => ({ id: "bore", type: "hole", body: "plate", on: { of: "plate", role: "end" }, at: [{ id: "a", x: 10, y: 10 }], diameter: 4, depth: DEPTH, ...more });
const row = (more: Partial<Models.OCCT.DesignLinearPatternFeature> = {}): Feature => ({ id: "row", type: "linearPattern", body: "plate", features: ["bore"], direction: [1, 0, 0], spacing: 20, count: 4, ...more });
const twin = (features: string[]): Feature => ({ id: "twin", type: "mirror", body: "plate", features, plane: { origin: [50, 0, 0], normal: [1, 0, 0] } });

const documentOf = (features: readonly Feature[], more: Partial<Document> = {}): Document => ({ schemaVersion: 1, up: "z", parameters: { height: 10 }, features: [...plate, ...features], ...more });

describe("holes repeated by patterns and mirrors", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;
    let och: OccHelper;
    const base = new BaseBitByBit();

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
        och = new OccHelper(kernel);
    }, 120_000);

    const contextOf = (more: Partial<DesignRunContext> = {}): DesignRunContext => ({ occt, occ: kernel, och, base, cache: new DesignCache(256), ...more });

    const built = (features: readonly Feature[], more?: Partial<Document>): Built => occt.design.build({ document: documentOf(features, more) });

    const removedBy = ({ parts }: Built): number => PLATE - occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape });

    const reportOf = ({ report }: Built, id: string): [string, string[]] => {
        const { status, messages } = report.find(each => each.id === id)!;
        return [status, messages];
    };

    const wallCentres = ({ parts }: Built, name: string): number[][] => {
        const { shape, faceNames } = parts[0]!;
        return occt.analysis.signatures({ shape }).faces
            .filter(face => face.type.valueOf() === "cylinder" && faceNames[face.index]!.includes(name))
            .map(({ box }) => box.min.map((low, axis) => Number(((low + box.max[axis]!) / 2).toFixed(3))));
    };

    it("should drill a hole again along a row, each copy with a name of its own", () => {
        // Act
        const result = built([bore(), row()]);

        // Assert
        expect(reportOf(result, "row")).toEqual(["ok", []]);
        expect(removedBy(result)).toBeCloseTo(4 * BORE, 6);
        expect([1, 2, 3].map(copy => wallCentres(result, `bore:wall:a@row#${copy}`))).toEqual([[[30, 10, 8]], [[50, 10, 8]], [[70, 10, 8]]]);
    });

    it("should drill every hole of a feature again, with their counterbores", () => {
        // Arrange
        const holes = bore({ at: [[10, 10], [10, 30]], counterbore: { diameter: 8, depth: 1 } });

        // Act
        const result = built([holes, twin(["bore"])]);

        // Assert
        expect(reportOf(result, "twin")).toEqual(["ok", []]);
        expect(removedBy(result)).toBeCloseTo(4 * (Math.PI * 16 + Math.PI * 4 * (DEPTH - 1)), 5);
    });

    it("should drill through whatever a copy meets, turned about an axis", () => {
        // Arrange
        const through = bore({ at: [[50, 20]], depth: 0 });
        const turned: Feature = { id: "turned", type: "polarPattern", body: "plate", features: ["bore"], axis: { origin: [50, 20, 5], direction: [1, 0, 0] }, count: 2, angle: 90 };

        // Act
        const result = built([through, turned]);

        // Assert
        const crossing = 16 * 2 ** 3 / 3;
        expect(removedBy(result)).toBeCloseTo(Math.PI * 4 * (10 + 40) - crossing, 3);
    });

    it("should drill a tilted hole's image with its tilt turned over by a mirror", () => {
        // Arrange
        const slanted = bore({ on: { frame: { origin: [20, 20, 10], normal: [-1, 0, 1], direction: [1, 0, 1] } }, at: [[0, 0]], depth: 0 });

        // Act
        const result = built([slanted, twin(["bore"])]);

        // Assert
        const { shape } = result.parts[0]!;
        const inside = [[25, 20, 5], [75, 20, 5], [15, 20, 5], [85, 20, 5]].map(point => occt.shapes.solid.filterSolidPoints({ shape, points: [point as [number, number, number]], keepIn: true, keepOn: false, keepOut: false, keepUnknown: false }).length);
        expect(inside).toEqual([0, 0, 1, 1]);
    });

    it("should drill a grid from a row of a row", () => {
        // Arrange
        const grid: Feature = { id: "grid", type: "linearPattern", body: "plate", features: ["bore", "row"], direction: [0, 1, 0], spacing: 20, count: 2 };

        // Act
        const result = built([bore(), row(), grid]);

        // Assert
        expect(removedBy(result)).toBeCloseTo(8 * BORE, 6);
        expect(wallCentres(result, "bore:wall@row#3@grid#1")).toEqual([[70, 30, 8]]);
    });

    it("should do what the features did in the order they are listed, holes of one size together", () => {
        // Arrange
        const stud: Feature[] = [
            { id: "studBase", type: "sketch", on: { plane: "XY", offset: 10 }, pen: [{ type: "circle", id: "rim", centre: [10, 10], radius: 4 }] },
            { id: "stud", type: "extrude", profile: "studBase", distance: 3, body: "plate" },
        ];
        const top: Models.OCCT.DesignFaceReference = { of: "stud", role: "end" };

        // Act
        const [filled, open] = [["bore", "stud"], ["stud", "bore"]].map(order => built([...stud, bore({ on: top }), twin(order)]));

        // Assert
        const alone = BORE - Math.PI * 16 * 3;
        expect(removedBy(open!)).toBeCloseTo(2 * alone, 5);
        expect(removedBy(filled!)).toBeCloseTo(2 * alone - Math.PI * 4 * 3, 5);
    });

    it("should name the thread of a tapped hole's copies", () => {
        // Arrange
        const tapped: Hole = { id: "bore", type: "hole", body: "plate", on: { of: "plate", role: "end" }, at: [[10, 10]], fastener: { size: "M4", fit: "tapped" }, depth: DEPTH };

        // Act
        const result = built([tapped, row({ count: 2 })]);

        // Assert
        expect(wallCentres(result, "bore:thread@row#1")).toEqual([[30, 10, 8]]);
    });

    it("should say how many copies removed nothing", () => {
        // Act
        const result = built([bore(), row({ count: 7 })]);

        // Assert
        expect(reportOf(result, "row")).toEqual(["ok", ["2 of its 6 copies removed nothing from the body: such a copy does not reach it, or lies wholly in a hole"]]);
    });

    it("should count every hole of a feature against the limit of a pattern", () => {
        // Arrange
        const many = bore({ at: Array.from({ length: 30 }, (_, index): [number, number] => [index, 10]), diameter: 0.1 });

        // Act
        const result = built([many, row({ count: 40, spacing: 0.01 })]);

        // Assert
        expect(reportOf(result, "row")).toEqual(["failed", ["/features/3/features: it would make 1170 copies, and at most 1000 are made"]]);
    });

    it("should drill copies where the original was drilled, even when a later feature took the face it stood on", () => {
        // Arrange
        const lowered: Feature[] = [
            { id: "cap", type: "sketch", on: { plane: "XY", offset: 9 }, pen: [{ type: "hLine", length: 100 }, { type: "vLine", length: 40 }, { type: "hLine", length: -100 }, { type: "close" }] },
            { id: "lowered", type: "extrude", profile: "cap", distance: 5, body: "plate", join: "cut" },
        ];

        // Act
        const result = built([bore(), ...lowered, row()]);

        // Assert
        expect(reportOf(result, "row")).toEqual(["ok", []]);
        expect(removedBy(result)).toBeCloseTo(100 * 40 + 4 * Math.PI * 4 * (DEPTH - 1), 5);
    });

    describe("when the original comes from an earlier build", () => {
        it("should follow the plate's height when the hole itself did not change", () => {
            // Arrange
            const features = [bore(), row()];
            built(features);

            // Act
            const thicker = built(features, { parameters: { height: 12 } });

            // Assert
            expect(wallCentres(thicker, "bore:wall@row#1")).toEqual([[30, 10, 10]]);
        });

        it("should place the copies of a hole that the cache still holds", () => {
            // Arrange
            const context = contextOf();
            runDesign(documentOf([bore()]), {}, context);

            // Act
            const result = runDesign(documentOf([bore(), row()]), {}, context);

            // Assert
            expect(result.report.map(({ id, cached }) => [id, cached])).toEqual([["base", true], ["plate", true], ["bore", true], ["row", false]]);
            expect(removedBy(result)).toBeCloseTo(4 * BORE, 6);
        });

        it("should make the body before the hole again when the caller handed back only the drilled one", () => {
            // Arrange
            const [part] = runDesign(documentOf([bore()]), {}, contextOf()).parts;

            // Act
            const result = runDesign(documentOf([bore(), row()]), {}, contextOf({ outcomes: [{ hash: part!.shapeHash, shape: part!.shape, names: part!.faceNames }] }));

            // Assert
            expect(result.report.map(({ id, status, cached }) => [id, status, cached])).toEqual([["base", "ok", false], ["plate", "ok", false], ["bore", "ok", false], ["row", "ok", false]]);
            expect(removedBy(result)).toBeCloseTo(4 * BORE, 6);
        });

        it("should make nothing before a pattern the caller handed back", () => {
            // Arrange
            const [part] = runDesign(documentOf([bore(), row()]), {}, contextOf()).parts;

            // Act
            const result = runDesign(documentOf([bore(), row()]), {}, contextOf({ outcomes: [{ hash: part!.shapeHash, shape: part!.shape, names: part!.faceNames }] }));

            // Assert
            expect(result.report.map(({ id, cached }) => [id, cached])).toEqual([["base", true], ["plate", true], ["bore", true], ["row", false]]);
        });

        it("should report a face found again by its hint once, on the hole and not on the pattern", () => {
            // Arrange
            const context = (): DesignRunContext => contextOf({ rebind: "report", cache });
            const cache = new DesignCache(256);
            const hinted = occt.design.withHints({ document: documentOf([bore({ on: { of: "plate", role: "end", count: 1 } })]) }).features[2] as Hole;
            const lost: Hole = { ...hinted, on: { ...hinted.on as Models.OCCT.DesignFaceReference, role: "lost" } };
            runDesign(documentOf([lost]), {}, context());

            // Act
            const result = runDesign(documentOf([lost, row()]), {}, context());

            // Assert
            expect(result.report.map(({ id, status }) => [id, status])).toEqual([["base", "ok"], ["plate", "ok"], ["bore", "rebound"], ["row", "ok"]]);
            expect(removedBy(result)).toBeCloseTo(4 * BORE, 6);
        });
    });

    it("should repeat nothing of a hole that is suppressed", () => {
        // Act
        const result = built([bore({ suppressed: true }), bore({ id: "other", at: [[10, 30]] }), row({ features: ["bore", "other"] })]);

        // Assert
        expect(removedBy(result)).toBeCloseTo(4 * BORE, 6);
    });
});
