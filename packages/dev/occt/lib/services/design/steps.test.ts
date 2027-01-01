import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import { IDLE_ADD_NOTE, IDLE_CUT_NOTE } from "./helpers";

type Document = Models.OCCT.DesignPartDocument;
type Triple = [number, number, number];

const square = (id: string, x: number, size: number, offset = 0, y = 0): Models.OCCT.DesignSketchFeature => ({
    id,
    type: "sketch",
    on: { plane: "XY", offset },
    start: [x, y],
    pen: [{ type: "hLine", length: size }, { type: "vLine", length: size }, { type: "hLine", length: -size }, { type: "close" }],
});

const block = (...features: Models.OCCT.DesignFeature[]): Document => ({
    schemaVersion: 1,
    features: [square("base", 0, 10), { id: "body", type: "extrude", profile: "base", distance: 5 }, ...features],
});

const joinedBy = (join: Models.OCCT.DesignJoin, x: number, size: number, offset = 0, distance = 5, y = 0): Document => block(
    square("tool", x, size, offset, y),
    { id: "join", type: "extrude", profile: "tool", distance, body: "body", join },
);

const PLATE = 360906.496;
const COUNTERSINK = 384.177;
const HOLE_ORIGIN: Triple = [126.303694, -471.371803, 250];
const SECTION_NORMAL: Triple = [0.683013, 0.183013, -0.707107];
const ROUNDED_AXIS: Triple = [-0.258819, 0.965926, 0];
const AXIS_IN_SECTION_PLANE: Triple = [-0.2588191867294529, 0.9659259499659342, 1.933165302216018e-7];
const ORIGIN_A_HAIR_OFF: Triple = [126.30369406830127, -471.3718029816987, 249.99999992928932];

const legSketch = (id: string, origin: Triple, normal: Triple, direction: Triple): Models.OCCT.DesignSketchFeature => ({
    id,
    type: "sketch",
    on: { frame: { origin, normal, direction } },
    start: [500, 0],
    pen: [{ type: "line", to: [500, 400] }],
});

const countersunkPlate = (normal: Triple, axis: { origin: Triple; direction: Triple }): Document => ({
    schemaVersion: 1,
    features: [
        legSketch("startProfile", [0, 0, 0], [-1, 0, 0], [0, -1, 0]),
        legSketch("endProfile", [19.318517, 5.176381, 0], [-0.965926, -0.258819, 0], [0.258819, -0.965926, 0]),
        { id: "strip", type: "loft", profiles: ["startProfile", "endProfile"], solid: false },
        { id: "plate", type: "operation", operation: "occt.operations.makeThickSolidSimple", params: { shape: { body: "strip" }, offset: -6 } },
        {
            id: "holeSection",
            type: "sketch",
            on: { frame: { origin: HOLE_ORIGIN, normal, direction: [0.258819, -0.965926, 0] } },
            start: [-1, 0],
            pen: [{ type: "line", to: [-1, 9] }, { type: "line", to: [0, 8.5] }, { type: "line", to: [4, 4.5] }, { type: "line", to: [30, 4.5] }, { type: "line", to: [30, 0] }, { type: "close" }],
        },
        { id: "hole", type: "revolve", profile: "holeSection", axis, angle: 360, body: "plate", join: "cut" },
    ],
    parts: [{ id: "part", body: "plate" }],
});

describe("design feature steps", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        const kernel: BitbybitOcctModule = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const lineOf = (built: Models.OCCT.DesignBuildResult<TopoDS_Shape>, id: string): Models.OCCT.DesignFeatureReport => built.report.find(entry => entry.id === id)!;
    const volumeOf = (built: Models.OCCT.DesignBuildResult<TopoDS_Shape>): number => occt.shapes.solid.getSolidVolume({ shape: built.parts[0]!.shape });

    describe("a join whose tool changes nothing", () => {
        it("should say a cut removed nothing when its tool misses the body, and say it again from the cache", () => {
            // Arrange
            const document = joinedBy("cut", 20, 10);

            // Act
            const made = occt.design.build({ document });
            const cached = occt.design.build({ document });

            // Assert
            expect(volumeOf(made)).toBeCloseTo(500, 6);
            expect(lineOf(made, "join")).toEqual(expect.objectContaining({ status: "ok", cached: false, messages: [IDLE_CUT_NOTE] }));
            expect(lineOf(cached, "join")).toEqual(expect.objectContaining({ status: "ok", cached: true, messages: [IDLE_CUT_NOTE] }));
        });

        it.each<{ join: Models.OCCT.DesignJoin; what: string; at: readonly [x: number, size: number]; note: string }>([
            { join: "cut", what: "a cut removed nothing when its tool only touches the body's side", at: [10, 10], note: IDLE_CUT_NOTE },
            { join: "add", what: "an add added nothing when its tool is a corner of the body", at: [0, 5], note: IDLE_ADD_NOTE },
        ])("should say $what", ({ join, at, note }) => {
            // Act
            const built = occt.design.build({ document: joinedBy(join, ...at) });

            // Assert
            expect(volumeOf(built)).toBeCloseTo(500, 6);
            expect(lineOf(built, "join").messages).toStrictEqual([note]);
        });

        it("should say an add added nothing when its tool lies wholly inside the body", () => {
            // Act
            const built = occt.design.build({ document: joinedBy("add", 2, 3, 1, 2, 2) });

            // Assert
            expect(volumeOf(built)).toBeCloseTo(500, 6);
            expect(lineOf(built, "join")).toEqual(expect.objectContaining({ status: "ok", messages: [IDLE_ADD_NOTE] }));
        });

        it.each<{ join: Models.OCCT.DesignJoin; what: string; from: number; note: string }>([
            { join: "add", what: "an add added nothing when both outlines of its sketch lie inside the body", from: 0, note: IDLE_ADD_NOTE },
            { join: "cut", what: "a cut removed nothing when both outlines of its sketch only stand on the body", from: 5, note: IDLE_CUT_NOTE },
        ])("should say $what", ({ join, from, note }) => {
            // Arrange
            const two: Models.OCCT.DesignFeature = { id: "two", type: "sketch", on: { plane: "XY", offset: from }, loops: [3, 7].map(x => ({ pen: [{ type: "circle", centre: [x, 5], radius: 1 }] })) };

            // Act
            const built = occt.design.build({ document: block(two, { id: "join", type: "extrude", profile: "two", distance: 3, body: "body", join }) });

            // Assert
            expect(volumeOf(built)).toBeCloseTo(500, 6);
            expect(lineOf(built, "join").messages).toStrictEqual([note]);
        });

        it("should say nothing about a cut or an add that changes the body, or about an intersection", () => {
            // Act
            const cut = occt.design.build({ document: joinedBy("cut", 5, 10) });
            const added = occt.design.build({ document: joinedBy("add", 5, 10) });
            const intersected = occt.design.build({ document: joinedBy("intersect", 2, 3, 1, 2, 2) });

            // Assert
            expect([volumeOf(cut), volumeOf(added)].map(volume => Math.round(volume))).toEqual([250, 750]);
            expect([cut, added, intersected].map(built => lineOf(built, "join").messages)).toEqual([[], [], []]);
        });

        it("should name the tool of a boolean feature that removed nothing, and only that one", () => {
            // Arrange
            const document = block(
                square("missSketch", 20, 10),
                { id: "miss", type: "extrude", profile: "missSketch", distance: 5 },
                square("biteSketch", 5, 10),
                { id: "bite", type: "extrude", profile: "biteSketch", distance: 5 },
                { id: "cut", type: "boolean", operation: "difference", body: "body", tools: ["miss", "bite"] },
            );

            // Act
            const built = occt.design.build({ document });

            // Assert
            expect(volumeOf(built)).toBeCloseTo(250, 6);
            expect(lineOf(built, "cut").messages).toEqual([IDLE_CUT_NOTE.replace("its tool", "the tool \"miss\"")]);
        });

        it("should say nothing of a cut that takes away a whole lump of the body, though no face of its tool is left", () => {
            // Arrange
            const document = block(
                square("farSketch", 20, 10),
                { id: "far", type: "extrude", profile: "farSketch", distance: 5, body: "body", join: "add" },
                square("swallowSketch", 19, 12, -1, -1),
                { id: "swallow", type: "extrude", profile: "swallowSketch", distance: 7, body: "body", join: "cut" },
            );

            // Act
            const built = occt.design.build({ document });

            // Assert
            expect(volumeOf(built)).toBeCloseTo(500, 6);
            expect(lineOf(built, "swallow")).toEqual(expect.objectContaining({ status: "ok", messages: [] }));
        });
    });

    describe("a revolve whose axis lies a hair off its sketch's plane", () => {
        const removedBy = (document: Document): { removed: number; line: Models.OCCT.DesignFeatureReport } => {
            const built = occt.design.build({ document });
            return { removed: PLATE - volumeOf(built), line: lineOf(built, "hole") };
        };

        it("should cut when numbers rounded to six decimals lean the axis out of the plane", () => {
            // Act
            const { removed, line } = removedBy(countersunkPlate(SECTION_NORMAL, { origin: HOLE_ORIGIN, direction: ROUNDED_AXIS }));

            // Assert
            expect(removed).toBeCloseTo(COUNTERSINK, 2);
            expect(line.status).toBe("ok");
            expect(line.messages ?? []).toEqual([]);
        });

        it("should cut the same whichever way the sketch's frame faces", () => {
            // Arrange
            const flipped: Triple = [-SECTION_NORMAL[0], -SECTION_NORMAL[1], -SECTION_NORMAL[2]];

            // Act
            const { removed } = removedBy(countersunkPlate(flipped, { origin: HOLE_ORIGIN, direction: ROUNDED_AXIS }));

            // Assert
            expect(removed).toBeCloseTo(COUNTERSINK, 2);
        });

        it("should cut when the axis's origin lies a ten-millionth off the plane", () => {
            // Act
            const { removed, line } = removedBy(countersunkPlate(SECTION_NORMAL, { origin: ORIGIN_A_HAIR_OFF, direction: AXIS_IN_SECTION_PLANE }));

            // Assert
            expect(removed).toBeCloseTo(COUNTERSINK, 2);
            expect(line.messages ?? []).toEqual([]);
        });
    });

    describe("an older document whose sketch starts at three numbers", () => {
        const startingAt = (...start: number[]): Document => {
            const sketch: unknown = { ...square("base", 0, 10), start };
            return { schemaVersion: 1, features: [sketch as Models.OCCT.DesignSketchFeature, { id: "body", type: "extrude", profile: "base", distance: 5 }] };
        };

        it("should build as if the third were not there", () => {
            // Act
            const built = occt.design.build({ document: startingAt(3, 4, 7) });

            // Assert
            const { center, size } = occt.operations.boundingBoxOfShape({ shape: built.parts[0]!.shape });
            expect([...center, ...size].map(coordinate => Number(coordinate.toFixed(5)))).toEqual([8, 9, 2.5, 10, 10, 5]);
        });

        it("should solve and be written as a program with the two that count", () => {
            // Act
            const solved = occt.design.solveSketch({ document: startingAt(3, 4, 7), sketch: "base" });
            const code = occt.design.toTypeScript({ document: startingAt(3, 4, 7) });

            // Assert
            expect(solved.feature.start).toEqual([3, 4]);
            expect(code).toBe(occt.design.toTypeScript({ document: startingAt(3, 4) }));
        });
    });
});
