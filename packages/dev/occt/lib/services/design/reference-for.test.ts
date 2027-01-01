import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import * as Inputs from "../../api/inputs";
import { InputError } from "@bitbybit-dev/base";
import { releaseDesignCaches } from "../../release-design-caches";
import { handlesIn, namesOf, openWindow } from "../../../../__test__/embind-ledger";
import { sha256 } from "./digest";

type Document = Models.OCCT.DesignPartDocument;

const named = (id: string): Models.OCCT.DesignSketchFeature => ({
    id,
    type: "sketch",
    on: { plane: "XY" },
    pen: [
        { type: "hLine", id: "south", length: "width" },
        { type: "vLine", id: "east", length: 20 },
        { type: "hLine", id: "north", length: "-width" },
        { type: "close", id: "west" },
    ],
});

const anonymous = (id: string): Models.OCCT.DesignSketchFeature => ({
    id,
    type: "sketch",
    on: { plane: "XY" },
    pen: [{ type: "hLine", length: "width" }, { type: "vLine", length: 20 }, { type: "hLine", length: "-width" }, { type: "close" }],
});

const plate = (sketch: Models.OCCT.DesignSketchFeature, ...extra: Models.OCCT.DesignFeature[]): Document => ({
    schemaVersion: 1,
    parameters: { width: 40, height: 10 },
    features: [sketch, { id: "plate", type: "extrude", profile: sketch.id, distance: "height" }, ...extra],
});

const LUG_CODE = "return occt.shapes.solid.createBox(inputs);";

const scripted = (document: Document): Document => ({
    ...document,
    assets: [{ id: "lugScript", uri: "lug.js", sha256: sha256(new TextEncoder().encode(LUG_CODE)) }],
    features: [...document.features, { id: "lug", type: "script", script: "lugScript", params: { plate: { body: "plate" }, list: [{ body: "plate" }, { expr: "height" }] } }],
});

describe("naming picked faces and edges", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        const kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const bodyOf = (document: Document): TopoDS_Shape => {
        const [part] = occt.design.build({ document }).parts;
        if (part === undefined) {
            throw new Error("the document built no part");
        }
        return part.shape;
    };
    const facing = (document: Document, direction: [number, number, number]): number[] => occt.select.faces.facing({ shape: bodyOf(document), direction, angle: 0 });
    const withoutHint = (face: Models.OCCT.DesignFaceReference): Models.OCCT.DesignFaceReference => {
        const plain = { ...face };
        Reflect.deleteProperty(plain, "hint");
        return plain;
    };
    const unhinted = (inputs: Inputs.OCCT.DesignReferenceForDto): Models.OCCT.DesignReferenceFound => {
        const { reference, references, ...rest } = occt.design.referenceFor(inputs);
        const bare = (hinted: Models.OCCT.DesignFaceReference | Models.OCCT.DesignEdgeReference): Models.OCCT.DesignFaceReference | Models.OCCT.DesignEdgeReference =>
            "between" in hinted ? { ...hinted, between: [withoutHint(hinted.between[0]), withoutHint(hinted.between[1])] } : withoutHint(hinted);
        return { ...rest, ...reference === undefined ? {} : { reference: bare(reference) }, ...references === undefined ? {} : { references: references.map(bare) } };
    };

    const facesNamed = (document: Document, name: string): number[] => {
        const answer = occt.design.build({ document });
        try {
            return (answer.parts[0]?.faceNames ?? []).flatMap((names, face) => names.includes(name) ? [face] : []);
        } finally {
            handlesIn(answer).forEach(handle => { handle.delete(); });
        }
    };

    const keptAfter = <T>(act: () => T): { answer: T; kept: string[] } => {
        const opened = openWindow();
        let answer: T;
        try {
            answer = act();
            handlesIn(answer).forEach(handle => { handle.delete(); });
        } finally {
            opened.close();
        }
        releaseDesignCaches(occt);
        return { answer, kept: namesOf(opened.made().filter(handle => !handle.isDeleted())) };
    };

    it("should hint the faces it names, and both sides of the edges it names, as a build writing hints would", () => {
        // Arrange
        const document = plate(named("base"));
        const top = facing(document, [0, 0, 1]);
        const rim = occt.select.edges.ofFaces({ shape: bodyOf(document), indexes: top });

        // Act
        const face = occt.design.referenceFor({ document, body: "plate", faces: top, nudge: false }).reference;
        const edges = occt.design.referenceFor({ document, body: "plate", edges: rim, nudge: false }).reference;
        const written = face === undefined || "between" in face ? undefined : occt.design.withHints({ document: { ...document, features: [...document.features, { id: "hollow", type: "shell", body: "plate", open: withoutHint(face), thickness: 1 }] } });

        // Assert
        const hollow = written?.features.find(feature => feature.id === "hollow");
        expect(face !== undefined && !("between" in face) ? [face.hint?.v, face.hint?.faces.length] : []).toEqual([1, 1]);
        expect(hollow !== undefined && hollow.type === "shell" && !Array.isArray(hollow.open) ? hollow.open.hint : undefined).toEqual(face !== undefined && !("between" in face) ? face.hint : "none");
        expect(edges !== undefined && "between" in edges ? edges.between.map(side => side.hint?.faces.length) : []).toEqual([1, 4]);
    });

    it("should name a face by the feature and role that made it, and hold it through every nudge", () => {
        // Arrange
        const document = plate(named("base"));
        const top = facing(document, [0, 0, 1]);

        // Act
        const found = unhinted({ document, body: "plate", faces: top });

        // Assert
        expect(found).toEqual({ reference: { of: "plate", role: "end", count: 1 }, nudged: ["height", "width"], lost: [] });
    });

    it("should keep none of the shapes a waiting script was given, in its own build or in a build after any nudge", () => {
        // Arrange
        const top = facing(plate(named("base")), [0, 0, 1]);
        const document = scripted(plate(named("base")));

        // Act
        const { answer, kept } = keptAfter(() => occt.design.referenceFor({ document, body: "plate", faces: top, assets: { lugScript: LUG_CODE } }));

        // Assert
        expect(answer.nudged).toEqual(["height", "width"]);
        expect(kept).toEqual([]);
    });

    it("should name a side by the sketch command that drew it, or by a filter when the commands have no ids", () => {
        // Arrange
        const withIds = plate(named("base"));
        const withoutIds = plate(anonymous("base"));

        // Act
        const byCommand = unhinted({ document: withIds, body: "plate", faces: facing(withIds, [1, 0, 0]), nudge: false });
        const byFilter = unhinted({ document: withoutIds, body: "plate", faces: facing(withoutIds, [1, 0, 0]), nudge: false });

        // Assert
        expect(byCommand).toEqual({ reference: { of: "plate", role: "side", from: "base.east", count: 1 }, nudged: [], lost: [] });
        expect(byFilter).toEqual({ reference: { of: "plate", role: "side", filter: { select: "facing", direction: [1, 0, 0] }, count: 1 }, nudged: [], lost: [] });
    });

    it("should name a rim of a flange drawn by an outline by the command that drew its edge, which a corner added before it does not move, rather than by its number", () => {
        // Arrange
        const tab: Models.OCCT.DesignSketchFeature = {
            id: "tab", type: "sketch", on: { plane: "XY" }, start: [0, 0],
            pen: [{ type: "hLine", id: "foot", length: 20 }, { type: "vLine", id: "right", length: 10 }, { type: "hLine", id: "top", length: -20 }, { type: "close", id: "left" }],
        };
        const document: Document = {
            schemaVersion: 1,
            parameters: { width: 40 },
            sheet: { thickness: 2, bendRadius: 2 },
            features: [
                named("base"),
                { id: "plate", type: "sheetPlate", profile: "base" },
                tab,
                { id: "lip", type: "sheetFlange", body: "plate", edges: { between: [{ of: "plate", role: "inside" }, { of: "plate", role: "walls", from: "base.east" }], count: 1 }, angle: 90, length: 10, outline: "tab" },
            ],
        };
        const top = facesNamed(document, "lip:rim:tab.top");

        // Act
        const found = unhinted({ document, body: "plate", faces: top, nudge: false });

        // Assert
        expect([top.length, found.reference]).toEqual([1, { of: "lip", role: "rim", from: "tab.top", count: 1 }]);
    });

    it("should name edges by the two sets of faces they lie between", () => {
        // Arrange
        const document = plate(named("base"));
        const body = bodyOf(document);
        const top = facing(document, [0, 0, 1]);
        const rim = occt.select.edges.ofFaces({ shape: body, indexes: top });

        // Act
        const found = unhinted({ document, body: "plate", edges: rim });

        // Assert
        expect(found).toEqual({ reference: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 }, nudged: ["height", "width"], lost: [] });
    });

    it("should narrow edges between two sets of faces by a filter, and refuse edges no such pair holds exactly, naming them one by one", () => {
        // Arrange
        const document = plate(anonymous("base"));
        const body = bodyOf(document);
        const topRim = occt.select.edges.ofFaces({ shape: body, indexes: facing(document, [0, 0, 1]) });
        const bottomRim = occt.select.edges.ofFaces({ shape: body, indexes: facing(document, [0, 0, -1]) });
        const east = occt.select.edges.extreme({ shape: body, indexes: topRim, direction: [1, 0, 0] });
        const west = occt.select.edges.extreme({ shape: body, indexes: bottomRim, direction: [-1, 0, 0] });

        // Act
        const filtered = unhinted({ document, body: "plate", edges: east, nudge: false });
        const apart = unhinted({ document, body: "plate", edges: [...east, ...west], nudge: false });

        // Assert
        expect(filtered.reference).toEqual({ between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], filter: { select: "extreme", direction: [1, 0, 0] }, count: 1 });
        expect(apart).toMatchObject({ refused: "no two named sets of faces have exactly the 2 picked edges between them; pick edges along the same faces", nudged: [], lost: [] });
        expect(apart).not.toHaveProperty("reference");
        expect(apart.references?.map(reference => reference.count)).toEqual([1, 1]);
    });

    it("should name every edge and face of a plate with rounded corners, the alike ones by the corner they lie at", () => {
        // Arrange
        const side: Models.OCCT.DesignFaceReference = { of: "plate", role: "side" };
        const document = plate(named("base"), { id: "round", type: "fillet", body: "plate", radius: 2, edges: { between: [side, side], count: 4 } });
        const shape = bodyOf(document);
        const everyEdge = occt.shapes.edge.getEdges({ shape }).map((_, index) => index);
        const everyFace = occt.shapes.face.getFaces({ shape }).map((_, index) => index);
        const corner: Inputs.Base.Point3 = [39.4, 19.4, 10];
        const arc = occt.select.edges.nearest({ shape, point: corner });
        const round = occt.select.faces.nearest({ shape, point: [corner[0], corner[1], 5] });

        // Act
        const refused = [
            ...everyEdge.filter(edge => unhinted({ document, body: "plate", edges: [edge] }).reference === undefined),
            ...everyFace.filter(face => unhinted({ document, body: "plate", faces: [face] }).reference === undefined),
        ];
        const cornerArc = unhinted({ document, body: "plate", edges: arc });
        const cornerRound = unhinted({ document, body: "plate", faces: round });

        // Assert
        const filter = { select: "extreme", direction: [1, 1, 0] };
        expect(refused).toEqual([]);
        expect(cornerArc.reference).toEqual({ between: [{ of: "plate", role: "end" }, { of: "round", role: "round" }], filter, count: 1 });
        expect(cornerRound.reference).toEqual({ of: "round", role: "round", filter, count: 1 });
    });

    it("should narrow edges between two sets of faces by their lengths when no axis tells the picked edges from the others", () => {
        // Arrange
        const stepped: Models.OCCT.DesignSketchFeature = {
            id: "base",
            type: "sketch",
            on: { plane: "XY" },
            pen: [
                { type: "hLine", length: "width" },
                { type: "vLine", length: 20 },
                { type: "hLine", length: -15 },
                { type: "vLine", length: -8 },
                { type: "hLine", length: -25 },
                { type: "close" },
            ],
        };
        const document = plate(stepped);
        const body = bodyOf(document);
        const topRim = occt.select.edges.ofFaces({ shape: body, indexes: facing(document, [0, 0, 1]) });
        const longest = occt.select.edges.byLength({ shape: body, indexes: topRim, min: 18, max: 100 });

        // Act
        const found = unhinted({ document, body: "plate", edges: longest, nudge: false });

        // Assert
        expect(longest).toHaveLength(3);
        expect(found.reference).toEqual({ between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], filter: { select: "byLength", min: 17.5, max: 80 }, count: 3 });
    });

    it("should name a face of one copy of a pattern by that copy", () => {
        // Arrange
        const document: Document = {
            schemaVersion: 1,
            features: [
                { id: "foot", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: 2 }, { type: "vLine", length: 2 }, { type: "hLine", length: -2 }, { type: "close" }] },
                { id: "post", type: "extrude", profile: "foot", distance: 5 },
                { id: "row", type: "linearPattern", body: "post", direction: [1, 0, 0], spacing: 10, count: 3 },
            ],
        };
        const tops = facing(document, [0, 0, 1]);
        const last = occt.select.faces.extreme({ shape: bodyOf(document), indexes: tops, direction: [1, 0, 0] });

        // Act
        const found = unhinted({ document, body: "post", faces: last, nudge: false });

        // Assert
        expect(found.reference).toEqual({ of: "post", role: "end", copy: { of: "row", index: 2 }, count: 1 });
    });

    it("should refuse picks the body does not have", () => {
        // Arrange
        const document = plate(named("base"));

        // Act
        const face = unhinted({ document, body: "plate", faces: [999], nudge: false });
        const edge = unhinted({ document, body: "plate", edges: [999], nudge: false });

        // Assert
        expect(face.refused).toBe("no name covers exactly the 1 picked face; pick faces one feature made");
        expect(edge.refused).toMatch(/^the faces along the picked edges could not be read: |^no two named sets of faces have exactly the 1 picked edge between them/);
    });

    it("should nudge a number at its upper bound down, and leave out numbers held at one value and values that are not numbers", () => {
        // Arrange
        const document: Document = {
            ...plate(named("base"), { id: "round", type: "fillet", body: "plate", radius: 1, suppressed: "!rounded || flat", edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 } }),
            parameters: { width: { value: 40, min: 40, max: 40 }, height: { value: 10, max: 10 }, rounded: true, flat: { value: 0, type: "boolean" } },
        };
        const bottom = facing(document, [0, 0, -1]);

        // Act
        const found = unhinted({ document, body: "plate", faces: bottom });

        // Assert
        expect(found).toEqual({ reference: { of: "plate", role: "start", count: 1 }, nudged: ["height"], lost: [] });
    });

    it("should list a number whose nudge takes the picked faces away as lost, and name each picked face alone where no name covers them all", () => {
        // Arrange
        const rounded = plate(named("base"), { id: "round", type: "fillet", body: "plate", radius: 1, suppressed: "width > 40", edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 } });
        const rounds = occt.select.faces.ofType({ shape: bodyOf(rounded), type: Inputs.OCCT.surfaceTypeEnum.cylinder });
        const document = plate(named("base"));
        const top = facing(document, [0, 0, 1]);
        const bottom = facing(document, [0, 0, -1]);

        // Act
        const fragile = unhinted({ document: rounded, body: "plate", faces: rounds });
        const unnamed = unhinted({ document, body: "plate", faces: [...top, ...bottom], nudge: false });

        // Assert
        expect(fragile.reference).toEqual({ of: "round", role: "round", count: 4 });
        expect(fragile.lost).toEqual(["width"]);
        expect(fragile.nudged).toEqual(["height", "width"]);
        expect(unnamed).toEqual({
            refused: "no name covers exactly the 2 picked faces; pick faces one feature made",
            references: [{ of: "plate", role: "end", count: 1 }, { of: "plate", role: "start", count: 1 }], nudged: [], lost: [],
        });
    });

    it("should hint each of several face references with its own face, and check them all against the nudges", () => {
        // Arrange
        const document = plate(named("base"), { id: "round", type: "fillet", body: "plate", radius: 1, suppressed: "width > 40", edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 } });
        const rounds = occt.select.faces.ofType({ shape: bodyOf(document), type: Inputs.OCCT.surfaceTypeEnum.cylinder });

        // Act
        const found = occt.design.referenceFor({ document, body: "plate", faces: [facing(document, [0, 0, -1])[0]!, rounds[0]!] });

        // Assert
        const references = found.references as Models.OCCT.DesignFaceReference[];
        expect(references.map(({ of, hint }) => [of, hint?.faces.map(({ type }) => type)])).toEqual([["plate", ["plane"]], ["round", ["cylinder"]]]);
        expect(found).toMatchObject({ nudged: ["height", "width"], lost: ["width"] });
    });

    it("should list a number whose nudge suppresses the feature that made the picked faces as lost, though that feature draws its own sketch", () => {
        // Arrange
        const document = plate(
            named("base"),
            { id: "bossOutline", type: "sketch", on: { plane: "XY", offset: "height" }, pen: [{ type: "circle", centre: [20, 10], radius: 2 }] },
            { id: "boss", type: "extrude", profile: "bossOutline", distance: 3, body: "plate", suppressed: "width > 40" },
        );
        const bossSide = occt.select.faces.ofType({ shape: bodyOf(document), type: Inputs.OCCT.surfaceTypeEnum.cylinder });

        // Act
        const found = unhinted({ document, body: "plate", faces: bossSide });

        // Assert
        expect(found.reference).toEqual(expect.objectContaining({ of: "boss" }));
        expect(found.lost).toEqual(["width"]);
        expect(found.nudged).toEqual(["height", "width"]);
    });

    it("should list a number whose nudge turns the picked face away as lost, though the reference still finds one face", () => {
        // Arrange
        const document: Document = { ...plate(named("base"), { id: "turn", type: "transform", body: "plate", rotate: [0, "tilt", 0] }), parameters: { width: 40, height: 10, tilt: { value: 0, step: 30 } } };
        const top = facing(document, [0, 0, 1]);

        // Act
        const found = unhinted({ document, body: "plate", faces: top });

        // Assert
        expect(found).toEqual({ reference: { of: "plate", role: "end", count: 1 }, nudged: ["height", "tilt", "width"], lost: ["tilt"] });
    });

    it("should leave out a number whose nudge breaks the build, since it says nothing of the reference", () => {
        // Arrange
        const breaking: Document = {
            ...plate(named("base"), { id: "round", type: "fillet", body: "plate", radius: "1 + gap * 10", edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 } }),
            parameters: { width: 40, height: 10, gap: { value: 0, step: 5 } },
        };

        // Act
        const found = unhinted({ document: breaking, body: "plate", faces: facing(breaking, [0, 0, -1]) });

        // Assert
        expect(found).toEqual({ reference: { of: "plate", role: "start", count: 1 }, nudged: ["height", "width"], lost: [] });
    });

    it("should refuse an assembly, both kinds of picks or none, an index that is not one, and a body the document does not build", () => {
        // Arrange
        const document = plate(named("base"));
        const assembly: Models.OCCT.DesignAssemblyDocument = { schemaVersion: 1, kind: "assembly", components: [] };

        // Act
        const ofAssembly = (): unknown => unhinted({ document: assembly, body: "plate", faces: [0] });
        const both = (): unknown => unhinted({ document, body: "plate", faces: [0], edges: [0] });
        const neither = (): unknown => unhinted({ document, body: "plate" });
        const fractional = (): unknown => unhinted({ document, body: "plate", faces: [1.5] });
        const missing = (): unknown => unhinted({ document, body: "lid", faces: [0] });

        // Assert
        expect(ofAssembly).toThrow(InputError);
        expect(ofAssembly).toThrow("Faces and edges are named in part documents; an assembly document has no bodies.");
        expect(both).toThrow("Give the picked faces or the picked edges: one of the two, not both.");
        expect(neither).toThrow("Give the picked faces or the picked edges: one of the two, not both.");
        expect(fractional).toThrow("The picked faces are indexes, whole numbers from 0, and at least one; 1.5 is not one.");
        expect(missing).toThrow("\"lid\" is not a body this document builds");
    });
});
