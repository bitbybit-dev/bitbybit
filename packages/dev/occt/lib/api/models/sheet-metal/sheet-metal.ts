import type { Base } from "../../inputs";
import type { DesignBuiltAppearance } from "../design/build";
import type { ShapeWithRoles } from "../parts/parts";

/**
 * A sheet metal part: a solid of one thickness whose flat regions are joined by bends, with the
 * record every later sheet metal operation reads. Each operation takes a part and returns a new
 * one; the part it was given stays as it was.
 */
export interface SheetPart<T> extends ShapeWithRoles<T> {
    /**
     * The solid.
     */
    shape: T;
    /**
     * The faces the operation that made the part added, by role, such as a flange's `end` and
     * `reliefs`: for each role, the indexes of its faces as `shapes.face.getFaces` numbers them, in
     * ascending order.
     */
    roles: Record<string, number[]>;
    /**
     * Each flat region's frame, by the region's name: its origin on the plane of the inside face, its
     * normal through the material toward the outside face.
     */
    frames: Record<string, Base.Frame>;
    /**
     * The sheet's record as JSON text: its thickness, its settings, and its regions, bends, seams and
     * forms by name, each with its faces as `shapes.face.getFaces` numbers them. The next operation
     * reads it; parse it to look inside.
     */
    record: string;
    /**
     * How the part is drawn, its faces grouped by kind, when `fabrication.sheetMetal.colorByKind` gave it one. An
     * operation reads no appearance and returns its part without one, since it numbers the faces anew.
     */
    appearance?: DesignBuiltAppearance;
}

/**
 * What `fabrication.sheetMetal.check` found: whether a part and its record still make a sheet of one
 * thickness, and why not.
 */
export interface SheetCheckReport {
    /**
     * True when the part is one valid solid that its record describes, and nothing has been added to
     * or taken from its layers.
     */
    isSheet: boolean;
    /**
     * Each reason the part is not a sheet, one sentence each, naming the region, bend or face; a
     * record that no longer matches the shape is the one problem.
     */
    problems: string[];
    /**
     * Notes that leave it a sheet, such as a bend tighter than the sheet's `minimumRadius`.
     */
    warnings: string[];
}
