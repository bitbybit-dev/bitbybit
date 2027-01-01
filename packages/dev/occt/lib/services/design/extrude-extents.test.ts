import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";

type Feature = Models.OCCT.DesignFeature;
type Extrude = Omit<Models.OCCT.DesignExtrudeFeature, "id" | "type" | "profile">;

const AREA = 400;
const HOLE = Math.PI * 4;

const base: Feature = { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: 20 }, { type: "vLine", length: 20 }, { type: "hLine", length: -20 }, { type: "close" }] };
const block: Feature = { id: "block", type: "extrude", profile: "base", distance: "height" };
const bore = (on: Models.OCCT.DesignSketchPlacement): Feature => ({ id: "bore", type: "sketch", on, pen: [{ type: "circle", id: "wall", centre: [10, 10], radius: 2 }] });
const onTop = bore({ face: { of: "block", role: "end" } });

describe("how far a design extrude goes", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const built = (features: Feature[], height = 10): Models.OCCT.DesignBuildResult<TopoDS_Shape> => occt.design.build({ document: { schemaVersion: 1, parameters: { height }, features } });
    const drilled = (drawn: Feature, extrude: Extrude, height?: number): Models.OCCT.DesignBuildResult<TopoDS_Shape> => built([base, block, drawn, { id: "hole", type: "extrude", profile: "bore", ...extrude }], height);
    const volume = (result: Models.OCCT.DesignBuildResult<TopoDS_Shape>): number => occt.shapes.solid.getSolidVolume({ shape: result.parts[0]!.shape });
    const named = (result: Models.OCCT.DesignBuildResult<TopoDS_Shape>, name: string): number => result.parts[0]!.faceNames.filter(names => names.includes(name)).length;
    const problems = (extrude: Extrude): string[] => occt.design.validate({ document: { schemaVersion: 1, features: [base, { ...block, distance: 10 }, onTop, { id: "hole", type: "extrude", profile: "bore", ...extrude }] } }).map(issue => `${issue.path}: ${issue.message}`);

    describe("symmetric", () => {
        it("should put half the distance on each side of the sketch, naming both ends", () => {
            // Act
            const result = built([base, { id: "block", type: "extrude", profile: "base", distance: "height", symmetric: true }]);

            // Assert
            const box = occt.analysis.measure.tightBoundingBox({ shape: result.parts[0]!.shape });
            expect([box.min[2], box.max[2]]).toEqual([expect.closeTo(-5, 6), expect.closeTo(5, 6)]);
            expect(["block:start", "block:end"].map(name => named(result, name))).toEqual([1, 1]);
        });

        it("should slant evenly to both sides along a direction", () => {
            // Act
            const result = built([base, { id: "block", type: "extrude", profile: "base", distance: 10 * Math.SQRT2, direction: [1, 0, 1], symmetric: true }]);

            // Assert
            const box = occt.analysis.measure.tightBoundingBox({ shape: result.parts[0]!.shape });
            expect([box.min[0], box.max[0], box.min[2], box.max[2]].map(value => Number(value.toFixed(6)))).toEqual([-5, 25, -5, 5]);
        });
    });

    describe("through", () => {
        it.each([10, 75])("should cut through a body %d high from its top face, flipped to go into it, leaving no floor", height => {
            // Act
            const result = drilled(onTop, { through: true, flip: true, body: "block", join: "cut" }, height);

            // Assert
            expect(result.report[3]!.messages).toEqual([]);
            expect(volume(result)).toBeCloseTo(height * (AREA - HOLE), 5);
            expect(["hole:side:bore.wall", "hole:end"].map(name => named(result, name))).toEqual([1, 0]);
        });

        it("should cut only the side it goes to from a sketch inside the body, and both when symmetric", () => {
            // Arrange
            const inside = bore({ plane: "XY", offset: 4 });

            // Act
            const [up, down, both] = [{}, { flip: true }, { symmetric: true }].map(way => volume(drilled(inside, { through: true, body: "block", join: "cut", ...way })));

            // Assert
            expect([up, down, both]).toEqual([4000 - HOLE * 6, 4000 - HOLE * 4, 4000 - HOLE * 10].map(value => expect.closeTo(value, 5)));
        });

        it("should reach through along a slanted direction, its slanted hole open at both ends", () => {
            // Act
            const result = drilled(bore({ plane: "XY" }), { through: true, direction: [0.65, 0.65, 1], body: "block", join: "cut" });

            // Assert
            expect(volume(result)).toBeCloseTo(10 * (AREA - HOLE), 4);
            expect(named(result, "hole:end")).toBe(0);
        });

        it("should keep what the body shares with it when it intersects", () => {
            // Act
            const result = drilled(bore({ plane: "XY" }), { through: true, body: "block", join: "intersect" });

            // Assert
            expect(volume(result)).toBeCloseTo(HOLE * 10, 5);
        });

        it.each([
            { flip: undefined, drawn: onTop, advice: "set flip" },
            { flip: true, drawn: bore({ plane: "XY" }), advice: "leave flip out" },
        ])("should refuse to go away from the body and say to $advice", ({ flip, drawn, advice }) => {
            // Act
            const result = drilled(drawn, { through: true, ...(flip === undefined ? {} : { flip }), body: "block", join: "cut" });

            // Assert
            expect(result.report[3]!.messages).toEqual([`/features/3/through: the whole body lies on the other side of the sketch: ${advice} to go that way`]);
        });

        it.each([
            { title: "tilted", normal: [0, Math.SQRT1_2, Math.SQRT1_2], size: 20, height: 10 },
            { title: "barely tilted", normal: [0, 0.001, 1], size: 20, height: 10 },
            { title: "tiny", normal: [0, 0, 1], size: 0.02, height: 0.01 },
        ] as const)("should tell a $title body from the side of its face with nothing on it", ({ normal, size, height }) => {
            // Arrange
            const features = (flip: boolean): Feature[] => [
                { id: "base", type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [...normal], direction: [1, 0, 0] } }, pen: [{ type: "hLine", length: size }, { type: "vLine", length: size }, { type: "hLine", length: -size }, { type: "close" }] },
                { id: "block", type: "extrude", profile: "base", distance: height },
                { id: "bore", type: "sketch", on: { face: { of: "block", role: "end" }, direction: [1, 0, 0] }, pen: [{ type: "circle", centre: [size / 2, size / 2], radius: size / 10 }] },
                { id: "hole", type: "extrude", profile: "bore", through: true, body: "block", join: "cut", ...(flip ? { flip } : {}) },
            ];

            // Act
            const [away, into] = [false, true].map(flip => built(features(flip)));

            // Assert
            expect(away!.report[3]!.messages).toEqual(["/features/3/through: the whole body lies on the other side of the sketch: set flip to go that way"]);
            expect(into!.report[3]!.messages).toEqual([]);
            expect(volume(into!) / (height * size * size)).toBeCloseTo(1 - Math.PI / 100, 6);
        });

        it("should refuse a direction that runs along the sketch, which reaches through nothing", () => {
            // Act
            const result = drilled(onTop, { through: true, direction: [1, 0, 0], body: "block", join: "cut" });

            // Assert
            expect(result.report[3]!.messages).toEqual(["/features/3/direction: the direction runs along the sketch, so the extrude would never leave its plane"]);
        });
    });

    it.each([
        { title: "neither a distance nor through", extrude: { body: "block", join: "cut" }, problem: "/features/3: give exactly one of distance, through, until, untilNext" },
        { title: "a distance beside through", extrude: { distance: 5, through: true, body: "block", join: "cut" }, problem: "/features/3: give exactly one of distance, through, until, untilNext" },
        { title: "through that is false", extrude: { through: false, body: "block", join: "cut" }, problem: "/features/3/through: through is true or left out" },
        { title: "through that starts a body", extrude: { through: true }, problem: "/features/3/through: an extrude goes through a body it cuts or intersects: name the body, and cut or intersect as its join" },
        { title: "through that adds", extrude: { through: true, body: "block" }, problem: "/features/3/through: an extrude goes through a body it cuts or intersects: name the body, and cut or intersect as its join" },
        { title: "flip beside a distance", extrude: { distance: 5, flip: true, body: "block", join: "cut" }, problem: "/features/3/flip: flip turns an extrude that goes through or ends at a face; a distance below 0 goes the other way" },
        { title: "flip beside symmetric", extrude: { through: true, flip: true, symmetric: true, body: "block", join: "cut" }, problem: "/features/3/flip: an extrude that is symmetric goes both ways, so there is nothing to flip" },
    ] as const)("should refuse $title before it builds", ({ extrude, problem }) => {
        // Act
        const found = problems(extrude);

        // Assert
        expect(found).toEqual([problem]);
    });
});
