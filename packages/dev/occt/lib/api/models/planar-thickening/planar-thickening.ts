/**
 * What `operations.thickenPlanarShell` made of one face: its thickness, how its edges joined its
 * neighbours, and what became of its holes.
 */
export interface PlanarThickenedFace {
    /**
     * The face's position in the order the shape's faces are listed, from 0.
     */
    face: number;
    /**
     * The thickness the face was given, in model units.
     */
    thickness: number;
    /**
     * How many of its edges were mitred to a neighbour at an angle.
     */
    mitres: number;
    /**
     * How many of its edges were cut square to a coplanar neighbour.
     */
    squareCuts: number;
    /**
     * How many of its edges were free and walled square to the face.
     */
    walls: number;
    /**
     * How many of its holes became tunnels through the thickness.
     */
    tunnels: number;
    /**
     * The holes left out because their tunnel would cut a mitre or a side, as positions among the
     * face's holes, from 0.
     */
    closedHoles: number[];
}

/**
 * What `operations.thickenPlanarShellWithReport` made of each face, and how the pieces met.
 */
export interface PlanarThickeningReport {
    /**
     * One entry a face, in the order the shape's faces are listed.
     */
    faces: PlanarThickenedFace[];
    /**
     * How many corner faces close the solid where two pieces' corners at the end of a shared edge lie
     * apart, as at a free edge between faces of different thicknesses.
     */
    openCorners: number;
    /**
     * The distance below which two corners of the faces counted as one, in model units.
     */
    tolerance: number;
}

/**
 * The solid `operations.thickenPlanarShellWithReport` made, with its report.
 */
export interface ShapeWithPlanarThickeningReport<T> {
    /**
     * The solid, a compound of solids for faces in groups that share no edge, or a compound of one
     * solid a face.
     */
    shape: T;
    /**
     * What each face became, and how the pieces met.
     */
    report: PlanarThickeningReport;
}
