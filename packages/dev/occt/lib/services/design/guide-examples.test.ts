import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { handlesIn } from "../../../../__test__/embind-ledger";

const GUIDE = new URL("../../../../../../guides/design-documents.md", import.meta.url);

function guideDocuments(): Map<string, Models.OCCT.DesignDocument> {
    const text = readFileSync(GUIDE, "utf8");
    const blocks = [...text.matchAll(/```json title="([^"]+\.design\.json)"\n([\s\S]*?)\n```/g)];
    return new Map(blocks.map(block => [block[1]!, JSON.parse(block[2]!) as Models.OCCT.DesignDocument]));
}

const SHEET_DOCUMENTS = ["tray.design.json", "offset-bracket.design.json", "joined-corner.design.json", "skewed-flange.design.json", "closed-corner.design.json"];
const DEGREE_PLACES = 6;
const DEFAULT_SKEW = 10;
const GIVEN_SKEW = 6;
const LOWEST_FLANGE = 20;
const SMALLEST_PORT = 2;
const LARGEST_PORT = 5;
const CLOSED_CORNER_THICKNESS = 2;
const VOLUME_SHARE = 1e-6;
const PLAIN_LID_VOLUME = 19_200;
const HIGHEST_RISE = 15;
const SHELF_LENGTH = 800;
const LONGER_SHELF = 1200;
const SHELF_THICKNESS = 18;
const SHELF_LABEL = { text: "SHELF 01", color: "#2b1d12", background: "#ffffff", backgroundOpacity: 0, align: "center", lineSpacing: 1.4, letterSpacing: 0, padding: 0.1, strokeWidth: 0.12, resolution: 1024 };
const SHELF_LABEL_SIZE = [160, 12];
const SHAFT_RADIUS = 8;
const PORTS_APART = Math.PI * (LARGEST_PORT * LARGEST_PORT - SMALLEST_PORT * SMALLEST_PORT) * CLOSED_CORNER_THICKNESS;

interface GuideRecord {
    bends: { id: string; axis: { direction: Inputs.Base.Vector3 } }[];
    seams: { feature: string; regions: string[]; gap: number }[];
}

interface GuideBuild {
    failed: [string, string][];
    record: GuideRecord;
    volume: number;
}

const HALF_TURN = 180;
const base = new BaseBitByBit();

function linesApart(first: Inputs.Base.Vector3, second: Inputs.Base.Vector3): number {
    const angle = base.vector.angleBetween({ first, second });
    return Math.min(angle, HALF_TURN - angle);
}

function leanOf(record: GuideRecord): number {
    return linesApart(record.bends[0]!.axis.direction, record.bends[1]!.axis.direction);
}

describe("the design documents guide", () => {
    let occt: OCCTService;
    let documents: Map<string, Models.OCCT.DesignDocument>;

    beforeAll(async () => {
        const kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
        documents = guideDocuments();
    }, 120_000);

    it("should show a part document, a domed lid, a soap bar, a planter, five sheet metal documents, a textured shelf, an assembly document and a lever held by constraints", () => {
        // Assert
        expect([...documents.keys()]).toEqual(["bracket.design.json", "lever.design.json", "domed-lid.design.json", "soap-bar.design.json", "planter.design.json", "tray.design.json", "offset-bracket.design.json", "joined-corner.design.json", "skewed-flange.design.json", "closed-corner.design.json", "shelf.design.json", "hinge.design.json"]);
    });

    it("should show a lever whose straight sides touch both round ends at every size, fully held by its constraints", () => {
        // Arrange
        const document = documents.get("lever.design.json")!;
        const sizes = [{ reach: 80, hub: 40, tip: 24 }, { reach: 120, hub: 30, tip: 30 }, { reach: 60, hub: 24, tip: 50 }];
        const areaOf = ({ reach, hub, tip }: typeof sizes[number]): number => {
            const [large, small] = [hub / 2, tip / 2];
            const tilt = Math.asin((large - small) / reach);
            const ends = large * large * (Math.PI / 2 + tilt) + small * small * (Math.PI / 2 - tilt);
            return (large + small) * reach * Math.cos(tilt) + ends - Math.PI * (large * large + small * small) / 4;
        };

        // Act
        const issues = occt.design.validate({ document });
        const solved = occt.design.solveSketch({ document, sketch: "profile" });
        const builds = sizes.map(parameters => occt.design.build({ document, parameters }));

        // Assert
        expect(issues).toEqual([]);
        expect(solved).toMatchObject({ solved: true, free: 0, repeated: [] });
        builds.forEach(({ parts, report }, index) => {
            expect(report.map(({ status, messages }) => [status, messages])).toEqual([["ok", []], ["ok", []]]);
            expect(occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape })).toBeCloseTo(10 * areaOf(sizes[index]!), 6);
        });
    });

    it("should show a plywood shelf whose walnut top keeps its grain's scale when the shelf is made longer, and whose label in the built-in font stays centered on its front edge", () => {
        // Arrange
        const document = documents.get("shelf.design.json")!;
        const builtAt = (length: number): Models.OCCT.DesignBuildResult<TopoDS_Shape> => occt.design.build({ document, parameters: { length } });

        // Act
        const issues = occt.design.validate({ document });
        const builds = [SHELF_LENGTH, LONGER_SHELF].map(builtAt);

        // Assert
        expect(issues).toEqual([]);
        builds.forEach((result, index) => {
            const part = result.parts[0]!;
            const look = part.appearance!;
            expect(result.issues).toEqual([]);
            expect([part.material?.id, look.maps?.size, look.mapping?.mode]).toEqual(["plywood", [400, 400], "box"]);
            expect(look.faces).toEqual([{
                indexes: [expect.any(Number)], material: "walnut", roughness: 0.5, mapping: { mode: "planar" },
                maps: { size: [600, 150], baseColor: { url: "textures/walnut-color.jpg" }, normal: { url: "textures/walnut-normal.png", strength: 0.8 } },
            }]);
            const top = occt.shapes.face.getFace({ shape: part.shape, index: look.faces[0]!.indexes[0]! });
            const box = occt.analysis.measure.tightBoundingBox({ shape: top });
            top.delete();
            expect(box.center[1]).toBeCloseTo(SHELF_THICKNESS, DEGREE_PLACES);
            expect(box.size[1]).toBeCloseTo(0, DEGREE_PLACES);
            expect(look.decals).toEqual([{ id: "label", text: SHELF_LABEL, faces: [expect.any(Number)], frame: expect.any(Object), size: SHELF_LABEL_SIZE }]);
            const label = look.decals![0]!;
            const front = occt.shapes.face.getFace({ shape: part.shape, index: label.faces[0]! });
            const frontBox = occt.analysis.measure.tightBoundingBox({ shape: front });
            front.delete();
            const length = [SHELF_LENGTH, LONGER_SHELF][index]!;
            expect([...label.frame.origin, ...label.frame.normal, ...label.frame.direction].map(value => base.math.roundToDecimals({ number: value, decimalPlaces: DEGREE_PLACES }) + 0)).toEqual([length / 2, SHELF_THICKNESS / 2, 0, 0, 0, 1, 1, 0, 0]);
            expect([frontBox.center[2], frontBox.size[2]].map(value => base.math.roundToDecimals({ number: value, decimalPlaces: DEGREE_PLACES }) + 0)).toEqual([0, 0]);
        });
    });

    it("should show a hole across a shaft that starts above it and goes through both of its sides", () => {
        // Arrange
        const pin = JSON.parse(/`(\{ "id": "pin", "type": "hole".*?\})`/.exec(readFileSync(GUIDE, "utf8"))![1]!) as Models.OCCT.DesignHoleFeature;
        const document: Models.OCCT.DesignDocument = {
            schemaVersion: 1, parameters: { radius: SHAFT_RADIUS },
            features: [
                { id: "section", type: "sketch", on: { plane: "YZ" }, pen: [{ type: "circle", id: "round", centre: [0, 0], radius: "radius" }] },
                { id: "shaft", type: "extrude", profile: "section", distance: 60 },
                pin,
            ],
        };

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.report.map(({ status, messages }) => [status, messages])).toEqual([["ok", []], ["ok", []], ["ok", []]]);
        const { shape, faceNames } = result.parts[0]!;
        const walls = faceNames.flatMap((names, index) => names.includes("pin:wall") ? [index] : []);
        expect(walls).toHaveLength(1);
        const wall = occt.shapes.face.getFace({ shape, index: walls[0]! });
        const box = occt.analysis.measure.tightBoundingBox({ shape: wall });
        wall.delete();
        expect(box.size[2]).toBeCloseTo(2 * SHAFT_RADIUS, DEGREE_PLACES);
        expect([box.center[0], box.size[0]]).toEqual([expect.closeTo(30, DEGREE_PLACES), expect.closeTo(4, DEGREE_PLACES)]);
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

    it("should show a lid whose top domes by its rise, and is the plain block at a rise of 0", () => {
        // Arrange
        const document = documents.get("domed-lid.design.json")!;
        const volumeAt = (rise: number): number => {
            const result = occt.design.build({ document, parameters: { rise } });
            expect(result.report.map(entry => [entry.id, entry.status])).toEqual([["outline", "ok"], ["lid", "ok"], ["dome", "ok"]]);
            return occt.shapes.solid.getSolidVolume({ shape: result.parts[0]!.shape });
        };

        // Act
        const issues = occt.design.validate({ document });
        const volumes = [0, 1, HIGHEST_RISE].map(volumeAt);

        // Assert
        expect(issues).toEqual([]);
        expect(volumes[0]).toBeCloseTo(PLAIN_LID_VOLUME, DEGREE_PLACES);
        expect(volumes[1]).toBeGreaterThan(PLAIN_LID_VOLUME);
        expect(volumes[2]).toBeGreaterThan(volumes[1]!);
    });

    it("should show a soap bar that sits flatter the sharper its base's edges, its top and base named by their tags", () => {
        // Arrange
        const document = documents.get("soap-bar.design.json")!;
        const builtAt = (flat: number): Models.OCCT.DesignBuiltPart<TopoDS_Shape> => {
            const result = occt.design.build({ document, parameters: { flat } });
            expect(result.report.map(entry => [entry.id, entry.status])).toEqual([["bar", "ok"]]);
            return result.parts[0]!;
        };

        // Act
        const issues = occt.design.validate({ document });
        const [rounded, sitting, flattest] = [0, 2, 4].map(builtAt);

        // Assert
        expect(issues).toEqual([]);
        [rounded, sitting, flattest].forEach(part => {
            expect(occt.shapeFix.isValid({ shape: part!.shape })).toBe(true);
            expect(part!.faceNames.map(names => names.filter(name => !name.includes(":f")))).toEqual([["bar:base"], ["bar:top"], ["bar:surface"], ["bar:surface"], ["bar:surface"], ["bar:surface"]]);
        });
        const [low, middle, high] = [rounded, sitting, flattest].map(part => occt.shapes.solid.getSolidVolume({ shape: part!.shape }));
        expect(middle).toBeGreaterThan(low!);
        expect(high).toBeGreaterThan(middle!);
    });

    it("should show a planter thickened from a construction cage into one valid solid, heavier the thicker its wall, its base and rim named", () => {
        // Arrange
        const document = documents.get("planter.design.json")!;
        const builtAt = (wall: number): Models.OCCT.DesignBuiltPart<TopoDS_Shape> => {
            const result = occt.design.build({ document, parameters: { wall } });
            expect(result.report.map(entry => [entry.id, entry.status])).toEqual([["form", "ok"], ["planter", "ok"]]);
            expect(result.parts.map(part => part.id)).toEqual(["planter"]);
            return result.parts[0]!;
        };

        // Act
        const issues = occt.design.validate({ document });
        const [thin, thick] = [2, 8].map(builtAt);

        // Assert
        expect(issues).toEqual([]);
        [thin, thick].forEach(part => {
            expect(occt.shapeFix.isValid({ shape: part!.shape })).toBe(true);
            expect(part!.faceNames.filter(names => names.includes("planter:base"))).toHaveLength(1);
            expect(part!.faceNames.filter(names => names.includes("planter:rim"))).toHaveLength(4);
        });
        const [light, heavy] = [thin, thick].map(part => occt.shapes.solid.getSolidVolume({ shape: part!.shape }));
        expect(heavy).toBeGreaterThan(3 * light!);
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
        const builtOf = (name: string, parameters: Record<string, number> = {}): GuideBuild => {
            const result = occt.design.build({ document: documents.get(name)!, parameters });
            try {
                const part = result.parts[0];
                return {
                    failed: result.report.filter(entry => entry.status !== "ok").map(entry => [entry.id, entry.messages.join("; ")]),
                    record: JSON.parse(part?.sheet?.record ?? "{\"bends\":[],\"seams\":[]}") as GuideRecord,
                    volume: part === undefined ? Number.NaN : occt.shapes.solid.getSolidVolume({ shape: part.shape }),
                };
            } finally {
                handlesIn(result).forEach(handle => { handle.delete(); });
            }
        };
        const sheetOf = (name: string, parameters: Record<string, number | string> = {}): [string, string][] | Models.OCCT.DesignBuiltSheet | undefined => {
            const result = occt.design.build({ document: documents.get(name)!, parameters });
            const failed = result.report.filter(entry => entry.status !== "ok").map(entry => [entry.id, entry.messages.join("; ")] as [string, string]);
            return failed.length > 0 || result.issues.length > 0 || result.parts.length !== 1 ? failed : { ...result.parts[0]!.sheet!, record: "" };
        };

        it("should show sheet metal documents that validate without a problem", () => {
            // Act
            const issues = SHEET_DOCUMENTS.map(name => occt.design.validate({ document: documents.get(name)! }));

            // Assert
            expect(issues).toEqual(SHEET_DOCUMENTS.map(() => []));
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

        it("should show a flange whose second bend leans the skew off its first, parallel at a skew of 0", () => {
            // Act
            const [skewed, given, parallel] = [{}, { skew: GIVEN_SKEW }, { skew: 0 }].map(parameters => builtOf("skewed-flange.design.json", parameters));

            // Assert
            expect([skewed, given, parallel].map(built => [built!.failed, built!.record.bends.map(bend => bend.id)])).toEqual([[[], ["lip.b1", "tip.b1"]], [[], ["lip.b1", "tip.b1"]], [[], ["lip.b1", "tip.b1"]]]);
            expect(leanOf(skewed!.record)).toBeCloseTo(DEFAULT_SKEW, DEGREE_PLACES);
            expect(leanOf(given!.record)).toBeCloseTo(GIVEN_SKEW, DEGREE_PLACES);
            expect(leanOf(parallel!.record)).toBeCloseTo(0, DEGREE_PLACES);
        });

        it("should show a corner closed tight at a gap of 0 between the back and side flanges", () => {
            // Act
            const built = builtOf("closed-corner.design.json");

            // Assert
            expect(built.failed).toEqual([]);
            expect(built.record.seams.map(seam => [seam.feature, seam.regions, seam.gap])).toEqual([["corner", ["back", "side"], 0]]);
        });

        it("should show a port that cuts its whole circle through the back flange at the ends of its radius's range, on the default flange and the lowest", () => {
            // Act
            const ports = [{}, { height: LOWEST_FLANGE }].map(flange => [SMALLEST_PORT, LARGEST_PORT].map(portRadius => builtOf("closed-corner.design.json", { ...flange, portRadius })));
            const [onDefault, onLowest] = ports.map(([small, large]) => Math.abs(small!.volume - large!.volume - PORTS_APART) / small!.volume);

            // Assert
            expect(ports.flat().map(built => built.failed)).toEqual([[], [], [], []]);
            expect(onDefault).toBeLessThan(VOLUME_SHARE);
            expect(onLowest).toBeLessThan(VOLUME_SHARE);
        });
    });
});
