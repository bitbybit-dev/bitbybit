import * as Inputs from "../../inputs";
import type * as Resolved from "../../resolved-inputs";
import { resolveDto } from "../../kernel-calls";
import { subdAddressesOnGrid, subdFrameAt, subdFramesAt, subdFramesAtPoints, subdPointAt, subdPointsAt, subdUvsAt } from "../helpers/subd/address";
import { subdMap, subdMapEvaluated } from "../helpers/subd/compile";
import { subdLimitNormals, subdLimitPoints, subdToMesh } from "../helpers/subd/limit";
import { subdNurbsPatches } from "../helpers/subd/patches";

/**
 * Finds the smooth surface a subdivision cage stands for: as a triangle mesh at a chosen level,
 * as the surface points, normals and frames of the cage's own points, as points and frames at
 * surface addresses, as NURBS patches a CAD kernel can join into a shell, and as a compiled map
 * that redraws the mesh fast while the cage's points move.
 * Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class SubdLimit {

    /**
     * Meshes the smooth surface of a subdivision cage: every face is split into four `level` times,
     * creases and corners kept, and each point is then moved onto the surface.
     *
     * Each point's normal comes from the triangles around it, weighted by their areas. A cage with
     * texture coordinates gives them too, its points doubled along the seams.
     * @param inputs - The cage and the level
     * @returns The triangle mesh, with a normal for each point, and texture coordinates when the cage has them
     * @group evaluate
     * @shortname to mesh
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ width: 4, height: 2, length: 2 });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    toMesh(inputs: Inputs.Subd.SubdLevelDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Subd.SubdLevelDto, inputs) as Resolved.Subd.SubdLevelDto;
        return subdToMesh(resolved.cage, resolved.level);
    }

    /**
     * Finds where each point of a subdivision cage lands on its smooth surface, in the order of the
     * cage's points.
     *
     * The result does not depend on the level, except near creases that relax after a few levels,
     * which a higher level follows more closely.
     * @param inputs - The cage and the level
     * @returns One point on the surface per cage point
     * @group evaluate
     * @shortname limit points
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const onSurface = bitbybit.subd.limit.limitPoints({ cage, level: 2 });
     * ```
     */
    limitPoints(inputs: Inputs.Subd.SubdLevelDto): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.Subd.SubdLevelDto, inputs) as Resolved.Subd.SubdLevelDto;
        return subdLimitPoints(resolved.cage, resolved.level);
    }

    /**
     * Finds the unit normal of the smooth surface where each point of a subdivision cage lands on
     * it, in the order of the cage's points.
     *
     * The normals are those of the mesh at the level, each from the triangles around the point
     * weighted by their areas.
     * @param inputs - The cage and the level
     * @returns One unit normal per cage point
     * @group evaluate
     * @shortname limit normals
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.sphere({ radius: 2 });
     * const normals = bitbybit.subd.limit.limitNormals({ cage, level: 3 });
     * ```
     */
    limitNormals(inputs: Inputs.Subd.SubdLevelDto): Inputs.Base.Vector3[] {
        const resolved = resolveDto(Inputs.Subd.SubdLevelDto, inputs) as Resolved.Subd.SubdLevelDto;
        return subdLimitNormals(resolved.cage, resolved.level);
    }

    /**
     * Finds the point at a surface address: a face id, or a corner quad id such as `f3.0` for a face
     * that is not four-sided, and `u` and `v` from 0 to 1 across it.
     *
     * The point lies on the mesh `toMesh` gives at the same level, which follows the smooth surface
     * more closely as the level rises.
     * @param inputs - The address, the cage and the level
     * @returns The point on the surface
     * @group address
     * @shortname point at
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const point = bitbybit.subd.limit.pointAt({ cage, address: { face: "f0", u: 0.5, v: 0.5 }, level: 3 });
     * ```
     */
    pointAt(inputs: Inputs.Subd.SubdAddressDto): Inputs.Base.Point3 {
        const resolved = resolveDto(Inputs.Subd.SubdAddressDto, inputs) as Resolved.Subd.SubdAddressDto;
        return subdPointAt(resolved.cage, resolved.address, resolved.level);
    }

    /**
     * Finds the frame at a surface address: the point as its origin, the unit normal, and a unit
     * direction square to it that follows `u` across the face.
     *
     * The frame is taken on the mesh `toMesh` gives at the same level.
     * @param inputs - The address, the cage and the level
     * @returns The frame at the point
     * @group address
     * @shortname frame at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.torus({});
     * const frame = bitbybit.subd.limit.frameAt({ cage, address: { face: "f5", u: 0.25, v: 0.75 }, level: 3 });
     * ```
     */
    frameAt(inputs: Inputs.Subd.SubdAddressDto): Inputs.Base.Frame {
        const resolved = resolveDto(Inputs.Subd.SubdAddressDto, inputs) as Resolved.Subd.SubdAddressDto;
        return subdFrameAt(resolved.cage, resolved.address, resolved.level);
    }

    /**
     * Finds the points at many surface addresses at once, in the order of the addresses, meshing the
     * cage only once.
     * @param inputs - The addresses, the cage and the level
     * @returns One point per address
     * @group address
     * @shortname points at
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const addresses = bitbybit.subd.limit.addressesOnGrid({ cage, count: 3 });
     * const points = bitbybit.subd.limit.pointsAt({ cage, addresses, level: 3 });
     * ```
     */
    pointsAt(inputs: Inputs.Subd.SubdAddressesDto): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.Subd.SubdAddressesDto, inputs) as Resolved.Subd.SubdAddressesDto;
        return subdPointsAt(resolved.cage, resolved.addresses, resolved.level);
    }

    /**
     * Finds the texture coordinates at many surface addresses at once, in the order of the
     * addresses: what the smooth surface carries there from the cage's `uvs`.
     *
     * The coordinates are read on the mesh `toMesh` gives at the same level. An address on a seam
     * reads the coordinates of the face it names. A cage without texture coordinates is refused.
     * @param inputs - The addresses, the cage and the level
     * @returns One [u, v] pair per address
     * @group address
     * @shortname uvs at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.cage({
     *     points: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
     *     faces: [[0, 3, 2, 1]],
     *     uvs: { coordinates: [[0, 0], [1, 0], [1, 1], [0, 1]] },
     * });
     * const uvs = bitbybit.subd.limit.uvsAt({ cage, addresses: [{ face: "f0", u: 0.5, v: 0.5 }], level: 3 });
     * ```
     */
    uvsAt(inputs: Inputs.Subd.SubdAddressesDto): Inputs.Base.Point2[] {
        const resolved = resolveDto(Inputs.Subd.SubdAddressesDto, inputs) as Resolved.Subd.SubdAddressesDto;
        return subdUvsAt(resolved.cage, resolved.addresses, resolved.level);
    }

    /**
     * Finds the frames at many surface addresses at once, in the order of the addresses, meshing the
     * cage only once.
     * @param inputs - The addresses, the cage and the level
     * @returns One frame per address
     * @group address
     * @shortname frames at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.sphere({ radius: 2 });
     * const addresses = bitbybit.subd.limit.addressesOnGrid({ cage, faces: ["f0", "f1"], count: 2 });
     * const frames = bitbybit.subd.limit.framesAt({ cage, addresses, level: 3 });
     * ```
     */
    framesAt(inputs: Inputs.Subd.SubdAddressesDto): Inputs.Base.Frame[] {
        const resolved = resolveDto(Inputs.Subd.SubdAddressesDto, inputs) as Resolved.Subd.SubdAddressesDto;
        return subdFramesAt(resolved.cage, resolved.addresses, resolved.level);
    }

    /**
     * Finds the frame where each named cage point lands on the smooth surface, in the order of the
     * ids, meshing the cage only once.
     *
     * Each frame's origin is the point's place on the mesh `toMesh` gives at the same level, its
     * normal the surface normal there, and its direction follows `u` across the earliest face that
     * holds the point.
     * @param inputs - The point ids, the cage and the level
     * @returns One frame per point id
     * @group address
     * @shortname frames at points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const frames = bitbybit.subd.limit.framesAtPoints({ cage, ids: ["p0", "p7"], level: 3 });
     * ```
     */
    framesAtPoints(inputs: Inputs.Subd.SubdPointFramesDto): Inputs.Base.Frame[] {
        const resolved = resolveDto(Inputs.Subd.SubdPointFramesDto, inputs) as Resolved.Subd.SubdPointFramesDto;
        return subdFramesAtPoints(resolved.cage, resolved.ids, resolved.level);
    }

    /**
     * Gives surface addresses on an even grid over faces of a subdivision cage: `count` by `count`
     * on each four-sided face, and on each corner quad of the other faces, at the middles of the
     * grid's cells.
     * @param inputs - The cage, the faces to cover and the number of places along each side
     * @returns The addresses, face by face
     * @group address
     * @shortname addresses on grid
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.cylinder({});
     * const addresses = bitbybit.subd.limit.addressesOnGrid({ cage, count: 4 });
     * const points = bitbybit.subd.limit.pointsAt({ cage, addresses, level: 3 });
     * ```
     */
    addressesOnGrid(inputs: Inputs.Subd.SubdGridDto): Inputs.Base.SurfaceAddress[] {
        const resolved = resolveDto(Inputs.Subd.SubdGridDto, inputs) as Resolved.Subd.SubdGridDto;
        return subdAddressesOnGrid(resolved.cage, resolved.faces, resolved.count);
    }

    /**
     * Turns the smooth surface of a subdivision cage into bicubic NURBS patches and their seams, one
     * per four-sided face or, when some face has another number of sides, per corner quad.
     *
     * They are that surface exactly except near points where other than four faces meet, held
     * points and crease ends, where they come close. `occt.shapes.shell.fromNurbsPatches` joins them
     * into one shell.
     * @param inputs - The cage, the continuity and the levels
     * @returns The patches, the seams, the face and corner quad each patch covers, and the patches of texture coordinates when the cage has them
     * @group convert
     * @shortname to nurbs patches
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ width: 4, height: 2, length: 2 });
     * const network = bitbybit.subd.limit.toNurbsPatches({ cage });
     * const first = network.patches[0];
     * ```
     */
    toNurbsPatches(inputs: Inputs.Subd.SubdNurbsPatchesDto): Inputs.Base.SubdPatches {
        const resolved = resolveDto(Inputs.Subd.SubdNurbsPatchesDto, inputs) as Resolved.Subd.SubdNurbsPatchesDto;
        return subdNurbsPatches(resolved.cage, resolved.continuity, resolved.levels);
    }

    /**
     * Compiles a subdivision cage into a map from its points to the points of its mesh at a level,
     * so a cage whose points move, its faces, creases and corners staying, is redrawn fast with
     * `evaluate`.
     * @param inputs - The cage and the level
     * @returns The compiled map, with the triangles of its mesh
     * @group preview
     * @shortname compile
     * @drawable false
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ widthSpans: 3, heightSpans: 3, lengthSpans: 3 });
     * const map = bitbybit.subd.limit.compile({ cage, level: 3 });
     * ```
     */
    compile(inputs: Inputs.Subd.SubdLevelDto): Inputs.Base.SubdMap {
        const resolved = resolveDto(Inputs.Subd.SubdLevelDto, inputs) as Resolved.Subd.SubdLevelDto;
        return subdMap(resolved.cage, resolved.level);
    }

    /**
     * Applies a compiled map to cage points given as one flat list, writing the mesh positions and
     * then their unit normals into the output array, which is filled in place when given.
     * @param inputs - The map, the cage points as x, y and z in turn, and the array to fill
     * @returns The filled array, positions first and normals after
     * @group preview
     * @shortname evaluate
     * @drawable false
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const map = bitbybit.subd.limit.compile({ cage, level: 3 });
     * const output = new Float32Array(map.limitPointCount * 6);
     * bitbybit.subd.limit.evaluate({ map, points: cage.points.flat(), output });
     * ```
     */
    evaluate(inputs: Inputs.Subd.SubdEvaluateDto): Float32Array | Float64Array {
        return subdMapEvaluated(inputs.map, inputs.points, inputs.output);
    }
}
