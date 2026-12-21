import type * as Models from "./models";
import type { FaceLook } from "./draw-appearance";
import type { ManifoldMeshAttributes } from "./draw-helper-types";

/**
 * The looks a solid is drawn in: the look of every part no pair names, or none for the plain face
 * color, and pairs of an original solid's id and the look of the part that came from it, the last
 * pair naming an id winning.
 * Experimental: its shape may still change.
 * @beta
 */
export interface SolidLooks {
    base: Models.OCCT.DesignBuiltAppearance | undefined;
    parts: readonly SolidPartLook[];
}

/**
 * The id of an original solid and the look of the part of a solid that came from it.
 * Experimental: its shape may still change.
 * @beta
 */
export interface SolidPartLook {
    originalID: number;
    look: Models.OCCT.DesignBuiltAppearance;
}

/**
 * Which original solid each run of a solid's triangles came from: where each run starts in the
 * triangles' indices, with or without a final end, and the id of each run's original.
 * Experimental: its shape may still change.
 * @beta
 */
export interface SolidRuns {
    runIndex?: ArrayLike<number> | undefined;
    runOriginalID?: ArrayLike<number> | undefined;
}

/**
 * The triangles of a solid that wear one look, with their own vertices, and the look, or none for
 * the plain face color.
 * Experimental: its shape may still change.
 * @beta
 */
export interface SolidLookMesh extends ManifoldMeshAttributes {
    look: FaceLook | undefined;
}

/**
 * Where the triangles of one look sit in a solid's mesh that holds every look: a start and a count
 * of its vertices and of its indices, and the look, or none for the plain face color.
 * Experimental: its shape may still change.
 * @beta
 */
export interface SolidLookSpan {
    look: FaceLook | undefined;
    vertexStart: number;
    vertexCount: number;
    indexStart: number;
    indexCount: number;
}

/**
 * A solid's mesh with the triangles of each look together, and where each look's triangles sit.
 * Experimental: its shape may still change.
 * @beta
 */
export interface LookedSolidMesh extends ManifoldMeshAttributes {
    looks: SolidLookSpan[];
}
