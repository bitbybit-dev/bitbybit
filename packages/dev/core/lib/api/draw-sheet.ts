import { isRecord, resolveDto } from "@bitbybit-dev/base";
import type { DtoConstructor } from "@bitbybit-dev/base";
import type { DeclaringEvery } from "./draw-document-options-types";
import type { DrawableSheetPart, DrawSheetLines, DrawSheetPieces, SheetFaceColour, SheetOptionClasses, SheetPieces } from "./draw-sheet-types";
import type * as Inputs from "./inputs";

/**
 * The properties only sheet drawing options carry; options holding any of them draw a sheet metal
 * part in its looks.
 * @beta
 */
export const SHEET_OPTION_KEYS = ["regionColour", "bendColour", "formedColour", "formColour", "wallColour", "insideColour", "outsideColour", "tangentEdgeColour", "drawBendLines", "bendLineKind", "bendLineColour", "bendLineWidth"] as const;

/**
 * Whether a value is a sheet metal part as drawing reads it: a kernel shape reference with the
 * `roles` of the operation that made it and its `record` text.
 * @param value - The value to check
 * @returns True for a sheet metal part
 * @beta
 */
export function isDrawableSheetPart(value: unknown): value is DrawableSheetPart {
    return isRecord(value) && isRecord(value["shape"]) && value["shape"]["type"] === "occ-shape" && typeof value["record"] === "string" && isRecord(value["roles"]);
}

/**
 * The options the shapes of a list drawn with sheet options are drawn with when they are not sheet
 * metal parts: the sheet options, edges and all, with the region color as their face color.
 * @param options - The shape options with the sheet's settings over them
 * @returns A new object holding the options for those shapes
 * @beta
 */
export function sheetPlainOptionsOf<S extends DrawSheetPieces>(options: S): S & SheetFaceColour {
    return { ...options, faceColour: options.regionColour };
}

/**
 * Whether drawing options are sheet drawing options, as `draw.optionsOcctSheet` makes them: an
 * object that gives any of `SHEET_OPTION_KEYS`.
 * @param options - The drawing options as the caller gave them
 * @returns True for sheet drawing options
 * @beta
 */
export function isSheetDrawOptions(options: unknown): boolean {
    return isRecord(options) && SHEET_OPTION_KEYS.some(key => options[key] !== undefined);
}

/**
 * Lays a renderer's sheet drawing options over its shape options, so a sheet metal part is drawn by
 * the code that draws a shape with its appearance: the sheet options left out take their defaults,
 * its edge color and width before the shape options' own, and every other shape option is the
 * shape options' for the same call.
 * @param shape - The renderer's shape options for the same call, every default filled, laid under the result
 * @param options - The sheet drawing options as the caller gave them
 * @param classes - The renderer's sheet options class, as its `Inputs.Draw` holds it
 * @returns A new object holding the shape options with the sheet's settings over them
 * @beta
 */
export function sheetDrawOptionsOf<S extends object, C extends SheetOptionClasses>(shape: S, options: unknown, classes: C & DeclaringEvery<C, SheetPieces>): S & DrawSheetPieces {
    const sheet = resolveDto(classes.DrawOcctSheetOptions as DtoConstructor<DrawSheetPieces>, options);
    const given = (colour: string | undefined): string | undefined => colour === "" ? undefined : colour;
    return { ...shape, ...sheet, wallColour: given(sheet.wallColour), insideColour: given(sheet.insideColour), outsideColour: given(sheet.outsideColour) };
}

/**
 * The inputs of `occt.fabrication.sheetMetal.colorByKind` that give a sheet metal part the looks its drawing
 * options ask for, edges colored as the options color them.
 * @param part - The sheet metal part to draw
 * @param drawing - The sheet drawing options, every default present
 * @returns The inputs, the part as given
 * @beta
 */
export function sheetLooksInputsOf(part: DrawableSheetPart, drawing: DrawSheetPieces): Record<string, unknown> {
    return {
        part,
        regionColor: drawing.regionColour,
        bendColor: drawing.bendColour,
        formedColor: drawing.formedColour,
        formColor: drawing.formColour,
        wallColor: drawing.wallColour,
        insideColor: drawing.insideColour,
        outsideColor: drawing.outsideColour,
        edgeColor: drawing.edgeColour,
        tangentEdgeColor: drawing.tangentEdgeColour,
    };
}

const BEND_LINE_LIFT_PER_THICKNESS = 0.1;
const BEND_LINE_LIFT_PER_PRECISION = 2;

/**
 * The inputs of `occt.fabrication.sheetMetal.bendLines` for the bend lines a sheet metal part's drawing options
 * ask for, lifted off the part by a tenth of the sheet's thickness or twice the meshing precision,
 * whichever is more: a curved face is drawn as flat facets up to the precision off its true surface,
 * and a lift of the thickness's order also clears the depth buffer's steps when the camera is far,
 * so neither hides a line lying on the part.
 * @param part - The sheet metal part to draw
 * @param drawing - The sheet drawing options, every default present, with the meshing precision
 * @returns The inputs, the part as given
 * @beta
 */
export function sheetLinesInputsOf(part: DrawableSheetPart, drawing: DrawSheetLines): Record<string, unknown> {
    const lift = Math.max(thicknessIn(part.record) * BEND_LINE_LIFT_PER_THICKNESS, drawing.precision * BEND_LINE_LIFT_PER_PRECISION);
    return { part, kind: drawing.bendLineKind, lift: Number.isFinite(lift) && lift > 0 ? lift : 0 };
}

function thicknessIn(record: string): number {
    try {
        const parsed: unknown = JSON.parse(record);
        const thickness = isRecord(parsed) ? parsed["thickness"] : undefined;
        return typeof thickness === "number" && Number.isFinite(thickness) && thickness > 0 ? thickness : 0;
    } catch {
        return 0;
    }
}

/**
 * The shape options a sheet metal part's bend lines are drawn with: no faces, no vertices, labels,
 * arrows or iso curves, and their edges in the bend lines' color and width, as the wire color too, so
 * a wire color the drawing defaults carry, which lines drawn without faces would take, does not.
 * @param options - The shape options with the sheet's settings over them
 * @returns A new object holding the options for the bend lines
 * @beta
 */
export function sheetLinesDrawOptionsOf<S extends DrawSheetPieces>(options: S): S {
    return {
        ...options,
        drawFaces: false,
        drawEdges: true,
        drawVertices: false,
        drawEdgeIndexes: false,
        drawFaceIndexes: false,
        drawIsoCurves: false,
        edgeArrowSize: 0,
        edgeColour: options.bendLineColour,
        wireColour: options.bendLineColour,
        edgeContrast: undefined,
        edgeWidth: options.bendLineWidth,
        edgeOpacity: 1,
    };
}

/**
 * Whether a value a worker hands back is a list of OCCT kernel shape references, such as the wires
 * of `occt.fabrication.sheetMetal.bendLines`.
 * @param value - The value to check
 * @returns True for a list whose every item is a kernel shape reference
 * @beta
 */
export function isShapeReferences(value: unknown): value is Inputs.OCCT.TopoDSShapePointer[] {
    return Array.isArray(value) && value.every(item => isRecord(item) && item["type"] === "occ-shape");
}
