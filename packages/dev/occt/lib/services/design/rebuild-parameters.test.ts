import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Feature = Models.OCCT.DesignFeature;
type Part = Models.OCCT.DesignStructurePart;
type Parameters = NonNullable<Inputs.OCCT.DesignFromStructureDto["parameters"]>;
type Placed = Models.OCCT.DesignStructurePlacement;
type Made = Models.OCCT.DesignFromStep;
type Values = Inputs.OCCT.DesignBuildDto<TopoDS_Shape>["parameters"];

const WIDTH = 40;
const DEPTH = 20;
const HEIGHT = 10;
const DIFFERS = "its features make another shape than the file holds";
const TURNED: Placed["matrix"] = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 10, 0, 5, 1];
const SIZES: Parameters = {
    width: { value: WIDTH, label: "Width", group: "Plate", unit: "mm" },
    depth: { value: "width / 2", label: "Depth", group: "Plate", unit: "mm" },
    height: { value: HEIGHT, unit: "mm" },
    spare: { value: 3 },
};

describe("parts whose sizes read parameters", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const plate = (height = HEIGHT): TopoDS_Shape => occt.shapes.solid.createBoxFromCorner({ corner: [0, 0, 0], width: WIDTH, height: DEPTH, length: height });
    const text = (shape: TopoDS_Shape): string => occt.io.saveShapeBrep({ shape });
    const plateFeatures = (distance: number | string, width: number | string = "width", depth: number | string = "depth"): Feature[] => [
        {
            id: "outline", type: "sketch", on: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } },
            pen: [{ type: "line", to: [width, 0] }, { type: "line", to: [width, depth] }, { type: "line", to: [0, depth] }, { type: "close" }],
        },
        { id: "Body", type: "extrude", profile: "outline", distance },
    ];
    const partOf = (id: string, features: Feature[], height = HEIGHT): Part => ({ id, name: id, shape: text(plate(height)), history: { body: "Body", steps: [{ features }] } });

    const imported = (parts: Part[], parameters: Parameters, more: Partial<Inputs.OCCT.DesignFromStructureDto> = {}): Made =>
        occt.design.fromStructure({ parts, placements: parts.map(({ id }) => ({ source: id })), parameters, ...more });
    const documentNamed = (made: Made, name: string): Models.OCCT.DesignDocument => made.documents.find(({ meta }) => meta?.name === name)!;
    const declared = (made: Made, name: string): string[] => Object.keys(documentNamed(made, name).parameters ?? {});
    const handedDown = (made: Made, name: string): unknown[] => (documentNamed(made, name) as Models.OCCT.DesignAssemblyDocument).components.map(({ source }) => source.parameters);
    const built = (made: Made, parameters?: Values): Models.OCCT.DesignBuildResult<TopoDS_Shape> => {
        const [document, ...documents] = made.documents;
        const assets = Object.fromEntries(made.assets.map(({ id, data }) => [id, data]));
        return occt.design.build({ document: document!, documents, assets, parameters });
    };
    const volumes = (made: Made, parameters?: Values): number[] => built(made, parameters).parts.map(({ shape }) => Math.round(occt.shapes.solid.getSolidVolume({ shape })));
    const standing = (made: Made, parameters?: Values): number[][] => built(made, parameters).components!.filter(({ part }) => part !== undefined).map(({ world }) => world.slice(12, 15));
    const refusal = (run: () => unknown): { property: string | undefined; message: string } | undefined => {
        try {
            run();
        } catch (error) {
            return error instanceof InputError ? { property: error.property, message: error.message } : undefined;
        }
        return undefined;
    };

    it("should declare what the kept features read, and what that is computed from, and nothing else", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height"))];

        // Act
        const made = imported(parts, SIZES);

        // Assert
        const [document] = made.documents as [Models.OCCT.DesignPartDocument];
        expect(document.parameters).toEqual({ width: SIZES["width"], depth: SIZES["depth"], height: SIZES["height"] });
        expect(document.features).toEqual(plateFeatures("height"));
        expect(occt.design.validate({ document })).toEqual([]);
        expect(made.assets).toEqual([]);
        expect([volumes(made), volumes(made, { width: 60, height: 5 })]).toEqual([[8000], [9000]]);
    });

    it("should hand a value several parts read down from the assembly, and leave one part's own with the part", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height")), partOf("Lid", plateFeatures("height * 2 - 10", "depth * 2"))];
        const parameters: Parameters = { ...SIZES, twice: { value: "depth * 2" } };

        // Act
        const made = imported([...parts, partOf("Spacer", plateFeatures("height", "twice"))], parameters, { name: "Case" });

        // Assert
        expect(declared(made, "Case")).toEqual(["width", "height"]);
        expect(handedDown(made, "Case")).toEqual([{ width: "width", height: "height" }, { width: "width", height: "height" }, { width: "width", height: "height" }]);
        expect([declared(made, "Plate"), declared(made, "Spacer")]).toEqual([["width", "depth", "height"], ["width", "depth", "height", "twice"]]);
        expect(occt.design.validate({ document: made.documents[0]!, documents: made.documents.slice(1) })).toEqual([]);
        expect(volumes(made, { width: 60, height: 20 })).toEqual([36_000, 54_000, 36_000]);
    });

    it("should keep what only one part reads out of the assembly, however often the part is placed", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height"))];

        // Act
        const made = imported(parts, SIZES, { name: "Pair", placements: [{ source: "Plate" }, { source: "Plate", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 0, 0, 1] }] });

        // Assert
        expect(declared(made, "Pair")).toEqual([]);
        expect(handedDown(made, "Pair")).toEqual([undefined, undefined]);
        expect(declared(made, "Plate")).toEqual(["width", "depth", "height"]);
    });

    it("should hand a shared value down through every assembly on the way, and to none that does not need it", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height", WIDTH, DEPTH)), partOf("Lid", plateFeatures("height", WIDTH, DEPTH)), partOf("Foot", plateFeatures(HEIGHT, WIDTH, DEPTH))];
        const assemblies = [{ id: "top", name: "Top", placements: [{ source: "Lid" }] }, { id: "feet", name: "Feet", placements: [{ source: "Foot" }] }];

        // Act
        const made = imported(parts, SIZES, { name: "Case", assemblies, placements: [{ source: "Plate" }, { source: "top" }, { source: "feet" }] });

        // Assert
        expect([declared(made, "Case"), declared(made, "Top"), declared(made, "Feet"), declared(made, "Foot")]).toEqual([["height"], ["height"], [], []]);
        expect([handedDown(made, "Case"), handedDown(made, "Top")]).toEqual([[{ height: "height" }, { height: "height" }, undefined], [{ height: "height" }]]);
        expect(volumes(made, { height: 20 })).toEqual([16_000, 16_000, 8000]);
    });

    it("should hand a choice down as one, and a yes or no by its name", () => {
        // Arrange
        const parameters: Parameters = { size: { value: "small", type: "choice", options: [{ value: "small" }, { value: "large" }] }, tall: { value: false, type: "boolean" }, spare: 2 };
        const features = plateFeatures("if(tall, 30, 10)", "if(size == 'large', 80, 40)", DEPTH);

        // Act
        const made = imported([partOf("Plate", features), partOf("Lid", features)], parameters, { name: "Case" });

        // Assert
        expect(handedDown(made, "Case")).toEqual([{ size: { expr: "size" }, tall: "tall" }, { size: { expr: "size" }, tall: "tall" }]);
        expect([volumes(made), volumes(made, { size: "large", tall: true })]).toEqual([[8000, 8000], [48_000, 48_000]]);
    });

    it("should keep a sketch's constraints whose values read parameters, and solve it again when they change", () => {
        // Arrange
        const [outline, body] = plateFeatures("height", WIDTH, DEPTH) as [Models.OCCT.DesignSketchFeature, Feature];
        const held: Feature = { ...outline, pen: [{ type: "hLine", id: "base", length: WIDTH }, { type: "vLine", id: "side", length: DEPTH }, { type: "hLine", id: "top", length: -WIDTH }, { type: "close" }], constraints: [{ type: "length", of: ["base"], value: "width" }, { type: "length", of: ["side"], value: "depth" }] };

        // Act
        const made = imported([partOf("Plate", [held, body])], SIZES);

        // Assert
        expect(made.report.histories).toMatchObject([{ kept: 1, stops: [] }]);
        expect(made.report.histories![0]!.unconstrained).toBeUndefined();
        expect(volumes(made, { width: 60 })).toEqual([18_000]);
    });

    it("should declare nothing for a step that was not kept", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height"), 12)];

        // Act
        const made = imported(parts, SIZES);

        // Assert
        expect(made.report.histories).toMatchObject([{ kept: 0, stops: [{ step: 0, reason: DIFFERS }] }]);
        expect(declared(made, "Plate")).toEqual([]);
    });

    it("should leave parameters out with the features when the documents are in another unit than the file", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height"))];

        // Act
        const made = imported(parts, SIZES, { unit: Inputs.Base.unitOfLengthEnum.centimetre });

        // Assert
        expect(declared(made, "Plate")).toEqual([]);
        expect(made.documents[0]!.units).toEqual({ length: "cm" });
    });

    it("should give the documents the same ids whatever the parameters are", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures(HEIGHT, WIDTH, DEPTH)), partOf("Lid", plateFeatures(HEIGHT, WIDTH, DEPTH))];

        // Act
        const [without, given] = [imported(parts, {}), imported(parts, SIZES)];

        // Assert
        expect(given.documents).toEqual(without.documents);
    });

    it("should move a part whose place reads a parameter, declared where the part is placed", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures(HEIGHT, WIDTH, DEPTH))];
        const placements: Placed[] = [{ source: "Plate", name: "Base" }, { source: "Plate", name: "Cover", matrix: TURNED, origin: ["gap * 2", 0, "gap"] }];

        // Act
        const made = imported(parts, { gap: { value: 5, unit: "mm" }, spare: 3 }, { name: "Case", placements });

        // Assert
        const [root] = made.documents as [Models.OCCT.DesignAssemblyDocument];
        expect(root.parameters).toEqual({ gap: { value: 5, unit: "mm" } });
        expect(root.components.map(({ at }) => at)).toEqual([undefined, { origin: ["gap * 2", 0, "gap"], normal: [0, 0, 1], direction: [0, 1, 0] }]);
        expect(declared(made, "Plate")).toEqual([]);
        expect(occt.design.validate({ document: root, documents: made.documents.slice(1) })).toEqual([]);
        expect([standing(made), standing(made, { gap: 30 })]).toEqual([[[0, 0, 0], [10, 0, 5]], [[0, 0, 0], [60, 0, 30]]]);
    });

    it("should hand one value to a part and to the place of another, through the assembly between them", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height")), partOf("Lid", plateFeatures(HEIGHT, WIDTH, DEPTH))];
        const assemblies = [{ id: "top", name: "Top", placements: [{ source: "Lid", origin: [0, 0, "height"] } satisfies Placed] }];

        // Act
        const made = imported(parts, SIZES, { name: "Case", assemblies, placements: [{ source: "Plate" }, { source: "top" }] });

        // Assert
        expect([declared(made, "Case"), declared(made, "Top"), declared(made, "Lid")]).toEqual([["height"], ["height"], []]);
        expect([handedDown(made, "Case"), handedDown(made, "Top")]).toEqual([[{ height: "height" }, { height: "height" }], [undefined]]);
        expect(standing(made, { height: 25 })).toEqual([[0, 0, 0], [0, 0, 25]]);
    });

    it("should keep an assembly around one part whose place reads a parameter, though it stands at the origin", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures(HEIGHT, WIDTH, DEPTH))];

        // Act
        const made = imported(parts, { gap: 0 }, { placements: [{ source: "Plate", origin: ["gap", 0, 0] }] });

        // Assert
        expect(made.documents.map(({ kind }) => kind)).toEqual(["assembly", "part"]);
        expect(standing(made, { gap: 7 })).toEqual([[7, 0, 0]]);
    });

    it("should place by what the origin comes to where the matrix mirrors, in all it holds, and where the documents are in another unit", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures(HEIGHT, WIDTH, DEPTH))];
        const within: Placed = { source: "Plate", origin: ["gap", 0, 0] };
        const mirrored: Placed = { source: "pair", matrix: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], origin: [0, "gap * 2", 0] };

        // Act
        const [alone, scaled] = [
            imported(parts, { gap: 5 }, { assemblies: [{ id: "pair", placements: [within] }], placements: [mirrored] }),
            imported(parts, { gap: 5 }, { placements: [within], unit: Inputs.Base.unitOfLengthEnum.centimetre }),
        ];

        // Assert
        expect([alone, scaled].map(({ documents }) => documents.map(({ parameters }) => parameters))).toEqual([[undefined, undefined], [undefined, undefined]]);
        expect([standing(alone), standing(scaled)]).toEqual([[[0, 0, 0]], [[0.5, 0, 0]]]);
        const least = occt.operations.boundingBoxMinOfShape({ shape: built(alone).parts[0]!.shape });
        expect([least[0], least[1]].map(Math.round)).toEqual([-WIDTH - 5, 10]);
    });

    it("should share nothing with what it was given, nor one document with another", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height")), partOf("Lid", plateFeatures("height"))];
        const parameters: Parameters = { ...SIZES, height: { value: HEIGHT } };
        const origin: NonNullable<Placed["origin"]> = [0, 0, "height"];

        // Act
        const made = imported(parts, parameters, { name: "Case", placements: [{ source: "Plate" }, { source: "Lid", origin }] });

        // Assert
        const heights = [parameters, ...["Case", "Plate", "Lid"].map(name => documentNamed(made, name).parameters!)].map(({ height }) => height);
        expect(new Set(heights).size).toBe(4);
        expect(heights).toEqual(heights.map(() => ({ value: HEIGHT })));
        expect((documentNamed(made, "Case") as Models.OCCT.DesignAssemblyDocument).components[1]!.at!.origin).not.toBe(origin);
    });

    it("should give the documents the same ids wherever a place reads parameters", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures(HEIGHT, WIDTH, DEPTH))];
        const placements: Placed[] = [{ source: "Plate" }, { source: "pair", matrix: TURNED }];
        const placed = (origin: Placed["origin"]): Made => imported(parts, { gap: 10 }, { assemblies: [{ id: "pair", placements: [{ source: "Plate", origin }] }], placements: placements.map(placement => ({ ...placement, origin })) });

        // Act
        const [without, given] = [placed(undefined), placed(["gap", 0, 5])];

        // Assert
        expect(given.documents.map(({ id }) => id)).toEqual(without.documents.map(({ id }) => id));
    });

    it("should refuse a place that is no point, or that reads what is not there", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height"))];
        const given = [[1, 2], ["gap", 0, 0], [0, 0, "height +"], [1e300, 0, 0], [0, "1e14 * height", 0]] as Placed["origin"][];

        // Act
        const refusals = given.flatMap(origin => [
            refusal(() => imported(parts, SIZES, { placements: [{ source: "Plate" }, { source: "Plate", origin }] })),
            refusal(() => imported(parts, SIZES, { assemblies: [{ id: "pair", placements: [{ source: "Plate", origin }] }], placements: [{ source: "pair" }] })),
        ]);

        // Assert
        expect(refusals.map(refused => refused?.property)).toEqual(given.flatMap(() => ["placements", "assemblies"]));
        expect(refusals.map(refused => refused?.message)).toMatchInlineSnapshot(`
          [
            "/placements/1/origin: a point or vector is three numbers or expressions.",
            "/assemblies/0/placements/0/origin: a point or vector is three numbers or expressions.",
            "/placements/1/origin/0: "gap" is not a parameter.",
            "/assemblies/0/placements/0/origin/0: "gap" is not a parameter.",
            "/placements/1/origin/2: the expression ends too soon (at character 9 of "height +").",
            "/assemblies/0/placements/0/origin/2: the expression ends too soon (at character 9 of "height +").",
            "/placements/1/origin: each number of a place is below 1e15.",
            "/assemblies/0/placements/0/origin: each number of a place is below 1e15.",
            "/placements/1/origin: each number of a place is below 1e15.",
            "/assemblies/0/placements/0/origin: each number of a place is below 1e15.",
          ]
        `);
    });

    it("should refuse parameters a document could not declare", () => {
        // Arrange
        const parts = [partOf("Plate", plateFeatures("height"))];
        const given: unknown[] = [[], { tag: "'small'" }, { "2wide": 4 }, { loop: { value: "loop + 1" } }, { width: { value: 4, unit: "in" } }, { pi: 3 }];

        // Act
        const refusals = given.map(parameters => refusal(() => imported(parts, parameters as Parameters)));

        // Assert
        expect(refusals.map(refused => refused?.property)).toEqual(given.map(() => "parameters"));
        expect(refusals.map(refused => refused?.message)).toMatchInlineSnapshot(`
          [
            "/parameters: parameters is an object of named values.",
            "/parameters/tag: "tag" comes to text, so it says so: { type: "text" }.",
            "/parameters/2wide: "2wide" is not a parameter name: use letters, digits and _, not starting with a digit.",
            "/parameters/loop: "loop" depends on itself.",
            "/parameters/width/unit: a parameter's unit is mm, the document's length unit, deg or none.",
            "/parameters/pi: "pi" is reserved: pi, tau, e, true, false, inf, nan, if, configuration cannot name parameters.",
          ]
        `);
    });
});
