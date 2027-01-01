import { beforeAll, describe, expect, it } from "vitest";
import { InputError } from "@bitbybit-dev/base";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { OCCTService } from "../../occ-service";

type Document = Models.OCCT.DesignPartDocument;
type Feature = Models.OCCT.DesignFeature;
type Constraint = Models.OCCT.DesignSketchConstraint;
type Result = Models.OCCT.DesignBuildResult<TopoDS_Shape>;

const THICK = 5;
const HOLE = 3;

const FLANGE: Constraint[] = [
    { id: "centered", type: "midpoint", of: ["origin", "span"] },
    { type: "coincident", of: ["span.start", "base.start"] }, { type: "coincident", of: ["span.end", "right.end"] },
    { id: "wide", type: "length", of: ["base"], value: "width" }, { type: "length", of: ["right"], value: "width / 2" }, { type: "vertical", of: ["left"] },
    { type: "horizontal", of: ["one.centre", "origin"] }, { type: "horizontal", of: ["two.centre", "origin"] },
    { id: "apart", type: "distance", of: ["one.centre", "two.centre"], value: "width - 20" }, { type: "distance", of: ["two.centre", "right"], value: 10 },
];

const flange = (constraints: readonly Constraint[] = FLANGE): Document => ({
    schemaVersion: 1,
    parameters: { width: 60 },
    configurations: [{ id: "large", values: { width: 100 } }],
    features: [
        {
            id: "outline", type: "sketch", on: { plane: "XY" },
            loops: [
                { start: [-27, -16], pen: [{ type: "hLine", id: "base", length: 55 }, { type: "vLine", id: "right", length: 29 }, { type: "hLine", id: "top", length: -57 }, { type: "close", id: "left" }] },
                { pen: [{ type: "circle", id: "one", centre: [-18, 1], radius: HOLE }] },
                { pen: [{ type: "circle", id: "two", centre: [19, -2], radius: HOLE }] },
            ],
            guides: [{ start: [-26, -15], pen: [{ type: "line", id: "span", to: [27, 14] }] }],
            constraints: [...constraints],
        },
        { id: "plate", type: "extrude", profile: "outline", distance: THICK },
        { id: "edges", type: "chamfer", body: "plate", distance: 1, edges: { between: [{ of: "plate", role: "side", from: "outline.two" }, { of: "plate", role: "end" }], count: 1 } },
    ],
});

const plateVolume = (width: number): number => THICK * (width * width / 2 - 2 * Math.PI * HOLE * HOLE) - Math.PI * (HOLE + 1 / 3);

describe("constrained sketches in a design build", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const volumeOf = ({ parts }: Result): number => occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape });
    const statusesOf = ({ report }: Result): string[] => report.map(({ status }) => status);

    it("should build what the constraints ask for with every value of a parameter, each side named by its command", () => {
        // Act
        const drawn = occt.design.build({ document: flange() });
        const widened = occt.design.build({ document: flange(), parameters: { width: 80 } });
        const configured = occt.design.build({ document: flange(), configuration: "large" });

        // Assert
        expect([drawn, widened, configured].map(statusesOf)).toEqual(Array.from({ length: 3 }, () => ["ok", "ok", "ok"]));
        expect(volumeOf(drawn)).toBeCloseTo(plateVolume(60), 6);
        expect(volumeOf(widened)).toBeCloseTo(plateVolume(80), 6);
        expect(volumeOf(configured)).toBeCloseTo(plateVolume(100), 6);
        for (const side of ["base", "right", "top", "left", "one", "two"]) {
            expect(widened.parts[0]!.faceNames.filter(names => names.includes(`plate:side:outline.${side}`)), side).toHaveLength(1);
        }
    });

    it("should fail the sketch at the first constraint that cannot hold, in words, and skip what is made of it", () => {
        // Act
        const { report, parts } = occt.design.build({ document: flange([...FLANGE, { id: "narrow", type: "length", of: ["top"], value: 10 }]) });

        // Assert
        expect(report.map(({ status }) => status)).toEqual(["failed", "skipped", "skipped"]);
        expect(report[0]!.messages).toHaveLength(1);
        expect(report[0]!.messages[0]).toMatch(/^\/features\/0\/constraints\/\d+: no way was found for these to hold together: .*`narrow`/);
        expect(report[0]!.messages[0]).not.toMatch(/\.$/);
        expect(parts).toEqual([]);
    });

    it("should name the constraint against an expression of the pen, not the pen", () => {
        // Arrange
        const document: Document = { schemaVersion: 1, parameters: { width: 60 }, features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", id: "base", length: "width" }, { type: "vLine", id: "right", length: 5 }, { type: "close" }], constraints: [{ type: "length", of: ["right"], value: 4 }, { type: "length", of: ["base"], value: 30 }] }] };

        // Act
        const { report } = occt.design.build({ document });

        // Assert
        expect(report[0]).toMatchObject({ status: "failed", messages: [expect.stringMatching(/^\/features\/0\/constraints\/1: no way .*`base.length`/)] });
    });

    it("should note a constraint that only repeats others and build all the same", () => {
        // Act
        const result = occt.design.build({ document: flange([...FLANGE, { id: "level", type: "parallel", of: ["base", "top"] }]) });

        // Assert
        expect(statusesOf(result)).toEqual(["ok", "ok", "ok"]);
        expect(result.report[0]!.messages).toEqual([expect.stringContaining("`level`")]);
        expect(volumeOf(result)).toBeCloseTo(plateVolume(60), 6);
    });

    it("should keep a build that a parameter does not reach and make anew one that only a constraint reads", () => {
        // Arrange
        const document = flange();
        const first = occt.design.build({ document });

        // Act
        const again = occt.design.build({ document });
        const moved = occt.design.build({ document, parameters: { width: 61 } });

        // Assert
        expect(again.report.map(({ cached }) => cached)).toEqual([true, true, true]);
        expect(moved.report.map(({ cached }) => cached)).toEqual([false, false, false]);
        expect(volumeOf(first)).toBeCloseTo(plateVolume(60), 6);
        expect(volumeOf(moved)).toBeCloseTo(plateVolume(61), 6);
    });

    it("should list the sketch where it was solved, without its guides", () => {
        // Act
        const { sketches } = occt.design.build({ document: flange(), sketches: true });

        // Assert
        const { commands, shape, face } = sketches![0]!;
        expect(face).toBe(true);
        expect(commands).toEqual(["base", "right", "top", "left", "one", "two"].map(id => `outline.${id}`));
        expect(occt.shapes.face.getFaceArea({ shape })).toBeCloseTo(60 * 30 - 2 * Math.PI * HOLE * HOLE, 9);
    });

    it("should solve a sketch on a face in the face's own frame, and one that stays open", () => {
        // Arrange
        const boss: Feature[] = [
            { id: "round", type: "sketch", on: { face: { of: "plate", role: "end" } }, pen: [{ type: "circle", id: "rim", centre: [2, 1], radius: 4 }], constraints: [{ type: "diameter", of: ["rim"], value: "width / 10" }, { type: "coincident", of: ["rim.centre", "origin"] }] },
            { id: "boss", type: "extrude", profile: "round", distance: 2, body: "plate", join: "add" },
            { id: "rail", type: "sketch", on: { plane: "XZ" }, pen: [{ type: "line", id: "first", to: [9, 1] }, { type: "tangentArc", id: "turn", to: [14, 6] }], constraints: [{ type: "horizontal", of: ["first"] }, { type: "radius", of: ["turn"], value: 5 }, { type: "distanceX", of: ["first.start", "turn.centre"], value: 10 }, { type: "horizontal", of: ["turn.centre", "turn.end"] }] },
        ];
        const document = flange();

        // Act
        const result = occt.design.build({ document: { ...document, features: [...document.features.slice(0, 2), ...boss] }, sketches: true });

        // Assert
        expect(result.report.map(({ status, messages }) => [status, messages])).toEqual(Array.from({ length: 5 }, () => ["ok", []]));
        expect(volumeOf(result)).toBeCloseTo(plateVolume(60) + Math.PI * (HOLE + 1 / 3) + 2 * Math.PI * 9, 6);
        const rail = result.sketches!.find(({ id }) => id === "rail")!;
        expect(occt.shapes.wire.getWireLength({ shape: rail.shape })).toBeCloseTo(10 + 5 * Math.PI / 2, 9);
    });

    describe("solveSketch", () => {
        it("should give the feature with its numbers solved, for a configuration and for parameters, ready to store", () => {
            // Act
            const { feature, solved, free, loose, message } = occt.design.solveSketch({ document: flange(), sketch: "outline", configuration: "large" });
            const stored = flange();
            stored.features[0] = feature;
            const again = occt.design.solveSketch({ document: stored, sketch: "outline", parameters: { width: 100 } });

            // Assert
            expect({ solved, free, loose }).toEqual({ solved: true, free: 2, loose: ["one", "two"] });
            expect(message).toBe("Every constraint holds; 2 ways to move are left.");
            expect(feature.loops!.map(({ pen }) => pen[0])).toMatchObject([{ length: 100 }, { centre: [-40, 0], radius: HOLE }, { centre: [40, 0], radius: HOLE }]);
            expect(feature.constraints).toEqual(FLANGE);
            expect(again.feature).toEqual(feature);
        });

        it("should refuse a document with a problem, a value that is not valid and a feature that is no sketch", () => {
            // Arrange
            const refusalOf = (inputs: Parameters<OCCTService["design"]["solveSketch"]>[0]): [string, string | undefined] => {
                try {
                    occt.design.solveSketch(inputs);
                } catch (error) {
                    expect(error).toBeInstanceOf(InputError);
                    return [(error as InputError).message, (error as InputError).property];
                }
                return ["nothing was thrown", undefined];
            };

            // Act
            const broken = refusalOf({ document: flange([{ type: "horizontal", of: ["bottom"] }]), sketch: "outline" });
            const missing = refusalOf({ document: flange(), sketch: "plate" });
            const configuration = refusalOf({ document: flange(), sketch: "outline", configuration: "small" });

            // Assert
            expect(broken).toEqual([expect.stringMatching(/^The design document has a problem: \/features\/0\/constraints\/0\/of\/0: "bottom" is not a part/), "document"]);
            expect(missing).toEqual(["\"plate\" is not a sketch of this document.", "sketch"]);
            expect(configuration[1]).toBe("configuration");
        });
    });

    it("should not write a constrained sketch as TypeScript, which would lose its constraints", () => {
        // Act
        const code = (): unknown => occt.design.toTypeScript({ document: { schemaVersion: 1, features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", id: "base", length: 4 }], constraints: [{ type: "length", of: ["base"], value: 5 }] }] } });

        // Assert
        expect(code).toThrow("/features/0: a sketch with loops, constraints, a circle, a gear or a rack is not written as TypeScript yet");
    });
});
