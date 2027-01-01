import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import { idleCopiesNote, NOTHING_LEFT_NOTE } from "./helpers";

type Hole = Models.OCCT.DesignHoleFeature;
type Built = ReturnType<OCCTService["design"]["build"]>;

const NOTHING_DRILLED = "its holes removed nothing from the body: none of them reaches it, so move them or turn them round with flip";

const HOLE_PLACES = "a hole starts on a face { of, role, from?, copy?, filter?, count? }, on a { plane }, on a { frame } or on a { sketch }";

const plate: readonly Models.OCCT.DesignFeature[] = [
    {
        id: "base", type: "sketch", on: { plane: "XY" },
        pen: [{ type: "hLine", id: "front", length: 100 }, { type: "vLine", id: "right", length: 40 }, { type: "hLine", id: "back", length: -100 }, { type: "close", id: "left" }],
    },
    { id: "plate", type: "extrude", profile: "base", distance: 10 },
];

const PLATE = 100 * 40 * 10;
const BORE = Math.PI * 9;

const documentOf = (hole: Partial<Hole>): Models.OCCT.DesignPartDocument => ({
    schemaVersion: 1, up: "z", parameters: { lift: 10 },
    features: [...plate, { id: "bore", type: "hole", body: "plate", on: { plane: "XY", offset: "lift" }, at: [{ id: "a", x: 20, y: 15 }], diameter: 6, depth: 4, ...hole }],
});

describe("holes drilled from a plane or a frame", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const built = (hole: Partial<Hole>): Built => occt.design.build({ document: documentOf(hole) });

    const removedBy = ({ parts }: Built): number => PLATE - occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape });

    const bottomsOf = ({ parts }: Built): number[][] => {
        const { shape, faceNames } = parts[0]!;
        return occt.analysis.signatures({ shape }).faces
            .filter(face => face.type.valueOf() === "plane" && faceNames[face.index]!.includes("bore:wall"))
            .map(face => face.centre.map(coordinate => Number(coordinate.toFixed(6))));
    };

    const issuesOf = (hole: Partial<Hole>): Models.OCCT.DesignIssue[] => occt.design.validate({ document: documentOf(hole) });

    it("should drill against the normal of a plane, with its positions on the plane's own axes", () => {
        // Act
        const result = built({});

        // Assert
        expect(result.report[2]).toMatchObject({ status: "ok", messages: [] });
        expect(removedBy(result)).toBeCloseTo(BORE * 4, 6);
        expect(bottomsOf(result)).toEqual([[20, 15, 6]]);
    });

    it("should drill along the normal when it is flipped, from where the positions still lie", () => {
        // Act
        const result = built({ on: { plane: "XY" }, flip: true });

        // Assert
        expect(removedBy(result)).toBeCloseTo(BORE * 4, 6);
        expect(bottomsOf(result)).toEqual([[20, 15, 4]]);
    });

    it("should drill from a frame, across the plate through both of its sides", () => {
        // Act
        const result = built({ on: { frame: { origin: [50, 0, 5], normal: [0, -1, 0], direction: [1, 0, 0] } }, at: [[-20, 0], [20, 0]], depth: 0 });

        // Assert
        expect(removedBy(result)).toBeCloseTo(2 * BORE * 40, 6);
    });

    it.each([
        { from: "down from the middle", hole: { flip: false }, below: 6 },
        { from: "up from the middle", hole: { flip: true }, below: 4 },
    ])("should drill only $from when a plane lies inside the body and the depth is 0", ({ hole, below }) => {
        // Act
        const result = built({ on: { plane: "XY", offset: 6 }, depth: 0, ...hole });

        // Assert
        expect(removedBy(result)).toBeCloseTo(BORE * below, 6);
    });

    it("should leave the body as it is and say so when the holes go away from it", () => {
        // Act
        const result = built({ flip: true });

        // Assert
        expect(result.report[2]).toMatchObject({ status: "ok", messages: [NOTHING_DRILLED] });
        expect(removedBy(result)).toBeCloseTo(0, 6);
    });

    it("should say nothing when at least one of the holes reaches the body", () => {
        // Act
        const result = built({ at: [[20, 15], [200, 15]] });

        // Assert
        expect(result.report[2]).toMatchObject({ status: "ok", messages: [] });
        expect(removedBy(result)).toBeCloseTo(BORE * 4, 6);
    });

    describe("holes that take away what they meet whole", () => {
        const pin = (x: number, radius: number): Models.OCCT.DesignFeature[] => [
            { id: `ring${x}`, type: "sketch", on: { plane: "XY" }, pen: [{ type: "circle", id: "rim", centre: [x, 15], radius }] },
            { id: `pin${x}`, type: "extrude", profile: `ring${x}`, distance: 6, body: "plate" },
        ];
        const ofPins = (...features: Models.OCCT.DesignFeature[]): Built => occt.design.build({ document: { schemaVersion: 1, up: "z", features: [...plate, ...pin(120, 1), ...pin(140, 3), ...features] } });
        const over = (x: number): Hole => ({ id: "bore", type: "hole", body: "plate", on: { plane: "XY", offset: 6 }, at: [{ id: "a", x, y: 15 }], diameter: 6, depth: 0 });
        const row: Models.OCCT.DesignFeature = { id: "row", type: "linearPattern", body: "plate", features: ["bore"], direction: [1, 0, 0], spacing: 20, count: 4 };
        const volumeOf = ({ parts }: Built): number => occt.shapes.solid.getSolidsVolumes({ shapes: occt.shapes.solid.getSolids({ shape: parts[0]!.shape }) }).reduce((sum, volume) => sum + volume, 0);

        it.each([
            { what: "narrower than the hole", x: 120, left: PLATE + BORE * 6 },
            { what: "as wide as the hole", x: 140, left: PLATE + Math.PI * 6 },
        ])("should not say that nothing was removed when the hole takes a pin $what", ({ x, left }) => {
            // Act
            const result = ofPins(over(x));

            // Assert
            expect(result.report.at(-1)).toMatchObject({ status: "ok", messages: [] });
            expect(volumeOf(result)).toBeCloseTo(left, 5);
        });

        it("should count only the copies that meet nothing", () => {
            // Act
            const result = ofPins(over(100), row);

            // Assert
            expect(result.report.at(-1)).toMatchObject({ status: "ok", messages: [idleCopiesNote("cut", 1, 3)] });
            expect(volumeOf(result)).toBeCloseTo(PLATE - BORE * 6 / 2, 5);
        });

        it("should say when nothing of the body is left", () => {
            // Act
            const result = built({ on: { plane: "XY", offset: 20 }, at: [[50, 20]], diameter: 120, depth: 0 });

            // Assert
            expect(result.report[2]).toMatchObject({ status: "ok", messages: [NOTHING_LEFT_NOTE] });
        });
    });

    it("should keep the mouth on the plane when the hole has a counterbore", () => {
        // Act
        const result = built({ on: { plane: "XY" }, flip: true, counterbore: { diameter: 10, depth: 2 }, depth: 6 });

        // Assert
        expect(removedBy(result)).toBeCloseTo(Math.PI * 25 * 2 + BORE * 4, 6);
    });

    it("should drill a hole on a face as ever when its flip is false", () => {
        // Arrange
        const onTop: Partial<Hole> = { on: { of: "plate", role: "end" }, flip: false };

        // Act
        const issues = issuesOf(onTop);
        const result = built(onTop);

        // Assert
        expect(issues).toEqual([]);
        expect(result.report[2]).toMatchObject({ status: "ok", messages: [] });
        expect(removedBy(result)).toBeCloseTo(BORE * 4, 6);
    });

    describe("a depth far past the body", () => {
        const onTop: Partial<Hole> = { on: { of: "plate", role: "end" }, origin: [0, 0, 10] };
        const leaning: Partial<Hole> = { on: { frame: { origin: [20, 15, 10], normal: [0, 1, 4], direction: [1, 0, 0] } }, at: [[0, 0]] };

        it.each<[string, Partial<Hole>]>([
            ["a face", onTop],
            ["a plane", {}],
            ["a leaning frame", leaning],
            ["a leaning frame, with a counterbore", { ...leaning, counterbore: { diameter: 10, depth: 2 } }],
            ["a leaning frame, with a countersink", { ...leaning, countersink: { diameter: 10, angle: 90 } }],
        ])("should drill through from %s, as no depth does", (_from, hole) => {
            // Act
            const deep = built({ ...hole, depth: 1e300, tipAngle: 118 });
            const through = built({ ...hole, depth: 0 });

            // Assert
            expect(deep.report[2]).toMatchObject({ status: "ok", messages: [] });
            expect(removedBy(deep)).toBeGreaterThan(BORE * 9);
            expect(removedBy(deep)).toBeCloseTo(removedBy(through), 6);
        });

        it("should drill every copy of a pattern through", () => {
            // Arrange
            const document = documentOf({ ...leaning, depth: 1e300 });
            const row: Models.OCCT.DesignFeature = { id: "row", type: "linearPattern", body: "plate", features: ["bore"], direction: [1, 0, 0], spacing: 20, count: 3 };

            // Act
            const one = built({ ...leaning, depth: 1e300 });
            const three = occt.design.build({ document: { ...document, features: [...document.features, row] } });

            // Assert
            expect(removedBy(three)).toBeCloseTo(3 * removedBy(one), 6);
        });

        it("should still ask for a hole deeper than its counterbore", () => {
            // Act
            const result = built({ depth: 1000, counterbore: { diameter: 10, depth: 2000 } });

            // Assert
            expect(result.report[2]).toMatchObject({ status: "failed", messages: ["`depth` is 1000, and the counterbore alone goes 2000 deep: make the hole deeper than its mouth."] });
        });
    });

    it("should name the depth when its expression gives no finite number", () => {
        // Act
        const result = built({ depth: "4 / (lift - 10)" });

        // Assert
        expect(result.report[2]).toMatchObject({ status: "failed", messages: ["/features/2/depth: \"/\" gives Infinity, not a finite number"] });
    });

    it.each<[string, Record<string, unknown>, string, string]>([
        ["an unknown plane", { on: { plane: "XW" } }, "/features/2/on/plane", "a plane is XY, XZ or YZ"],
        ["a frame without its normal", { on: { frame: { origin: [0, 0, 0], direction: [1, 0, 0] } } }, "/features/2/on/frame/normal", "a point or vector is three numbers or expressions"],
        ["an origin beside a plane", { origin: [1, 2, 3] }, "/features/2/origin", "origin and direction lay the axes on a face: a plane, a frame or a sketch has its own, so leave them out"],
        ["a direction beside a frame", { on: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } }, direction: [1, 0, 0] }, "/features/2/direction", "origin and direction lay the axes on a face: a plane, a frame or a sketch has its own, so leave them out"],
        ["a flip that is not true or false", { flip: 1 }, "/features/2/flip", "true or false is expected"],
        ["a flip on a face", { on: { of: "plate", role: "end" }, flip: true }, "/features/2/flip", "a hole on a face goes into the body, so flip turns only holes on a plane, a frame or a sketch"],
        ["the face of a sketch's placement", { on: { face: { of: "plate", role: "end" } } }, "/features/2/on", HOLE_PLACES],
        ["a plane by its name alone", { on: "XY" }, "/features/2/on", HOLE_PLACES],
        ["a face reference with a word of its own", { on: { of: "plate", role: "end", side: 1 } }, "/features/2/on/side", "\"side\" is not a property here: use of, role, from, copy, filter, count, hint"],
    ])("should refuse %s", (_what, hole, path, message) => {
        // Act
        const issues = issuesOf(hole);

        // Assert
        expect(issues).toEqual([{ path, message }]);
    });

    it("should write a hole on a plane or a frame as the holes call at those places, so the program drills the same", () => {
        // Act
        const code = occt.design.toTypeScript({ document: documentOf({ on: { plane: "XY" }, flip: true }) });

        // Assert
        expect(code).toContain("occt.features.holes({ shape: plate, frames: [{ origin: [20, 15, 0], normal: [0, 0, -1], direction: [1, 0, 0] }], diameter: 6, depth: 4, tipAngle: 0, startsAtFrame: true })");
    });
});
