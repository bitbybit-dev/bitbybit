import type { SheetFeatureType, SheetFlowFeature } from "./sheet-types";

/** The feature types that start a sheet body. */
export const SHEET_STARTS: readonly SheetFeatureType[] = ["sheetPlate", "sheetContour", "sheetLoft", "sheetSweep"];

/** The feature types that change a sheet body. */
export const SHEET_CHANGES: readonly SheetFeatureType[] = [
    "sheetFlange", "sheetHem", "sheetBend", "sheetLance", "sheetJoin", "sheetCloseCorner", "sheetRip", "sheetTab", "sheetCut", "sheetRoundCorners", "sheetForm", "sheetGusset",
];

const SHEET_TYPES = new Set<string>([...SHEET_STARTS, ...SHEET_CHANGES]);

/** Whether a feature type is one of the sheet features. */
export function isSheetType(type: unknown): type is SheetFeatureType {
    return typeof type === "string" && SHEET_TYPES.has(type);
}

/** Whether a feature type starts a sheet body. */
export function isSheetStart(type: unknown): boolean {
    return typeof type === "string" && (SHEET_STARTS as readonly string[]).includes(type);
}

/**
 * Whether the body a feature writes is a sheet body after it, given whether it was one before: a
 * sheet feature keeps it one (a start makes one), and so do a transform and a mirror that keeps no
 * original, which move the record with the shape; every other feature leaves a body no record
 * describes.
 */
export function keepsSheet(feature: SheetFlowFeature, wasSheet: boolean): boolean {
    if (isSheetStart(feature.type)) {
        return true;
    }
    if (isSheetType(feature.type) || feature.type === "transform") {
        return wasSheet;
    }
    return feature.type === "mirror" && feature.keepOriginal === false && wasSheet;
}

/**
 * Whether the body a feature writes may be a sheet body after it, read from the document alone: when
 * the feature keeps it one, and when it was one and the feature may be suppressed, since a suppressed
 * feature leaves its body as it was.
 */
export function maySheet(feature: SheetFlowFeature, wasSheet: boolean): boolean {
    return keepsSheet(feature, wasSheet) || (wasSheet && feature.suppressed !== undefined && !isSheetStart(feature.type));
}

/** Why a body that is not a sheet body cannot take a sheet feature. */
export const NOT_A_SHEET = "is not a sheet body: a sheet body starts with sheetPlate, sheetContour, sheetLoft or sheetSweep, and stays one through sheet features, transform and a mirror with keepOriginal false, while any other feature ends it";
