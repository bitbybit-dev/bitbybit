import { describe, it, expect, beforeAll, vi } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Feature = Models.OCCT.DesignFeature;
type Step = Models.OCCT.DesignStructureStep;
type Point = Inputs.Base.Point3;

const step = (given: object): Step => given;
const NO_FEATURES = "it came without features";
const DIFFERS = "its features make another shape than the file holds";
const LOST_SOURCES = "a sketch, a face or a body it uses is of a step that was not kept";
const NO_TOOL = "a body it uses up was not given or could not be read";
const TAKEN_NAME = "a body made later has the name of something it was made of";

describe("parts made of several bodies", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const box = (from: Point, to: Point): TopoDS_Shape => occt.shapes.solid.createBoxFromCorner({ corner: from, width: to[0] - from[0], height: to[1] - from[1], length: to[2] - from[2] });
    const cut = (shape: TopoDS_Shape, ...shapes: TopoDS_Shape[]): TopoDS_Shape => occt.booleans.difference({ shape, shapes, keepEdges: false });
    const joined = (...shapes: TopoDS_Shape[]): TopoDS_Shape => occt.booleans.union({ shapes, keepEdges: false });
    const text = (shape: TopoDS_Shape): string => occt.io.saveShapeBrep({ shape });
    const edgeAt = (shape: TopoDS_Shape, midpoint: Point): number => occt.analysis.signatures({ shape }).edges.find(edge => distance3(edge.midpoint, midpoint) < 1e-6)!.index;

    const blockFeatures = (body: string, from: Point, to: Point, join?: Pick<Models.OCCT.DesignExtrudeFeature, "body" | "join">): Feature[] => [
        {
            id: `${body}Outline`, type: "sketch", on: { frame: { origin: from, normal: [0, 0, 1], direction: [1, 0, 0] } },
            pen: [{ type: "line", to: [to[0] - from[0], 0] }, { type: "line", to: [to[0] - from[0], to[1] - from[1]] }, { type: "line", to: [0, to[1] - from[1]] }, { type: "close" }],
        },
        { id: body, type: "extrude", profile: `${body}Outline`, distance: to[2] - from[2], ...join },
    ];
    const combined = (id: string, operation: Models.OCCT.DesignBooleanFeature["operation"], tools: string[], body = "Body"): Feature => ({ id, type: "boolean", operation, body, tools });

    const unlike = (feature: object): Feature => feature as Feature;
    const plate = (): TopoDS_Shape => box([0, 0, 0], [40, 20, 10]);
    const block = (): TopoDS_Shape => box([5, 5, 2], [15, 15, 12]);
    const roundedBlock = (): TopoDS_Shape => occt.fillets.filletEdges({ shape: block(), indexes: [edgeAt(block(), [5, 5, 7])], radius: 2 });
    const plateStep = (): Step => ({ name: "Plate", features: blockFeatures("Body", [0, 0, 0], [40, 20, 10]), shape: text(plate()) });
    const blockStep = (more: Partial<Step> = {}): Step => ({ name: "Block", body: "Tool", features: blockFeatures("Tool", [5, 5, 2], [15, 15, 12]), shape: text(block()), ...more });
    const roundStep = (more: Partial<Step> = {}): Step => ({
        name: "Round", body: "Tool", features: [{ id: "round", type: "fillet", body: "Tool", edges: [], radius: 2 }],
        picks: [{ feature: "round", edges: [edgeAt(block(), [5, 5, 7])] }], shape: text(roundedBlock()), ...more,
    });
    const cutStep = (more: Partial<Step> = {}): Step => ({ name: "Cut", features: [combined("cut", "difference", ["Tool"])], ...more });
    const pocketed = (): TopoDS_Shape => cut(plate(), roundedBlock());
    const bossStep = (): Step => ({ name: "Boss", features: blockFeatures("boss", [20, 5, 10], [30, 15, 14], { body: "Body", join: "add" }) });
    const bossed = (): TopoDS_Shape => joined(pocketed(), box([20, 5, 10], [30, 15, 14]));

    const imported = (steps: Step[], shape: TopoDS_Shape): Models.OCCT.DesignFromStep =>
        occt.design.fromStructure({ parts: [{ id: "part", name: "Bracket", shape: text(shape), history: { body: "Body", steps } }], placements: [{ source: "part" }] });
    const partIn = (made: Models.OCCT.DesignFromStep): Models.OCCT.DesignPartDocument =>
        made.documents.find((document): document is Models.OCCT.DesignPartDocument => document.kind !== "assembly")!;
    const kinds = (made: Models.OCCT.DesignFromStep): string[] => partIn(made).features.map(({ id, type }) => `${id} ${type}`);
    const stopsIn = (made: Models.OCCT.DesignFromStep): unknown => made.report.histories?.map(({ steps, kept, stops }) => ({ steps, kept, stops }));

    const expectSameShape = (made: Models.OCCT.DesignFromStep, shape: TopoDS_Shape): void => {
        const document = partIn(made);
        const result = occt.design.build({ document, assets: Object.fromEntries(made.assets.map(asset => [asset.id, asset.data])) });
        expect(occt.design.validate({ document })).toEqual([]);
        expect(result.report.map(({ status }) => status)).toEqual(document.features.map(() => "ok"));
        expect(result.parts).toHaveLength(1);
        const [own, given] = [result.parts[0]!.shape, shape].map(each => ({ volume: occt.shapes.solid.getSolidVolume({ shape: each }), box: occt.operations.boundingBoxOfShape({ shape: each }) }));
        expect(own!.volume).toBeCloseTo(given!.volume, 4);
        expect(distance3(own!.box.min, given!.box.min) + distance3(own!.box.max, given!.box.max)).toBeLessThan(1e-3);
    };

    it("should cut with a body that has steps of its own, whose edges count its own shape", () => {
        // Arrange
        const steps = [blockStep(), plateStep(), roundStep(), cutStep()];

        // Act
        const made = imported(steps, pocketed());

        // Assert
        expect(kinds(made)).toEqual(["ToolOutline sketch", "Tool extrude", "BodyOutline sketch", "Body extrude", "round fillet", "cut boolean"]);
        expect(stopsIn(made)).toEqual([{ steps: 4, kept: 4, stops: [] }]);
        expect(made.assets).toEqual([]);
        expectSameShape(made, pocketed());
    });

    it("should cut with a body the file gives only the shape of, and start both from theirs when neither has features", () => {
        // Arrange
        const tool: Step = { name: "Block", body: "Tool", shape: text(roundedBlock()) };

        // Act
        const [one, both] = [imported([plateStep(), tool, cutStep()], pocketed()), imported([{ name: "Plate", shape: text(plate()) }, tool, cutStep()], pocketed())];

        // Assert
        expect(kinds(one)).toEqual(["Tool import", "BodyOutline sketch", "Body extrude", "cut boolean"]);
        expect(stopsIn(one)).toEqual([{ steps: 3, kept: 2, stops: [{ step: 1, name: "Block", reason: NO_FEATURES }] }]);
        expectSameShape(one, pocketed());
        expect(kinds(both)).toEqual(["Body import", "Tool import", "cut boolean"]);
        expect(partIn(both).features.map(feature => feature.type === "import" ? feature.child : undefined)).toEqual([0, 1, undefined]);
        expect(stopsIn(both)).toEqual([{ steps: 3, kept: 1, stops: [{ step: 0, name: "Plate", reason: NO_FEATURES }, { step: 1, name: "Block", reason: NO_FEATURES }] }]);
        expectSameShape(both, pocketed());
    });

    it("should name a tool as unread when the kernel cannot read back the shape it was to start from", () => {
        // Arrange
        const tool: Step = { name: "Block", body: "Tool", shape: text(roundedBlock()) };
        const written = vi.spyOn(occt.io, "saveShapeBrepBinary").mockReturnValueOnce(new Uint8Array([1, 2, 3]));

        // Act
        const made = imported([plateStep(), tool, cutStep({ shape: text(pocketed()) }), bossStep()], bossed());

        // Assert
        written.mockRestore();
        expect(kinds(made)).toEqual(["Body import", "bossOutline sketch", "boss extrude"]);
        expect(stopsIn(made)).toEqual([{ steps: 4, kept: 1, stops: [{ step: 1, name: "Block", reason: NO_FEATURES }, { step: 2, name: "Cut", reason: NO_TOOL }] }]);
        expectSameShape(made, bossed());
    });

    it("should start only the body whose step makes another shape from its own", () => {
        // Arrange
        const squarer = roundStep({ features: [{ id: "round", type: "fillet", body: "Tool", edges: [], radius: 1 }] });

        // Act
        const made = [imported([plateStep(), blockStep(), squarer, cutStep()], pocketed()), imported([blockStep(), squarer, plateStep(), cutStep()], pocketed())];

        // Assert
        expect(made.map(kinds)).toEqual(made.map(() => ["Tool import", "BodyOutline sketch", "Body extrude", "cut boolean"]));
        expect(made.map(stopsIn)).toEqual([2, 1].map(step => [{ steps: 4, kept: 2, stops: [{ step, name: "Round", reason: DIFFERS }] }]));
        made.forEach(each => expectSameShape(each, pocketed()));
    });

    it("should leave out the bodies a step was to use up when the body starts from the shape after it", () => {
        // Arrange
        const wrongWay = cutStep({ features: [combined("cut", "union", ["Tool"])], shape: text(pocketed()) });

        // Act
        const made = [wrongWay, { ...wrongWay, features: [combined("cut", "difference", ["Tool", "Lost"])] }].map(step => imported([plateStep(), blockStep(), roundStep(), step, bossStep()], bossed()));

        // Assert
        expect(made.map(kinds)).toEqual(made.map(() => ["Body import", "bossOutline sketch", "boss extrude"]));
        expect(made.map(each => each.report.histories![0])).toMatchObject([DIFFERS, expect.stringContaining("\"Lost\"") as string].map(reason => ({ steps: 5, kept: 1, stops: [{ step: 3, name: "Cut", reason }] })));
        made.forEach(each => expectSameShape(each, bossed()));
    });

    it("should keep a tool made before the step its body starts again at", () => {
        // Arrange
        const lower: Step = { ...plateStep(), features: blockFeatures("Body", [0, 0, 0], [40, 20, 9]) };

        // Act
        const made = imported([blockStep(), roundStep(), lower, cutStep()], pocketed());

        // Assert
        expect(kinds(made)).toEqual(["Body import", "ToolOutline sketch", "Tool extrude", "round fillet", "cut boolean"]);
        expect(stopsIn(made)).toEqual([{ steps: 4, kept: 3, stops: [{ step: 2, name: "Plate", reason: DIFFERS }] }]);
        expectSameShape(made, pocketed());
    });

    it("should follow a tool that is cut by a tool of its own, and drop both where the outer one starts from its shape", () => {
        // Arrange
        const core = box([8, 8, 0], [12, 12, 20]);
        const frame = cut(roundedBlock(), core);
        const coreStep: Step = { name: "Core", body: "Core", features: blockFeatures("Core", [8, 8, 0], [12, 12, 20]), shape: text(core) };
        const hollow = (operation: "difference" | "union"): Step => ({ name: "Hollow", body: "Tool", features: [combined("hollow", operation, ["Core"], "Tool")], shape: text(frame) });
        const whole = cut(plate(), frame);

        // Act
        const [kept, dropped] = (["difference", "union"] as const).map(way => imported([plateStep(), blockStep(), roundStep(), coreStep, hollow(way), cutStep()], whole));

        // Assert
        expect(kinds(kept!)).toEqual(["BodyOutline sketch", "Body extrude", "ToolOutline sketch", "Tool extrude", "round fillet", "CoreOutline sketch", "Core extrude", "hollow boolean", "cut boolean"]);
        expect(stopsIn(kept!)).toEqual([{ steps: 6, kept: 6, stops: [] }]);
        expect(kinds(dropped!)).toEqual(["Tool import", "BodyOutline sketch", "Body extrude", "cut boolean"]);
        expect(stopsIn(dropped!)).toEqual([{ steps: 6, kept: 2, stops: [{ step: 4, name: "Hollow", reason: DIFFERS }] }]);
        [kept!, dropped!].forEach(each => expectSameShape(each, whole));
    });

    it("should pass over the tools of a step whose body comes later without features, and those nothing uses", () => {
        // Arrange
        const broken = blockStep({ features: [unlike({ id: "x", type: "melt" })] });
        const spare: Step = { name: "Spare", body: "Spare", features: blockFeatures("Spare", [0, 0, 0], [1, 1, 1]) };

        // Act
        const made = imported([plateStep(), broken, cutStep({ shape: text(plate()) }), { name: "Loft", shape: text(plate()) }, spare, { features: blockFeatures("boss", [20, 5, 10], [30, 15, 14], { body: "Body", join: "add" }) }], joined(plate(), box([20, 5, 10], [30, 15, 14])));

        // Assert
        expect(kinds(made)).toEqual(["Body import", "bossOutline sketch", "boss extrude"]);
        expect(stopsIn(made)).toEqual([{ steps: 6, kept: 1, stops: [{ step: 3, name: "Loft", reason: NO_FEATURES }] }]);
    });

    it("should say that a tool was not given when neither its features nor its shape can be read", () => {
        // Arrange
        const boss = blockFeatures("boss", [20, 5, 10], [30, 15, 14], { body: "Body", join: "add" });
        const steps = [plateStep(), blockStep({ features: [unlike({ id: "x", type: "melt" })], shape: "not a shape" }), cutStep({ shape: text(pocketed()) }), { features: boss }];
        const whole = joined(pocketed(), box([20, 5, 10], [30, 15, 14]));

        // Act
        const made = imported(steps, whole);

        // Assert
        expect(kinds(made)).toEqual(["Body import", "bossOutline sketch", "boss extrude"]);
        expect(made.report.histories![0]!.stops).toMatchObject([
            { step: 1, name: "Block", reason: expect.stringContaining("\"melt\" is not a feature type") as string }, { step: 2, name: "Cut", reason: NO_TOOL },
        ]);
    });

    it("should start the user of a tool from its shape when the file gives a tool of that name again", () => {
        // Arrange
        const larger = box([5, 5, 2], [20, 15, 12]);
        const cutOnce = cutStep({ shape: text(cut(plate(), block())) });
        const again: Step = { name: "Again", body: "Tool", shape: text(larger) };
        const grown: Step = { ...again, features: blockFeatures("grown", [15, 5, 2], [20, 15, 12], { body: "Tool", join: "add" }) };
        const cutTwice: Step = { features: [combined("cutTwice", "difference", ["Tool"])] };
        const given: Step = { name: "Block", body: "Tool", shape: text(block()) };

        // Act
        const made = [[blockStep(), again], [blockStep(), grown], [given, again]].map(([first, second]) => imported([plateStep(), first!, cutOnce, second!, cutTwice], cut(plate(), larger)));

        // Assert
        expect(made.map(kinds)).toEqual(made.map(() => ["Body import", "Tool import", "cutTwice boolean"]));
        expect(made.map(each => each.report.histories![0]!.stops.map(({ name, reason }) => [name, reason]))).toEqual([
            [["Cut", TAKEN_NAME], ["Again", NO_FEATURES]],
            [["Cut", TAKEN_NAME], ["Again", expect.stringContaining("used up")]],
            [["Block", NO_FEATURES], ["Cut", TAKEN_NAME], ["Again", NO_FEATURES]],
        ]);
        made.forEach(each => expectSameShape(each, cut(plate(), larger)));
    });

    it("should come to an end when two bodies use each other up in turn", () => {
        // Arrange
        const notched = cut(plate(), box([30, 0, 0], [40, 20, 5]));
        const [cutNotched, both] = [cut(notched, block()), joined(block(), cut(notched, block()))];
        const steps: Step[] = [
            plateStep(), blockStep(), cutStep({ shape: text(cut(plate(), block())) }), { name: "Notch", shape: text(cutNotched) },
            { name: "Again", body: "Tool", shape: text(block()) }, { name: "Join", body: "Tool", features: [combined("join", "union", ["Body"], "Tool")], shape: text(both) },
            { name: "Plate again", shape: text(plate()) }, { features: [combined("last", "difference", ["Tool"])] },
        ];

        // Act
        const made = imported(steps, cut(plate(), both));

        // Assert
        expect(kinds(made)).toEqual(["Body import", "Tool import", "last boolean"]);
        expect(made.report.histories![0]!.stops.map(({ step: at, reason }) => [at, reason])).toEqual([[3, NO_FEATURES], [4, NO_FEATURES], [5, TAKEN_NAME], [6, NO_FEATURES]]);
        expectSameShape(made, cut(plate(), both));
    });

    it("should stop at a step that changes another body than its own", () => {
        // Arrange
        const steps = [plateStep(), blockStep(), { name: "Shift", features: [unlike({ id: "shift", type: "transform", body: "Tool", translate: [0, 0, 1] })], shape: text(plate()) }, cutStep()];
        const strays = [plateStep(), blockStep(), { name: "Shift", features: [...blockFeatures("boss", [20, 5, 10], [30, 15, 14], { body: "Body", join: "add" }), unlike({ id: "shift", type: "transform", body: "Tool", translate: [0, 0, 1] })], shape: text(joined(plate(), box([20, 5, 10], [30, 15, 14]))) }, cutStep()];
        const raised = joined(cut(plate(), block()), box([20, 5, 10], [30, 15, 14]));

        // Act
        const [passed, stopped] = [imported(steps, cut(plate(), block())), imported(strays, raised)];

        // Assert
        expect(kinds(passed)).toEqual(["BodyOutline sketch", "Body extrude", "ToolOutline sketch", "Tool extrude", "cut boolean"]);
        expectSameShape(passed, cut(plate(), block()));
        expect(kinds(stopped)).toEqual(["Body import", "ToolOutline sketch", "Tool extrude", "cut boolean"]);
        expect(stopsIn(stopped)).toEqual([{ steps: 4, kept: 2, stops: [{ step: 2, name: "Shift", reason: "its features change another body than its own" }] }]);
        expectSameShape(stopped, raised);
    });

    it("should move a tool in the step that uses it up", () => {
        // Arrange
        const steps = [plateStep(), blockStep(), { features: [unlike({ id: "shift", type: "transform", body: "Tool", translate: [10, 0, 0] }), combined("cut", "difference", ["Tool"])] }];

        // Act
        const made = imported(steps, cut(plate(), box([15, 5, 2], [25, 15, 12])));

        // Assert
        expect(stopsIn(made)).toEqual([{ steps: 3, kept: 3, stops: [] }]);
        expectSameShape(made, cut(plate(), box([15, 5, 2], [25, 15, 12])));
    });

    it("should start a body from its shape when a step it was drawn on is not kept, whichever body made that", () => {
        // Arrange
        const melting = unlike({ id: "x", type: "melt" });
        const failed = expect.stringContaining("\"melt\"") as string;
        const notched = cut(plate(), box([30, 0, 0], [40, 20, 5]));
        const [shared, stump] = [blockFeatures("Tool", [5, 5, 2], [15, 15, 12]), box([7, 7, 12], [13, 13, 16])];
        const onTool: Step = {
            name: "Boss", shape: text(joined(plate(), stump)),
            features: [{ ...blockFeatures("boss", [7, 7, 12], [13, 13, 16])[0]!, on: { face: { of: "Tool", role: "end" }, origin: [7, 7, 12], direction: [1, 0, 0] } } as Feature, blockFeatures("boss", [7, 7, 12], [13, 13, 16], { body: "Body", join: "add" })[1]!],
        };

        // Act
        const made = [
            imported([{ ...plateStep(), features: [...plateStep().features!, shared[0]!] }, blockStep({ features: [shared[1]!] }), { name: "Notch", features: [melting], shape: text(notched) }, cutStep()], cut(notched, block())),
            imported([plateStep(), blockStep(), onTool, roundStep({ features: [melting], picks: undefined }), cutStep()], cut(joined(plate(), stump), roundedBlock())),
        ];

        // Assert
        expect(made.map(kinds)).toEqual(made.map(() => ["Body import", "Tool import", "cut boolean"]));
        expect(made.map(stopsIn)).toEqual([
            [{ steps: 4, kept: 1, stops: [{ step: 1, name: "Block", reason: LOST_SOURCES }, { step: 2, name: "Notch", reason: failed }] }],
            [{ steps: 5, kept: 1, stops: [{ step: 2, name: "Boss", reason: LOST_SOURCES }, { step: 3, name: "Round", reason: failed }] }],
        ]);
        expectSameShape(made[0]!, cut(notched, block()));
        expectSameShape(made[1]!, cut(joined(plate(), stump), roundedBlock()));
    });

    it("should keep the shape alone when the body was drawn on a tool that nothing used up in the end", () => {
        // Arrange
        const lost: Step = { name: "Join", features: [combined("join", "union", ["Tool", "Lost"])], shape: text(plate()) };
        const boss: Step = { name: "Boss", features: [{ id: "boss", type: "extrude", profile: "ToolOutline", distance: 10, body: "Body", join: "add" }] };

        // Act
        const made = imported([plateStep(), blockStep(), lost, boss], joined(plate(), block()));

        // Assert
        expect(kinds(made)).toEqual(["shape import"]);
        expect(stopsIn(made)).toEqual([{ steps: 4, kept: 0, stops: [{ step: 3, name: "Boss", reason: LOST_SOURCES }] }]);
        expectSameShape(made, joined(plate(), block()));
    });

    it("should leave the tools of a boolean it passes over to the next one, though the kernel had taken them", () => {
        // Arrange
        const speck: Step = { name: "Speck", body: "Speck", shape: text(occt.shapes.vertex.vertexFromPoint({ point: [0, 0, 0] })) };
        const idle: Step = { features: [combined("idle", "difference", ["Tool", "Speck"])], shape: text(plate()) };

        // Act
        const made = imported([plateStep(), blockStep(), speck, idle, cutStep()], cut(plate(), block()));

        // Assert
        expect(kinds(made)).toEqual(["BodyOutline sketch", "Body extrude", "ToolOutline sketch", "Tool extrude", "cut boolean"]);
        expect(stopsIn(made)).toEqual([{ steps: 5, kept: 4, stops: [{ step: 2, name: "Speck", reason: NO_FEATURES }] }]);
        expectSameShape(made, cut(plate(), block()));
    });

    it.each<[string, Step[], string]>([
        ["whose step names a body with a space", [{ body: "my tool" }, {}], "The body of step 0 of \"part\""],
        ["whose step names a body by a number", [step({ body: 5 }), {}], "The body of step 0 of \"part\""],
        ["whose last step changes another body", [{}, { body: "Tool" }], "The last step of \"part\" changes its body \"Body\", not \"Tool\""],
    ])("should refuse a history %s", (_, steps, message) => {
        // Act
        const importing = (): unknown => imported(steps, plate());

        // Assert
        expect(importing).toThrow(message);
    });
});
