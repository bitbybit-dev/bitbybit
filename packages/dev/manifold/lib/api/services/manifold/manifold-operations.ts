import * as Inputs from "../../inputs";
import type * as Manifold3D from "manifold-3d";
import type { BaseBitByBit } from "@bitbybit-dev/base";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../../resolved-inputs";
import { asNewOriginal } from "../as-new-original";
import { hullNearOrigin } from "../hull-near-origin";
import { mergeOpenEdges } from "../merge-open-edges";
import { meshDataWithUvs, positionsOf, uvsOf } from "../mesh-data";
import { expectFirstNormalChannel } from "../normal-channel";
import { withTolerance } from "../solid-tolerance";

/**
 * Changing Manifold solids beyond booleans: wrapping them in a convex hull, slicing and projecting
 * them into cross-sections, refining and smoothing their meshes, simplifying them, composing and
 * decomposing them, and computing normals and curvature into vertex property channels. A property
 * channel is one number per vertex stored on the mesh, such as the three channels of a normal.
 * Every method returns a new solid.
 */
export class ManifoldOperations {

    private manifold: Manifold3D.ManifoldToplevel;
    private base: BaseBitByBit;

    constructor(wasm: Manifold3D.ManifoldToplevel, base: BaseBitByBit) {
        this.manifold = wasm;
        this.base = base;
    }

    /**
     * Wraps a solid in its convex hull, the smallest shape without dents that contains it, like
     * shrink-wrap pulled tight over it.
     * @param inputs - The solid
     * @returns The convex hull
     * @group hulls
     * @shortname convex hull
     * @drawable true
     * @example
     * ```typescript
     * const wrapped = await bitbybit.manifold.manifold.operations.hull({ manifold: shape });
     * ```
     */
    hull(inputs: Inputs.Manifold.ManifoldDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        return asNewOriginal(inputs.manifold.hull());
    }

    /**
     * Wraps points, solids or a mix of both in one convex hull, the smallest shape without dents
     * that contains them all.
     * @param inputs - The points and solids to wrap
     * @returns The convex hull
     * @group hulls
     * @shortname hull points
     * @drawable true
     * @example
     * ```typescript
     * const wrapped = await bitbybit.manifold.manifold.operations.hullPoints({ points: [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]] });
     * ```
     */
    hullPoints(inputs: Inputs.Manifold.HullPointsDto<(Inputs.Base.Point3 | Manifold3D.Manifold)[]>): Manifold3D.Manifold {
        return asNewOriginal(hullNearOrigin(this.manifold, inputs.points));
    }

    /**
     * Cuts a solid with a plane parallel to the XY plane at the given Z height and returns the flat
     * section as a cross-section.
     *
     * A height at the bottom of the solid's bounding box gives its bottom faces; a height at the
     * top gives an empty cross-section.
     * @param inputs - The solid and the Z height of the cut
     * @returns The section as a cross-section
     * @group cross sections
     * @shortname slice
     * @drawable true
     * @example
     * ```typescript
     * const section = await bitbybit.manifold.manifold.operations.slice({ manifold: sphere, height: 2 });
     * ```
     */
    slice(inputs: Inputs.Manifold.SliceDto<Manifold3D.Manifold>): Manifold3D.CrossSection {
        const resolved = resolveDto(Inputs.Manifold.SliceDto, inputs) as Resolved.Manifold.SliceDto<Manifold3D.Manifold>;
        return resolved.manifold.slice(resolved.height);
    }

    /**
     * Flattens a solid onto the XY plane and returns its outline as a cross-section, like its
     * shadow under a light straight above.
     * @param inputs - The solid
     * @returns The outline as a cross-section
     * @group cross sections
     * @shortname project
     * @drawable true
     * @example
     * ```typescript
     * const shadow = await bitbybit.manifold.manifold.operations.project({ manifold: shape });
     * ```
     */
    project(inputs: Inputs.Manifold.ManifoldDto<Manifold3D.Manifold>): Manifold3D.CrossSection {
        return inputs.manifold.project();
    }

    /**
     * Gives a solid a new tolerance, the rounding error it is allowed to carry, and simplifies its
     * mesh when the tolerance grows.
     *
     * Triangles thinner than the tolerance are treated as degenerate and removed. Moving the solid
     * keeps its tolerance and scaling stretches it along. A boolean takes the finest tolerance of its
     * solids, so set it on each of them.
     * @param inputs - The solid and the tolerance in model units
     * @returns The solid with the new tolerance
     * @group basic
     * @shortname set tolerance
     * @drawable false
     * @example
     * ```typescript
     * const coarser = await bitbybit.manifold.manifold.operations.setTolerance({ manifold: shape, tolerance: 0.01 });
     * ```
     */
    setTolerance(inputs: Inputs.Manifold.ManifoldRefineToleranceDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldRefineToleranceDto, inputs) as Resolved.Manifold.ManifoldRefineToleranceDto<Manifold3D.Manifold>;
        return withTolerance(resolved.manifold, resolved.tolerance);
    }

    /**
     * Reserves a run of `count` unique mesh ids and returns the first, for marking sets of
     * triangles that can be found again after later operations.
     *
     * Assign them to a mesh's `runOriginalID` before building a solid from it, for instance to keep
     * several materials apart.
     * @param inputs - How many ids to reserve
     * @returns The first of the reserved ids; the rest follow in sequence
     * @group basic
     * @shortname reserve id
     * @drawable false
     * @example
     * ```typescript
     * const firstId = await bitbybit.manifold.manifold.operations.reserveIds({ count: 2 });
     * ```
     */
    reserveIds(inputs: Inputs.Manifold.CountDto): number {
        const { Manifold } = this.manifold;
        return Manifold.reserveIDs(inputs.count);
    }

    /**
     * Makes a copy of a solid that counts as a new original, so the copy can carry its own vertex
     * properties, such as a different UV mapping, and be told apart from what it was built from.
     *
     * Coplanar faces are merged and the edges between them collapsed on the way; keep the mesh
     * route instead when those edges must stay.
     * @param inputs - The solid
     * @returns The copy marked as an original
     * @group basic
     * @shortname as original
     * @drawable true
     * @example
     * ```typescript
     * const original = await bitbybit.manifold.manifold.operations.asOriginal({ manifold: shape });
     * ```
     */
    asOriginal(inputs: Inputs.Manifold.ManifoldDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        return inputs.manifold.asOriginal();
    }

    /**
     * Packs several solids into one, the inverse of `decompose`.
     *
     * Solids that overlap are fused, as a boolean union would; solids kept apart stay separate
     * pieces of the one result.
     * @param inputs - The solids to pack together
     * @returns One solid holding all of them
     * @group composition
     * @shortname compose
     * @drawable true
     * @example
     * ```typescript
     * const packed = await bitbybit.manifold.manifold.operations.compose({ manifolds: [cube, sphere] });
     * ```
     */
    compose(inputs: Inputs.Manifold.ManifoldsDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const { Manifold } = this.manifold;
        return Manifold.union(inputs.manifolds);
    }

    /**
     * Splits a solid into its separate, unconnected pieces, the inverse of `compose`.
     *
     * A solid that is all one piece comes back as a list of one copy.
     * @param inputs - The solid
     * @returns The separate pieces
     * @group composition
     * @shortname decompose
     * @drawable true
     * @example
     * ```typescript
     * const pieces = await bitbybit.manifold.manifold.operations.decompose({ manifold: packed });
     * ```
     */
    decompose(inputs: Inputs.Manifold.ManifoldDto<Manifold3D.Manifold>): Manifold3D.Manifold[] {
        return inputs.manifold.decompose();
    }

    /**
     * Computes a normal for every vertex from the mesh and stores it in the first three property
     * channels, in place of what they held.
     *
     * Edges sharper than `minSharpAngle`, in degrees, keep separate normals on each side and stay
     * crisp; at 0 every triangle keeps its own normal. Flat faces of several triangles stay flat.
     * @param inputs - The solid, the first normal channel and the sharp angle in degrees
     * @returns The solid with normals stored
     * @group adjustments
     * @shortname calculate normals
     * @drawable true
     * @example
     * ```typescript
     * const withNormals = await bitbybit.manifold.manifold.operations.calculateNormals({ manifold: shape, normalIdx: 0, minSharpAngle: 60 });
     * ```
     */
    calculateNormals(inputs: Inputs.Manifold.CalculateNormalsDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.CalculateNormalsDto, inputs) as Resolved.Manifold.CalculateNormalsDto<Manifold3D.Manifold>;
        expectFirstNormalChannel(resolved.normalIdx);
        return resolved.manifold.calculateNormals(resolved.minSharpAngle);
    }

    /**
     * Computes how strongly the surface bends at every vertex and stores it in property channels:
     * Gaussian curvature at `gaussianIdx`, mean curvature at `meanIdx`.
     *
     * Curvature is the inverse of the bending radius, positive where the surface is convex and
     * negative where it is concave; an index below 0 skips that channel.
     * @param inputs - The solid and the two channels to store into
     * @returns The solid with curvature stored
     * @group adjustments
     * @shortname calculate curvature
     * @drawable true
     * @example
     * ```typescript
     * const withCurvature = await bitbybit.manifold.manifold.operations.calculateCurvature({ manifold: shape, gaussianIdx: 0, meanIdx: 1 });
     * ```
     */
    calculateCurvature(inputs: Inputs.Manifold.CalculateCurvatureDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.CalculateCurvatureDto, inputs) as Resolved.Manifold.CalculateCurvatureDto<Manifold3D.Manifold>;
        return resolved.manifold.calculateCurvature(resolved.gaussianIdx, resolved.meanIdx);
    }

    /**
     * Adds triangles to a smoothed solid until every point of its mesh lies within `tolerance` of
     * the smooth surface, so tightly curved regions get more triangles than flat ones.
     *
     * Only a solid that was smoothed with `smoothOut` or `smoothByNormals` changes; any other comes
     * back as a copy.
     * @param inputs - The solid and the tolerance in model units
     * @returns The refined solid
     * @group adjustments
     * @shortname refine to tolerance
     * @drawable true
     * @example
     * ```typescript
     * const finer = await bitbybit.manifold.manifold.operations.refineToTolerance({ manifold: smoothed, tolerance: 0.01 });
     * ```
     */
    refineToTolerance(inputs: Inputs.Manifold.ManifoldRefineToleranceDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldRefineToleranceDto, inputs) as Resolved.Manifold.ManifoldRefineToleranceDto<Manifold3D.Manifold>;
        return resolved.manifold.refineToTolerance(resolved.tolerance);
    }

    /**
     * Adds triangles to a solid by splitting every edge into pieces of roughly the given length,
     * adding inner vertices to keep the triangles even.
     *
     * On a solid smoothed with `smoothOut` or `smoothByNormals` the new vertices move onto the
     * smooth surface; otherwise the surface stays as it is.
     * @param inputs - The solid and the target edge length in model units
     * @returns The refined solid
     * @group adjustments
     * @shortname refine to length
     * @drawable true
     * @example
     * ```typescript
     * const finer = await bitbybit.manifold.manifold.operations.refineToLength({ manifold: smoothed, length: 0.5 });
     * ```
     */
    refineToLength(inputs: Inputs.Manifold.ManifoldRefineLengthDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldRefineLengthDto, inputs) as Resolved.Manifold.ManifoldRefineLengthDto<Manifold3D.Manifold>;
        return resolved.manifold.refineToLength(resolved.length);
    }

    /**
     * Adds triangles to a solid by splitting every edge into `number` pieces; with 2, each triangle
     * becomes four.
     *
     * On a solid smoothed with `smoothOut` or `smoothByNormals` the new vertices move onto the
     * smooth surface; otherwise the new triangles stay flat.
     * @param inputs - The solid and how many pieces to split each edge into
     * @returns The refined solid
     * @group adjustments
     * @shortname refine
     * @drawable true
     * @example
     * ```typescript
     * const finer = await bitbybit.manifold.manifold.operations.refine({ manifold: smoothed, number: 2 });
     * ```
     */
    refine(inputs: Inputs.Manifold.ManifoldRefineDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldRefineDto, inputs) as Resolved.Manifold.ManifoldRefineDto<Manifold3D.Manifold>;
        return resolved.manifold.refine(resolved.number);
    }

    /**
     * Marks a solid for smoothing by working out tangents from its triangles, so a later `refine`
     * or `refineToLength` bends the new triangles into a smooth surface.
     *
     * Edges sharper than `minSharpAngle`, in degrees, stay sharp; from 90 on, square edges go round
     * too and the shape swells past its flat faces. The solid keeps its vertex properties.
     * @param inputs - The solid and the sharp angle in degrees
     * @returns The solid with smoothing tangents
     * @group adjustments
     * @shortname smooth out
     * @drawable true
     * @example
     * ```typescript
     * const smoothed = await bitbybit.manifold.manifold.operations.smoothOut({ manifold: cube, minSharpAngle: 60 });
     * const rounded = await bitbybit.manifold.manifold.operations.refineToLength({ manifold: smoothed, length: 0.5 });
     * ```
     */
    smoothOut(inputs: Inputs.Manifold.ManifoldSmoothOutDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldSmoothOutDto, inputs) as Resolved.Manifold.ManifoldSmoothOutDto<Manifold3D.Manifold>;
        if (resolved.minSmoothness !== 0) {
            throw new InputError(`Manifold no longer rounds the edges it keeps sharp, so minSmoothness must be 0, got ${resolved.minSmoothness}; raise minSharpAngle to smooth more edges`, "minSmoothness");
        }
        const smoothed = this.smoothedByAngle(resolved.manifold, resolved.minSharpAngle);
        if (resolved.manifold.numProp() === 0) {
            return smoothed;
        }
        try {
            return this.withTangentsOf(smoothed, resolved.manifold);
        } finally {
            smoothed.delete();
        }
    }

    /**
     * Marks a solid for smoothing using the normals stored in its vertex properties, so a later
     * `refine` or `refineToLength` bends the new triangles into a smooth surface.
     *
     * It reads the first three channels, where `calculateNormals` stores them; where the normals on a
     * vertex disagree the edge stays sharp.
     * @param inputs - The solid and the first normal channel
     * @returns The solid with smoothing tangents
     * @group adjustments
     * @shortname smooth by normals
     * @drawable true
     * @example
     * ```typescript
     * const smoothed = await bitbybit.manifold.manifold.operations.smoothByNormals({ manifold: withNormals, normalIdx: 0 });
     * ```
     */
    smoothByNormals(inputs: Inputs.Manifold.ManifoldSmoothByNormalsDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldSmoothByNormalsDto, inputs) as Resolved.Manifold.ManifoldSmoothByNormalsDto<Manifold3D.Manifold>;
        expectFirstNormalChannel(resolved.normalIdx);
        return resolved.manifold.smoothByNormals();
    }

    /**
     * Removes vertices from a solid's mesh while keeping every surface within `tolerance` of where
     * it was, to cut the triangle count.
     *
     * The result keeps a subset of the original vertices; the solid's own tolerance value stays
     * unchanged.
     * @param inputs - The solid and how far surfaces may move, in model units
     * @returns The simplified solid
     * @group adjustments
     * @shortname simplify
     * @drawable true
     * @example
     * ```typescript
     * const lighter = await bitbybit.manifold.manifold.operations.simplify({ manifold: shape, tolerance: 0.05 });
     * ```
     */
    simplify(inputs: Inputs.Manifold.ManifoldSimplifyDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        return inputs.manifold.simplify(inputs.tolerance);
    }

    /**
     * Rewrites the vertex properties of a solid with a function that receives each vertex's
     * position and old properties and fills in the new ones.
     *
     * `numProp` sets how many properties each vertex has afterwards, so channels can be added or
     * dropped; reading past the old count or writing past the new one is undefined.
     * @param inputs - The solid, the new property count and the function that fills the properties
     * @returns The solid with the new properties
     * @group adjustments
     * @shortname set properties
     * @drawable true
     * @example
     * ```typescript
     * const colored = await bitbybit.manifold.manifold.operations.setProperties({
     *     manifold: shape,
     *     numProp: 3,
     *     propFunc: (newProp, position) => { newProp[0] = position[0]; newProp[1] = position[1]; newProp[2] = position[2]; },
     * });
     * ```
     */
    setProperties(inputs: Inputs.Manifold.ManifoldSetPropertiesDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldSetPropertiesDto, inputs) as Resolved.Manifold.ManifoldSetPropertiesDto<Manifold3D.Manifold>;
        return resolved.manifold.setProperties(resolved.numProp, resolved.propFunc);
    }

    /**
     * Lays texture coordinates on a solid and stores them, with normals, in its vertex properties.
     *
     * Each vertex then carries a position, a normal, then u and v. Booleans keep them, and a part
     * that carries none gets zeros. Mappings lay them as `mesh.mappedMesh` does, in the system
     * `manifold.settings` sets.
     * @param inputs - The solid, the mapping and where the image goes
     * @returns The solid with normals and texture coordinates
     * @group adjustments
     * @shortname set uvs
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const textured = await bitbybit.manifold.manifold.operations.setUvs({ manifold: shape, mapping: Bit.Inputs.Base.uvMappingEnum.box, size: [10, 10] });
     * ```
     */
    setUvs(inputs: Inputs.Manifold.ManifoldSetUvsDto<Manifold3D.Manifold>): Manifold3D.Manifold {
        const resolved = resolveDto(Inputs.Manifold.ManifoldSetUvsDto, inputs) as Resolved.Manifold.ManifoldSetUvsDto<Manifold3D.Manifold>;
        const source = resolved.manifold.getMesh();
        const uvs = uvsOf(source);
        const laid = this.base.mesh.mappedMesh({
            mesh: { positions: Array.from(positionsOf(source)), indices: Array.from(source.triVerts), ...(uvs === undefined ? {} : { uvs }) },
            mapping: resolved.mapping,
            frame: resolved.frame,
            size: resolved.size,
            rotation: resolved.rotation,
            offset: resolved.offset,
            angle: resolved.angle,
        });
        const mesh = new this.manifold.Mesh({
            ...meshDataWithUvs(laid.positions, laid.normals!, laid.uvs!, laid.indices),
            runIndex: source.runIndex,
            runOriginalID: source.runOriginalID,
            runTransform: source.runTransform,
            faceID: source.faceID,
        });
        mergeOpenEdges(mesh);
        return new this.manifold.Manifold(mesh);
    }

    private smoothedByAngle(solid: Manifold3D.Manifold, minSharpAngle: number): Manifold3D.Manifold {
        const shaded = solid.calculateNormals(minSharpAngle);
        try {
            return shaded.smoothByNormals();
        } finally {
            shaded.delete();
        }
    }

    private withTangentsOf(smoothed: Manifold3D.Manifold, solid: Manifold3D.Manifold): Manifold3D.Manifold {
        const mesh = solid.getMesh64();
        mesh.halfedgeTangent = smoothed.getMesh64().halfedgeTangent;
        const tangential = new this.manifold.Manifold(mesh);
        try {
            return tangential.withPrecision(solid.getPrecision());
        } finally {
            tangential.delete();
        }
    }
}
