import type { Base } from "../../inputs";

/**
 * The faces of one layer pair of a sheet: the inside layer and the outside layer, each as face
 * indexes in the order `shapes.face.getFaces` numbers them.
 */
export interface SheetRecordFaces {
    /**
     * The faces on the inside layer.
     */
    inside: number[];
    /**
     * The faces on the outside layer, a thickness away.
     */
    outside: number[];
}

/**
 * A flat region of a sheet: one of the flat areas its bends join.
 */
export interface SheetRecordRegion {
    /**
     * The region's name, unique among the record's regions and formed regions.
     */
    id: string;
    /**
     * The name of the feature that made the region.
     */
    feature: string;
    /**
     * The region's frame: its origin on the plane of the inside face, its normal through the
     * material toward the outside face.
     */
    frame: Base.Frame;
    /**
     * The region's inside and outside faces.
     */
    faces: SheetRecordFaces;
}

/**
 * A line in space: a point on it and its direction.
 */
export interface SheetRecordAxis {
    /**
     * A point on the line.
     */
    origin: Base.Point3;
    /**
     * The line's direction.
     */
    direction: Base.Vector3;
}

/**
 * The faces of one bend: its concave and convex faces and its faces at the two ends of its span.
 */
export interface SheetRecordBendFaces {
    /**
     * The concave faces.
     */
    inner: number[];
    /**
     * The convex faces.
     */
    outer: number[];
    /**
     * The faces at the two ends of the span.
     */
    ends: number[];
}

/**
 * The bend allowance a bend was made with.
 */
export interface SheetRecordAllowance {
    /**
     * Where the neutral layer lies: a share of the thickness from the concave face.
     */
    kFactor: number;
}

/**
 * A bend of a sheet: the band that joins two regions, turning about an axis.
 */
export interface SheetRecordBend {
    /**
     * The bend's name, unique among the record's bends.
     */
    id: string;
    /**
     * The name of the feature that made the bend.
     */
    feature: string;
    /**
     * The two regions the bend joins, in the order it was built: the one that stayed, then the one
     * that moved.
     */
    regions: [string, string];
    /**
     * The bend's axis, its direction along the span.
     */
    axis: SheetRecordAxis;
    /**
     * Where the bend starts and ends along its axis, measured from the axis' origin.
     */
    span: [number, number];
    /**
     * How far the bend turns from flat, in degrees.
     */
    angle: number;
    /**
     * Which way the bend turns: `up`, toward the side the first region's inside face looks at, or
     * `down`.
     */
    direction: "up" | "down";
    /**
     * The radius of the concave face; for a conical bend, at the start of its span.
     */
    innerRadius: number;
    /**
     * A conical bend's inner radius at the end of its span. Left out for a bend of one radius.
     */
    innerRadiusEnd?: number;
    /**
     * How each end of the span is cut: `square` or `helical`.
     */
    ends: ["square" | "helical", "square" | "helical"];
    /**
     * The bend's faces.
     */
    faces: SheetRecordBendFaces;
    /**
     * The K-factor the bend was made with, when its shape or its settings name one.
     */
    allowance?: SheetRecordAllowance;
}

/**
 * Two regions of a sheet that meet without a bend: a rip's gap, or a closed corner's butt, overlap
 * or underlap.
 */
export interface SheetRecordSeam {
    /**
     * The seam's name, unique among the record's seams.
     */
    id: string;
    /**
     * The name of the feature that made the seam.
     */
    feature: string;
    /**
     * How the two regions meet.
     */
    kind: "rip" | "butt" | "overlap" | "underlap";
    /**
     * The two regions that meet.
     */
    regions: [string, string];
    /**
     * The gap left between them, in model units.
     */
    gap: number;
}

/**
 * A form stamped into a sheet, such as a louver, a dimple or a bead.
 */
export interface SheetRecordForm {
    /**
     * The form's name, unique among the record's forms.
     */
    id: string;
    /**
     * The name of the feature that made the form.
     */
    feature: string;
    /**
     * What the form is, such as `louver`.
     */
    kind: string;
    /**
     * Where the form sits.
     */
    at: Base.Frame;
    /**
     * The form's faces.
     */
    faces: number[];
}

/**
 * One segment of a formed region's profile: a line's start and end, or an arc's start, the point
 * halfway along it and its end.
 */
export type SheetRecordSegment = [Base.Point3, Base.Point3] | [Base.Point3, Base.Point3, Base.Point3];

/**
 * A formed region of a sheet: a smooth region ruled between two profiles, neither flat nor a bend.
 */
export interface SheetRecordFormed {
    /**
     * The formed region's name, unique among the record's regions and formed regions.
     */
    id: string;
    /**
     * The name of the feature that made it.
     */
    feature: string;
    /**
     * Its inside and outside faces, the inside layer on the side the profiles curve toward.
     */
    faces: SheetRecordFaces;
    /**
     * The two profiles it is ruled between, segment by segment: segment `i` of one to segment `i`
     * of the other.
     */
    profiles: [SheetRecordSegment[], SheetRecordSegment[]];
}

/**
 * What a sheet metal part is made of, as the `record` of a `SheetPart` holds it once parsed: its
 * regions, bends, seams, forms and formed regions by name, each with its faces as `shapes.face.getFaces`
 * numbers them.
 */
export interface SheetRecord {
    /**
     * The record's format, 1.
     */
    version: number;
    /**
     * The sheet's thickness, in model units.
     */
    thickness: number;
    /**
     * The sheet's settings, which later operations inherit unless they give their own.
     */
    settings: Record<string, unknown>;
    /**
     * The flat regions.
     */
    regions: SheetRecordRegion[];
    /**
     * The bends joining them.
     */
    bends: SheetRecordBend[];
    /**
     * The regions that meet without a bend.
     */
    seams: SheetRecordSeam[];
    /**
     * The stamped forms.
     */
    forms: SheetRecordForm[];
    /**
     * The formed regions. Left out when the sheet has none.
     */
    formed?: SheetRecordFormed[];
}
