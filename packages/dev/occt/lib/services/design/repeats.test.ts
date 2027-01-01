import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";

type Document = Models.OCCT.DesignPartDocument;
type Feature = Models.OCCT.DesignFeature;
type Built = ReturnType<OCCTService["design"]["build"]>;

const NOTHING_REPEATED = "every feature it repeats is suppressed, so the body stays as it is";

const rectangle = (id: string, x: number, y: number, width: number, depth: number, z = 0): Feature => ({
    id, type: "sketch", on: { plane: "XY", offset: z }, start: [x, y],
    pen: [
        { type: "hLine", id: "front", length: width }, { type: "vLine", id: "right", length: depth },
        { type: "hLine", id: "back", length: -width }, { type: "close", id: "left" },
    ],
});

const circle = (id: string, x: number, y: number, radius: number | string, z = 0): Feature => ({
    id, type: "sketch", on: { plane: "XY", offset: z }, pen: [{ type: "circle", id: "rim", centre: [x, y], radius }],
});

const plate: readonly Feature[] = [rectangle("base", 0, 0, 100, 40), { id: "plate", type: "extrude", profile: "base", distance: 10 }];

const slot: readonly Feature[] = [
    rectangle("slotBase", 5, 5, 6, 10, 10),
    { id: "slot", type: "extrude", profile: "slotBase", distance: "-depth", body: "plate", join: "cut" },
];

const stud: readonly Feature[] = [circle("studBase", 10, 30, 3, 10), { id: "stud", type: "extrude", profile: "studBase", distance: 5, body: "plate" }];

const quarter = (turn: Partial<Models.OCCT.DesignRevolveFeature>): readonly Feature[] => [
    { id: "wallBase", type: "sketch", on: { frame: { origin: [10, 20, 0], normal: [0, -1, 0], direction: [1, 0, 0] } }, start: [2, 5], pen: [{ type: "hLine", length: 3 }, { type: "vLine", length: 10 }, { type: "hLine", length: -3 }, { type: "close" }] },
    { id: "wall", type: "revolve", profile: "wallBase", axis: { origin: [10, 20, 0], direction: [0, 0, 1] }, body: "plate", ...turn },
];

const PATTERNS_TOO_MANY_TO_FOLLOW_ONE_BY_ONE = 22;

const doubling = (patterns: number, spacing: number): readonly Feature[] => Array.from({ length: patterns }, (_, index): Feature => ({
    id: `double${index}`, type: "linearPattern", body: "plate", direction: [1, 0, 0], spacing: spacing * 2 ** index, count: 2,
    features: ["slot", ...Array.from({ length: index }, (_, before) => `double${before}`)],
}));

const SLOT = 6 * 10 * 4;
const PLATE = 100 * 40 * 10;
const STUD = Math.PI * 9 * 5;
const QUARTER = Math.PI * (5 * 5 - 2 * 2) / 4 * 5;

const documentOf = (features: readonly Feature[], more: Partial<Document> = {}): Document => ({ schemaVersion: 1, up: "z", parameters: { depth: 4 }, features: [...features], ...more });

describe("features repeated by patterns and mirrors", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const built = (features: readonly Feature[], more?: Partial<Document>): Built => occt.design.build({ document: documentOf(features, more) });

    const reportOf = ({ report }: Built, id: string): [string, string[]] => {
        const { status, messages } = report.find(each => each.id === id)!;
        return [status, messages];
    };

    const volumeOf = (result: Built): number => occt.shapes.solid.getSolidVolume({ shape: result.parts[0]!.shape });

    const row = (more: Partial<Models.OCCT.DesignLinearPatternFeature> = {}): Feature => ({ id: "row", type: "linearPattern", body: "plate", features: ["slot"], direction: [1, 0, 0], spacing: 20, count: 4, ...more });

    describe("what is repeated", () => {
        it("should cut a slot again along a row and leave the plate itself as it is", () => {
            // Act
            const result = built([...plate, ...slot, row()]);

            // Assert
            expect(reportOf(result, "row")).toEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE - 4 * SLOT, 6);
        });

        it("should carry a change of the original to its copies", () => {
            // Arrange
            const features = [...plate, ...slot, row()];
            built(features);

            // Act
            const deeper = built(features, { parameters: { depth: 6 } });

            // Assert
            expect(volumeOf(deeper)).toBeCloseTo(PLATE - 4 * SLOT * 1.5, 6);
        });

        it("should carry a change of the original's sketch to its copies", () => {
            // Arrange
            const drawnWith = (width: number): Feature[] => [...plate, rectangle("slotBase", 5, 5, width, 10, 10), ...slot.slice(1), row()];
            built(drawnWith(6));

            // Act
            const wider = built(drawnWith(8));

            // Assert
            expect(volumeOf(wider)).toBeCloseTo(PLATE - 4 * 8 * 10 * 4, 6);
        });

        it("should add what a feature added and cut what another one cut, in the order they are listed", () => {
            // Arrange
            const bore: readonly Feature[] = [circle("boreBase", 10, 30, 1, 15), { id: "bore", type: "extrude", profile: "boreBase", through: true, flip: true, body: "plate", join: "cut" }];
            const mirror: Feature = { id: "twin", type: "mirror", body: "plate", features: ["stud", "bore"], plane: { origin: [50, 0, 0], normal: [1, 0, 0] } };

            // Act
            const result = built([...plate, ...stud, ...bore, mirror]);

            // Assert
            expect(reportOf(result, "twin")).toEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE + 2 * (STUD - Math.PI * 15), 6);
        });

        it("should do what the features did in the order they are listed, so a stud copied after its bore fills the bore's copy", () => {
            // Arrange
            const bore: readonly Feature[] = [circle("boreBase", 10, 30, 1, 15), { id: "bore", type: "extrude", profile: "boreBase", through: true, flip: true, body: "plate", join: "cut" }];
            const mirror: Feature = { id: "twin", type: "mirror", body: "plate", features: ["bore", "stud"], plane: { origin: [50, 0, 0], normal: [1, 0, 0] } };

            // Act
            const result = built([...plate, ...stud, ...bore, mirror]);

            // Assert
            expect(volumeOf(result)).toBeCloseTo(PLATE + 2 * STUD - Math.PI * (15 + 10), 6);
        });

        it("should cut all the way through where the copies stand far from where the cut was drawn", () => {
            // Arrange
            const bore: readonly Feature[] = [circle("boreBase", 10, 20, 2, 200), { id: "bore", type: "extrude", profile: "boreBase", through: true, flip: true, body: "plate", join: "cut" }];
            const climbing: Feature = { id: "climbing", type: "linearPattern", body: "plate", features: ["bore"], direction: [0.05, 0, 1], spacing: 400, count: 2 };

            // Act
            const result = built([...plate, ...bore, climbing]);

            // Assert
            expect(reportOf(result, "climbing")).toEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE - 2 * Math.PI * 4 * 10, 4);
        });

        it("should cut all the way through where the copies turn about an axis far from where the cut was drawn", () => {
            // Arrange
            const bore: readonly Feature[] = [circle("boreBase", 10, 20, 2, 10), { id: "bore", type: "extrude", profile: "boreBase", through: true, flip: true, body: "plate", join: "cut" }];
            const turned: Feature = { id: "turned", type: "polarPattern", body: "plate", features: ["bore"], axis: { origin: [50, 20, 300], direction: [0, 1, 0] }, count: 2, angle: 180 };
            const raised: Feature = { id: "raised", type: "mirror", body: "plate", features: ["turned"], plane: { origin: [0, 0, 300], normal: [0, 0, 1] } };

            // Act
            const result = built([...plate, ...bore, turned, raised]);

            // Assert
            expect(reportOf(result, "raised")).toEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE - 2 * Math.PI * 4 * 10, 4);
        });

        it("should cut all the way through where a copy meets more of the body than the original does", () => {
            // Arrange
            const bore: readonly Feature[] = [circle("boreBase", 50, 20, 2, 10), { id: "bore", type: "extrude", profile: "boreBase", through: true, symmetric: true, body: "plate", join: "cut" }];
            const turned: Feature = { id: "turned", type: "polarPattern", body: "plate", features: ["bore"], axis: { origin: [50, 20, 5], direction: [1, 0, 0] }, count: 2, angle: 90 };

            // Act
            const result = built([...plate, ...bore, turned]);

            // Assert
            const crossing = 16 * 2 ** 3 / 3;
            expect(volumeOf(result)).toBeCloseTo(PLATE - Math.PI * 4 * (10 + 40) + crossing, 3);
        });

        it("should repeat the feature that started the body by adding it again", () => {
            // Arrange
            const again: Feature = { id: "again", type: "linearPattern", body: "plate", features: ["plate"], direction: [1, 0, 0], spacing: 150, count: 2 };

            // Act
            const result = built([...plate, ...slot, again]);

            // Assert
            expect(volumeOf(result)).toBeCloseTo(2 * PLATE - SLOT, 6);
        });

        it.each<{ what: string; features: readonly Feature[]; added: number }>([
            { what: "an extrude that goes to both sides", features: [circle("studBase", 10, 20, 3, 10), { id: "stud", type: "extrude", profile: "studBase", distance: -3, secondDistance: 5, body: "plate" }], added: STUD },
            { what: "a turn half to each side", features: quarter({ angle: 90, symmetric: true }), added: QUARTER },
            { what: "a turn by two angles", features: quarter({ angle: -30, secondAngle: 60 }), added: QUARTER },
        ])("should repeat $what", ({ features, added }) => {
            // Act
            const result = built([...plate, ...features, row({ features: [features[1]!.id] })]);

            // Assert
            expect(reportOf(result, "row")).toStrictEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE + 4 * added, 5);
        });

        it("should repeat a revolve, a sweep and a loft", () => {
            // Arrange
            const upright = (id: string, pen: Models.OCCT.DesignPenCommand[], start: [number, number]): Feature => ({ id, type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [0, -1, 0], direction: [1, 0, 0] } }, start, pen });
            const features: Feature[] = [
                ...plate,
                upright("knobBase", [{ type: "hLine", length: 3 }, { type: "vLine", length: 4 }, { type: "hLine", length: -3 }, { type: "close" }], [10, 10]),
                { id: "knob", type: "revolve", profile: "knobBase", axis: { origin: [10, 0, 0], direction: [0, 0, 1] }, body: "plate" },
                circle("pipeBase", 30, 30, 2, 10),
                { id: "path", type: "sketch", on: { frame: { origin: [30, 30, 0], normal: [0, -1, 0], direction: [1, 0, 0] } }, start: [0, 10], face: false, pen: [{ type: "vLine", length: 5 }] },
                { id: "pipe", type: "sweep", profile: "pipeBase", path: "path", body: "plate" },
                rectangle("foot", 40, 20, 4, 4, 10), rectangle("head", 40, 20, 4, 4, 13),
                { id: "tower", type: "loft", profiles: ["foot", "head"], body: "plate" },
                { id: "twin", type: "mirror", body: "plate", features: ["knob", "pipe", "tower"], plane: { origin: [50, 0, 0], normal: [1, 0, 0] } },
            ];

            // Act
            const result = built(features);

            // Assert
            expect(reportOf(result, "twin")).toEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE + 2 * (Math.PI * 9 * 4 + Math.PI * 4 * 5 + 4 * 4 * 3), 4);
        });

        it("should repeat a boss and a pocket on a face", () => {
            // Arrange
            const onTop = (id: string, x: number): Feature => ({ id, type: "sketch", on: { face: { of: "plate", role: "end" }, origin: [0, 0, 10], direction: [1, 0, 0] }, pen: [{ type: "circle", centre: [x, 10], radius: 2 }] });
            const features: Feature[] = [
                ...plate,
                onTop("bossBase", 10), { id: "boss", type: "boss", profile: "bossBase", body: "plate", distance: 3 },
                onTop("pocketBase", 20), { id: "pocket", type: "pocket", profile: "pocketBase", body: "plate", distance: "depth" },
                onTop("boreBase", 30), { id: "bore", type: "pocket", profile: "boreBase", body: "plate", through: true },
                row({ features: ["boss", "pocket", "bore"], direction: [0, 1, 0], count: 2 }),
            ];

            // Act
            const result = built(features);

            // Assert
            expect(reportOf(result, "row")).toEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE + 2 * Math.PI * 4 * (3 - 4 - 10), 4);
        });
    });

    describe("patterns of patterns", () => {
        it("should fill a grid with a row of a row", () => {
            // Arrange
            const grid: Feature = { id: "grid", type: "linearPattern", body: "plate", features: ["slot", "row"], direction: [0, 1, 0], spacing: 15, count: 2 };

            // Act
            const result = built([...plate, ...slot, row(), grid]);

            // Assert
            expect(volumeOf(result)).toBeCloseTo(PLATE - 8 * SLOT, 6);
        });

        it("should name each copy by every level that made it", () => {
            // Arrange
            const grid: Feature = { id: "grid", type: "linearPattern", body: "plate", features: ["slot", "row"], direction: [0, 1, 0], spacing: 15, count: 2 };
            const faces = (copy?: Models.OCCT.DesignFaceReference["copy"]): Models.OCCT.DesignFaceReference => ({ of: "slot", role: "end", ...copy === undefined ? {} : { copy } });
            const references = [faces(), faces({ of: "row", index: 2 }), faces({ of: "grid", index: 1 }), faces([{ of: "row", index: 3 }, { of: "grid", index: 1 }]), faces([{ of: "row", index: "all" }, { of: "grid", index: "all" }])];
            const parts: Models.OCCT.DesignPart[] = [{ id: "plate", body: "plate", appearance: { faces: references.map(reference => ({ faces: { ...reference, count: reference.copy === undefined || !Array.isArray(reference.copy) || reference.copy[0]!.index !== "all" ? 1 : 8 }, color: "#ff0000" })) } }];

            // Act
            const result = built([...plate, ...slot, row(), grid], { parts });

            // Assert
            const centres = result.parts[0]!.appearance!.faces.slice(0, 4).map(({ indexes }) => {
                const face = occt.shapes.face.getFace({ shape: result.parts[0]!.shape, index: indexes[0]! });
                return occt.shapes.face.getFaceCenterOfMass({ shape: face }).map(value => Math.round(value * 1e6) / 1e6);
            });
            expect(centres).toEqual([[8, 10, 6], [48, 10, 6], [8, 25, 6], [68, 25, 6]]);
        });

        it("should cut all the way through at every level", () => {
            // Arrange
            const bore: readonly Feature[] = [circle("boreBase", 50, 20, 1, 10), { id: "bore", type: "extrude", profile: "boreBase", through: true, symmetric: true, body: "plate", join: "cut" }];
            const features: Feature[] = [
                ...plate, ...bore,
                { id: "sideways", type: "polarPattern", body: "plate", features: ["bore"], axis: { origin: [50, 20, 5], direction: [1, 0, 0] }, count: 2, angle: 90 },
                { id: "spread", type: "linearPattern", body: "plate", features: ["sideways"], direction: [1, 0, 0], spacing: 10, count: 3 },
            ];

            // Act
            const result = built(features);

            // Assert
            expect(volumeOf(result)).toBeCloseTo(PLATE - Math.PI * (10 + 3 * 40) + 16 / 3, 3);
        });

        it("should refuse more copies than one pattern may make", () => {
            // Arrange
            const long = row({ count: 100, spacing: 0.1 });
            const longer: Feature = { id: "longer", type: "linearPattern", body: "plate", features: ["row"], direction: [0, 1, 0], spacing: 0.1, count: 100 };

            // Act
            const result = built([...plate, ...slot, long, longer]);

            // Assert
            expect(reportOf(result, "longer")).toEqual(["failed", ["/features/5/features: it would make 9801 copies, and at most 1000 are made"]]);
        });

        it("should double a slot with each pattern that repeats it and all patterns before", () => {
            // Act
            const result = built([...plate, ...slot, ...doubling(3, 10)]);

            // Assert
            expect(result.report.map(({ status }) => status)).toEqual(Array.from({ length: 7 }, () => "ok"));
            expect(volumeOf(result)).toBeCloseTo(PLATE - 8 * SLOT, 6);
        });

        it("should refuse a pattern that would repeat too many features through the patterns it repeats, before it builds", () => {
            // Arrange
            const document = documentOf([...plate, ...slot, ...doubling(11, 0.01)]);

            // Act
            const issues = occt.design.validate({ document });

            // Assert
            expect(issues).toEqual([{ path: "/features/14/features", message: "it would repeat more than 1000 features, those its patterns repeat counted too, and at most 1000 are repeated" }]);
            expect(occt.design.validate({ document: documentOf(document.features.slice(0, -1)) })).toEqual([]);
        });

        it("should build and write patterns of a suppressed feature without following each way through them", () => {
            // Arrange
            const features = [...plate, slot[0]!, { ...slot[1]!, suppressed: true }, ...doubling(PATTERNS_TOO_MANY_TO_FOLLOW_ONE_BY_ONE, 1)];

            // Act
            const result = built(features);
            const code = occt.design.toTypeScript({ document: documentOf(features) });

            // Assert
            expect(result.report.slice(4).map(({ status, messages }) => [status, messages])).toEqual(Array.from({ length: PATTERNS_TOO_MANY_TO_FOLLOW_ONE_BY_ONE }, () => ["ok", [NOTHING_REPEATED]]));
            expect(volumeOf(result)).toBeCloseTo(PLATE, 6);
            expect(code).not.toContain("double");
        });
    });

    describe("suppressed features", () => {
        it("should repeat nothing of a feature that is suppressed", () => {
            // Arrange
            const twin: Feature = { id: "twin", type: "mirror", body: "plate", features: ["slot", "stud"], plane: { origin: [50, 0, 0], normal: [1, 0, 0] } };

            // Act
            const result = built([...plate, slot[0]!, { ...slot[1]!, suppressed: true }, ...stud, twin]);

            // Assert
            expect(reportOf(result, "twin")).toEqual(["ok", []]);
            expect(volumeOf(result)).toBeCloseTo(PLATE + 2 * STUD, 6);
        });

        it("should leave the body as it is and say so when all of them are suppressed", () => {
            // Arrange
            const features = [...plate, slot[0]!, { ...slot[1]!, suppressed: "bare" }, row(), { id: "again", type: "mirror", body: "plate", features: ["row"], plane: { origin: [50, 0, 0], normal: [1, 0, 0] } } as Feature];

            // Act
            const bare = built(features, { parameters: { depth: 4, bare: 1 } });
            const cut = built(features, { parameters: { depth: 4, bare: 0 } });

            // Assert
            expect([reportOf(bare, "row"), reportOf(bare, "again")]).toEqual([["ok", [NOTHING_REPEATED]], ["ok", [NOTHING_REPEATED]]]);
            expect([volumeOf(bare), volumeOf(cut)].map(Math.round)).toEqual([PLATE, PLATE - 6 * SLOT]);
        });
    });

    it("should say how many copies of all it repeats did nothing", () => {
        // Arrange
        const pinhole: readonly Feature[] = [circle("pinBase", 90, 5, 1, 10), { id: "pin", type: "extrude", profile: "pinBase", through: true, flip: true, body: "plate", join: "cut" }];

        // Act
        const result = built([...plate, ...slot, ...stud, ...pinhole, row({ features: ["slot", "stud", "pin"], count: 5 })]);

        // Assert
        expect(reportOf(result, "row")).toEqual(["ok", ["4 of its 8 copies removed nothing from the body: such a copy does not reach it, or lies wholly in a hole"]]);
    });

    it("should not read a parameter that is named like a feature it repeats", () => {
        // Arrange
        const features = [...plate, ...slot, row()];

        // Act
        const result = built(features, { parameters: { depth: 4, slot: 7 } });

        // Assert
        expect(result.parts[0]!.parameters).toEqual({ depth: 4 });
    });

    it("should say how many copies did nothing", () => {
        // Act
        const result = built([...plate, ...slot, row({ count: 8 })]);

        // Assert
        expect(reportOf(result, "row")).toEqual(["ok", ["3 of its 7 copies removed nothing from the body: such a copy does not reach it, or lies wholly in a hole"]]);
    });

    describe("what cannot be repeated", () => {
        const twinOf = (more: Record<string, unknown>): Feature => ({ id: "twin", type: "mirror", body: "plate", plane: { origin: [50, 0, 0], normal: [1, 0, 0] }, ...more });
        const other: readonly Feature[] = [circle("otherBase", 200, 0, 5), { id: "other", type: "extrude", profile: "otherBase", distance: 5 }];
        const round: Feature = { id: "round", type: "fillet", body: "plate", edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 }, radius: 1 };
        const moved: Feature = { id: "moved", type: "transform", body: "plate", translate: [0, 0, 100] };
        const flipped: Feature = { ...twinOf({ keepOriginal: false }), id: "flipped" };
        const inside: Feature = { id: "inside", type: "extrude", profile: "slotBase", distance: 5, body: "plate", join: "intersect" };

        it.each<[string, readonly Feature[], string, string]>([
            ["no feature", [twinOf({ features: [] })], "features", "features is a list of the features to repeat; leave it out to repeat the whole body"],
            ["what is no list", [twinOf({ features: "slot" })], "features", "features is a list of the features to repeat; leave it out to repeat the whole body"],
            ["an unknown feature", [twinOf({ features: ["slot", "slit"] })], "features/1", "\"slit\" is not an earlier feature that changes a body"],
            ["a sketch", [twinOf({ features: ["slotBase"] })], "features/0", "\"slotBase\" is not an earlier feature that changes a body"],
            ["a feature listed twice", [twinOf({ features: ["slot", "slot"] })], "features/1", "\"slot\" is listed twice"],
            ["a feature of another body", [...other, twinOf({ features: ["other"] })], "features/0", "\"other\" changes the body \"other\", not \"plate\""],
            ["a fillet", [round, twinOf({ features: ["round"] })], "features/0", "\"round\" cannot be repeated: it is of type fillet, and only a feature that adds to the body or cuts it is repeated by itself: extrude, revolve, sweep, loft, boss, pocket or hole"],
            ["an intersecting feature", [inside, twinOf({ features: ["inside"] })], "features/0", "\"inside\" cannot be repeated: it intersects the body, which cannot be done again elsewhere"],
            ["a mirror of the whole body", [{ ...twinOf({}), id: "whole" }, twinOf({ features: ["whole"] })], "features/0", "\"whole\" cannot be repeated: it repeats a whole body: name the features themselves"],
            ["a feature the body was moved after", [moved, twinOf({ features: ["slot"] })], "features/0", "\"slot\" cannot be repeated: \"moved\" moved the body after it: repeat it before the body moves"],
            ["a feature the body was mirrored after", [flipped, twinOf({ features: ["slot"] })], "features/0", "\"slot\" cannot be repeated: \"flipped\" moved the body after it: repeat it before the body moves"],
            ["features without their originals", [twinOf({ features: ["slot"], keepOriginal: false })], "keepOriginal", "a mirror of features leaves the originals where they are"],
        ])("should refuse to repeat %s", (_, features, place, message) => {
            // Arrange
            const all = [...plate, ...slot, ...features];

            // Act
            const issues = occt.design.validate({ document: documentOf(all) });

            // Assert
            expect(issues).toEqual([{ path: `/features/${all.length - 1}/${place}`, message }]);
        });

        it("should repeat a feature that starts the body whatever its join says, as nothing is there to join", () => {
            // Arrange
            const features = plate.map(feature => feature.type === "extrude" ? { ...feature, join: "intersect" as const } : feature);

            // Act
            const issues = occt.design.validate({ document: documentOf([...features, twinOf({ features: ["plate"] })]) });

            // Assert
            expect(issues).toEqual([]);
        });

        it("should repeat a feature made after the body moved, and one made before a move that is suppressed or of another body", () => {
            // Arrange
            const documents = [
                [...plate, moved, ...slot, row()],
                [...plate, ...slot, { ...moved, suppressed: true }, row()],
                [...plate, ...slot, ...other, { ...moved, body: "other" }, row()],
            ].map(features => documentOf(features));

            // Act
            const issues = documents.map(document => occt.design.validate({ document }));

            // Assert
            expect(issues).toEqual([[], [], []]);
        });

        it("should fail a pattern whose original was moved by a feature only the parameters suppress, and make it when they do", () => {
            // Arrange
            const features = [...plate, ...slot, { ...moved, suppressed: "still" }, row()];

            // Act
            const results = [0, 1].map(still => built(features, { parameters: { depth: 4, still } }));

            // Assert
            expect(results.map(result => reportOf(result, "row"))).toEqual([
                ["failed", ["/features/5/features/0: \"slot\" cannot be repeated: \"moved\" moved the body after it: repeat it before the body moves"]],
                ["ok", []],
            ]);
        });

        it("should refuse a feature that ends at a face", () => {
            // Arrange
            const onTop: Feature = { id: "top", type: "sketch", on: { face: { of: "plate", role: "end" }, origin: [0, 0, 10], direction: [1, 0, 0] }, pen: [{ type: "circle", centre: [50, 10], radius: 2 }] };
            const sunk: Feature = { id: "sunk", type: "pocket", profile: "top", body: "plate", until: { of: "plate", role: "start" } };

            // Act
            const issues = occt.design.validate({ document: documentOf([...plate, onTop, sunk, twinOf({ features: ["sunk"] })]) });

            // Assert
            expect(issues).toEqual([{ path: "/features/4/features/0", message: "\"sunk\" cannot be repeated: it ends at a face, which its copies do not have: give it a distance" }]);
        });
    });
});
