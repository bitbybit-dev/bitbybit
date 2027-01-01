import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { sha256 } from "./digest";

const TURNED: Inputs.Base.TransformMatrix = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 20, 0, 0, 1];
const MIRRORED: Inputs.Base.TransformMatrix = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 60, 0, 0, 1];
const DEEPEST = 256;
const DOUBLINGS = 40;
const BEYOND_SIZE = 1e16;
const MANY = 20_000;
const LONG_LABEL = "A bolt whose label is longer than an id can be";

const movedBy = (x: number, y: number, z: number): Inputs.Base.TransformMatrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

describe("design documents from parts and placements", () => {
    let occ: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        occ = await createBitbybitOcct();
        occt = new OCCTService(occ);
    }, 120_000);

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const textOf = (shape: TopoDS_Shape): string => {
        const text = occt.io.saveShapeBrep({ shape });
        shape.delete();
        return text;
    };

    const boxText = (width: number, length: number, height: number, center: Inputs.Base.Point3 = [0, 0, 0]): string =>
        textOf(occt.shapes.solid.createBox({ width, length, height, center }));

    const boxBytes = (size: number): Uint8Array => {
        const shape = occt.shapes.solid.createBox({ width: size, length: size, height: size, center: [0, 0, 0] });
        const bytes = occt.io.saveShapeBrepBinary({ shape });
        shape.delete();
        return bytes;
    };

    const pinchedText = (): string => {
        const cylinder = textOf(occt.shapes.solid.createCylinder({ radius: 2, height: 5, center: [0, 0, 0] }));
        const pinched = cylinder.replace("\n1  1 0 0 6.28318530717959", "\n1  1 0 0 0");
        expect(pinched).not.toBe(cylinder);
        return pinched;
    };

    const boredBlock = (): TopoDS_Shape => {
        const block = occt.shapes.solid.createBox({ width: 20, length: 20, height: 10, center: [0, 0, 0] });
        const rib = occt.shapes.solid.createBox({ width: 3, length: 3, height: 3, center: [8, 5, 8] });
        const pins = [0, 3].map(x => occt.shapes.solid.createCylinder({ radius: 3, height: 30, center: [x, -15, 0], direction: [0, 1, 0] }));
        const bored = occt.booleans.difference({ shape: block, shapes: pins, keepEdges: false });
        const ribbed = occt.booleans.union({ shapes: [bored, rib], keepEdges: false });
        [block, rib, ...pins, bored].forEach(shape => shape.delete());
        return ribbed;
    };

    const looksIn = (imported: Models.OCCT.DesignFromStep): unknown[] => partsIn(imported).map(part => [part.meta?.name, part.parts?.[0]?.appearance]);

    const partsIn = (imported: Models.OCCT.DesignFromStep): Models.OCCT.DesignPartDocument[] =>
        imported.documents.filter((document): document is Models.OCCT.DesignPartDocument => document.kind !== "assembly");

    const rootOf = (imported: Models.OCCT.DesignFromStep): Models.OCCT.DesignAssemblyDocument => {
        const root = imported.documents[0]!;
        expect([root.kind, root.id]).toEqual(["assembly", imported.root]);
        return root as Models.OCCT.DesignAssemblyDocument;
    };

    const built = (imported: Models.OCCT.DesignFromStep): Models.OCCT.DesignBuildResult<TopoDS_Shape> => occt.design.build({
        document: imported.documents[0]!,
        documents: imported.documents,
        assets: Object.fromEntries(imported.assets.map(asset => [asset.id, asset.data])),
    });

    const release = (result: Models.OCCT.DesignBuildResult<TopoDS_Shape>): void => result.parts.forEach(part => part.shape.delete());

    it("should make a part document per part and an assembly document per assembly, placed by their matrices", () => {
        // Arrange
        const parts = [
            { id: "bracket", name: "Bracket", shape: boxText(10, 4, 2, [5, 0, 0]) },
            { id: "pin", name: "Pin", shape: boxBytes(2) },
        ];
        const assemblies = [{ id: "pair", name: "Pair", placements: [{ name: "Left", source: "bracket" }, { name: "Right", source: "bracket", matrix: TURNED }] }];
        const placements = [{ name: "First pair", source: "pair" }, { name: "Second pair", source: "pair", matrix: movedBy(0, 100, 0) }, { name: "Pin", source: "pin", matrix: movedBy(40, 0, 0) }];

        // Act
        const imported = occt.design.fromStructure({ parts, assemblies, placements, name: "machine.FCStd", folder: "assets" });

        // Assert
        const root = rootOf(imported);
        expect(root.meta?.name).toBe("machine");
        expect(root.components.map(component => [component.id, component.at?.origin])).toEqual([["First_pair", undefined], ["Second_pair", [0, 100, 0]], ["Pin", [40, 0, 0]]]);
        expect(imported.report).toEqual({ parts: 2, assemblies: 2, components: 5, notes: [] });
        expect(imported.assets).toHaveLength(1);
        const shapes = imported.assets[0]!;
        expect([shapes.id, shapes.uri]).toEqual([`shapes_${shapes.sha256.slice(0, 16)}`, `assets/machine-${shapes.sha256.slice(0, 8)}.brep`]);
        expect(shapes.sha256).toBe(sha256(shapes.data));
        expect(occt.design.validate({ document: root, documents: imported.documents })).toEqual([]);
        const result = built(imported);
        const placed = (result.components ?? []).filter(component => component.part !== undefined).map(component => [component.path, component.world.slice(12, 15)]);
        expect(placed).toEqual([
            ["First_pair/Left", [0, 0, 0]], ["First_pair/Right", [20, 0, 0]], ["Second_pair/Left", [0, 100, 0]], ["Second_pair/Right", [20, 100, 0]], ["Pin", [40, 0, 0]],
        ]);
        expect(result.parts.map(part => part.volume)).toEqual([expect.closeTo(80, 6), expect.closeTo(8, 6)]);
        release(result);
    });

    it("should make one part placed at the origin a part document alone, named after the file when it has no name", () => {
        // Act
        const imported = occt.design.fromStructure({ parts: [{ id: "only", shape: boxText(4, 4, 4) }], placements: [{ source: "only" }], name: "Cover v2.3dm" });

        // Assert
        expect(imported.documents.map(document => [document.kind, document.meta?.name])).toEqual([["part", "Cover v2"]]);
        expect(imported.report).toEqual({ parts: 1, assemblies: 0, components: 0, notes: [] });
    });

    it("should take off the placement a shape carries where the part asks for it", () => {
        // Arrange
        const shape = boxText(2, 2, 2)
            .replace("\nLocations 0\n", "\nLocations 1\n1\n1 0 0 30\n0 1 0 0\n0 0 1 0\n")
            .replace(/\n\+1 0\s*$/, "\n+1 1 ");
        const boundsOf = (unplaced: boolean): number[] => {
            const result = built(occt.design.fromStructure({ parts: [{ id: "box", shape, unplaced }], placements: [{ source: "box" }] }));
            const bounds = [occt.operations.boundingBoxMinOfShape({ shape: result.parts[0]!.shape })[0], occt.operations.boundingBoxMaxOfShape({ shape: result.parts[0]!.shape })[0]];
            release(result);
            return bounds;
        };

        // Act
        const kept = boundsOf(false);
        const taken = boundsOf(true);

        // Assert
        expect(kept).toEqual([expect.closeTo(29, 5), expect.closeTo(31, 5)]);
        expect(taken).toEqual([expect.closeTo(-1, 5), expect.closeTo(1, 5)]);
    });

    it("should keep a part's colours, those of its faces, and a placement's own colour as a part of its own", () => {
        // Arrange
        const parts = [
            { id: "box", name: "Box", shape: boxText(4, 4, 4), color: "#FF0000", opacity: 0.5, edgeColor: "#123456", faces: [{ indexes: [0, 3], color: "#0000ff" }, { indexes: [1], color: "#ff0000", opacity: 0.5 }, { indexes: [99], color: "#00ff00" }] },
            { id: "wire", name: "Wire", shape: textOf(occt.shapes.wire.createPolygonWire({ points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]] })), color: "#ff0000", edgeColor: "#123456" },
            { id: "line", name: "Line", shape: textOf(occt.shapes.edge.line({ start: [0, 0, 0], end: [5, 0, 0] })), color: "#ff0000" },
        ];
        const placements = [{ name: "Own", source: "box" }, { name: "Green", source: "box", color: "#00ff00" }, { name: "Wire", source: "wire" }, { name: "Line", source: "line" }];

        // Act
        const imported = occt.design.fromStructure({ parts, placements });

        // Assert
        const blue = { faces: { of: "shape", role: "face", from: "0" }, color: "#0000ff", opacity: 1 };
        const alsoBlue = { faces: { of: "shape", role: "face", from: "3" }, color: "#0000ff", opacity: 1 };
        expect(partsIn(imported).map(part => part.parts?.[0]?.appearance)).toEqual([
            { color: "#ff0000", opacity: 0.5, faces: [blue, alsoBlue] },
            { color: "#00ff00" },
            { color: "#123456", edgeColor: "#123456" },
            { color: "#ff0000", edgeColor: "#ff0000" },
        ]);
        const result = built(imported);
        expect(result.report.every(entry => entry.status === "ok")).toBe(true);
        release(result);
    });

    it("should keep an opaque face opaque on a part whose other faces are see-through", () => {
        // Arrange
        const glass = { indexes: [0, 1, 2, 3, 4], color: "#88ccff", opacity: 0.3 };

        // Act
        const imported = occt.design.fromStructure({ parts: [{ id: "box", name: "Box", shape: boxText(4, 4, 4), faces: [glass, { indexes: [5], color: "#ff0000" }] }], placements: [{ source: "box" }] });

        // Assert
        expect(looksIn(imported)).toEqual([["Box", { color: "#88ccff", opacity: 0.3, faces: [{ faces: { of: "shape", role: "face", from: "5" }, color: "#ff0000", opacity: 1 }] }]]);
    });

    it("should count a face that two places of a shape share once, and colour it in both", () => {
        // Arrange
        const box = occt.shapes.solid.createBox({ width: 4, length: 4, height: 4, center: [0, 0, 0] });
        const shared = occt.shapes.face.getFace({ shape: box, index: 0 });
        const shape = textOf(occt.shapes.compound.makeCompound({ shapes: [shared, box] }));
        [box, shared].forEach(made => made.delete());
        const facesOf = (index: number): unknown => partsIn(occt.design.fromStructure({
            parts: [{ id: "box", shape, color: "#808080", faces: [{ indexes: [index], color: "#ff0000" }] }], placements: [{ source: "box" }],
        }))[0]?.parts?.[0]?.appearance?.faces?.map(entry => typeof entry.faces === "string" ? entry.faces : Reflect.get(entry.faces, "from"));

        // Act
        const coloured = [0, 1, 5, 6].map(facesOf);

        // Assert
        expect(coloured).toEqual([["0", "1"], ["2"], ["6"], undefined]);
    });

    it("should keep parts, assemblies and placements apart whatever their ids read like", () => {
        // Arrange
        const box = boxText(2, 2, 2);
        const parts = [{ id: "x/0", name: "Red", shape: box, color: "#ff0000" }, { id: "file", name: "Blue", shape: box, color: "#0000ff" }];
        const assemblies = [
            { id: "x", name: "Slashed", placements: [{ name: "Green", source: "x/0", color: "#00ff00" }] },
            { id: "", name: "Unnamed", placements: [{ name: "Own", source: "file" }] },
        ];

        // Act
        const imported = occt.design.fromStructure({ parts, assemblies, placements: [{ name: "A", source: "file", color: "#ffff00" }, { name: "B", source: "x" }, { name: "C", source: "" }] });
        const filed = occt.design.fromStructure({ parts: [parts[0]!], assemblies: [{ id: "file", name: "Filed", placements: [{ name: "Inner", source: "x/0" }] }], placements: [{ name: "First", source: "file" }, { name: "Second", source: "file" }] });

        // Assert
        expect(looksIn(imported)).toEqual([["Blue", { color: "#ffff00" }], ["Red", { color: "#00ff00" }], ["Blue", { color: "#0000ff" }]]);
        expect(rootOf(imported).components.map(component => component.name)).toEqual(["A", "B", "C"]);
        expect(rootOf(filed).components.map(component => component.name)).toEqual(["First", "Second"]);
        expect(filed.report).toEqual({ parts: 1, assemblies: 2, components: 3, notes: [] });
    });

    it("should give a part placed alone and unmoved the colour of its placement, keep a hidden one suppressed, and say that an assembly keeps its parts' colours", () => {
        // Arrange
        const parts = [{ id: "box", name: "Box", shape: boxText(2, 2, 2), color: "#ff0000" }];
        const assemblies = [{ id: "pair", name: "Pair", placements: [{ name: "Inner", source: "box" }] }];
        const coloured = "The colour a placed assembly is given is left out; the parts keep their own.";

        // Act
        const green = occt.design.fromStructure({ parts, placements: [{ source: "box", color: "#00ff00" }] });
        const hidden = occt.design.fromStructure({ parts, placements: [{ name: "Box", source: "box", hidden: true }] });
        const assembly = occt.design.fromStructure({ parts, assemblies, placements: [{ source: "pair", color: "#00ff00" }] });
        const mirrored = occt.design.fromStructure({ parts, assemblies, placements: [{ name: "Pair", source: "pair", color: "#00ff00", matrix: MIRRORED }] });

        // Assert
        expect(green.documents.map(document => document.kind)).toEqual(["part"]);
        expect(looksIn(green)).toEqual([["Box", { color: "#00ff00" }]]);
        expect(rootOf(hidden).components).toEqual([expect.objectContaining({ name: "Box", suppressed: true })]);
        expect(hidden.report.notes).toEqual(["A hidden placement is suppressed."]);
        expect(looksIn(assembly)).toEqual([["Box", { color: "#ff0000" }]]);
        expect(assembly.report.notes).toEqual([coloured]);
        expect(mirrored.report.notes).toEqual(["A placement that mirrors or scales its part was built into a part of its own, since a frame only moves and turns.", coloured]);
    });

    it("should scale the shapes and the placements from the file's unit into the documents'", () => {
        // Act
        const imported = occt.design.fromStructure({
            parts: [{ id: "cube", shape: boxText(2, 2, 2) }],
            placements: [{ name: "A", source: "cube" }, { name: "B", source: "cube", matrix: movedBy(10, 0, 0) }],
            millimetresPerUnit: 25.4,
            unit: Inputs.Base.unitOfLengthEnum.centimetre,
        });

        // Assert
        expect(imported.documents.map(document => document.units?.length)).toEqual(["cm", "cm"]);
        expect(rootOf(imported).components[1]?.at?.origin).toEqual([25.4, 0, 0]);
        const result = built(imported);
        expect(result.parts[0]?.volume).toBeCloseTo(5.08 ** 3, 5);
        release(result);
    });

    it("should build a mirrored placement into a part of its own, suppress a hidden one, and say so", () => {
        // Act
        const imported = occt.design.fromStructure({
            parts: [{ id: "box", name: "Box", shape: boxText(10, 4, 2, [5, 0, 0]) }],
            placements: [{ name: "Plain", source: "box" }, { name: "Mirrored", source: "box", matrix: MIRRORED }, { name: "Hidden", source: "box", hidden: true }],
        });

        // Assert
        expect(rootOf(imported).components.map(component => component.suppressed)).toEqual([undefined, undefined, true]);
        expect(imported.report.notes).toEqual([
            "A placement that mirrors or scales its part was built into a part of its own, since a frame only moves and turns.",
            "A hidden placement is suppressed.",
        ]);
    });

    it("should leave out a part whose shape cannot be read, keep one that is not valid, and name both", () => {
        // Arrange
        const whole = boxText(2, 2, 2);
        const openedByMovingACorner = whole.replace("\n1e-07\n-1 -1 1\n", "\n1e-07\n-1 -1 9\n");
        const parts = [
            { id: "good", name: "Good", shape: whole },
            { id: "cut", name: "Cut short", shape: whole.slice(0, whole.length / 2) },
            { id: "bytes", name: "Not a shape", shape: new Uint8Array([1, 2, 3, 4]) },
            { id: "faulty", name: "Faulty", shape: openedByMovingACorner },
        ];

        // Act
        const imported = occt.design.fromStructure({ parts, placements: parts.map(part => ({ name: part.name, source: part.id })) });

        // Assert
        expect(openedByMovingACorner).not.toBe(whole);
        expect(rootOf(imported).components.map(component => component.name)).toEqual(["Good", "Faulty"]);
        expect(imported.report.notes).toEqual([
            "2 parts were left out, since their shapes could not be read: \"Cut short\", \"Not a shape\".",
            "The shape of a part has faults, so later operations on it may fail: \"Faulty\".",
        ]);
    });

    it("should leave out a part the kernel cannot scale or mirror, and one whose numbers are no size, without losing the others", () => {
        // Arrange
        const good = { id: "good", name: "Good", shape: boxText(2, 2, 2) };
        const pinched = { id: "pinched", name: "Pinched", shape: pinchedText() };
        const numbered = (written: string): string => boxText(2, 2, 2).replace("\n1 -1 -1 -1 ", `\n1 ${written} -1 -1 `);
        const strange = ["nan", "-inf", "1e+12", "1e+100", "-1.#IND", "1000000000000", "1.e+100", ".1e101", "1.e100", "10000000000e14"].map(numbered).concat(numbered("nan").replace("\n1 nan", "\n1nan"))
            .map((shape, index) => ({ id: `strange${index}`, name: `Strange ${index}`, shape }));
        const sane = ["-1e+011", "-999999999999", "-1.", "-10e-1"].map((written, index) => ({ id: `sane${index}`, name: `Sane ${index}`, shape: numbered(written) }));
        const notesOf = (inputs: Partial<Inputs.OCCT.DesignFromStructureDto>): string[] => {
            const imported = occt.design.fromStructure({ parts: [good, pinched], placements: [{ name: "Good", source: "good" }, { name: "Pinched", source: "pinched" }], ...inputs });
            expect(partsIn(imported).map(part => part.meta?.name)).toContain("Good");
            return imported.report.notes;
        };

        // Act
        const scaled = notesOf({ millimetresPerUnit: 25.4 });
        const mirrored = notesOf({ placements: [{ source: "good" }, { source: "pinched", matrix: MIRRORED }, { source: "pinched" }] });
        const unsized = notesOf({ parts: [good, ...strange, ...sane], placements: [good, ...strange, ...sane].map(({ id, name }) => ({ name, source: id })) });

        // Assert
        expect(numbered("nan")).toContain("nan");
        const faulty = "The shape of a part has faults, so later operations on it may fail: \"Pinched\".";
        const lost = "A part was left out where it had to be scaled or mirrored, since its shape could not be: \"Pinched\".";
        expect(scaled).toEqual([faulty, lost]);
        expect(mirrored).toEqual([faulty, lost]);
        expect(unsized).toEqual([
            "11 parts were left out, since their shapes could not be read: \"Strange 0\", \"Strange 1\", \"Strange 2\", \"Strange 3\", \"Strange 4\" and 6 more.",
            "The shapes of 2 parts have faults, so later operations on them may fail: \"Sane 0\", \"Sane 1\".",
        ]);
    });

    it.each(["text", "binary"] as const)("should read a sound part whose bored wall lies on a surface without an end, from %s BREP", kind => {
        // Arrange
        const bored = boredBlock();
        const volume = occt.shapes.solid.getSolidVolume({ shape: bored });
        const asText = occt.io.saveShapeBrep({ shape: bored });
        const shape = kind === "text" ? asText : occt.io.saveShapeBrepBinary({ shape: bored });
        bored.delete();

        // Act
        const imported = occt.design.fromStructure({ parts: [{ id: "bored", name: "Bored", shape }], placements: [{ source: "bored" }] });

        // Assert
        expect(asText).toMatch(/\n10 \S+ \S+ -2e\+100 2e\+100\s*\n/);
        expect(imported.report.notes).toEqual([]);
        const result = built(imported);
        expect(result.parts.map(part => part.volume)).toEqual([expect.closeTo(volume, 6)]);
        release(result);
    });

    it("should leave out a part with a coordinate as far out as a surface without an end runs, beside one whose surface does", () => {
        // Arrange
        const bored = textOf(boredBlock());
        const numbered = (at: string, written: string): string => boxText(2, 2, 2).replace(`\n1 ${at} `, `\n1 ${written} `);
        const parts = [
            { id: "bored", name: "Bored", shape: bored },
            { id: "far", name: "Far", shape: numbered("-1 -1 -1", "2e+100 -1 -1") },
            { id: "both", name: "Both", shape: bored.replace(/\n1 -10 -5 /, "\n1 -2e+100 -5 ") },
            { id: "range", name: "Range", shape: bored.replace("-2e+100 2e+100", "-1e+100 2e+100") },
        ];

        // Act
        const imported = occt.design.fromStructure({ parts, placements: parts.map(({ id, name }) => ({ name, source: id })) });

        // Assert
        expect(new Set([boxText(2, 2, 2), ...parts.map(({ shape }) => shape)]).size).toBe(5);
        expect(partsIn(imported).map(part => part.meta?.name)).toEqual(["Bored"]);
        expect(imported.report.notes).toEqual(["3 parts were left out, since their shapes could not be read: \"Far\", \"Both\", \"Range\"."]);
    });

    it("should leave out a part scaled beyond any size, and one inside assemblies whose scales are too much together", () => {
        // Arrange
        const scaledBy = (factor: number): Inputs.Base.TransformMatrix => [factor, 0, 0, 0, 0, factor, 0, 0, 0, 0, factor, 0, 0, 0, 0, 1];
        const parts = [{ id: "box", name: "Box", shape: boxText(2, 2, 2) }, { id: "far", name: "Far", shape: boxText(2, 2, 2) }, { id: "near", name: "Near", shape: boxText(2, 2, 2) }];
        const assemblies = [{ id: "outer", name: "Outer", placements: [{ source: "box", matrix: scaledBy(1e8) }] }];
        const lost = (name: string): string => `A part was left out where it had to be scaled or mirrored, since its shape could not be: "${name}".`;

        // Act
        const once = occt.design.fromStructure({ parts, placements: [{ source: "near" }, { source: "far", matrix: scaledBy(BEYOND_SIZE / 100) }] });
        const together = occt.design.fromStructure({ parts, assemblies, placements: [{ source: "near", matrix: scaledBy(1e8) }, { source: "outer", matrix: scaledBy(1e8) }] });

        // Assert
        expect(once.report.notes).not.toContain(lost("Far"));
        expect(partsIn(once).map(part => part.meta?.name)).toEqual(["Near", "Far"]);
        expect(together.report.notes).toContain(lost("Box"));
        expect(partsIn(together).map(part => part.meta?.name)).toEqual(["Near"]);
    });

    it("should stop at a trap of the kernel instead of leaving out a part", () => {
        // Arrange
        const RuntimeError = Reflect.get(WebAssembly, "RuntimeError") as new (message: string) => Error;
        const trapped = (): never => { throw new RuntimeError("memory access out of bounds"); };
        const parts = [{ id: "good", shape: boxText(2, 2, 2) }, { id: "bad", shape: boxText(2, 2, 2) }];
        const importing = (): unknown => occt.design.fromStructure({ parts, placements: [{ source: "good" }, { source: "bad", matrix: MIRRORED }] });
        const caught = (): unknown => {
            try {
                return importing();
            } catch (error) {
                return error;
            } finally {
                vi.restoreAllMocks();
            }
        };

        // Act
        vi.spyOn(occt.io, "loadBrep").mockImplementation(trapped);
        const reading = caught();
        vi.spyOn(occ, "ShapeIsValid").mockImplementation(trapped);
        const checking = caught();
        vi.spyOn(occt.transforms, "transformByMatrix").mockImplementation(trapped);
        const mirroring = caught();

        // Assert
        expect([reading, checking, mirroring].map(error => error instanceof RuntimeError)).toEqual([true, true, true]);
    });

    it("should name many placements whose long names begin alike without slowing down", () => {
        // Act
        const imported = occt.design.fromStructure({ parts: [{ id: "bolt", shape: boxText(1, 1, 1) }], placements: Array.from({ length: MANY }, (_, index) => ({ source: "bolt", name: `${LONG_LABEL} ${index + 1}` })) });

        // Assert
        const ids = rootOf(imported).components.map(component => component.id);
        const base = "A_bolt_whose_label_is_longer_than_an_id_";
        expect([ids[0], ids[1], ids.at(-1)]).toEqual([base, `${base}_2`, `${base}_${MANY}`]);
        expect(new Set(ids).size).toBe(MANY);
    });

    it("should name the parts and assemblies that nothing places", () => {
        // Arrange
        const shape = boxText(1, 1, 1);
        const parts = [{ id: "placed", name: "Placed", shape }, { id: "loose", name: "Loose", shape }, { id: "held", name: "Held", shape }];
        const assemblies = [{ id: "lost", name: "Lost", placements: [{ source: "held" }] }];
        const notesOf = (inputs: Partial<Inputs.OCCT.DesignFromStructureDto>): string[] => occt.design.fromStructure({ parts, placements: [{ source: "placed" }], ...inputs }).report.notes;

        // Act
        const one = notesOf({ parts: parts.slice(0, 2) });
        const several = notesOf({ assemblies });

        // Assert
        expect(one).toEqual(["A part or assembly was left out, since nothing places it: \"Loose\"."]);
        expect(several).toEqual(["3 parts and assemblies were left out, since nothing places them: \"Loose\", \"Held\", \"Lost\"."]);
    });

    it("should leave out a binary shape whose numbers are no size, and keep a part whose check the kernel gives up on", () => {
        // Arrange
        const far = occt.shapes.edge.line({ start: [0, 0, 0], end: [1e16, 0, 0] });
        const bytes = occt.io.saveShapeBrepBinary({ shape: far });
        far.delete();
        vi.spyOn(occ, "ShapeIsValid").mockImplementation(() => { throw new Error("the check gave up"); });

        // Act
        const imported = occt.design.fromStructure({ parts: [{ id: "far", name: "Far", shape: bytes }, { id: "near", name: "Near", shape: boxBytes(2) }], placements: [{ source: "far" }, { source: "near" }] });

        // Assert
        expect(partsIn(imported).map(part => part.meta?.name)).toEqual(["Near"]);
        expect(imported.report.notes).toEqual(["A part was left out, since its shape could not be read: \"Far\".", "The shape of a part has faults, so later operations on it may fail: \"Near\"."]);
    });

    it("should refuse a structure none of whose shapes can be read, and one that places nothing", () => {
        // Act
        const unreadable = (): unknown => occt.design.fromStructure({ parts: [{ id: "a", shape: "no shape" }], placements: [{ source: "a" }] });
        const nothing = (): unknown => occt.design.fromStructure({ parts: [{ id: "a", shape: boxText(1, 1, 1) }], placements: [] });

        // Assert
        expect(unreadable).toThrow("None of the file's shapes could be read.");
        expect(nothing).toThrow("The file holds no shape to make a design document of.");
        expect(nothing).toThrow(InputError);
    });

    it("should give the same content and seed the same ids, and other content, another unit or another seed others", () => {
        // Arrange
        const shape = boxText(2, 2, 2);
        const idOf = (inputs: Partial<Inputs.OCCT.DesignFromStructureDto>): string => occt.design.fromStructure({ parts: [{ id: "a", shape }], placements: [{ source: "a" }], ...inputs }).root;

        // Act
        const first = idOf({});
        const others = [idOf({ seed: "copy" }), idOf({ parts: [{ id: "a", shape: boxText(3, 3, 3) }] }), idOf({ unit: Inputs.Base.unitOfLengthEnum.metre }), idOf({ millimetresPerUnit: 10 }), idOf({ parts: [{ id: "a", shape, color: "#ff0000" }] })];

        // Assert
        expect(idOf({ parts: [{ id: "a", shape: new TextEncoder().encode(shape) }] })).toBe(first);
        expect(new Set([first, ...others]).size).toBe(1 + others.length);
    });

    it("should refuse ids that repeat or lead nowhere, assemblies that place themselves, more parts than a design builds, and values that are not what they should be", () => {
        // Arrange
        const box = { id: "a", shape: boxText(1, 1, 1) };
        const chain = (levels: number): Models.OCCT.DesignStructureAssembly[] => Array.from({ length: levels }, (_, index) => ({ id: `level${index}`, placements: [{ source: index + 1 < levels ? `level${index + 1}` : "a" }] }));
        const doubling = (levels: number): Models.OCCT.DesignStructureAssembly[] => chain(levels).map(assembly => ({ ...assembly, placements: [...assembly.placements, ...assembly.placements] }));
        const refusal = (inputs: Partial<Inputs.OCCT.DesignFromStructureDto>): string => {
            try {
                occt.design.fromStructure({ parts: [box], placements: [{ source: "a" }], ...inputs });
            } catch (error) {
                expect(error).toBeInstanceOf(InputError);
                return (error as InputError).message;
            }
            return "accepted";
        };

        // Act
        const refusals = [
            refusal({ parts: [box, box] }),
            refusal({ assemblies: [{ id: "a", placements: [] }] }),
            refusal({ placements: [{ source: "b" }] }),
            refusal({ assemblies: [{ id: "x", placements: [{ source: "y" }] }, { id: "y", placements: [{ source: "x" }] }], placements: [{ source: "x" }] }),
            refusal({ assemblies: chain(DEEPEST + 1), placements: [{ source: "level0" }] }),
            refusal({ placements: [{ source: "a", matrix: movedBy(Number.NaN, 0, 0) }] }),
            refusal({ placements: [{ source: "a", matrix: movedBy(0, 1e300, 0) }] }),
            refusal({ placements: [{ source: "a", matrix: [1, 0, 0, 40, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] }),
            refusal({ placements: [{ source: "a", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2] }] }),
            refusal({ parts: [{ ...box, color: "red" }] }),
            refusal({ parts: [{ ...box, faces: [{ indexes: [0.5], color: "#ff0000" }] }] }),
            refusal({ parts: [{ ...box, color: "#ff0000", opacity: 2 }] }),
            refusal({ parts: [{ ...box, opacity: 0.5 }] }),
            refusal({ placements: [{ source: "a", opacity: 0.5 }] }),
            refusal({ parts: [{ ...box, faces: [JSON.parse("{\"indexes\":[0]}") as Models.OCCT.DesignStructureFaceColor] }] }),
            refusal({ millimetresPerUnit: 0 }),
            refusal({ assemblies: doubling(DOUBLINGS), placements: [{ source: "level0" }] }),
        ];

        // Assert
        expect(refusals).toEqual([
            "Two parts or assemblies have the id \"a\".",
            "Two parts or assemblies have the id \"a\".",
            "A placement names \"b\", which is no part or assembly here.",
            "The assembly \"x\" places itself through its levels.",
            `The assemblies nest more than ${DEEPEST} levels deep.`,
            "The matrix of a placement of \"a\" is 16 numbers below 1e15, column by column.",
            "The matrix of a placement of \"a\" is 16 numbers below 1e15, column by column.",
            "The matrix of a placement of \"a\" ends its columns with 0, 0, 0 and 1, the last column being where it stands.",
            "The matrix of a placement of \"a\" ends its columns with 0, 0, 0 and 1, the last column being where it stands.",
            "The colour of \"a\" is written `#rrggbb`, not \"red\".",
            "The faces of \"a\" are counted in whole numbers from 0.",
            "The opacity of \"a\" is a number from 0 to 1.",
            "The opacity of \"a\" needs a colour beside it.",
            "The opacity of \"a\" needs a colour beside it.",
            "The faces of \"a\" are listed with a colour.",
            "`millimetresPerUnit` is a number above 0.",
            "The file places more than 100,000 parts, more than a design builds; split it into smaller files.",
        ]);
        expect(refusal({ assemblies: chain(DEEPEST), placements: [{ source: "level0" }] })).toBe("accepted");
    });

    it("should name what is wrong with a value of the wrong kind", () => {
        // Arrange
        const box = { id: "a", shape: boxText(1, 1, 1) };
        const wrong = <T>(value: unknown): T => value as T;
        const refusal = (inputs: Partial<Inputs.OCCT.DesignFromStructureDto>): unknown => {
            try {
                return occt.design.fromStructure({ parts: [box], placements: [{ source: "a" }], ...inputs });
            } catch (error) {
                return error instanceof InputError ? [error.property, error.message] : error;
            }
        };

        // Act
        const refusals = [
            refusal({ parts: wrong([null]) }),
            refusal({ parts: wrong([{ shape: box.shape }]) }),
            refusal({ parts: wrong([{ ...box, name: 5 }]) }),
            refusal({ parts: wrong([{ id: "a" }]) }),
            refusal({ parts: wrong([{ ...box, faces: 7 }]) }),
            refusal({ parts: wrong([{ ...box, faces: [null] }]) }),
            refusal({ assemblies: wrong(["a"]) }),
            refusal({ assemblies: wrong([{ id: "b", placements: {} }]) }),
            refusal({ assemblies: wrong([{ id: "b", placements: [undefined] }]) }),
            refusal({ placements: wrong([{}]) }),
            refusal({ placements: wrong([{ source: "a", name: {} }]) }),
        ];

        // Assert
        expect(refusals).toEqual([
            ["parts", "Every part is an object with an `id`, a text."],
            ["parts", "Every part is an object with an `id`, a text."],
            ["parts", "The name of \"a\" is a text."],
            ["parts", "The shape of \"a\" is a BREP file, as text or bytes."],
            ["parts", "The faces of \"a\" are a list, each entry with a colour and the faces it counts."],
            ["parts", "The faces of \"a\" are a list, each entry with a colour and the faces it counts."],
            ["assemblies", "Every assembly is an object with an `id`, a text."],
            ["assemblies", "`placements` of \"b\" is a list."],
            ["assemblies", "Every placement is an object with a `source`, the id of what it places."],
            ["placements", "Every placement is an object with a `source`, the id of what it places."],
            ["placements", "The name of a placement of \"a\" is a text."],
        ]);
    });
});
