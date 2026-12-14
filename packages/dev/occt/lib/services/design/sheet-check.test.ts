import { describe, expect, it } from "vitest";
import { occtDtoRegistry } from "../../api/dto-registry";
import { documentIssues } from "./document-check";

const outline = { id: "outline", type: "sketch", on: { plane: "XY" }, start: [0, 0], pen: [{ type: "hLine", id: "south", length: 40 }, { type: "vLine", id: "east", length: 20 }, { type: "hLine", id: "north", length: -40 }, { type: "close", id: "west" }] };
const base = { id: "base", type: "sheetPlate", profile: "outline" };
const inside = { of: "base", role: "inside" };
const eastEdge = { between: [inside, { of: "base", role: "walls", from: "outline.east" }], count: 1 };
const lip = { id: "lip", type: "sheetFlange", body: "base", edges: eastEdge };
const tab = { id: "tab", type: "sketch", on: { plane: "XZ" }, start: [0, 0], pen: [{ type: "hLine", id: "foot", length: 20 }, { type: "vLine", id: "top", length: 10 }, { type: "close", id: "back" }] };
const drawn = { id: "drawn", type: "sheetFlange", body: "base", edges: eastEdge, outline: "tab" };
const line = [[10, -1, 0], [10, 21, 0]];

const issuesOf = (document: Record<string, unknown>): { path: string; message: string }[] => documentIssues({ schemaVersion: 1, ...document }, occtDtoRegistry);
const pathsOf = (...features: unknown[]): string[] => issuesOf({ features: [outline, base, ...features] }).map(issue => issue.path);
const messagesOf = (...features: unknown[]): string[] => issuesOf({ features: [outline, base, ...features] }).map(issue => issue.message);

describe("checking a document's sheet features", () => {
    it("should accept a sheet document whose every reference names a role its feature makes", () => {
        // Act
        const issues = pathsOf(
            lip, tab, drawn,
            { id: "tray", type: "sheetFlange", body: "base", edges: { between: [inside, { of: "base", role: "walls" }], count: 3 }, gap: 0.5, cornerRelief: "square" },
            { id: "hem", type: "sheetHem", body: "base", edge: { between: [{ of: "lip", role: "inside", from: "lip" }, { of: "lip", role: "rim.1" }], count: 1 } },
            { id: "seam", type: "sheetHem", body: "base", edge: { between: [{ of: "drawn", role: "inside", from: "drawn" }, { of: "drawn", role: "rim", from: "tab.top" }], count: 1 } },
            { id: "rims", type: "sheetBend", body: "base", face: { of: "drawn", role: "rim" }, line },
            { id: "vents", type: "sheetForm", body: "base", face: inside, kind: "louver", points: [[5, 5, 0]], along: [1, 0, 0] },
            { id: "a", type: "sheetBend", body: "base", face: { of: "vents", role: "vents.1" }, line },
            { id: "b", type: "sheetBend", body: "base", face: { of: "tray", role: "2.end" }, line },
            { id: "c", type: "sheetBend", body: "base", face: { of: "lip", role: "bend.inner", from: "lip.b1" }, line },
            { id: "rounded", type: "sheetRoundCorners", body: "base", face: inside, corners: [[40, 20, 0], { between: [{ of: "base", role: "walls", from: "outline.south" }, { of: "base", role: "walls", from: "outline.west" }], count: 1 }] },
            { id: "cornered", type: "sheetFlange", body: "base", edges: eastEdge, startCornerRelief: "circular", startCornerReliefSize: 3, endCornerRelief: "square", endCornerReliefSize: 4 },
            { id: "d", type: "sheetBend", body: "base", face: { of: "hem", role: "corners" }, line },
            { id: "e", type: "sheetHem", body: "base", edge: eastEdge, startCornerRelief: "bendRegion", endCornerReliefSize: 2 },
        );

        // Assert
        expect(issues).toEqual([]);
    });

    it("should refuse a role the sheet feature never names, and a from that names none of its regions or bends", () => {
        // Act
        const issues = issuesOf({ features: [
            outline, base, lip, tab, drawn,
            { id: "a", type: "sheetBend", body: "base", face: { of: "lip", role: "top" }, line },
            { id: "b", type: "sheetBend", body: "base", face: { of: "base", role: "inside", from: "lip" }, line },
            { id: "c", type: "sheetBend", body: "base", face: { of: "lip", role: "end", from: "lip" }, line },
            { id: "d", type: "sheetBend", body: "base", face: { of: "base", role: "walls", from: "outline.up" }, line },
            { id: "e", type: "sheetBend", body: "base", face: { of: "drawn", role: "rim", from: "tab.side" }, line },
            { id: "f", type: "sheetBend", body: "base", face: { of: "lip", role: "rim.1", from: "outline.north" }, line },
            { id: "g", type: "sheetBend", body: "base", face: { of: "lip", role: "rim" }, line },
            { id: "h", type: "sheetBend", body: "base", face: { of: "drawn", role: "rim", from: "outline.north" }, line },
        ] });

        // Assert
        expect(issues.map(issue => issue.path)).toEqual([
            "/features/5/face/role", "/features/6/face/from", "/features/7/face/from", "/features/8/face/from", "/features/9/face/from", "/features/10/face/from", "/features/11/face/role", "/features/12/face/from",
        ]);
        expect([...issues.slice(0, 3), ...issues.slice(-3)].map(issue => issue.message)).toEqual([
            "a sheetFlange names its faces end, sides, legEnds, reliefs, corners, inside, outside, bend, bend.inner, bend.outer, bend.ends, rim and rim.1 on for an outline's edges, and for several edges 1.end, 1.sides and on, not \"top\"",
            "\"lip\" is not the name of a region or a bend of \"base\": its regions are \"base\", \"base.2\" and on, its bends \"base.b1\" and on",
            "the role end of a sheetFlange takes no from",
            "the role rim.1 of a sheetFlange takes no from",
            "rim names the faces along the edges of a flange's outline, and \"lip\" draws none: the far face of a flange is its end",
            "\"outline.north\" is not a command of \"tab\", the outline \"drawn\" draws",
        ]);
    });

    it("should refuse corners given with a kind, an empty list of corners, a corner that is neither a point nor an edge reference, and one that names several edges", () => {
        // Act
        const issues = issuesOf({ features: [
            outline, base,
            { id: "a", type: "sheetRoundCorners", body: "base", face: inside, kind: "convex", corners: [[0, 0, 0]] },
            { id: "b", type: "sheetRoundCorners", body: "base", face: inside, corners: [] },
            { id: "c", type: "sheetRoundCorners", body: "base", face: inside, corners: ["outline.south"] },
            { id: "d", type: "sheetRoundCorners", body: "base", face: inside, corners: [{ between: [{ of: "base", role: "walls" }, { of: "base", role: "walls" }], count: 4 }] },
        ] });

        // Assert
        expect(issues.map(issue => issue.path)).toEqual(["/features/2/kind", "/features/3/corners", "/features/4/corners/0", "/features/5/corners/0/count"]);
        expect([...issues.slice(0, 2), ...issues.slice(-1)].map(issue => issue.message)).toEqual([
            "kind and corners both choose the corners: give one of them",
            "corners is a list of one or more",
            "a corner is one edge through the thickness: its count is 1",
        ]);
    });

    it("should say which faces a form or a corner closure names when a reference names others", () => {
        // Act
        const messages = messagesOf(
            lip,
            { id: "vents", type: "sheetForm", body: "base", face: inside, kind: "dimple", points: [[5, 5, 0]] },
            { id: "shut", type: "sheetCloseCorner", body: "base", ends: [{ of: "lip", role: "legEnds" }, { of: "lip", role: "legEnds" }] },
            { id: "a", type: "sheetBend", body: "base", face: { of: "vents", role: "dimple1.1" }, line },
            { id: "b", type: "sheetBend", body: "base", face: { of: "shut", role: "walls" }, line },
        );

        // Assert
        expect(messages).toEqual([
            "a sheetForm names its faces forms, and each one's \"vents.1\" on, not \"dimple1.1\"",
            "a sheetCloseCorner names no faces of its own: name the faces of the features it changed",
        ]);
    });

    it("should refuse options that belong to one flange on several edges, and the other way round", () => {
        // Act
        const issues = pathsOf(
            { id: "a", type: "sheetFlange", body: "base", edges: { between: [inside, { of: "base", role: "walls" }], count: 4 }, extentStart: 5 },
            { id: "b", type: "sheetFlange", body: "base", edges: eastEdge, cornerRelief: "circular" },
            { id: "c", type: "sheetFlange", body: "base", edges: { between: [inside, { of: "base", role: "walls" }], count: 4 }, endCornerReliefSize: 3 },
        );

        // Assert
        expect(issues).toEqual(["/features/2/extentStart", "/features/3/cornerRelief", "/features/4/endCornerReliefSize"]);
    });

    it("should refuse a hem of several edges, rips that give too much or too little, a join to its own body and forms without their placement", () => {
        // Act
        const issues = pathsOf(
            { id: "a", type: "sheetHem", body: "base", edge: { between: [inside, { of: "base", role: "walls" }], count: 2 } },
            { id: "b", type: "sheetRip", body: "base", face: inside, line, edge: eastEdge },
            { id: "c", type: "sheetRip", body: "base", line },
            { id: "d", type: "sheetRip", body: "base", face: inside, edge: eastEdge },
            { id: "e", type: "sheetJoin", body: "base", edge: eastEdge, to: { body: "base", edge: eastEdge } },
            { id: "f", type: "sheetForm", body: "base", face: inside, kind: "emboss" },
            { id: "g", type: "sheetForm", body: "base", face: inside, points: [[1, 1, 0]], profile: "outline" },
        );

        // Assert
        expect(issues).toEqual(["/features/2/edge/count", "/features/3", "/features/4", "/features/5/face", "/features/6/to/body", "/features/7", "/features/8/profile"]);
    });

    it("should check the lists and the objects inside sheet features: lines, ends, profiles, positions and flange segments", () => {
        // Act
        const issues = pathsOf(
            { id: "a", type: "sheetBend", body: "base", face: inside, line: [[0, 0, 0]] },
            { id: "b", type: "sheetCloseCorner", body: "base", ends: [inside] },
            { id: "c", type: "sheetLoft", profiles: ["outline"] },
            { id: "d", type: "sheetGusset", body: "base", across: inside, positions: [] },
            { id: "e", type: "sheetFlange", body: "base", edges: eastEdge, profile: [{ angle: -90, length: 5, width: 2 }] },
            { id: "f", type: "sheetJoin", body: "base", edge: eastEdge, to: { body: "base" } },
        );

        // Assert
        expect(issues).toEqual(["/features/2/line", "/features/3/ends", "/features/4/profiles", "/features/5/positions", "/features/6/profile/0/width", "/features/7/to/edge"]);
    });

    it("should check the document's sheet settings, a gauge's and a start feature's own, its gauge among them", () => {
        // Act
        const issues = issuesOf({
            sheet: { thickness: 2, relief: "jagged" },
            materials: [{ id: "steel" }, { id: "brass", sheet: { bendTable: [{ thickness: 1, radius: 1, angle: 90, gives: "springback", value: 0.4 }] } }],
            features: [
                outline,
                { id: "a", type: "sheetPlate", profile: "outline", gauge: "tin" },
                { id: "b", type: "sheetPlate", profile: "outline", gauge: { expr: "gauge" } },
                { id: "c", type: "sheetPlate", profile: "outline", bendTable: [{ thickness: 1, radius: 1, angle: 90, kFactor: 0.4 }] },
            ],
        });

        // Assert
        expect(issues.map(issue => issue.path)).toEqual(["/materials/1/sheet/bendTable/0/gives", "/sheet/relief", "/features/1/gauge", "/features/2/gauge/expr", "/features/3/bendTable/0/kFactor"]);
        expect(issues[2]!.message).toBe("\"tin\" is not a material of this document");
    });

    it("should refuse a sheet feature on a body no sheet feature started, or that a feature after its start ended", () => {
        // Act
        const issues = issuesOf({ features: [
            outline,
            { id: "block", type: "extrude", profile: "outline", distance: 5 },
            { id: "a", type: "sheetFlange", body: "block", edges: eastEdge },
            base,
            { id: "joined", type: "boolean", operation: "union", body: "base", tools: ["block"] },
            { id: "b", type: "sheetFlange", body: "base", edges: eastEdge },
        ] });

        // Assert
        expect(issues.map(issue => issue.path)).toEqual(["/features/2/body", "/features/5/body"]);
        expect(issues[0]!.message).toBe("\"block\" is not a sheet body: a sheet body starts with sheetPlate, sheetContour, sheetLoft or sheetSweep, and stays one through sheet features, transform and a mirror with keepOriginal false, while any other feature ends it");
    });

    it("should keep a sheet body one through a transform and a mirror without its original, and use up the body a join joins", () => {
        // Act
        const issues = pathsOf(
            { id: "move", type: "transform", body: "base", translate: [0, 0, 5] },
            { id: "flip", type: "mirror", body: "base", plane: { origin: [0, 0, 0], normal: [1, 0, 0] }, keepOriginal: false },
            lip,
            { id: "wall", type: "sheetPlate", profile: "outline" },
            { id: "corner", type: "sheetJoin", body: "base", edge: eastEdge, to: { body: "wall", edge: { between: [{ of: "wall", role: "inside" }, { of: "wall", role: "walls", from: "outline.west" }], count: 1 } } },
            { id: "after", type: "sheetFlange", body: "wall", edges: eastEdge },
        );

        // Assert
        expect(issues).toEqual(["/features/7/body"]);
    });
});
