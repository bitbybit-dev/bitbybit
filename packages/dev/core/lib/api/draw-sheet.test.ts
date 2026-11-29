import { describe, it, expect } from "vitest";
import * as Inputs from "./inputs";
import { isDrawableSheetPart, isSheetDrawOptions, isShapeReferences, sheetDrawOptionsOf, sheetLinesDrawOptionsOf, sheetLinesInputsOf, sheetLooksInputsOf, sheetPlainOptionsOf } from "./draw-sheet";
import type { DrawableSheetPart } from "./draw-sheet-types";

class SheetOptions {
    regionColour?: string | undefined = "#ffffff";
    bendColour?: string | undefined = "#9fb8d6";
    formedColour?: string | undefined = "#c6d2e0";
    formColour?: string | undefined = "#ff4400";
    wallColour?: string | undefined;
    insideColour?: string | undefined;
    outsideColour?: string | undefined;
    edgeColour?: string | undefined = "#5f6773";
    edgeWidth?: number | undefined = 1;
    tangentEdgeColour?: string | undefined = "#5f6773";
    drawBendLines?: boolean | undefined = false;
    bendLineKind?: Inputs.OCCT.sheetMetalBendLineEnum | undefined = Inputs.OCCT.sheetMetalBendLineEnum.insideTangents;
    bendLineColour?: string | undefined = "#ff6a00";
    bendLineWidth?: number | undefined = 2;
}

const classes = { DrawOcctSheetOptions: SheetOptions };
const shape = { precision: 0.01, drawFaces: true, drawEdges: true, edgeColour: "#ffffff", edgeWidth: 2, faceColour: "#ff0000", drawVertices: true, drawFaceIndexes: true, edgeArrowSize: 3, edgeOpacity: 0.5 };
const part: DrawableSheetPart = { shape: { hash: 7, type: "occ-shape" }, roles: { end: [3] }, record: "{}" };

describe("drawing a sheet metal part in its looks", () => {

    it("should take options that give any of the sheet's own settings for sheet options, and none else", () => {
        // Act
        const results = [{ bendColour: "#000000" }, { drawBendLines: false }, { wallColour: "" }, { insideColour: "#00aa00" }, { outsideColour: "" }, { edgeColour: "#000000", edgeWidth: 1 }, { bendColour: undefined }, undefined, null, [], "options"].map(isSheetDrawOptions);

        // Assert
        expect(results).toEqual([true, true, true, true, true, false, false, false, false, false, false]);
    });

    it("should lay the sheet's defaults over the shape options, its edge color and width first, and keep every other shape option", () => {
        // Act
        const options = sheetDrawOptionsOf(shape, { bendColour: "#000000" }, classes);

        // Assert
        expect(options).toEqual({ ...shape, ...new SheetOptions(), bendColour: "#000000", wallColour: undefined });
        expect([options.edgeColour, options.edgeWidth, options.precision, options.faceColour]).toEqual(["#5f6773", 1, 0.01, "#ff0000"]);
    });

    it("should keep the shape options the caller gave beside the sheet's, and read an empty wall color as none", () => {
        // Act
        const options = sheetDrawOptionsOf({ ...shape, precision: 0.05 }, { precision: 0.05, edgeWidth: 3, wallColour: "" }, classes);

        // Assert
        expect([options.precision, options.edgeWidth, options.wallColour]).toEqual([0.05, 3, undefined]);
    });

    it("should read an empty side color as none and ask the worker for the sides' colors in its own words", () => {
        // Arrange
        const drawing = sheetDrawOptionsOf(shape, { insideColour: "#00aa00", outsideColour: "" }, classes);

        // Act
        const inputs = sheetLooksInputsOf(part, drawing);

        // Assert
        expect([drawing.insideColour, drawing.outsideColour]).toEqual(["#00aa00", undefined]);
        expect(inputs).toStrictEqual({ part, regionColor: "#ffffff", bendColor: "#9fb8d6", formedColor: "#c6d2e0", formColor: "#ff4400", wallColor: undefined, insideColor: "#00aa00", outsideColor: undefined, edgeColor: "#5f6773", tangentEdgeColor: "#5f6773" });
    });

    it("should ask the worker for the looks in its own words, the part as given", () => {
        // Arrange
        const drawing = sheetDrawOptionsOf(shape, { wallColour: "#333333" }, classes);

        // Act
        const inputs = sheetLooksInputsOf(part, drawing);

        // Assert
        expect(inputs).toEqual({ part, regionColor: "#ffffff", bendColor: "#9fb8d6", formedColor: "#c6d2e0", formColor: "#ff4400", wallColor: "#333333", edgeColor: "#5f6773", tangentEdgeColor: "#5f6773" });
        expect(inputs["part"]).toBe(part);
    });

    it("should ask the worker for the bend lines of the kind the options give, lifted by twice the precision off a part whose record gives no thickness", () => {
        // Arrange
        const drawing = sheetDrawOptionsOf(shape, { bendLineKind: Inputs.OCCT.sheetMetalBendLineEnum.outsideCenter }, classes);

        // Act
        const inputs = sheetLinesInputsOf(part, drawing);

        // Assert
        expect(inputs).toEqual({ part, kind: Inputs.OCCT.sheetMetalBendLineEnum.outsideCenter, lift: 0.02 });
    });

    it.each([
        ["a tenth of the thickness, when that is more than twice the precision", 2, 0.01, 0.2],
        ["twice the precision, when that is more than a tenth of the thickness", 0.5, 0.1, 0.2],
    ])("should lift the bend lines off the part by %s", (_, thickness, precision, lift) => {
        // Arrange
        const thick: DrawableSheetPart = { ...part, record: JSON.stringify({ version: 1, thickness }) };
        const drawing = sheetDrawOptionsOf({ ...shape, precision }, {}, classes);

        // Act
        const inputs = sheetLinesInputsOf(thick, drawing);

        // Assert
        expect(inputs["lift"]).toBeCloseTo(lift, 12);
    });

    it.each([
        ["text that is not JSON", "not a record"],
        ["a thickness that is not a positive number", JSON.stringify({ thickness: -3 })],
    ])("should lift the bend lines by twice the precision off a part whose record is %s", (_, record) => {
        // Arrange
        const drawing = sheetDrawOptionsOf(shape, {}, classes);

        // Act
        const inputs = sheetLinesInputsOf({ ...part, record }, drawing);

        // Assert
        expect(inputs["lift"]).toBeCloseTo(0.02, 12);
    });

    it("should draw the bend lines as edges alone, in their color and width", () => {
        // Arrange
        const drawing = sheetDrawOptionsOf(shape, { bendLineColour: "#00ff00", bendLineWidth: 4 }, classes);

        // Act
        const options = sheetLinesDrawOptionsOf(drawing);

        // Assert
        expect(options).toMatchObject({ drawFaces: false, drawEdges: true, drawVertices: false, drawEdgeIndexes: false, drawFaceIndexes: false, drawIsoCurves: false, edgeArrowSize: 0, edgeColour: "#00ff00", wireColour: "#00ff00", edgeContrast: undefined, edgeWidth: 4, edgeOpacity: 1, precision: 0.01 });
        expect(drawing.edgeColour).toBe("#5f6773");
    });

    it("should take a kernel shape with roles and a record for a sheet metal part, and nothing that lacks either", () => {
        // Act
        const results = [part, { ...part, record: 3 }, { ...part, roles: undefined }, { shape: part.shape }, { ...part, shape: { hash: 7, type: "manifold-shape" } }, null].map(isDrawableSheetPart);

        // Assert
        expect(results).toEqual([true, false, false, false, false, false]);
    });

    it("should draw a plain shape beside sheet metal parts in the region color, with the sheet's edges", () => {
        // Arrange
        const drawing = sheetDrawOptionsOf(shape, { regionColour: "#eeeeee" }, classes);

        // Act
        const options = sheetPlainOptionsOf(drawing);

        // Assert
        expect([options.faceColour, options.edgeColour, options.edgeWidth]).toEqual(["#eeeeee", "#5f6773", 1]);
        expect(drawing.faceColour).toBe("#ff0000");
    });

    it("should take a list of kernel shape references, and nothing else, as the bend lines a worker hands back", () => {
        // Act
        const results = [[], [{ hash: 1, type: "occ-shape" }], [{ hash: 1, type: "manifold-shape" }], [null], {}, undefined].map(isShapeReferences);

        // Assert
        expect(results).toEqual([true, true, false, false, false, false]);
    });
});
