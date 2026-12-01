import type * as Inputs from "./inputs";
import type { DtoOf } from "./draw-document-options-types";

/**
 * A renderer's sheet drawing options, every default present: the colors of each kind of face of a
 * sheet metal part and of each side of its material, its edges' color and width, the color of the
 * edges where its bends meet its regions, and how its bend lines are drawn.
 * @beta
 */
export interface DrawSheetPieces {
    readonly edgeColour: string;
    readonly edgeWidth: number;
    readonly regionColour: string;
    readonly bendColour: string;
    readonly formedColour: string;
    readonly formColour: string;
    readonly wallColour: string | undefined;
    readonly insideColour: string | undefined;
    readonly outsideColour: string | undefined;
    readonly tangentEdgeColour: string;
    readonly drawBendLines: boolean;
    readonly bendLineKind: Inputs.OCCT.sheetMetalBendLineEnum;
    readonly bendLineColour: string;
    readonly bendLineWidth: number;
}

/**
 * A renderer's sheet drawing options with the meshing precision of the shape options under them, which
 * how far the bend lines stand off the part is read from.
 * @beta
 */
export interface DrawSheetLines extends DrawSheetPieces {
    readonly precision: number;
}

/**
 * The face color of the shapes a list drawn with sheet options holds besides its sheet metal parts.
 * @beta
 */
export interface SheetFaceColour {
    readonly faceColour: string;
}

/**
 * The class of a renderer's sheet drawing options, whose defaults fill what a caller leaves out; a
 * renderer's `Inputs.Draw` namespace holds it.
 * @beta
 */
export interface SheetOptionClasses {
    readonly DrawOcctSheetOptions: DtoOf<DrawSheetPieces>;
}

/**
 * The resolved piece the sheet option class gives.
 * @beta
 */
export interface SheetPieces {
    readonly DrawOcctSheetOptions: DrawSheetPieces;
}

/**
 * A sheet metal part as drawing reads it: the kernel shape, the roles of the operation that made it
 * and the record its looks and bend lines are read from.
 * @beta
 */
export interface DrawableSheetPart {
    readonly shape: Inputs.OCCT.TopoDSShapePointer;
    readonly roles: Record<string, number[]>;
    readonly record: string;
}
