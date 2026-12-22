import * as Inputs from "../../inputs";
import type * as Resolved from "../../resolved-inputs";
import { resolveDto } from "../../kernel-calls";
import { subdBox, subdCage, subdCylinder, subdFromGrid, subdFromIndexedMesh, subdFromPolygons, subdFromRings, subdPlane, subdSphere, subdTorus } from "../helpers/subd/create";

/**
 * Makes subdivision cages: from points and faces given directly, from the primitives (a box, a
 * plane, a cylinder, a sphere and a torus), from rings of points joined into a tube, from grids of
 * points, and from triangle meshes and polygons. Every cage comes back checked and with an id on
 * every point and face. Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class SubdCreate {

    /**
     * Checks points and faces as a subdivision cage and gives it back complete, with ids filled in
     * where they were left out.
     *
     * Each edge may join at most two faces, faces that share an edge must run along it in opposite
     * directions, and every point must be the point of a face; anything else is refused.
     * @param inputs - The points, the faces as point positions, and the optional ids, creases, corners, tags and symmetry plane
     * @returns A new cage
     * @group create
     * @shortname cage
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.cage({
     *     points: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
     *     faces: [[0, 3, 2, 1]],
     * });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    cage(inputs: Inputs.Subd.SubdCageCreateDto): Inputs.Base.SubdCage {
        return subdCage(inputs);
    }

    /**
     * Makes the cage of a box with its sides parallel to the axes, centered on `center`, each side
     * split into the given number of faces.
     *
     * `width` runs along X, `height` along Y (up) and `length` along Z, in model units. The smooth
     * surface rounds the box; crease its edges to keep them sharp.
     * @param inputs - The center, the three sizes and the number of faces along each
     * @returns A new cage
     * @group create
     * @shortname box
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ width: 4, height: 2, length: 2, widthSpans: 2 });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    box(inputs: Inputs.Subd.SubdBoxDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdBoxDto, inputs) as Resolved.Subd.SubdBoxDto;
        return subdBox(resolved.center, resolved, resolved, resolved.uvs);
    }

    /**
     * Makes the flat cage of a rectangle lying across X and Z and facing up along Y, centered on
     * `center` and split into a grid of faces.
     *
     * Its rim is an open boundary, which the smooth surface follows as a sharp edge through the four
     * corners.
     * @param inputs - The center, the sizes along X and Z and the number of faces along each
     * @returns A new cage
     * @group create
     * @shortname plane
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ width: 4, length: 4, widthSpans: 4, lengthSpans: 4 });
     * const info = bitbybit.subd.inspect.info({ cage });
     * ```
     */
    plane(inputs: Inputs.Subd.SubdPlaneDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdPlaneDto, inputs) as Resolved.Subd.SubdPlaneDto;
        return subdPlane(resolved.center, resolved.width, resolved.length, resolved.widthSpans, resolved.lengthSpans, resolved.uvs);
    }

    /**
     * Makes the cage of a cylinder standing on `center` and rising along Y, with rings of points
     * around the axis and, when capped, one face closing each end.
     * @param inputs - The center of the bottom, the radius, the height, the number of faces around and up, and whether the ends are closed
     * @returns A new cage
     * @group create
     * @shortname cylinder
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.cylinder({ radius: 1, height: 3, aroundSpans: 8, heightSpans: 3 });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 2 });
     * ```
     */
    cylinder(inputs: Inputs.Subd.SubdCylinderDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdCylinderDto, inputs) as Resolved.Subd.SubdCylinderDto;
        return subdCylinder(resolved.center, resolved.radius, resolved.height, resolved.aroundSpans, resolved.heightSpans, resolved.capped, resolved.uvs);
    }

    /**
     * Makes the cage of a sphere: a box's cage, each side split into a grid of faces, with every
     * point pushed out to `radius` from `center`.
     *
     * The smooth surface lies a little inside the cage's points, closer to them as `spans` grows.
     * @param inputs - The center, the radius of the cage's points and the number of faces along each side of the box
     * @returns A new cage
     * @group create
     * @shortname sphere
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.sphere({ radius: 2, spans: 3 });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    sphere(inputs: Inputs.Subd.SubdSphereDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdSphereDto, inputs) as Resolved.Subd.SubdSphereDto;
        return subdSphere(resolved.center, resolved.radius, resolved.spans, resolved.uvs);
    }

    /**
     * Makes the cage of a torus lying across X and Z around the Y axis through `center`, with
     * `majorSpans` faces around the ring and `minorSpans` around the tube.
     * @param inputs - The center, the two radii and the number of faces around the ring and around the tube
     * @returns A new cage
     * @group create
     * @shortname torus
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.torus({ majorRadius: 3, minorRadius: 1, majorSpans: 12, minorSpans: 6 });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    torus(inputs: Inputs.Subd.SubdTorusDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdTorusDto, inputs) as Resolved.Subd.SubdTorusDto;
        return subdTorus(resolved.center, resolved.majorRadius, resolved.minorRadius, resolved.majorSpans, resolved.minorSpans, resolved.uvs);
    }

    /**
     * Joins closed rings of points into a tube of four-sided faces, each point to the point at the
     * same place in the next ring, and closes either end with one face when asked.
     *
     * The faces are turned to face away from the tube's axis, whichever way the rings run.
     * @param inputs - The rings in order along the tube, and whether to close the first and the last
     * @returns A new cage
     * @group create
     * @shortname from rings
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const ring = (radius: number, y: number) => [0, 1, 2, 3, 4, 5, 6, 7].map(k => [radius * Math.cos(k * Math.PI / 4), y, radius * Math.sin(k * Math.PI / 4)] as [number, number, number]);
     * const cage = bitbybit.subd.create.fromRings({ rings: [ring(3, 0), ring(3.4, 4), ring(1.2, 8)], capStart: true });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    fromRings(inputs: Inputs.Subd.SubdRingsDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdRingsDto, inputs) as Resolved.Subd.SubdRingsDto;
        return subdFromRings(resolved.rings, resolved.capStart, resolved.capEnd);
    }

    /**
     * Joins a grid of points, given as rows of equal length, into four-sided faces that face the way
     * a NURBS surface with those control points faces.
     *
     * The face at row `r` and column `c` has corners (r, c), (r+1, c), (r+1, c+1) and (r, c+1), and
     * the cage's points keep the grid's order, row after row.
     * @param inputs - The rows of points, and whether the last row and the last column join the first
     * @returns A new cage
     * @group create
     * @shortname from grid
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const grid = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, Math.sin(i + j), j] as [number, number, number]));
     * const cage = bitbybit.subd.create.fromGrid({ grid });
     * const mesh = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    fromGrid(inputs: Inputs.Subd.SubdPointGridDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdPointGridDto, inputs) as Resolved.Subd.SubdPointGridDto;
        return subdFromGrid(resolved.grid, resolved.closedU, resolved.closedV);
    }

    /**
     * Makes a cage from a triangle mesh, each triangle becoming one face and each point of the mesh
     * one point of the cage.
     *
     * The mesh has to be a cage already: every point used, each edge shared by at most two
     * triangles, and the triangles facing the same way.
     * @param inputs - The indexed mesh
     * @returns A new cage
     * @group create
     * @shortname from indexed mesh
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const mesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3] };
     * const cage = bitbybit.subd.create.fromIndexedMesh({ mesh });
     * const smooth = bitbybit.subd.limit.toMesh({ cage, level: 3 });
     * ```
     */
    fromIndexedMesh(inputs: Inputs.Subd.SubdIndexedMeshDto): Inputs.Base.SubdCage {
        return subdFromIndexedMesh(inputs.mesh);
    }

    /**
     * Makes a cage from polygons, each becoming one face, with corners closer than `tolerance`
     * merged into one point so that neighboring polygons share their edges.
     * @param inputs - The polygons and the distance under which corners count as one point
     * @returns A new cage
     * @group create
     * @shortname from polygons
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const polygons = [
     *     [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]],
     *     [[1, 0, 0], [1, 0, 1], [2, 0, 1], [2, 0, 0]],
     * ] as [number, number, number][][];
     * const cage = bitbybit.subd.create.fromPolygons({ polygons });
     * ```
     */
    fromPolygons(inputs: Inputs.Subd.SubdPolygonsDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdPolygonsDto, inputs) as Resolved.Subd.SubdPolygonsDto;
        return subdFromPolygons(resolved.polygons, resolved.tolerance);
    }
}
