import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";

const GUIDE = new URL("../../../../../../guides/design-documents.md", import.meta.url);

function guideDocuments(): Map<string, Models.OCCT.DesignDocument> {
    const text = readFileSync(GUIDE, "utf8");
    const blocks = [...text.matchAll(/```json title="([^"]+\.design\.json)"\n([\s\S]*?)\n```/g)];
    return new Map(blocks.map(block => [block[1]!, JSON.parse(block[2]!) as Models.OCCT.DesignDocument]));
}

describe("the design documents guide", () => {
    let occt: OCCTService;
    let documents: Map<string, Models.OCCT.DesignDocument>;

    beforeAll(async () => {
        const kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
        documents = guideDocuments();
    }, 120_000);

    it("should show a part document, three sheet metal documents and an assembly document", () => {
        // Assert
        expect([...documents.keys()]).toEqual(["bracket.design.json", "tray.design.json", "offset-bracket.design.json", "joined-corner.design.json", "hinge.design.json"]);
    });

    it("should show documents that validate without a problem, the assembly with the part document it places", () => {
        // Arrange
        const bracket = documents.get("bracket.design.json")!;

        // Act
        const issues = [occt.design.validate({ document: bracket }), occt.design.validate({ document: documents.get("hinge.design.json")!, documents: [bracket] })];

        // Assert
        expect(issues).toEqual([[], []]);
    });

    it("should show a part document whose every feature builds, with the part, material and connectors it describes", () => {
        // Arrange
        const document = documents.get("bracket.design.json")!;

        // Act
        const result = occt.design.build({ document });

        // Assert
        const part = result.parts[0]!;
        expect(result.report.map(entry => [entry.id, entry.status])).toEqual([["base", "ok"], ["plate", "ok"], ["holes", "ok"], ["round", "ok"]]);
        expect(result.issues).toEqual([]);
        expect([part.id, part.properties["partNumber"], part.connectors.map(connector => connector.id)]).toEqual(["bracket", "BRK-60x40", ["pivotTop", "pivotBottom"]]);
        expect(part.mass).toBeGreaterThan(0);
    });

    it("should show an assembly that builds from the part document beside it, turned by its joint", () => {
        // Arrange
        const document = documents.get("hinge.design.json")!;

        // Act
        const result = occt.design.build({ document, documents: [documents.get("bracket.design.json")!] });

        // Assert
        expect(result.report.every(entry => entry.status === "ok")).toBe(true);
        expect(result.issues).toEqual([]);
        expect(result.parts).toHaveLength(2);
        expect(result.joints?.map(joint => [joint.component, joint.type, joint.angle, joint.limits])).toEqual([["upper", "revolute", 30, { angle: [0, 90] }]]);
    });

    describe("the sheet metal documents", () => {
        const sheetOf = (name: string, parameters: Record<string, number | string> = {}): [string, string][] | Models.OCCT.DesignBuiltSheet | undefined => {
            const result = occt.design.build({ document: documents.get(name)!, parameters });
            const failed = result.report.filter(entry => entry.status !== "ok").map(entry => [entry.id, entry.messages.join("; ")] as [string, string]);
            return failed.length > 0 || result.issues.length > 0 || result.parts.length !== 1 ? failed : { ...result.parts[0]!.sheet!, record: "" };
        };

        it("should show sheet metal documents that validate without a problem", () => {
            // Act
            const issues = ["tray.design.json", "offset-bracket.design.json", "joined-corner.design.json"].map(name => occt.design.validate({ document: documents.get(name)! }));

            // Assert
            expect(issues).toEqual([[], [], []]);
        });

        it("should show a tray with two flanges and a hem in the gauge its choice parameter picks", () => {
            // Act
            const gauges = [sheetOf("tray.design.json"), sheetOf("tray.design.json", { stock: "steel2" })];

            // Assert
            expect(gauges).toEqual([{ record: "", thickness: 1, bends: 3, gauge: "steel1" }, { record: "", thickness: 2, bends: 3, gauge: "steel2" }]);
        });

        it("should show a bracket whose oblique fold becomes a jog when its rise is given", () => {
            // Act
            const bends = [sheetOf("offset-bracket.design.json"), sheetOf("offset-bracket.design.json", { rise: 8 })];

            // Assert
            expect(bends).toEqual([{ record: "", thickness: 2, bends: 2 }, { record: "", thickness: 2, bends: 3 }]);
        });

        it("should show two plates joined into one part with a slot cut and its corners rounded", () => {
            // Act
            const joined = sheetOf("joined-corner.design.json");

            // Assert
            expect(joined).toEqual({ record: "", thickness: 2, bends: 1 });
        });
    });
});
