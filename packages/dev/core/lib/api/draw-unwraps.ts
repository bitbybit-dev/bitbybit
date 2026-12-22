import type * as Inputs from "./inputs";
import type * as Models from "./models";
import type { LookMeshSource } from "./draw-appearance";
import { looksOfFaces, WHITE } from "./draw-face-looks";
import { unwrapsOfLooks } from "./draw-look-maps";

/**
 * The sets of faces that appearances of one shape need laid flat together, each once: one for every
 * look that draws images under an `unwrap` mapping. Mesh the shape with them as `unwraps` and hand
 * the mesh to `lookedMeshOf` or `lookMeshesOf`, or to `designGlbOf`; a mesh without them lays such a
 * look as `box` does.
 * Experimental: what it takes and returns may still change.
 * @param appearances - The appearances the shape is drawn in, one or several, such as a design's variants
 * @returns The sets, empty when no look is laid by `unwrap`
 * @beta
 */
export function lookUnwrapsOf(appearances: readonly (Models.OCCT.DesignBuiltAppearance | undefined)[]): Inputs.OCCT.UnwrapFacesDto[] {
    const sets = appearances.flatMap(appearance => appearance === undefined ? [] : [...unwrapsOfLooks(looksOfFaces(appearance, WHITE)).values()]);
    return [...new Map(sets.map(set => [set.id, set])).values()];
}

/**
 * What `shapesToMeshes` and `shapesToMeshBuffers` take to lay flat the faces the looks of several
 * shapes need: `unwraps` with one list per appearance, or nothing when no look is laid by `unwrap`.
 * Experimental: what it takes and returns may still change.
 * @param appearances - The appearance of each shape, in the order of the shapes
 * @returns An object to spread into the inputs
 * @beta
 */
export function lookUnwrapsInputsOf(appearances: readonly (Models.OCCT.DesignBuiltAppearance | undefined)[]): Pick<Inputs.OCCT.ShapesToMeshesDto<unknown>, "unwraps"> {
    const unwraps = appearances.map(appearance => lookUnwrapsOf([appearance]));
    return unwraps.some(sets => sets.length > 0) ? { unwraps } : {};
}

/**
 * Whether a mesh holds the layout of every set of faces an appearance needs laid flat together, as
 * `lookUnwrapsOf` names them.
 * Experimental: what it takes and returns may still change.
 * @param mesh - The mesh
 * @param appearance - The appearance the mesh is drawn in
 * @returns True when nothing is missing, so also for a look that needs none
 * @beta
 */
export function holdsLookUnwraps(mesh: Pick<LookMeshSource, "unwraps">, appearance: Models.OCCT.DesignBuiltAppearance | undefined): boolean {
    return lookUnwrapsOf([appearance]).every(({ id }) => mesh.unwraps?.some(unwrapped => unwrapped.id === id) === true);
}
