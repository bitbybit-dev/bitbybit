import type { Base } from "../../inputs";
import type { SurfaceTypeName } from "./debug-info";

/**
 * The surface of a face as a NURBS surface, read by `shapes.face.nurbsSurfaceOf`: the surface, the
 * kind of surface the face lay on before any conversion, and whether the face covers the whole of
 * it. Experimental: the shape may still change.
 * @beta
 */
export interface FaceNurbsSurface {
    /**
     * The surface. A direction in which it closes on itself as smoothly as it runs elsewhere, such
     * as around a cylinder that was converted whole, is marked periodic and lists its control
     * points once; weights are given only when they are not all equal.
     */
    surface: Base.NurbsSurface;
    /**
     * The kind of surface the face lay on before any conversion: `bspline` when it was read as it
     * is, `plane`, `cylinder` or another kind when it was converted.
     */
    kind: SurfaceTypeName;
    /**
     * Whether the face covers the whole of the surface, its boundary running along the surface's
     * four sides. Only such a face can be given a new surface with `shapes.face.replaceSurface`; a
     * face with a hole or cut out of a larger surface reads false.
     */
    untrimmed: boolean;
}

/**
 * A face rebuilt through points sampled on another face, with how far it strays from that face.
 * Experimental: the shape may still change.
 * @beta
 */
export interface RefittedFace<T> {
    /** The rebuilt face. */
    face: T;
    /**
     * The largest distance found from points of the original face to the rebuilt one, measured on
     * a grid twice as fine as the one the face was rebuilt through, so it counts the points between
     * the samples too.
     */
    deviation: number;
}
