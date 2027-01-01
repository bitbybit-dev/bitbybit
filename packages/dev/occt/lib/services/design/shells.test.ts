import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import { SHARP_CORNERS_NOTE } from "./constants";

type Feature = Models.OCCT.DesignFeature;
type Shell = Models.OCCT.DesignShellFeature;
type FaceReference = Models.OCCT.DesignFaceReference;
type Built = ReturnType<OCCTService["design"]["build"]>;

const top: FaceReference = { of: "block", role: "end", count: 1 };
const bottom: FaceReference = { of: "block", role: "start", count: 1 };
const wall = (side: string): FaceReference => ({ of: "block", role: "side", from: `base.${side}`, count: 1 });

const block: readonly Feature[] = [
    {
        id: "base", type: "sketch", on: { plane: "XY" },
        pen: [{ type: "hLine", id: "front", length: 30 }, { type: "vLine", id: "right", length: 20 }, { type: "hLine", id: "back", length: -30 }, { type: "close", id: "left" }],
    },
    { id: "block", type: "extrude", profile: "base", distance: 10 },
];

const BLOCK = 30 * 20 * 10;

const documentOf = (...features: Feature[]): Models.OCCT.DesignPartDocument => ({ schemaVersion: 1, up: "z", features: [...block, ...features] });

const shell = (more: Partial<Shell>): Shell => ({ id: "hollow", type: "shell", body: "block", thickness: 1, open: top, ...more });

describe("shells that open several faces, with round or sharp corners", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const built = (...features: Feature[]): Built => occt.design.build({ document: documentOf(...features) });

    const volumeOf = ({ parts }: Built): number => occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape });

    const named = ({ parts }: Built, name: string): number => parts[0]!.faceNames.filter(names => names.includes(name)).length;

    it("should open the faces of every reference in the list, so a block becomes a tube", () => {
        // Act
        const result = built(shell({ open: [top, bottom] }));

        // Assert
        expect(result.report[2]).toMatchObject({ status: "ok", messages: [] });
        expect(volumeOf(result)).toBeCloseTo(BLOCK - 28 * 18 * 10, 6);
        expect(named(result, "hollow:rim")).toBe(2);
        expect(named(result, "hollow:inner")).toBe(4);
    });

    it("should open faces that different features made", () => {
        // Arrange
        const boss: readonly Feature[] = [
            { id: "round", type: "sketch", on: { plane: "XY", offset: 10 }, pen: [{ type: "circle", id: "rim", centre: [15, 10], radius: 5 }] },
            { id: "neck", type: "extrude", profile: "round", distance: 5, body: "block" },
        ];

        // Act
        const [round, sharp] = (["round", "sharp"] as const).map(corners => built(...boss, shell({ corners, open: [bottom, { of: "neck", role: "end", count: 1 }] })));

        // Assert
        const straight = BLOCK + Math.PI * 25 * 5 - (28 * 18 * 9 + Math.PI * 16 * 6);
        const rounded = 2 * Math.PI * 4.5 - Math.PI ** 2 / 4 * 2 * (5 - 4 / (3 * Math.PI));
        expect(sharp!.report[4]).toMatchObject({ status: "ok", messages: [] });
        expect(volumeOf(sharp!)).toBeCloseTo(straight, 5);
        expect(volumeOf(round!)).toBeCloseTo(straight - rounded, 5);
    });

    it("should open a face two references name once", () => {
        // Act
        const result = built(shell({ open: [top, top] }));

        // Assert
        expect(volumeOf(result)).toBeCloseTo(BLOCK - 28 * 18 * 9, 6);
        expect(named(result, "hollow:rim")).toBe(1);
    });

    it("should round the outer corners of a shell that grows outward, and keep them sharp when asked", () => {
        // Arrange
        const straight = 2 * (30 + 20) * 10 + 30 * 20;

        // Act
        const [round, sharp] = [built(shell({ thickness: -2 })), built(shell({ thickness: -2, corners: "sharp" }))];

        // Assert
        const quarters = Math.PI * 4 / 4;
        expect(volumeOf(sharp)).toBeCloseTo(34 * 24 * 12 - BLOCK, 5);
        expect(volumeOf(round)).toBeCloseTo(straight * 2 + quarters * (4 * 10 + 2 * (30 + 20)) + 4 * Math.PI * 8 / 6, 5);
        expect([round, sharp].map(({ report }) => report[2]!.messages)).toEqual([[], []]);
    });

    it.each<{ asked: string; more: Partial<Shell>; messages: string[] }>([
        { asked: "round", more: { corners: "round" }, messages: [SHARP_CORNERS_NOTE] },
        { asked: "neither", more: {}, messages: [SHARP_CORNERS_NOTE] },
        { asked: "sharp", more: { corners: "sharp" }, messages: [] },
    ])("should say when the corners of a shell asked for as $asked came out sharp because round ones could not be built", ({ more, messages }) => {
        // Arrange
        const outline: [number, number][] = [[40, 0], [40, 20], [20, 20], [20, 40], [0, 40]];
        const bracket: Feature[] = [
            { id: "base", type: "sketch", on: { plane: "XY" }, pen: [...outline.map(to => ({ type: "line", to } as const)), { type: "close" }] },
            { id: "block", type: "extrude", profile: "base", distance: 10 },
        ];

        // Act
        const result = occt.design.build({ document: { schemaVersion: 1, up: "z", features: [...bracket, shell({ thickness: -2, ...more })] } });

        // Assert
        expect(result.report[2]).toMatchObject({ status: "ok", messages });
        expect(volumeOf(result)).toBeCloseTo((44 * 24 + 24 * 20) * 12 - 1200 * 10, 5);
    });

    it("should hollow a block inward alike with round and with sharp corners", () => {
        // Act
        const volumes = (["round", "sharp"] as const).map(corners => volumeOf(built(shell({ corners }))));

        // Assert
        expect(volumes).toEqual([expect.closeTo(BLOCK - 28 * 18 * 9, 6), expect.closeTo(BLOCK - 28 * 18 * 9, 6)]);
    });

    it("should name the reference in the list whose face is lost", () => {
        // Act
        const result = built(shell({ open: [top, { ...wall("front"), count: 2 }] }));

        // Assert
        expect(result.report[2]).toMatchObject({ status: "failed", messages: ["/features/2/open/1: the reference expects 2 face and finds 1 (0)"] });
    });

    it("should remove the faces of every reference in the list", () => {
        // Arrange
        const holes: Feature = { id: "holes", type: "hole", body: "block", on: { of: "block", role: "end" }, at: [{ id: "a", x: 8, y: 10 }, { id: "b", x: 15, y: 10 }, { id: "c", x: 22, y: 10 }], diameter: 4 };
        const wallOf = (from: string): FaceReference => ({ of: "holes", role: "wall", from, count: 1 });

        const fill: Feature = { id: "fill", type: "removeFaces", body: "block", faces: [wallOf("a"), wallOf("c")] };

        // Act
        const result = built(holes, fill);

        // Assert
        expect(result.report[3]).toMatchObject({ status: "ok", messages: [] });
        expect(volumeOf(result)).toBeCloseTo(BLOCK - Math.PI * 4 * 10, 5);
        expect(occt.design.toTypeScript({ document: documentOf(holes, fill) })).toMatch(/removeFaces\(\{ shape: block, indexes: \[\d+, \d+\] \}\)/);
    });

    it.each<[string, Record<string, unknown>, string, string]>([
        ["an empty list", { open: [] }, "/features/2/open", "open is a face reference or a list of one or more"],
        ["a reference in the list without its count", { open: [top, { of: "block", role: "start" }] }, "/features/2/open/1/count", "a count is a whole number of at least 1"],
        ["corners that are neither", { corners: "mitred" }, "/features/2/corners", "one of round, sharp is expected"],
    ])("should refuse %s", (_what, more, path, message) => {
        // Act
        const issues = occt.design.validate({ document: documentOf(shell(more)) });

        // Assert
        expect(issues).toEqual([{ path, message }]);
    });

    it("should write the faces of the whole list and the corners it was built with", () => {
        // Act
        const code = occt.design.toTypeScript({ document: documentOf(shell({ thickness: -2, open: [top, bottom], corners: "sharp" })) });

        // Assert
        expect(code).toContain("joinType: Bit.Inputs.OCCT.joinTypeEnum.intersection");
        expect(code.match(/occt\.shapes\.face\.getFace\(/g)).toHaveLength(2);
    });

    it("should write a hint into each reference of the list", () => {
        // Act
        const hinted = occt.design.withHints({ document: documentOf(shell({ open: [top, bottom] })) });

        // Assert
        expect((hinted.features[2] as Shell).open).toMatchObject([{ role: "end", hint: { v: 1 } }, { role: "start", hint: { v: 1 } }]);
    });
});
