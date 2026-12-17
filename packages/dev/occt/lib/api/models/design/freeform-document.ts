import type { DesignFaceReference, DesignFeatureBase, DesignJoin, DesignNumber, DesignPoint } from "./document";

/**
 * How smoothly a reshaped face meets the faces around it: `position` keeps its edges where they are,
 * `tangent` also keeps its slope across them, and `curvature` also its bending.
 */
export type DesignSurfaceContinuity = "position" | "tangent" | "curvature";

/**
 * The continuity of each side of a freeform face's control net where it differs from the feature's
 * `continuity`: `uStart` and `uEnd` are the net's first and last rows, `vStart` and `vEnd` its first
 * and last columns.
 */
export interface DesignFreeformSides {
    uStart?: DesignSurfaceContinuity;
    uEnd?: DesignSurfaceContinuity;
    vStart?: DesignSurfaceContinuity;
    vEnd?: DesignSurfaceContinuity;
}

/**
 * One move of a freeform face: the control point at row and column `at` of the refined net moves by
 * the vector `by`.
 */
export interface DesignFreeformMove {
    at: [DesignNumber, DesignNumber];
    by: DesignPoint;
}

/**
 * A net a freeform face was refined through before its own `degree` and `counts`: the degree along U
 * and V to raise the net to, and the number of rows and columns to refine it to, each left as the
 * net had it when left out.
 * @beta
 */
export interface DesignFreeformRefinement {
    degree?: [DesignNumber, DesignNumber];
    counts?: [DesignNumber, DesignNumber];
}

/**
 * Shapes the face `face` names on `body` by moving the control points of its surface.
 * The surface is read as a NURBS net whose rows are numbered
 * along U and whose columns along V. `degree` is the degree to raise it to along U and V ([3, 3] when
 * left out) and `counts` the number of rows and columns to refine it to (the raised net's own when
 * left out); neither changes the surface's shape, and neither lowers the net, so a value below the
 * net's own keeps it. Each of `moves` shifts one control point of that net. The rows and columns
 * `continuity` holds at each side (`tangent` when left out) stay where they are, so the face keeps its
 * edges and meets the faces around it as smoothly; `sides` sets a side apart. A surface that closes
 * on itself along U or V, as a cylinder's wall does around its axis, has no sides along it and holds
 * nothing there. The face must cover its whole surface, with no hole or cut trimming it, and the
 * faces of a sheet body are not reshaped this way. A move is an offset of a point of the refined net,
 * so it carries over when the face upstream changes size. `refinedThrough` lists, oldest first, the
 * nets the face was refined through before `degree` and `counts`: each is raised and refined from the
 * one before, so points added after some were moved can carry those moves and keep the face's shape
 * exactly. The face keeps its names and is also named `face`; every other face keeps its names.
 */
export interface DesignFreeformFaceFeature extends DesignFeatureBase {
    type: "freeformFace";
    body: string;
    face: DesignFaceReference;
    continuity?: DesignSurfaceContinuity;
    sides?: DesignFreeformSides;
    degree?: [DesignNumber, DesignNumber];
    counts?: [DesignNumber, DesignNumber];
    refinedThrough?: DesignFreeformRefinement[];
    moves?: DesignFreeformMove[];
}

/**
 * An edge of a subdivision cage held sharp: the edge between the points with ids `a` and `b`, and how
 * many levels of subdivision it stays sharp for, from 0 to 10, 10 keeping it sharp at every level.
 * A `subd` feature's faces follow a sharpness of at most 5, or 6 when a face of its cage has other
 * than four sides, and of 10; one between is refused.
 * @beta
 */
export interface DesignSubdCrease {
    a: string;
    b: string;
    sharpness: DesignNumber;
}

/**
 * The plane a subdivision cage is meant to be mirror symmetric about, through `origin` and facing along
 * `normal`.
 * @beta
 */
export interface DesignSubdSymmetry {
    origin: DesignPoint;
    normal: DesignPoint;
}

/**
 * A subdivision cage, as `subd.create` makes one, with numbers or expressions for its coordinates:
 * `points`, and `faces` as positions in `points` running counterclockwise seen from outside, each
 * face of three points or more. `pointIds` and `faceIds` name them (`p0`, `f0` and so on when left
 * out), `creases` hold edges sharp, `corners` lists the ids of points the surface passes through,
 * `tags` are named sets of face ids, and `symmetry` is carried along for the tools that edit the cage.
 * @beta
 */
export interface DesignSubdCage {
    points: DesignPoint[];
    faces: number[][];
    pointIds?: string[];
    faceIds?: string[];
    creases?: DesignSubdCrease[];
    corners?: string[];
    tags?: Record<string, string[]>;
    symmetry?: DesignSubdSymmetry;
}

/**
 * Makes a body of the smooth surface a subdivision cage gives: a solid when the cage closes on
 * itself, or a surface body when it has a border. `continuity` is how smoothly its faces meet,
 * `tangent` when left out or `position`, and `levels` how many times the cage is subdivided first,
 * the fewest the continuity and the creases need when left out. Bodies and joins as for `extrude`;
 * a cage with a border only starts a body. Each face is named by the tags holding the cage face it
 * follows, or `surface` when none does, and from that face's id, also from its corner quad's id
 * (`"f3.0"`) when some face of the cage is not four-sided. Its faces are shaped by moving the
 * cage's points, never by a freeform face.
 * @beta
 */
export interface DesignSubdFeature extends DesignFeatureBase {
    type: "subd";
    cage: DesignSubdCage;
    continuity?: "position" | "tangent";
    levels?: DesignNumber;
    body?: string;
    join?: DesignJoin;
}
