import { beforeAll, describe, expect, it } from "vitest";
import { runInNewContext } from "node:vm";
import * as ts from "typescript";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { BaseBitByBit } from "@bitbybit-dev/base";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { handlesIn } from "../../../../__test__/embind-ledger";
import { releaseDesignCaches } from "../../release-design-caches";
import { parametersIn } from "./values";

type Document = Models.OCCT.DesignPartDocument;
type Feature = Models.OCCT.DesignFeature;
type Reference = Models.OCCT.DesignFaceReference;

interface TestRecord {
    thickness: number;
    regions: { id: string; frame: Inputs.Base.Frame; faces: { inside: number[]; outside: number[] } }[];
    bends: { id: string; innerRadius: number; regions: [string, string]; axis: { direction: Inputs.Base.Vector3 }; allowance?: { kFactor: number } }[];
    seams: { id: string; kind: string; regions: [string, string] }[];
    forms: { id: string; kind: string }[];
}

interface Built {
    readonly statuses: [string, string][];
    readonly cached: string[];
    readonly messages: string[];
    readonly issues: Models.OCCT.DesignIssue[];
    readonly parts: number;
    readonly volume: number;
    readonly names: string[][];
    readonly sheet: Models.OCCT.DesignBuiltSheet | undefined;
    readonly record: TestRecord | undefined;
    readonly isSheet: boolean | undefined;
    readonly material: string | undefined;
    readonly mass: number | undefined;
    readonly shapeHash: string;
}

const THICKNESS = 2;
const QUARTER_BEND_AREA = 3 * Math.PI;
const FLANGE_RUN = 16;
const SETBACK = 4;
const PLATE_VOLUME = 100 * 60 * THICKNESS;
const SHARE = 1e-7;
const EAST = 50;
const NARROW = 80;

const flangeVolumeAlong = (width: number): number => width * (QUARTER_BEND_AREA + FLANGE_RUN * THICKNESS - SETBACK * THICKNESS);

const rectangle = (id: string, start: [number | string, number | string], width: number | string, depth: number | string, on: Models.OCCT.DesignSketchPlacement = { plane: "XY" }, ids: [string, string, string, string] = ["south", "east", "north", "west"]): Models.OCCT.DesignSketchFeature => ({
    id, type: "sketch", on, start,
    pen: [
        { type: "hLine", id: ids[0], length: width },
        { type: "vLine", id: ids[1], length: depth },
        { type: "hLine", id: ids[2], length: typeof width === "number" ? -width : `-(${width})` },
        { type: "close", id: ids[3] },
    ],
});

const inside = (of: string, from?: string): Reference => ({ of, role: "inside", ...(from === undefined ? {} : { from }) });
const wallEdge = (of: string, command: string): Models.OCCT.DesignEdgeReference => ({ between: [inside(of), { of, role: "walls", from: `outline.${command}` }], count: 1 });

const plateDocument = (...features: Feature[]): Document => ({
    schemaVersion: 1,
    parameters: { width: 100, depth: 60 },
    sheet: { thickness: THICKNESS, bendRadius: 2 },
    features: [rectangle("outline", ["-width / 2", "-depth / 2"], "width", "depth"), { id: "base", type: "sheetPlate", profile: "outline" }, ...features],
});

const lip: Feature = { id: "lip", type: "sheetFlange", body: "base", edges: wallEdge("base", "east"), angle: 90, length: 20 };

const javascriptOf = (code: string): string => ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

describe("OCCT design: sheet metal features", () => {
    let occt: OCCTService;
    const base = new BaseBitByBit();

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const facesNamed = (names: string[][], name: string): number[] => names.flatMap((list, face) => list.includes(name) ? [face] : []);

    const built = (document: Document, inputs: Omit<Partial<Inputs.OCCT.DesignBuildDto<TopoDS_Shape>>, "document"> = {}): Built => {
        const answer = occt.design.build({ document, ...inputs });
        try {
            const part = answer.parts[0];
            const record = part?.sheet === undefined ? undefined : JSON.parse(part.sheet.record) as TestRecord;
            const isSheet = part?.sheet === undefined ? undefined : occt.fabrication.sheetMetal.check({ part: { shape: part.shape, record: part.sheet.record, roles: {}, frames: {} } }).isSheet;
            return {
                statuses: answer.report.map(entry => [entry.id, entry.status]),
                cached: answer.report.filter(entry => entry.cached).map(entry => entry.id),
                messages: answer.report.flatMap(entry => entry.messages),
                issues: answer.issues,
                parts: answer.parts.length,
                volume: part === undefined ? Number.NaN : occt.shapes.solid.getSolidVolume({ shape: part.shape }),
                names: part?.faceNames ?? [],
                sheet: part?.sheet,
                record,
                isSheet,
                material: part?.material?.id,
                mass: part?.mass,
                shapeHash: part?.shapeHash ?? "",
            };
        } finally {
            handlesIn(answer).forEach(handle => { handle.delete(); });
        }
    };
    const rimHeights = (document: Document, feature: string): Map<string, number> => {
        const answer = occt.design.build({ document });
        try {
            const part = answer.parts[0];
            if (part === undefined) {
                throw new Error(answer.report.flatMap(entry => entry.messages).join("; "));
            }
            return new Map(part.faceNames.flatMap((names, index) => {
                const face = occt.shapes.face.getFace({ shape: part.shape, index });
                const height = occt.shapes.face.getFaceCenterOfMass({ shape: face })[2];
                face.delete();
                return names.filter(name => name.startsWith(`${feature}:rim:`)).map(name => [name, height] as const);
            }));
        } finally {
            handlesIn(answer).forEach(handle => { handle.delete(); });
        }
    };
    const okStatuses = (document: Document): [string, string][] => document.features.map(feature => [feature.id, "ok"]);
    const expectVolume = (actual: number, expected: number): void => {
        expect(Math.abs(actual - expected)).toBeLessThan(SHARE * expected);
    };
    const problemsOf = (document: unknown): Models.OCCT.DesignIssue[] => occt.design.validate({ document: document as Document });

    describe("starting and flanging a sheet", () => {
        it("should flange the edge a plate's wall names by its sketch command, to the volume the flange makes, and report the part as sheet metal", () => {
            // Arrange
            const document = plateDocument(lip);

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expectVolume(result.volume, PLATE_VOLUME + flangeVolumeAlong(60));
            expect(result.record?.regions.find(region => region.id === "lip")?.frame.origin[0]).toBeGreaterThan(EAST - SETBACK);
            expect([result.sheet?.thickness, result.sheet?.bends, result.isSheet]).toEqual([THICKNESS, 1, true]);
        });

        it("should name each region's inside and outside faces and each bend's faces as the record holds them", () => {
            // Arrange
            const document = plateDocument(lip);

            // Act
            const result = built(document);

            // Assert
            const region = (id: string): TestRecord["regions"][number] => result.record!.regions.find(each => each.id === id)!;
            expect(facesNamed(result.names, "base:inside")).toEqual(region("base").faces.inside);
            expect(facesNamed(result.names, "lip:outside:lip")).toEqual(region("lip").faces.outside);
            expect(facesNamed(result.names, "lip:bend.inner:lip.b1")).toHaveLength(1);
            expect(facesNamed(result.names, "lip:end")).toHaveLength(1);
        });

        it("should flange every edge a reference names on one inside face, mitred, naming each flange's faces by number", () => {
            // Arrange
            const document = plateDocument({ id: "tray", type: "sheetFlange", body: "base", edges: { between: [inside("base"), { of: "base", role: "walls" }], count: 4 }, angle: 90, length: 15, cornerRelief: "circular" });

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.record?.regions.map(region => region.id)).toEqual(["base", "tray", "tray.2", "tray.3", "tray.4"]);
            expect([facesNamed(result.names, "tray:2.end").length, facesNamed(result.names, "tray:corners").length > 0, result.isSheet]).toEqual([1, true, true]);
        });

        it("should name a flange outline's rims by the sketch commands that drew their edges, so a corner added earlier in the outline renumbers the rims and moves no name", () => {
            // Arrange
            const tab = (corner: boolean): Feature => ({
                id: "tab", type: "sketch", on: { plane: "XY" }, start: [0, 0],
                pen: [
                    { type: "hLine", id: "foot", length: 60 },
                    { type: "vLine", id: "right", length: 20 },
                    ...(corner ? [{ type: "filletCorner" as const, radius: 5 }] : []),
                    { type: "hLine", id: "top", length: -60 },
                    { type: "close", id: "left" },
                ],
            });
            const flanged = (corner: boolean): Document => plateDocument(tab(corner), { ...lip, outline: "tab" });

            // Act
            const square = built(flanged(false));
            const rounded = built(flanged(true));

            // Assert
            expect([square.statuses, rounded.statuses]).toEqual([okStatuses(flanged(false)), okStatuses(flanged(true))]);
            expect(facesNamed(square.names, "lip:rim:tab.top")).toEqual(facesNamed(square.names, "lip:rim.3"));
            expect(facesNamed(rounded.names, "lip:rim:tab.top")).toEqual(facesNamed(rounded.names, "lip:rim.4"));
            expect(facesNamed(rounded.names, "lip:rim:tab.left")).toEqual(facesNamed(rounded.names, "lip:rim.5"));
            expect([facesNamed(square.names, "lip:rim:tab.top"), facesNamed(rounded.names, "lip:rim:tab.top")].map(faces => faces.length)).toEqual([1, 1]);
            expect([facesNamed(square.names, "lip:rim").length, facesNamed(rounded.names, "lip:rim").length, facesNamed(rounded.names, "lip:rim:tab.foot").length]).toEqual([3, 4, 0]);
        });

        it("should hem the edge a flange outline's rim names by its sketch command", () => {
            // Arrange
            const tab: Feature = { id: "tab", type: "sketch", on: { plane: "XY" }, start: [0, 0], pen: [{ type: "hLine", id: "foot", length: 60 }, { type: "vLine", id: "right", length: 20 }, { type: "hLine", id: "top", length: -60 }, { type: "close", id: "left" }] };
            const hem: Feature = { id: "hem", type: "sheetHem", body: "base", edge: { between: [inside("lip"), { of: "lip", role: "rim", from: "tab.top" }], count: 1 }, style: "open", gap: 1, length: 8 };
            const document = plateDocument(tab, { ...lip, outline: "tab" }, hem);

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect([result.record?.bends.map(bend => bend.id), result.isSheet]).toEqual([["lip.b1", "hem.b1"], true]);
            expect(Math.abs(result.record!.bends[1]!.axis.direction[1])).toBeCloseTo(1, 6);
        });

        it("should name a clockwise outline's rims by the commands that drew their edges, the top command naming the highest rim", () => {
            // Arrange
            const tab: Feature = { id: "tab", type: "sketch", on: { plane: "XY" }, start: [0, 0], pen: [{ type: "vLine", id: "left", length: 20 }, { type: "hLine", id: "top", length: 60 }, { type: "vLine", id: "right", length: -20 }, { type: "close", id: "foot" }] };
            const document = plateDocument(tab, { ...lip, outline: "tab" });

            // Act
            const heights = rimHeights(document, "lip");

            // Assert
            expect([...heights.keys()].sort()).toEqual(["lip:rim:tab.left", "lip:rim:tab.right", "lip:rim:tab.top"]);
            expect(heights.get("lip:rim:tab.top")).toBeGreaterThan(Math.max(heights.get("lip:rim:tab.left")!, heights.get("lip:rim:tab.right")!));
        });

        it("should keep a region's inside name on the faces its record holds when a fold moves part of it away", () => {
            // Arrange
            const document = plateDocument({ id: "fold", type: "sheetBend", body: "base", face: inside("base"), line: [[-20, -40, 0], [-30, 40, 0]], angle: 30 });

            // Act
            const result = built(document);

            // Assert
            const region = (id: string): TestRecord["regions"][number] => result.record!.regions.find(each => each.id === id)!;
            expect(result.statuses).toEqual(okStatuses(document));
            expect(facesNamed(result.names, "base:inside")).toEqual(region("base").faces.inside);
            expect(facesNamed(result.names, "fold:inside")).toEqual(region("fold").faces.inside);
            expect(facesNamed(result.names, "fold:moved").length).toBeGreaterThan(0);
        });

        it("should hem a flange's free edge named by the flange's end and a jog fold the plate", () => {
            // Arrange
            const document = plateDocument(
                lip,
                { id: "hem", type: "sheetHem", body: "base", edge: { between: [inside("lip"), { of: "lip", role: "end" }], count: 1 }, style: "open", gap: 1, length: 8 },
                { id: "step", type: "sheetBend", body: "base", face: inside("base"), line: [[-10, -40, 0], [-10, 40, 0]], angle: 30, offset: 6 },
            );

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.record?.bends.map(bend => bend.id)).toEqual(["lip.b1", "hem.b1", "step.b1", "step.b2"]);
            expect(result.isSheet).toBe(true);
        });

        it("should fold a folded sheet again, on the side that stayed by the region's own name and on the side that moved by the fold's", () => {
            // Arrange
            const fold: Feature = { id: "fold", type: "sheetBend", body: "base", face: inside("base"), line: [[20, 40, 0], [20, -40, 0]], angle: 90 };
            const stayed = plateDocument(fold, { id: "jog", type: "sheetBend", body: "base", face: inside("base"), line: [[-20, -40, 0], [-20, 40, 0]], angle: 45, offset: 6 });
            const moved = plateDocument(fold, { id: "tip", type: "sheetBend", body: "base", face: inside("fold"), line: [[20, -40, 15], [20, 40, 15]], angle: 45 });

            // Act
            const results = [built(stayed), built(moved)];

            // Assert
            expect(results.map(result => result.statuses)).toEqual([okStatuses(stayed), okStatuses(moved)]);
            expect(results.map(result => result.record?.regions.map(region => region.id))).toEqual([["base", "fold", "jog", "jog.2"], ["base", "fold", "tip"]]);
            expect(results.map(result => result.record?.bends.map(bend => bend.id))).toEqual([["fold.b1", "jog.b1", "jog.b2"], ["fold.b1", "tip.b1"]]);
            expect(results.map(result => result.isSheet)).toEqual([true, true]);
        });
    });

    describe("the sheet settings", () => {
        const gauged = (plate: Partial<Models.OCCT.DesignSheetPlateFeature>, parameters: Record<string, number> = {}): Built => built({
            schemaVersion: 1,
            parameters: { t: 3 },
            sheet: { thickness: "t", bendRadius: 2 },
            materials: [{ id: "steel12ga", density: 7850, sheet: { thickness: 2.657, bendRadius: 3 } }],
            features: [rectangle("outline", [0, 0], 40, 20), { id: "base", type: "sheetPlate", profile: "outline", ...plate }],
        }, { parameters });

        it("should take the thickness from the document's sheet, over it the gauge's, and over both the feature's own", () => {
            // Act
            const thicknesses = [gauged({}), gauged({ gauge: "steel12ga" }), gauged({ gauge: "steel12ga", thickness: 4 })].map(result => result.sheet?.thickness);

            // Assert
            expect(thicknesses).toEqual([3, 2.657, 4]);
        });

        it("should rebuild a sheet when a parameter only its inherited settings read changes", () => {
            // Act
            const [three, four] = [gauged({}, { t: 3 }), gauged({}, { t: 4 })];

            // Assert
            expect([three.sheet?.thickness, four.sheet?.thickness]).toEqual([3, 4]);
            expect(three.shapeHash).not.toBe(four.shapeHash);
        });

        it("should make the gauge the part's material, so it has a mass", () => {
            // Act
            const result = gauged({ gauge: "steel12ga" });

            // Assert
            expect([result.material, result.sheet?.gauge]).toEqual(["steel12ga", "steel12ga"]);
            expect(result.mass).toBeCloseTo(40 * 20 * 2.657 * 1e-9 * 7850, 9);
        });

        it("should refuse a gauge that names a material without sheet settings", () => {
            // Act
            const issues = problemsOf({ schemaVersion: 1, materials: [{ id: "steel" }], features: [rectangle("outline", [0, 0], 40, 20), { id: "base", type: "sheetPlate", profile: "outline", gauge: "steel" }] });

            // Assert
            expect(issues).toEqual([{ path: "/features/1/gauge", message: "the material \"steel\" has no sheet settings, so it is no gauge: give it a sheet block" }]);
        });
    });

    describe("joining, cutting and finishing", () => {
        it("should join two plates drawn where they lie with one bend, using the second up", () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                features: [
                    rectangle("floorOutline", [0, -60], 60, 60),
                    { id: "floor", type: "sheetPlate", profile: "floorOutline", side: "front", bendRadius: 3 },
                    rectangle("wallOutline", [0, 10], 60, 20, { frame: { origin: [0, 5, 0], normal: [0, 1, 0], direction: [1, 0, 0] } }, ["near", "end", "far", "start"]),
                    { id: "wall", type: "sheetPlate", profile: "wallOutline", side: "front" },
                    {
                        id: "corner", type: "sheetJoin", body: "floor",
                        edge: { between: [inside("floor"), { of: "floor", role: "walls", from: "floorOutline.north" }], count: 1 },
                        to: { body: "wall", edge: { between: [inside("wall"), { of: "wall", role: "walls", from: "wallOutline.near" }], count: 1 } },
                    },
                ],
            };

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.parts).toBe(1);
            expect(result.record?.bends.map(bend => [bend.id, bend.innerRadius, ...bend.regions])).toEqual([["corner.b1", 3, "floor", "wall"]]);
            expect([facesNamed(result.names, "wall:inside").length, result.isSheet]).toEqual([1, true]);
        });

        it("should cut a sketch's outline through the sheet, rip a slit and add a tab, each to the volume it takes or adds", () => {
            // Arrange
            const document = plateDocument(
                { id: "slot", type: "sketch", on: { face: inside("base") }, start: [-10, -5], pen: [{ type: "hLine", length: 20 }, { type: "vLine", length: 10 }, { type: "hLine", length: -20 }, { type: "close" }] },
                { id: "window", type: "sheetCut", body: "base", face: inside("base"), profile: "slot" },
                { id: "slit", type: "sheetRip", body: "base", face: inside("base"), line: [[-60, 20, 0], [-20, 20, 0]], gap: 0.5 },
                rectangle("ear", [-65, -10], 20, 20),
                { id: "tab", type: "sheetTab", body: "base", face: inside("base"), profile: "ear" },
            );

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expectVolume(result.volume, PLATE_VOLUME - 20 * 10 * THICKNESS - 30 * 0.5 * THICKNESS + 15 * 20 * THICKNESS);
            expect(["window:walls", "slit:walls", "tab:walls"].map(name => facesNamed(result.names, name).length > 0)).toEqual([true, true, true]);
        });

        it("should add a tab drawn on a region's outside face to that region, as the same tab drawn on its inside face", () => {
            // Arrange
            const outside: Reference = { of: "base", role: "outside" };
            const tabOn = (face: Reference): Document => plateDocument(rectangle("ear", [-65, -10], 20, 20, { face }), { id: "tab", type: "sheetTab", body: "base", face, profile: "ear" });
            const [onInside, onOutside] = [tabOn(inside("base")), tabOn(outside)];

            // Act
            const [fromInside, fromOutside] = [built(onInside), built(onOutside)];

            // Assert
            expect([fromInside.statuses, fromOutside.statuses]).toEqual([okStatuses(onInside), okStatuses(onOutside)]);
            expectVolume(fromOutside.volume, PLATE_VOLUME + 15 * 20 * THICKNESS);
            expectVolume(fromInside.volume, fromOutside.volume);
        });

        it("should fail a tab whose face is no region's inside or outside face, saying what to name", () => {
            // Arrange
            const walls: Reference = { of: "base", role: "walls", from: "outline.west" };
            const document = plateDocument(rectangle("ear", [-65, -10], 20, 20), { id: "tab", type: "sheetTab", body: "base", face: walls, profile: "ear" });

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses.at(-1)).toEqual(["tab", "failed"]);
            expect(result.messages).toContain("/features/3/face: the face is not a region's inside or outside face: name one by its role, as { \"of\": \"<feature>\", \"role\": \"inside\", \"from\": \"<region>\" }");
        });

        it("should fail a cut whose sketch lies on the face's plane past the plate's outline, rather than report a cut that took nothing", () => {
            // Arrange
            const document = plateDocument(
                rectangle("port", ["width / 2 + 20", -5], 10, 10),
                { id: "window", type: "sheetCut", body: "base", face: inside("base"), profile: "port" },
            );

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses.at(-1)).toEqual(["window", "failed"]);
            expect(result.messages.join("; ")).toContain("profile 1 lies on the face's plane but nowhere on the face, so it would cut nothing");
        });

        it("should cut every outline one sketch draws apart from the others, an opening and the bolt holes round it", () => {
            // Arrange
            const bolt = (id: string, x: number, y: number): Models.OCCT.DesignLoop => ({ pen: [{ type: "circle", id, centre: [x, y], radius: 2 }] });
            const opening: Models.OCCT.DesignLoop = { start: [-10, -5], pen: rectangle("opening", [-10, -5], 20, 10).pen! };
            const document = plateDocument(
                { id: "pattern", type: "sketch", on: { plane: "XY" }, loops: [opening, bolt("a", -30, -20), bolt("b", 30, -20), bolt("c", 30, 20), bolt("d", -30, 20)] },
                { id: "window", type: "sheetCut", body: "base", face: inside("base"), profile: "pattern" },
            );

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expectVolume(result.volume, PLATE_VOLUME - (20 * 10 + 4 * Math.PI * 4) * THICKNESS);
        });

        it("should refuse a plate whose sketch draws several outlines, naming the sketch", () => {
            // Arrange
            const apart = (x: number, side: string): Models.OCCT.DesignLoop => ({ start: [x, 0], pen: rectangle("part", [x, 0], 20, 20, { plane: "XY" }, [`${side}S`, `${side}E`, `${side}N`, `${side}W`]).pen! });
            const document: Document = {
                schemaVersion: 1,
                sheet: { thickness: THICKNESS, bendRadius: 2 },
                features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, loops: [apart(0, "left"), apart(40, "right")] }, { id: "base", type: "sheetPlate", profile: "outline" }],
            };

            // Act
            const result = built(document);

            // Assert
            expect(result.messages).toEqual(["/features/1/profile: the sketch \"outline\" draws 2 separate outlines and this feature takes one: draw the others in sketches of their own"]);
        });

        it("should round the plate's corners, lance a tab, stamp a dimple and press gussets across a flange's bend", () => {
            // Arrange
            const document = plateDocument(
                lip,
                { id: "rounds", type: "sheetRoundCorners", body: "base", face: inside("base"), size: 5, kind: "convex" },
                { id: "tongue", type: "sheetLance", body: "base", face: inside("base"), line: [[-10, 10, 0], [10, 10, 0]], depth: 12, angle: 90 },
                { id: "dimple", type: "sheetForm", body: "base", face: inside("base"), kind: "dimple", points: [[-30, -15, 0]], diameter: 14, depth: 4, draft: 20 },
                { id: "stiff", type: "sheetGusset", body: "base", across: { of: "lip", role: "bend" }, positions: [15, 45], width: 8, depth: 3 },
            );

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.record?.forms.map(form => form.kind)).toEqual(["dimple", "gusset", "gusset"]);
            expect(result.record?.regions.map(region => region.id)).toEqual(["base", "lip", "tongue"]);
            expect([facesNamed(result.names, "rounds:rounds").length > 0, facesNamed(result.names, "tongue:walls").length > 0, result.isSheet]).toEqual([true, true, true]);
        });

        it("should round only the corners listed, one by a point at it and one by the edge between two walls, through a change of width", () => {
            // Arrange
            const radius = 5;
            const southWest: Models.OCCT.DesignEdgeReference = { between: [{ of: "base", role: "walls", from: "outline.south" }, { of: "base", role: "walls", from: "outline.west" }], count: 1 };
            const document = plateDocument({ id: "rounds", type: "sheetRoundCorners", body: "base", face: inside("base"), size: radius, corners: [["width / 2", "depth / 2", 0], southWest] });

            // Act
            const wide = built(document);
            const narrow = built(document, { parameters: { width: NARROW } });

            // Assert
            const cut = (radius ** 2 - 0.25 * Math.PI * radius ** 2) * THICKNESS;
            expect([wide.statuses, narrow.statuses]).toEqual([okStatuses(document), okStatuses(document)]);
            expectVolume(wide.volume, PLATE_VOLUME - 2 * cut);
            expectVolume(narrow.volume, NARROW * 60 * THICKNESS - 2 * cut);
            expect([facesNamed(wide.names, "rounds:rounds").length, facesNamed(narrow.names, "rounds:rounds").length]).toEqual([2, 2]);
        });

        it("should fail a round of corners whose point lies near no corner, naming the point by its place among the corners", () => {
            // Arrange
            const document = plateDocument({ id: "rounds", type: "sheetRoundCorners", body: "base", face: inside("base"), size: 5, corners: [["width / 2", "depth / 2", 0], [0, 0, 0]] });

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses.at(-1)).toEqual(["rounds", "failed"]);
            expect(result.messages.join("; ")).toContain("at[1] is not within a tenth of the thickness of a corner of the face");
        });

        it("should close the corner two flanges leave, welded, then rip it apart along the edge where the two flanges meet, the rip's seam in the weld's place", () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                features: [
                    rectangle("outline", [0, -30], 40, 30),
                    { id: "base", type: "sheetPlate", profile: "outline", side: "front", bendRadius: 3 },
                    { id: "front", type: "sheetFlange", body: "base", edges: wallEdge("base", "north"), extentStart: 12 },
                    { id: "side", type: "sheetFlange", body: "base", edges: wallEdge("base", "east"), extentEnd: 12 },
                    {
                        id: "closure", type: "sheetCloseCorner", body: "base", gap: 0,
                        ends: [
                            { of: "front", role: "legEnds", filter: { select: "extreme", direction: [1, 0, 0] }, count: 1 },
                            { of: "side", role: "legEnds", filter: { select: "extreme", direction: [0, 1, 0] }, count: 1 },
                        ],
                    },
                    { id: "apart", type: "sheetRip", body: "base", edge: { between: [inside("front"), inside("side")], count: 1 }, gap: 0.2 },
                ],
            };

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.record?.seams.map(seam => [seam.id, seam.kind, ...seam.regions])).toEqual([["apart", "rip", "side", "front"]]);
            expect(facesNamed(result.names, "apart:walls").length).toBeGreaterThan(0);
            expect(result.isSheet).toBe(true);
        });

        it("should start sheets as a contour, a swept flange and a faceted loft", () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                features: [
                    { id: "channelProfile", type: "sketch", on: { plane: "XY" }, start: [0, 30], pen: [{ type: "vLine", length: -30 }, { type: "hLine", length: 50 }, { type: "vLine", length: 30 }] },
                    { id: "channel", type: "sheetContour", profile: "channelProfile", length: 100, thickness: 2 },
                    { id: "rimProfile", type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [1, 0, 0], direction: [0, 0, -1] } }, start: [0, 0], pen: [{ type: "hLine", length: 30 }, { type: "vLine", length: 20 }] },
                    { id: "rimPath", type: "sketch", on: { plane: "XZ" }, start: [0, 0], pen: [{ type: "hLine", length: 100 }, { type: "vLine", length: 80 }] },
                    { id: "rim", type: "sheetSweep", profile: "rimProfile", path: "rimPath", thickness: 2 },
                    rectangle("square", [-30, -30], 60, 60, { plane: "XY", offset: 200 }),
                    { id: "round", type: "sketch", on: { plane: "XY", offset: 240 }, pen: [{ type: "circle", centre: [0, 0], radius: 20 }] },
                    { id: "hood", type: "sheetLoft", profiles: ["square", "round"], thickness: 1, facetsPerBend: 4 },
                ],
            };

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.parts).toBe(3);
            expect(result.record?.regions.map(region => region.id)).toEqual(["channel", "channel.2", "channel.3"]);
        });
    });

    describe("what a build refuses", () => {
        const failureOf = (document: Document): [string, string] => {
            const result = built(document);
            const failed = result.statuses.find(([, status]) => status === "failed");
            return [failed?.[0] ?? "", result.messages.find(message => message.startsWith("/features/")) ?? ""];
        };
        const fold = (face: Reference): Feature => ({ id: "fold", type: "sheetBend", body: "base", face, line: [[0, -40, 0], [0, 40, 0]] });

        it("should fail a fold whose face is no region's inside face, or that names several faces, saying what to name", () => {
            // Act
            const failures = [failureOf(plateDocument(fold({ of: "base", role: "outside" }))), failureOf(plateDocument(fold({ of: "base", role: "walls" })))];

            // Assert
            expect(failures).toEqual([
                ["fold", "/features/2/face: the face is not a region's inside face: name one by its role inside, as { \"of\": \"<feature>\", \"role\": \"inside\", \"from\": \"<region>\" }"],
                ["fold", "/features/2/face: one face is needed here, and the reference finds 4: narrow it with a from, a copy or a filter"],
            ]);
        });

        it("should fail a hem whose edge lies on no region's inside face, and gussets across faces of no bend or of several", () => {
            // Act
            const failures = [
                failureOf(plateDocument({ id: "hem", type: "sheetHem", body: "base", edge: { between: [{ of: "base", role: "outside" }, { of: "base", role: "walls", from: "outline.west" }], count: 1 } })),
                failureOf(plateDocument(lip, { id: "stiff", type: "sheetGusset", body: "base", across: inside("base"), positions: [10] })),
                failureOf(plateDocument({ id: "tray", type: "sheetFlange", body: "base", edges: { between: [inside("base"), { of: "base", role: "walls" }], count: 4 } }, { id: "stiff", type: "sheetGusset", body: "base", across: { of: "tray", role: "bend" }, positions: [10] })),
            ];

            // Assert
            expect(failures).toEqual([
                ["hem", "/features/2/edge: the edge lies on no one region inside face: name an edge of one region's inside face"],
                ["stiff", "/features/3/across: the faces belong to no bend: name a bend's faces, as { \"of\": \"<feature>\", \"role\": \"bend\" }"],
                ["stiff", "/features/3/across: the faces belong to 4 bends (tray.b1, tray.b2, tray.b3, tray.b4): name one, with its name as from"],
            ]);
        });

        it("should fail a plate whose sketch draws no face, and a gauge an expression names that is no material or no gauge", () => {
            // Arrange
            const open: Document = { schemaVersion: 1, features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: 10 }, { type: "vLine", length: 10 }] }, { id: "base", type: "sheetPlate", profile: "outline" }] };
            const gauged = (gauge: string): Document => ({ ...plateDocument(), materials: [{ id: "plain" }], features: [...plateDocument().features.slice(0, 1), { id: "base", type: "sheetPlate", profile: "outline", gauge: { expr: gauge } }] });

            // Act
            const failures = [failureOf(open), failureOf(gauged("'tin'")), failureOf(gauged("'plain'"))];

            // Assert
            expect(failures).toEqual([
                ["base", "/features/1/profile: the sketch \"outline\" draws no face: close its outline"],
                ["base", "/features/1/gauge: \"tin\" is not a material of this document"],
                ["base", "/features/1/gauge: the material \"plain\" has no sheet settings, so it is no gauge: give it a sheet block"],
            ]);
        });
    });

    describe("settings and shapes from the document", () => {
        it("should lay a fold out by the gauge's bend table, and bend a Z flange from its segments, a louver along a direction and an emboss round a sketch", () => {
            // Arrange
            const rows = [{ thickness: 2, radius: 2, angle: 30, value: 0.4 }, { thickness: 2, radius: 2, angle: 150, gives: "kFactor" as const, value: 0.5 }];
            const document: Document = {
                ...plateDocument(
                    { id: "lip", type: "sheetFlange", body: "base", edges: wallEdge("base", "east"), angle: 65, length: 15, profile: [{ angle: -65, length: 20 }] },
                    { id: "fold", type: "sheetBend", body: "base", face: inside("base"), line: [[-30, -40, 0], [-30, 40, 0]], angle: 90 },
                    { id: "vents", type: "sheetForm", body: "base", face: inside("base"), kind: "louver", points: [[0, -10, 0]], along: [1, 0, 0], length: 30, width: 10, height: 3 },
                    { id: "ring", type: "sketch", on: { plane: "XY" }, pen: [{ type: "circle", centre: [10, 15], radius: 8 }] },
                    { id: "boss", type: "sheetForm", body: "base", face: inside("base"), kind: "emboss", profile: "ring", depth: 4, draft: 20 },
                ),
                materials: [{ id: "steel", sheet: { thickness: 2, bendRadius: 2, bendTable: rows } }],
            };
            const plate = document.features[1]!;
            document.features[1] = { ...plate, gauge: "steel" } as Feature;

            // Act
            const result = built(document);

            // Assert
            expect(result.messages).toEqual([]);
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.record?.regions.map(region => region.id)).toEqual(["base", "lip", "lip.2", "fold"]);
            expect(result.record?.bends.find(bend => bend.id === "fold.b1")?.allowance?.kFactor).toBeCloseTo(0.45, 12);
            expect(result.record?.forms.map(form => [form.id, form.kind])).toEqual([["vents.1", "louver"], ["boss.1", "emboss"]]);
        });

        it("should run a contour along the direction it gives rather than its sketch's normal", () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                features: [
                    { id: "profile", type: "sketch", on: { plane: "XY" }, start: [0, 30], pen: [{ type: "vLine", length: -30 }, { type: "hLine", length: 50 }] },
                    { id: "angle", type: "sheetContour", profile: "profile", direction: [0, 0, -1], length: 40, thickness: 2, symmetric: true },
                ],
            };

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.record?.regions.map(region => region.id)).toEqual(["angle", "angle.2"]);
        });
    });

    describe("moving a sheet body", () => {
        it("should move a sheet with its record, so a flange after the move still builds", () => {
            // Arrange
            const document = plateDocument({ id: "lift", type: "transform", body: "base", translate: [0, 0, 10], rotate: [0, 0, 90] }, lip);

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(result.record?.regions.find(region => region.id === "base")?.frame.origin[2]).toBeCloseTo(10, 9);
            expectVolume(result.volume, PLATE_VOLUME + flangeVolumeAlong(60));
        });

        it("should mirror a sheet without its original as copy 1 of the mirror, record and all", () => {
            // Arrange
            const document = plateDocument(
                { id: "flip", type: "mirror", body: "base", plane: { origin: [0, 0, 0], normal: [1, 0, 0] }, keepOriginal: false },
                { id: "lip", type: "sheetFlange", body: "base", edges: { between: [{ ...inside("base"), copy: { of: "flip", index: 1 } }, { of: "base", role: "walls", from: "outline.east", copy: { of: "flip", index: 1 } }], count: 1 } },
            );

            // Act
            const result = built(document);

            // Assert
            expect(result.statuses).toEqual(okStatuses(document));
            expect(facesNamed(result.names, "base:inside@flip#1")).toEqual(result.record!.regions.find(region => region.id === "base")!.faces.inside);
            expect(result.record?.regions.find(region => region.id === "lip")?.frame.origin[0]).toBeLessThan(SETBACK - EAST);
        });

        it("should end the sheet where a mirror fuses it with its image, say so, and refuse a sheet feature after it", () => {
            // Arrange
            const twin: Feature = { id: "twin", type: "mirror", body: "base", plane: { origin: [0, 0, -5], normal: [0, 0, 1] } };
            const maybeTwin: Document = { ...plateDocument({ ...twin, suppressed: "single" }, lip), parameters: { width: 100, depth: 60, single: 0 } };

            // Act
            const result = built(maybeTwin);
            const issues = [problemsOf(plateDocument(twin, lip)), problemsOf(maybeTwin)];

            // Assert
            expect(result.statuses).toEqual([["outline", "ok"], ["base", "ok"], ["twin", "ok"], ["lip", "failed"]]);
            expect(result.messages).toContain("\"base\" is no longer a sheet body: mirror keeps no sheet record, so a sheet feature after it refuses the body");
            expect(result.messages.some(message => message.startsWith("/features/3/body: \"base\" is not a sheet body"))).toBe(true);
            expect(issues.map(each => each.map(issue => issue.path))).toEqual([["/features/3/body"], []]);
        });
    });

    describe("outcomes a caller kept", () => {
        it("should take a kept sheet outcome only with its record, making the sheet again from the start without one", () => {
            // Arrange
            const document = plateDocument(lip);
            const first = occt.design.build({ document });
            const part = first.parts[0]!;
            const kept = { hash: part.shapeHash, shape: part.shape, names: part.faceNames };

            // Act
            releaseDesignCaches(occt);
            const withoutRecord = built(document, { outcomes: [kept] });
            releaseDesignCaches(occt);
            const withRecord = built(document, { outcomes: [{ ...kept, sheet: part.sheet!.record }] });
            handlesIn(first).forEach(handle => { handle.delete(); });

            // Assert
            expect([withoutRecord.statuses, withoutRecord.cached, withoutRecord.sheet?.record]).toEqual([okStatuses(document), [], part.sheet!.record]);
            expect([withRecord.statuses, withRecord.cached, withRecord.sheet?.record]).toEqual([okStatuses(document), ["outline", "base"], part.sheet!.record]);
        });

        it("should keep a sheet outcome's record when the caller names its faces by roles, so a sheet feature after it builds", () => {
            // Arrange
            const first = occt.design.build({ document: plateDocument(lip) });
            const part = first.parts[0]!;
            const roles = { inside: facesNamed(part.faceNames, "lip:inside"), end: facesNamed(part.faceNames, "lip:end") };
            const hem: Feature = { id: "hem", type: "sheetHem", body: "base", edge: { between: [inside("lip"), { of: "lip", role: "end" }], count: 1 }, style: "open", gap: 1, length: 8 };
            const document = plateDocument(lip, hem);

            // Act
            releaseDesignCaches(occt);
            const result = built(document, { outcomes: [{ hash: part.shapeHash, shape: part.shape, roles, sheet: part.sheet!.record }] });
            handlesIn(first).forEach(handle => { handle.delete(); });

            // Assert
            expect([roles.inside.length > 0, roles.end.length > 0]).toEqual([true, true]);
            expect([result.statuses, result.isSheet]).toEqual([okStatuses(document), true]);
        });
    });

    describe("the parameters a sheet feature reads", () => {
        it("should read a sheet feature's words as words, and a contour's direction as the expressions of a vector", () => {
            // Arrange
            const parameters = new Set(["up", "left", "obround", "steel", "dx"]);

            // Act
            const read = [
                parametersIn({ id: "lip", type: "sheetFlange", body: "base", edges: wallEdge("base", "east"), direction: "up", relief: "obround" }, parameters),
                parametersIn({ id: "channel", type: "sheetContour", profile: "p", direction: ["dx", 0, 1], side: "left", gauge: "steel" }, parameters),
            ];

            // Assert
            expect(read.map(names => [...names])).toEqual([[], ["dx"]]);
        });
    });

    describe("as TypeScript", () => {
        it("should write the sheet features as the sheet metal calls that build the same part", async () => {
            // Arrange
            const document = plateDocument(
                { id: "lift", type: "transform", body: "base", translate: [0, 0, 10] },
                lip,
                { id: "hem", type: "sheetHem", body: "base", edge: { between: [inside("lip"), { of: "lip", role: "end" }], count: 1 }, style: "open", gap: 1, length: 8 },
                { id: "fold", type: "sheetBend", body: "base", face: inside("base"), line: [[-20, -40, 10], [-30, 40, 10]], angle: 30, direction: "down" },
            );
            const expected = built(document).volume;

            // Act
            const code = occt.design.toTypeScript({ document });
            const program = javascriptOf(code).replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "");
            const bitbybit = { occt, transforms: base.transforms };
            const parts = await (runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit, Bit: { Inputs } }) as Promise<{ shape: TopoDS_Shape }[]>);

            // Assert
            expect(code).toContain("occt.fabrication.sheetMetal.bend({ part: base, insideFace: await occt.shapes.face.getFace({ shape: base.shape, index:");
            expect(code).toContain("direction: Bit.Inputs.OCCT.sheetMetalBendDirectionEnum.down");
            expectVolume(occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape }), expected);
        });

        it("should write every kind of sheet change, the gauge's settings, a mirror of a sheet and a pattern that ends it, building the same volume", async () => {
            // Arrange
            const rows = [{ thickness: "t", radius: 2, angle: 30, value: 0.4 }, { thickness: "t", radius: 2, angle: 150, gives: "kFactor" as const, value: 0.5 }];
            const document: Document = {
                schemaVersion: 1,
                parameters: { width: 100, depth: 60, t: 2 },
                materials: [{ id: "steel", density: 7850, sheet: { thickness: "t", bendRadius: 2, bendTable: rows } }],
                features: [
                    rectangle("outline", ["-width / 2", "-depth / 2"], "width", "depth"),
                    { id: "base", type: "sheetPlate", profile: "outline", gauge: "steel" },
                    { id: "lip", type: "sheetFlange", body: "base", edges: wallEdge("base", "east"), angle: 65, length: 15, profile: [{ angle: -65, length: 20 }] },
                    rectangle("slot", [-10, -5], 20, 10),
                    { id: "window", type: "sheetCut", body: "base", face: inside("base"), profile: "slot" },
                    { id: "slit", type: "sheetRip", body: "base", face: inside("base"), line: [[-60, 20, 0], [-20, 20, 0]], gap: 0.5 },
                    rectangle("ear", [-65, -10], 20, 20),
                    { id: "tab", type: "sheetTab", body: "base", face: inside("base"), profile: "ear" },
                    { id: "tongue", type: "sheetLance", body: "base", face: inside("base"), line: [[10, -20, 0], [30, -20, 0]], depth: 8, angle: 60 },
                    { id: "rounds", type: "sheetRoundCorners", body: "base", face: inside("base"), size: 4, kind: "convex", style: "bevel" },
                    { id: "dimple", type: "sheetForm", body: "base", face: inside("base"), kind: "dimple", points: [[-30, -15, 0]], diameter: 14, depth: 5, draft: 20 },
                    { id: "stiff", type: "sheetGusset", body: "base", across: { of: "lip", role: "bend", from: "lip.b1" }, positions: [15, 45], width: 6, depth: 2 },
                    { id: "flip", type: "mirror", body: "base", plane: { origin: [0, 0, 0], normal: [1, 0, 0] }, keepOriginal: false },
                    { id: "row", type: "linearPattern", body: "base", direction: [0, 1, 0], spacing: 100, count: 2 },
                ],
            };
            const expected = built(document);

            // Act
            const code = occt.design.toTypeScript({ document });
            const program = javascriptOf(code).replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "");
            const bitbybit = { occt, transforms: base.transforms };
            const parts = await (runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit, Bit: { Inputs } }) as Promise<{ shape: TopoDS_Shape }[]>);

            // Assert
            expect(expected.statuses).toEqual(okStatuses(document));
            expect(code).toContain("bendTable: [{ thickness: t, radius: 2, angle: 30, value: 0.4 }, { thickness: t, radius: 2, angle: 150, gives: Bit.Inputs.OCCT.sheetMetalBendTableValueEnum.kFactor, value: 0.5 }]");
            expect(code).toContain("let baseShape = base.shape;");
            expectVolume(occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape }), expected.volume);
        });

        it("should write a tab drawn on a region's outside face as its profile moved onto the inside face, building the same volume", async () => {
            // Arrange
            const outside: Reference = { of: "base", role: "outside" };
            const document = plateDocument(rectangle("ear", [-65, -10], 20, 20, { face: outside }), { id: "tab", type: "sheetTab", body: "base", face: outside, profile: "ear" });
            const expected = built(document);

            // Act
            const code = occt.design.toTypeScript({ document });
            const program = javascriptOf(code).replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "");
            const bitbybit = { occt, transforms: base.transforms };
            const parts = await (runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit, Bit: { Inputs } }) as Promise<{ shape: TopoDS_Shape }[]>);

            // Assert
            expect(expected.statuses).toEqual(okStatuses(document));
            expect(code).toContain("tab: await occt.transforms.translate({ shape: ear, translation: [");
            expectVolume(occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape }), expected.volume);
        });

        it("should write a point corner in its parameters and an edge corner as its edge's middle, so the program still rounds the same corners when its width changes", async () => {
            // Arrange
            const southEast: Models.OCCT.DesignEdgeReference = { between: [{ of: "base", role: "walls", from: "outline.south" }, { of: "base", role: "walls", from: "outline.east" }], count: 1 };
            const document = plateDocument({ id: "rounds", type: "sheetRoundCorners", body: "base", face: inside("base"), size: 5, corners: [["-width / 2", "depth / 2", 0], southEast] });
            const designed = occt.design.build({ document, parameters: { width: NARROW } });
            const expected = { volume: occt.shapes.solid.getSolidVolume({ shape: designed.parts[0]!.shape }), centre: occt.shapes.solid.getSolidCenterOfMass({ shape: designed.parts[0]!.shape }) };
            handlesIn(designed).forEach(handle => { handle.delete(); });

            // Act
            const code = occt.design.toTypeScript({ document });
            const program = javascriptOf(code).replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "").replace("const width = 100;", `const width = ${NARROW};`);
            const parts = await (runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit: { occt }, Bit: { Inputs } }) as Promise<{ shape: TopoDS_Shape }[]>);

            // Assert
            const centre = occt.shapes.solid.getSolidCenterOfMass({ shape: parts[0]!.shape });
            expect(program).toContain(`const width = ${NARROW};`);
            expect(code).toContain("at: [[-width / 2, depth / 2, 0], await occt.shapes.edge.pointOnEdgeAtParam({ shape: await occt.shapes.edge.getEdge({ shape: base.shape, index:");
            expectVolume(occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape }), expected.volume);
            expect(base.point.distance({ startPoint: centre, endPoint: expected.centre })).toBeLessThan(SHARE);
        });

        it("should write a join of two sheet bodies, using the second up", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                sheet: { thickness: 2, bendRadius: 3 },
                features: [
                    rectangle("floorOutline", [0, -60], 60, 60),
                    { id: "floor", type: "sheetPlate", profile: "floorOutline", side: "front" },
                    rectangle("wallOutline", [0, 10], 60, 20, { frame: { origin: [0, 5, 0], normal: [0, 1, 0], direction: [1, 0, 0] } }, ["near", "end", "far", "start"]),
                    { id: "wall", type: "sheetPlate", profile: "wallOutline", side: "front" },
                    {
                        id: "corner", type: "sheetJoin", body: "floor", endRadius: 3,
                        edge: { between: [inside("floor"), { of: "floor", role: "walls", from: "floorOutline.north" }], count: 1 },
                        to: { body: "wall", edge: { between: [inside("wall"), { of: "wall", role: "walls", from: "wallOutline.near" }], count: 1 } },
                    },
                ],
            };
            const expected = built(document).volume;

            // Act
            const code = occt.design.toTypeScript({ document });
            const program = javascriptOf(code).replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "");
            const parts = await (runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit: { occt }, Bit: { Inputs } }) as Promise<{ shape: TopoDS_Shape }[]>);

            // Assert
            expect(parts).toHaveLength(1);
            expect(code).toContain("floor = await occt.fabrication.sheetMetal.join({ first: floor, second: wall, firstInsideFace:");
            expectVolume(occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape }), expected);
        });

        it("should give a part without a material its gauge as its material, as a build does", () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                materials: [{ id: "steel", density: 7850, sheet: { thickness: 2, bendRadius: 2 } }],
                features: [rectangle("outline", [0, 0], 40, 20), { id: "base", type: "sheetPlate", profile: "outline", gauge: "steel" }],
            };

            // Act
            const material = built(document).material;
            const code = occt.design.toTypeScript({ document });

            // Assert
            expect(material).toBe("steel");
            expect(code).toContain("{ id: \"base\", name: \"base\", shape: base.shape, material: \"steel\", properties: {");
        });
    });
});
