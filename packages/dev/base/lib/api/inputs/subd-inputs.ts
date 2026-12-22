/* eslint-disable @typescript-eslint/no-namespace */
import { Base } from "./base-inputs";
import { Math } from "./math-inputs";

/**
 * Inputs for subdivision surfaces as plain data: making cages, reading what they are made of,
 * choosing their faces, points and edges, editing them, and finding the smooth surface they stand
 * for as meshes, points, frames and compiled maps.
 * Experimental: the shapes may still change.
 * @beta
 */
export namespace Subd {
    /**
     * The points, faces, ids, creases, corners, tags and symmetry plane `subd.create.cage` checks
     * and completes into a cage; ids left out are filled in.
     * @beta
     */
    export class SubdCageCreateDto {
        constructor(points?: Base.Point3[], faces?: number[][], pointIds?: string[], faceIds?: string[], creases?: Base.SubdCrease[], corners?: string[], tags?: Record<string, string[]>, symmetry?: Base.SubdSymmetry, uvs?: Base.SubdUvs) {
            if (points !== undefined) { this.points = points; }
            if (faces !== undefined) { this.faces = faces; }
            if (pointIds !== undefined) { this.pointIds = pointIds; }
            if (faceIds !== undefined) { this.faceIds = faceIds; }
            if (creases !== undefined) { this.creases = creases; }
            if (corners !== undefined) { this.corners = corners; }
            if (tags !== undefined) { this.tags = tags; }
            if (symmetry !== undefined) { this.symmetry = symmetry; }
            if (uvs !== undefined) { this.uvs = uvs; }
        }
        /**
         * The points the faces join, in model units.
         * @default undefined
         */
        points!: Base.Point3[];
        /**
         * Each face as the positions of its points in `points`, counted from 0, running
         * counterclockwise seen from outside; at least three points each.
         * @default undefined
         */
        faces!: number[][];
        /**
         * One id per point, each used once. Left out, the points are `p0`, `p1` and so on.
         * @default undefined
         * @optional true
         */
        pointIds?: string[] | undefined;
        /**
         * One id per face, each used once. Left out, the faces are `f0`, `f1` and so on.
         * @default undefined
         * @optional true
         */
        faceIds?: string[] | undefined;
        /**
         * The edges held sharp, each between two point ids that share an edge, with a sharpness
         * from 0 to 10. Left out, only the open boundary is sharp.
         * @default undefined
         * @optional true
         */
        creases?: Base.SubdCrease[] | undefined;
        /**
         * The ids of points the surface passes through. Left out, only boundary points with one
         * face are held.
         * @default undefined
         * @optional true
         */
        corners?: string[] | undefined;
        /**
         * Named sets of face ids, carried along with the cage.
         * @default undefined
         * @optional true
         */
        tags?: Record<string, string[]> | undefined;
        /**
         * The plane the cage is meant to be mirror symmetric about, carried along with the cage.
         * @default undefined
         * @optional true
         */
        symmetry?: Base.SubdSymmetry | undefined;
        /**
         * Texture coordinates for the faces' corners: the coordinates, and for each face which of
         * them sits at each corner. Left out, the cage has none.
         * @default undefined
         * @optional true
         */
        uvs?: Base.SubdUvs | undefined;
    }
    /**
     * The size, place and number of spans of the box `subd.create.box` makes, its sides parallel to
     * the axes and centered on `center`.
     * @beta
     */
    export class SubdBoxDto {
        constructor(center?: Base.Point3, width?: number, height?: number, length?: number, widthSpans?: number, heightSpans?: number, lengthSpans?: number, uvs?: boolean) {
            if (center !== undefined) { this.center = center; }
            if (width !== undefined) { this.width = width; }
            if (height !== undefined) { this.height = height; }
            if (length !== undefined) { this.length = length; }
            if (widthSpans !== undefined) { this.widthSpans = widthSpans; }
            if (heightSpans !== undefined) { this.heightSpans = heightSpans; }
            if (lengthSpans !== undefined) { this.lengthSpans = lengthSpans; }
            if (uvs !== undefined) { this.uvs = uvs; }
        }
        /**
         * The middle of the box.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The size along X, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        width?: number | undefined = 2;
        /**
         * The size along Y, which is up, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        height?: number | undefined = 2;
        /**
         * The size along Z, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        length?: number | undefined = 2;
        /**
         * How many faces each side has along X.
         * @default 1
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        widthSpans?: number | undefined = 1;
        /**
         * How many faces each side has along Y.
         * @default 1
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        heightSpans?: number | undefined = 1;
        /**
         * How many faces each side has along Z.
         * @default 1
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        lengthSpans?: number | undefined = 1;
        /**
         * Whether the cage carries texture coordinates, its sides laid out as a cross, the top and
         * the bottom above and below the side facing +Z.
         * @default false
         */
        uvs?: boolean | undefined = false;
    }
    /**
     * The size, place and number of spans of the flat cage `subd.create.plane` makes, lying across
     * X and Z and facing up along Y.
     * @beta
     */
    export class SubdPlaneDto {
        constructor(center?: Base.Point3, width?: number, length?: number, widthSpans?: number, lengthSpans?: number, uvs?: boolean) {
            if (center !== undefined) { this.center = center; }
            if (width !== undefined) { this.width = width; }
            if (length !== undefined) { this.length = length; }
            if (widthSpans !== undefined) { this.widthSpans = widthSpans; }
            if (lengthSpans !== undefined) { this.lengthSpans = lengthSpans; }
            if (uvs !== undefined) { this.uvs = uvs; }
        }
        /**
         * The middle of the plane.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The size along X, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        width?: number | undefined = 2;
        /**
         * The size along Z, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        length?: number | undefined = 2;
        /**
         * How many faces along X.
         * @default 1
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        widthSpans?: number | undefined = 1;
        /**
         * How many faces along Z.
         * @default 1
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        lengthSpans?: number | undefined = 1;
        /**
         * Whether the cage carries texture coordinates, the image laid once over the rectangle, its
         * right along X and its top toward -Z.
         * @default false
         */
        uvs?: boolean | undefined = false;
    }
    /**
     * The size, place and number of spans of the cylinder `subd.create.cylinder` makes, standing on
     * `center` and rising along Y.
     * @beta
     */
    export class SubdCylinderDto {
        constructor(center?: Base.Point3, radius?: number, height?: number, aroundSpans?: number, heightSpans?: number, capped?: boolean, uvs?: boolean) {
            if (center !== undefined) { this.center = center; }
            if (radius !== undefined) { this.radius = radius; }
            if (height !== undefined) { this.height = height; }
            if (aroundSpans !== undefined) { this.aroundSpans = aroundSpans; }
            if (heightSpans !== undefined) { this.heightSpans = heightSpans; }
            if (capped !== undefined) { this.capped = capped; }
            if (uvs !== undefined) { this.uvs = uvs; }
        }
        /**
         * The middle of the bottom.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The distance of the cage's points from the axis, in model units.
         * @default 1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        radius?: number | undefined = 1;
        /**
         * The height along Y, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        height?: number | undefined = 2;
        /**
         * How many faces go around the axis.
         * @default 8
         * @minimum 3
         * @maximum 256
         * @step 1
         */
        aroundSpans?: number | undefined = 8;
        /**
         * How many rows of faces go up the side.
         * @default 1
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        heightSpans?: number | undefined = 1;
        /**
         * Whether the bottom and the top are closed, each by one face; left open, their rims are
         * boundaries that stay sharp.
         * @default true
         */
        capped?: boolean | undefined = true;
        /**
         * Whether the cage carries texture coordinates: once around the side, cut at +X, and up it;
         * capped, the side takes the image's upper half and each end a disc below.
         * @default false
         */
        uvs?: boolean | undefined = false;
    }
    /**
     * The size, place and number of spans of the cage `subd.create.sphere` makes: a box's cage with
     * its points pushed out onto a sphere.
     * @beta
     */
    export class SubdSphereDto {
        constructor(center?: Base.Point3, radius?: number, spans?: number, uvs?: boolean) {
            if (center !== undefined) { this.center = center; }
            if (radius !== undefined) { this.radius = radius; }
            if (spans !== undefined) { this.spans = spans; }
            if (uvs !== undefined) { this.uvs = uvs; }
        }
        /**
         * The sphere's center.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The distance of the cage's points from the center, in model units; the smooth surface
         * lies a little inside it.
         * @default 1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        radius?: number | undefined = 1;
        /**
         * How many faces each of the six sides has along each of its two directions.
         * @default 2
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        spans?: number | undefined = 2;
        /**
         * Whether the cage carries texture coordinates by longitude and latitude, cut along the
         * meridian at -X. An odd `spans` smears the image across the faces round the poles.
         * @default false
         */
        uvs?: boolean | undefined = false;
    }
    /**
     * The size, place and number of spans of the ring `subd.create.torus` makes, lying across X and
     * Z around the Y axis.
     * @beta
     */
    export class SubdTorusDto {
        constructor(center?: Base.Point3, majorRadius?: number, minorRadius?: number, majorSpans?: number, minorSpans?: number, uvs?: boolean) {
            if (center !== undefined) { this.center = center; }
            if (majorRadius !== undefined) { this.majorRadius = majorRadius; }
            if (minorRadius !== undefined) { this.minorRadius = minorRadius; }
            if (majorSpans !== undefined) { this.majorSpans = majorSpans; }
            if (minorSpans !== undefined) { this.minorSpans = minorSpans; }
            if (uvs !== undefined) { this.uvs = uvs; }
        }
        /**
         * The middle of the ring.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The distance from the center to the middle of the tube, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        majorRadius?: number | undefined = 2;
        /**
         * The radius of the tube, in model units, less than `majorRadius`.
         * @default 0.5
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        minorRadius?: number | undefined = 0.5;
        /**
         * How many faces go around the ring.
         * @default 12
         * @minimum 3
         * @maximum 256
         * @step 1
         */
        majorSpans?: number | undefined = 12;
        /**
         * How many faces go around the tube.
         * @default 6
         * @minimum 3
         * @maximum 256
         * @step 1
         */
        minorSpans?: number | undefined = 6;
        /**
         * Whether the cage carries texture coordinates: the image runs once around the ring and once
         * around the tube, cut where each starts.
         * @default false
         */
        uvs?: boolean | undefined = false;
    }
    /**
     * Closed rings of points with equal counts that `subd.create.fromRings` joins into a tube, and
     * whether its two ends are closed.
     * @beta
     */
    export class SubdRingsDto {
        constructor(rings?: Base.Point3[][], capStart?: boolean, capEnd?: boolean) {
            if (rings !== undefined) { this.rings = rings; }
            if (capStart !== undefined) { this.capStart = capStart; }
            if (capEnd !== undefined) { this.capEnd = capEnd; }
        }
        /**
         * The rings in order along the tube, at least two, each of the same number of points, at
         * least three; each ring's first point joins the next ring's first.
         * @default undefined
         */
        rings!: Base.Point3[][];
        /**
         * Whether the first ring is closed by one face.
         * @default false
         */
        capStart?: boolean | undefined = false;
        /**
         * Whether the last ring is closed by one face.
         * @default false
         */
        capEnd?: boolean | undefined = false;
    }
    /**
     * Rows of points with equal counts that `subd.create.fromGrid` joins into four-sided faces, and
     * whether the last row and the last column also join the first.
     * @beta
     */
    export class SubdPointGridDto {
        constructor(grid?: Base.Point3[][], closedU?: boolean, closedV?: boolean) {
            if (grid !== undefined) { this.grid = grid; }
            if (closedU !== undefined) { this.closedU = closedU; }
            if (closedV !== undefined) { this.closedV = closedV; }
        }
        /**
         * The points as rows of equal length, at least two rows of at least two points; each point
         * joins its neighbors along its row and along its column.
         * @default undefined
         */
        grid!: Base.Point3[][];
        /**
         * Whether the last row also joins the first, closing the cage around along the columns; the
         * grid then needs at least three rows.
         * @default false
         */
        closedU?: boolean | undefined = false;
        /**
         * Whether the last point of each row also joins its first, closing the cage around along the
         * rows; each row then needs at least three points.
         * @default false
         */
        closedV?: boolean | undefined = false;
    }
    /**
     * A triangle mesh for `subd.create.fromIndexedMesh`, each triangle becoming one face of the cage.
     * @beta
     */
    export class SubdIndexedMeshDto {
        constructor(mesh?: Base.IndexedMesh) {
            if (mesh !== undefined) { this.mesh = mesh; }
        }
        /**
         * The mesh: its positions, three numbers per point, and its triangles, three point
         * numbers each, all facing outward the same way.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
    }
    /**
     * Polygons for `subd.create.fromPolygons`, each becoming one face, with corners closer than
     * `tolerance` merged into one point.
     * @beta
     */
    export class SubdPolygonsDto {
        constructor(polygons?: Base.Point3[][], tolerance?: number) {
            if (polygons !== undefined) { this.polygons = polygons; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
        }
        /**
         * Each face as its corners in order, counterclockwise seen from outside, at least three.
         * @default undefined
         */
        polygons!: Base.Point3[][];
        /**
         * How close two corners may be and still count as one point, in model units.
         * @default 1e-7
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 1e-7
         */
        tolerance?: number | undefined = 1e-7;
    }
    /**
     * A subdivision cage, for `subd.inspect.info`, `subd.inspect.signature`,
     * `subd.inspect.controlNet` and the other methods that read one cage and nothing else.
     * @beta
     */
    export class SubdCageDto {
        constructor(cage?: Base.SubdCage) {
            if (cage !== undefined) { this.cage = cage; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
    }
    /**
     * A subdivision cage and the ids of some of its points, for `subd.inspect.pointsOf`,
     * `subd.select.facesOfPoints`, `subd.select.edgesOfPoints`, `subd.edit.holdPoints` and
     * `subd.edit.mergePoints`.
     * @beta
     */
    export class SubdPointIdsDto {
        constructor(cage?: Base.SubdCage, ids?: string[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points, each listed once; `mergePoints` keeps the first one's id.
         * @default undefined
         */
        ids!: string[];
    }
    /**
     * A subdivision cage and how many times to subdivide it, for `subd.limit.toMesh`,
     * `subd.limit.limitPoints`, `subd.limit.limitNormals` and `subd.limit.compile`.
     * @beta
     */
    export class SubdLevelDto {
        constructor(cage?: Base.SubdCage, level?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (level !== undefined) { this.level = level; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * How many times every face is split into four before the points are moved onto the
         * smooth surface; each level makes about four times as many points.
         * @default 3
         * @minimum 1
         * @maximum 8
         * @step 1
         */
        level?: number | undefined = 3;
    }
    /**
     * A subdivision cage, how smoothly its patches meet and how many times it is subdivided first,
     * for `subd.limit.toNurbsPatches`.
     * @beta
     */
    export class SubdNurbsPatchesDto {
        constructor(cage?: Base.SubdCage, continuity?: Base.patchContinuityEnum, levels?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (continuity !== undefined) { this.continuity = continuity; }
            if (levels !== undefined) { this.levels = levels; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * How smoothly the patches meet: `position` only touching, `tangent` also without a kink
         * across smooth edges, except next to corners of the surface and points on only two edges.
         * @default tangent
         */
        continuity?: Base.patchContinuityEnum | undefined = Base.patchContinuityEnum.tangent;
        /**
         * How many times the cage is subdivided before patches are made, once more when a face has
         * other than four sides. Left out, the fewest its continuity and creases need.
         * @default undefined
         * @optional true
         * @minimum 1
         * @maximum 5
         * @step 1
         */
        levels?: number | undefined;
    }
    /**
     * A subdivision cage and the level of the mesh each address is found on, shared by
     * `subd.limit.pointAt`, `subd.limit.frameAt`, `subd.limit.pointsAt`, `subd.limit.framesAt`,
     * `subd.limit.uvsAt` and `subd.limit.framesAtPoints`.
     * @beta
     */
    export abstract class SubdAddressSharedDto {
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * How many times every face is split into four for the mesh each address is found on;
         * a higher level follows the smooth surface more closely.
         * @default 3
         * @minimum 1
         * @maximum 8
         * @step 1
         */
        level?: number | undefined = 3;
    }
    /**
     * A subdivision cage, a place on its surface and the level of the mesh it is found on, for
     * `subd.limit.pointAt` and `subd.limit.frameAt`.
     * @beta
     */
    export class SubdAddressDto extends SubdAddressSharedDto {
        constructor(address?: Base.SurfaceAddress, cage?: Base.SubdCage, level?: number) {
            super();
            if (address !== undefined) { this.address = address; }
            if (cage !== undefined) { this.cage = cage; }
            if (level !== undefined) { this.level = level; }
        }
        /**
         * The place: a face id, or a corner quad id such as `f3.0`, with `u` and `v` from 0 to 1.
         * @default undefined
         */
        address!: Base.SurfaceAddress;
    }
    /**
     * A subdivision cage, places on its surface and the level of the mesh they are found on, for
     * `subd.limit.pointsAt`, `subd.limit.framesAt` and `subd.limit.uvsAt`.
     * @beta
     */
    export class SubdAddressesDto extends SubdAddressSharedDto {
        constructor(addresses?: Base.SurfaceAddress[], cage?: Base.SubdCage, level?: number) {
            super();
            if (addresses !== undefined) { this.addresses = addresses; }
            if (cage !== undefined) { this.cage = cage; }
            if (level !== undefined) { this.level = level; }
        }
        /**
         * The places, each a face id or a corner quad id such as `f3.0`, with `u` and `v` from 0
         * to 1.
         * @default undefined
         */
        addresses!: Base.SurfaceAddress[];
    }
    /**
     * A subdivision cage, the ids of some of its points and the level of the mesh their frames are
     * found on, for `subd.limit.framesAtPoints`.
     * @beta
     */
    export class SubdPointFramesDto extends SubdAddressSharedDto {
        constructor(ids?: string[], cage?: Base.SubdCage, level?: number) {
            super();
            if (ids !== undefined) { this.ids = ids; }
            if (cage !== undefined) { this.cage = cage; }
            if (level !== undefined) { this.level = level; }
        }
        /**
         * The ids of the cage points whose frames are found, each listed once.
         * @default undefined
         */
        ids!: string[];
    }
    /**
     * A subdivision cage, the faces to cover and how many places to put along each side of each
     * face, for `subd.limit.addressesOnGrid`.
     * @beta
     */
    export class SubdGridDto {
        constructor(cage?: Base.SubdCage, faces?: string[], count?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (faces !== undefined) { this.faces = faces; }
            if (count !== undefined) { this.count = count; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the faces to cover, each listed once. Left out, every face is covered.
         * @default undefined
         * @optional true
         */
        faces?: string[] | undefined;
        /**
         * How many places go along each side of each face, or of each corner quad of a face that
         * is not four-sided.
         * @default 4
         * @minimum 1
         * @maximum 64
         * @step 1
         */
        count?: number | undefined = 4;
    }
    /**
     * A compiled subdivision map, the cage points to apply it to, and where to write the result, for
     * `subd.limit.evaluate`.
     * @beta
     */
    export class SubdEvaluateDto {
        constructor(map?: Base.SubdMap, points?: ArrayLike<number>, output?: Float32Array | Float64Array) {
            if (map !== undefined) { this.map = map; }
            if (points !== undefined) { this.points = points; }
            if (output !== undefined) { this.output = output; }
        }
        /**
         * The map `subd.limit.compile` gives.
         * @default undefined
         */
        map!: Base.SubdMap;
        /**
         * The cage's points as one flat list, x, y and z of each in turn, in the order of the
         * cage's points.
         * @default undefined
         */
        points!: ArrayLike<number>;
        /**
         * The array to fill: positions first, then normals, three numbers per point of the limit
         * mesh each. Left out, a new one is made.
         * @default undefined
         * @optional true
         */
        output?: Float32Array | Float64Array | undefined;
    }
    /**
     * A subdivision cage, a direction and the widest angle a face's normal may make with it, for
     * `subd.select.facesFacing`.
     * @beta
     */
    export class SubdFacingDto {
        constructor(cage?: Base.SubdCage, direction?: Base.Vector3, angle?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (direction !== undefined) { this.direction = direction; }
            if (angle !== undefined) { this.angle = angle; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The way the chosen faces should face; it need not be of length 1.
         * @default [0, 1, 0]
         */
        direction?: Base.Vector3 | undefined = [0, 1, 0];
        /**
         * The widest angle, in degrees, between a face's normal and `direction` for the face to be
         * chosen.
         * @default 45
         * @minimum 0
         * @maximum 180
         * @step 1
         */
        angle?: number | undefined = 45;
    }
    /**
     * A subdivision cage and a box parallel to the axes, given by two opposite corners, for
     * `subd.select.facesInBox`, `subd.select.pointsInBox` and `subd.select.edgesInBox`.
     * @beta
     */
    export class SubdInBoxDto {
        constructor(cage?: Base.SubdCage, min?: Base.Point3, max?: Base.Point3) {
            if (cage !== undefined) { this.cage = cage; }
            if (min !== undefined) { this.min = min; }
            if (max !== undefined) { this.max = max; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The corner of the box with the lowest X, Y and Z.
         * @default [-1, -1, -1]
         */
        min?: Base.Point3 | undefined = [-1, -1, -1];
        /**
         * The corner of the box with the highest X, Y and Z.
         * @default [1, 1, 1]
         */
        max?: Base.Point3 | undefined = [1, 1, 1];
    }
    /**
     * A subdivision cage and the name of one of its tags, for `subd.select.facesTagged`.
     * @beta
     */
    export class SubdTagDto {
        constructor(cage?: Base.SubdCage, tag?: string) {
            if (cage !== undefined) { this.cage = cage; }
            if (tag !== undefined) { this.tag = tag; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The name of the tag, such as `neck`.
         * @default undefined
         */
        tag!: string;
    }
    /**
     * A subdivision cage and the ids of some of its faces, for the `subd.select` methods that start
     * from faces and for `subd.edit.deleteFaces`.
     * @beta
     */
    export class SubdFacesDto {
        constructor(cage?: Base.SubdCage, faces?: string[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (faces !== undefined) { this.faces = faces; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the faces, each listed once.
         * @default undefined
         */
        faces!: string[];
    }
    /**
     * A subdivision cage and one of its edges, for `subd.select.edgeLoop` and
     * `subd.select.edgeRing`.
     * @beta
     */
    export class SubdEdgeDto {
        constructor(cage?: Base.SubdCage, edge?: Base.SubdEdge) {
            if (cage !== undefined) { this.cage = cage; }
            if (edge !== undefined) { this.edge = edge; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The edge to start from, named by the ids of the two points it joins.
         * @default undefined
         */
        edge!: Base.SubdEdge;
    }
    /**
     * A subdivision cage, some of its faces and how many steps across its edges to grow or shrink
     * them by, for `subd.select.grow` and `subd.select.shrink`.
     * @beta
     */
    export class SubdFaceStepsDto {
        constructor(cage?: Base.SubdCage, faces?: string[], steps?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (faces !== undefined) { this.faces = faces; }
            if (steps !== undefined) { this.steps = steps; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the faces to start from, each listed once.
         * @default undefined
         */
        faces!: string[];
        /**
         * How many steps across the cage's edges the set grows or shrinks by.
         * @default 1
         * @minimum 0
         * @maximum 1024
         * @step 1
         */
        steps?: number | undefined = 1;
    }
    /**
     * A subdivision cage, some of its points and how many steps along its edges to grow or shrink
     * them by, for `subd.select.growPoints` and `subd.select.shrinkPoints`.
     * @beta
     */
    export class SubdPointStepsDto {
        constructor(cage?: Base.SubdCage, ids?: string[], steps?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
            if (steps !== undefined) { this.steps = steps; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points to start from, each listed once.
         * @default undefined
         */
        ids!: string[];
        /**
         * How many steps along the cage's edges the set grows or shrinks by.
         * @default 1
         * @minimum 0
         * @maximum 1024
         * @step 1
         */
        steps?: number | undefined = 1;
    }
    /**
     * A subdivision cage, the ids of the points to move and how far, for `subd.edit.movePoints`.
     * @beta
     */
    export class SubdMovePointsDto {
        constructor(cage?: Base.SubdCage, ids?: string[], offset?: Base.Vector3) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
            if (offset !== undefined) { this.offset = offset; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points to move, each listed once. Left out, every point moves.
         * @default undefined
         * @optional true
         */
        ids?: string[] | undefined;
        /**
         * How far to move the points along X, Y and Z, in model units.
         * @default [0, 1, 0]
         */
        offset?: Base.Vector3 | undefined = [0, 1, 0];
    }
    /**
     * A subdivision cage, the ids of the points to place and where each goes, for
     * `subd.edit.placePoints`.
     * @beta
     */
    export class SubdPlacePointsDto {
        constructor(cage?: Base.SubdCage, ids?: string[], points?: Base.Point3[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
            if (points !== undefined) { this.points = points; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points to place, each listed once.
         * @default undefined
         */
        ids!: string[];
        /**
         * Where each point goes, in the order of `ids`.
         * @default undefined
         */
        points!: Base.Point3[];
    }
    /**
     * A subdivision cage, the ids of the points to transform and the transformation, for
     * `subd.edit.transformPoints`.
     * @beta
     */
    export class SubdTransformPointsDto {
        constructor(cage?: Base.SubdCage, ids?: string[], transformation?: Base.TransformMatrixes) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
            if (transformation !== undefined) { this.transformation = transformation; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points to transform, each listed once. Left out, every point is.
         * @default undefined
         * @optional true
         */
        ids?: string[] | undefined;
        /**
         * A transformation matrix, or a list of them applied in order.
         * @default undefined
         */
        transformation!: Base.TransformMatrixes;
    }
    /**
     * A subdivision cage and a round region of it to move, most at the middle and less toward the
     * rim, for `subd.edit.softMove`.
     * @beta
     */
    export class SubdSoftMoveDto {
        constructor(cage?: Base.SubdCage, center?: Base.Point3, radius?: number, offset?: Base.Vector3, ease?: Math.easeEnum) {
            if (cage !== undefined) { this.cage = cage; }
            if (center !== undefined) { this.center = center; }
            if (radius !== undefined) { this.radius = radius; }
            if (offset !== undefined) { this.offset = offset; }
            if (ease !== undefined) { this.ease = ease; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The middle of the region, where points move the full `offset`.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * How far from `center` points still move, in model units; points farther away stay.
         * @default 1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        radius?: number | undefined = 1;
        /**
         * How far a point at `center` moves along X, Y and Z, in model units.
         * @default [0, 1, 0]
         */
        offset?: Base.Vector3 | undefined = [0, 1, 0];
        /**
         * The easing curve the share of `offset` follows, from 0 at the rim of the region to 1 at
         * `center`.
         * @default easeInOutSine
         */
        ease?: Math.easeEnum | undefined = Math.easeEnum.easeInOutSine;
    }
    /**
     * A subdivision cage, the points to transform, the region around them that follows part of the
     * way, and the symmetries the edit keeps, for `subd.edit.softTransformPoints`.
     * @beta
     */
    export class SubdSoftTransformDto {
        constructor(cage?: Base.SubdCage, ids?: string[], transformation?: Base.TransformMatrixes, radius?: number, ease?: Math.easeEnum, symmetries?: Base.TransformMatrixes[], tolerance?: number, fixed?: string[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
            if (transformation !== undefined) { this.transformation = transformation; }
            if (radius !== undefined) { this.radius = radius; }
            if (ease !== undefined) { this.ease = ease; }
            if (symmetries !== undefined) { this.symmetries = symmetries; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
            if (fixed !== undefined) { this.fixed = fixed; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points to transform, each listed once; a chosen point that a symmetry also
         * reaches moves to the middle of where both take it.
         * @default undefined
         */
        ids!: string[];
        /**
         * A transformation matrix, or a list of them applied in order.
         * @default undefined
         */
        transformation!: Base.TransformMatrixes;
        /**
         * How far from the nearest transformed point other points still follow part of the way, in
         * model units; 0 moves only the transformed points.
         * @default 0
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        radius?: number | undefined = 0;
        /**
         * The easing curve the share of the way follows, from 0 at `radius` to 1 at a transformed
         * point.
         * @default easeInOutSine
         */
        ease?: Math.easeEnum | undefined = Math.easeEnum.easeInOutSine;
        /**
         * Transformations that map the cage onto itself, such as a mirror or a turn, which the edit
         * keeps, with their combinations; at most 1024 in all.
         * @default undefined
         * @optional true
         */
        symmetries?: Base.TransformMatrixes[] | undefined;
        /**
         * How close, in model units, a point must lie to where a symmetry takes a chosen point to
         * count as its image, and two distances to count as equal.
         * @default 0.001
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.001
         */
        tolerance?: number | undefined = 0.001;
        /**
         * The ids of points that stay where they are, whatever the transformation, the region or
         * the symmetries would do to them, and that pull no neighbor along, each listed once.
         * @default undefined
         * @optional true
         */
        fixed?: string[] | undefined;
    }
    /**
     * A subdivision cage, the faces to extrude, how far and which way, the size of the moved faces
     * and a tag for the new side faces, for `subd.edit.extrudeFaces`.
     * @beta
     */
    export class SubdExtrudeDto {
        constructor(cage?: Base.SubdCage, faces?: string[], distance?: number, direction?: Base.Vector3, scale?: number, tag?: string) {
            if (cage !== undefined) { this.cage = cage; }
            if (faces !== undefined) { this.faces = faces; }
            if (distance !== undefined) { this.distance = distance; }
            if (direction !== undefined) { this.direction = direction; }
            if (scale !== undefined) { this.scale = scale; }
            if (tag !== undefined) { this.tag = tag; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the faces to extrude, each listed once; faces that share an edge move together.
         * @default undefined
         */
        faces!: string[];
        /**
         * How far the faces move, in model units; a negative distance moves them the other way.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        distance?: number | undefined = 0.5;
        /**
         * The way the faces move. Left out, each group of joined faces moves along the average of
         * its faces' normals.
         * @default undefined
         * @optional true
         */
        direction?: Base.Vector3 | undefined;
        /**
         * How much each moved group of faces grows or shrinks about its middle; 1 keeps its size.
         * @default 1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        scale?: number | undefined = 1;
        /**
         * The name of a tag the new side faces join. Left out, they join none.
         * @default undefined
         * @optional true
         */
        tag?: string | undefined;
    }
    /**
     * A subdivision cage, the faces to inset, how far, and a tag for the new border faces, for
     * `subd.edit.insetFaces`.
     * @beta
     */
    export class SubdInsetDto {
        constructor(cage?: Base.SubdCage, faces?: string[], distance?: number, tag?: string) {
            if (cage !== undefined) { this.cage = cage; }
            if (faces !== undefined) { this.faces = faces; }
            if (distance !== undefined) { this.distance = distance; }
            if (tag !== undefined) { this.tag = tag; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the faces to inset, each listed once; faces that share an edge are inset
         * together.
         * @default undefined
         */
        faces!: string[];
        /**
         * How far inside the outline of each group of faces the new outline runs, in model units.
         * @default 0.1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.05
         */
        distance?: number | undefined = 0.1;
        /**
         * The name of a tag the new border faces join. Left out, they join none.
         * @default undefined
         * @optional true
         */
        tag?: string | undefined;
    }
    /**
     * A subdivision cage, an edge the new loop crosses and where along each edge it crosses, for
     * `subd.edit.insertEdgeLoop`.
     * @beta
     */
    export class SubdInsertLoopDto {
        constructor(cage?: Base.SubdCage, edge?: Base.SubdEdge, ratio?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (edge !== undefined) { this.edge = edge; }
            if (ratio !== undefined) { this.ratio = ratio; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * An edge the loop crosses, named by the ids of the two points it joins.
         * @default undefined
         */
        edge!: Base.SubdEdge;
        /**
         * Where the loop crosses each edge, as a share of the way from the side of `edge`'s
         * point `a`.
         * @default 0.5
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum 1
         * @exclusiveMaximum true
         * @step 0.05
         */
        ratio?: number | undefined = 0.5;
    }
    /**
     * A subdivision cage, two of its faces to join with a tube of four-sided faces, and a tag for
     * the tube, for `subd.edit.bridgeFaces`.
     * @beta
     */
    export class SubdBridgeDto {
        constructor(cage?: Base.SubdCage, first?: string, second?: string, tag?: string) {
            if (cage !== undefined) { this.cage = cage; }
            if (first !== undefined) { this.first = first; }
            if (second !== undefined) { this.second = second; }
            if (tag !== undefined) { this.tag = tag; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The id of one face to open and join.
         * @default undefined
         */
        first!: string;
        /**
         * The id of the other face, with as many points as `first` and none shared with it.
         * @default undefined
         */
        second!: string;
        /**
         * The name of a tag the new faces join. Left out, they join none.
         * @default undefined
         * @optional true
         */
        tag?: string | undefined;
    }
    /**
     * A subdivision cage, a point on the rim of an open hole and a tag for the face that closes it,
     * for `subd.edit.fillHole`.
     * @beta
     */
    export class SubdFillHoleDto {
        constructor(cage?: Base.SubdCage, point?: string, tag?: string) {
            if (cage !== undefined) { this.cage = cage; }
            if (point !== undefined) { this.point = point; }
            if (tag !== undefined) { this.tag = tag; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The id of a point on the rim of the hole.
         * @default undefined
         */
        point!: string;
        /**
         * The name of a tag the new face joins. Left out, it joins none.
         * @default undefined
         * @optional true
         */
        tag?: string | undefined;
    }
    /**
     * A subdivision cage, the points that may be welded and how close two must be to become one,
     * for `subd.edit.weldPoints`.
     * @beta
     */
    export class SubdWeldDto {
        constructor(cage?: Base.SubdCage, ids?: string[], tolerance?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points that may be welded, each listed once. Left out, every point may be.
         * @default undefined
         * @optional true
         */
        ids?: string[] | undefined;
        /**
         * How close two points must be along each of X, Y and Z to become one, in model units.
         * @default 1e-7
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 1e-7
         */
        tolerance?: number | undefined = 1e-7;
    }
    /**
     * A subdivision cage and the held points to release so the surface rounds over them again, for
     * `subd.edit.releasePoints`.
     * @beta
     */
    export class SubdReleaseDto {
        constructor(cage?: Base.SubdCage, ids?: string[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points to release, each listed once. Left out, every held point is released.
         * @default undefined
         * @optional true
         */
        ids?: string[] | undefined;
    }
    /**
     * A subdivision cage and some of its edges, for `subd.edit.collapseEdges` and
     * `subd.edit.dissolveEdges`.
     * @beta
     */
    export class SubdEdgesDto {
        constructor(cage?: Base.SubdCage, edges?: Base.SubdEdge[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (edges !== undefined) { this.edges = edges; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The edges, each named by the ids of its two points and listed once.
         * @default undefined
         */
        edges!: Base.SubdEdge[];
    }
    /**
     * A subdivision cage, the edges to split and where along each the new point goes, for
     * `subd.edit.splitEdges`.
     * @beta
     */
    export class SubdSplitEdgesDto {
        constructor(cage?: Base.SubdCage, edges?: Base.SubdEdge[], ratio?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (edges !== undefined) { this.edges = edges; }
            if (ratio !== undefined) { this.ratio = ratio; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The edges to split, each named by the ids of its two points and listed once.
         * @default undefined
         */
        edges!: Base.SubdEdge[];
        /**
         * Where the new point goes on each edge, as a share of the way from its point `a`.
         * @default 0.5
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum 1
         * @exclusiveMaximum true
         * @step 0.05
         */
        ratio?: number | undefined = 0.5;
    }
    /**
     * A subdivision cage and the points a cut runs through across its faces, in order, for
     * `subd.edit.connectPoints`.
     * @beta
     */
    export class SubdConnectDto {
        constructor(cage?: Base.SubdCage, ids?: string[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (ids !== undefined) { this.ids = ids; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The ids of the points the cut runs through, in order, each joined to the next across a
         * shared face; repeat the first at the end to close the cut.
         * @default undefined
         */
        ids!: string[];
    }
    /**
     * A subdivision cage, edges on its open boundary to extrude, how far and which way, and a tag
     * for the new faces, for `subd.edit.extrudeEdges`.
     * @beta
     */
    export class SubdExtrudeEdgesDto {
        constructor(cage?: Base.SubdCage, edges?: Base.SubdEdge[], distance?: number, direction?: Base.Vector3, tag?: string) {
            if (cage !== undefined) { this.cage = cage; }
            if (edges !== undefined) { this.edges = edges; }
            if (distance !== undefined) { this.distance = distance; }
            if (direction !== undefined) { this.direction = direction; }
            if (tag !== undefined) { this.tag = tag; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The edges to extrude, each on the cage's open boundary, named by the ids of its two points
         * and listed once.
         * @default undefined
         */
        edges!: Base.SubdEdge[];
        /**
         * How far the new edges lie from the old ones, in model units; a negative distance grows
         * the strip the other way.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        distance?: number | undefined = 0.5;
        /**
         * The way the new edges move. Left out, each point moves outward in the faces beside its
         * edges, keeping the strip as wide at corners as along edges.
         * @default undefined
         * @optional true
         */
        direction?: Base.Vector3 | undefined;
        /**
         * The name of a tag the new faces join. Left out, they join none.
         * @default undefined
         * @optional true
         */
        tag?: string | undefined;
    }
    /**
     * A subdivision cage, how thick to make it and on which side, how sharp its rim stays, and
     * tags for the new faces, for `subd.edit.thicken`.
     * @beta
     */
    export class SubdThickenDto {
        constructor(cage?: Base.SubdCage, thickness?: number, side?: Base.thickenSideEnum, rimSharpness?: number, skinTag?: string, rimTag?: string, rimLoop?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (thickness !== undefined) { this.thickness = thickness; }
            if (side !== undefined) { this.side = side; }
            if (rimSharpness !== undefined) { this.rimSharpness = rimSharpness; }
            if (skinTag !== undefined) { this.skinTag = skinTag; }
            if (rimTag !== undefined) { this.rimTag = rimTag; }
            if (rimLoop !== undefined) { this.rimLoop = rimLoop; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * How far apart the two skins' smooth surfaces lie, in model units. A bend tighter than this
         * folds the new skin over itself.
         * @default 0.2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.05
         */
        thickness?: number | undefined = 0.2;
        /**
         * Which side of the faces the second skin grows on: `inside` behind them, so the cage
         * stays the outer skin; `outside` on the side they face; `both` half each way.
         * @default inside
         */
        side?: Base.thickenSideEnum | undefined = Base.thickenSideEnum.inside;
        /**
         * How sharp the rim's edges stay: 10 keeps them sharp at every level, its corners too, for a
         * clean cut edge, and 0 rounds the rim over.
         * @default 10
         * @minimum 0
         * @maximum 10
         * @step 0.5
         */
        rimSharpness?: number | undefined = 10;
        /**
         * The name of a tag the new skin's faces join. Left out, they join none.
         * @default undefined
         * @optional true
         */
        skinTag?: string | undefined;
        /**
         * The name of a tag the rim's faces join. Left out, they join none.
         * @default undefined
         * @optional true
         */
        rimTag?: string | undefined;
        /**
         * How far from the rim, in model units, a loop runs on both skins to hold their shape; the
         * faces it splits off keep their tags. Left out, none runs.
         * @default undefined
         * @optional true
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.05
         */
        rimLoop?: number | undefined;
    }
    /**
     * A subdivision cage, the edges to crease and how sharp they stay, for `subd.edit.crease`.
     * @beta
     */
    export class SubdCreaseDto {
        constructor(cage?: Base.SubdCage, edges?: Base.SubdEdge[], sharpness?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (edges !== undefined) { this.edges = edges; }
            if (sharpness !== undefined) { this.sharpness = sharpness; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The edges to crease, each named by the ids of its two points and listed once.
         * @default undefined
         */
        edges!: Base.SubdEdge[];
        /**
         * How sharp the edges stay, from 0 to 10: each level of subdivision takes 1 away, 10 keeps
         * them sharp at every level and 0 takes the crease away.
         * @default 10
         * @minimum 0
         * @maximum 10
         * @step 0.5
         */
        sharpness?: number | undefined = 10;
    }
    /**
     * A subdivision cage and the edges to make smooth again, for `subd.edit.uncrease`.
     * @beta
     */
    export class SubdUncreaseDto {
        constructor(cage?: Base.SubdCage, edges?: Base.SubdEdge[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (edges !== undefined) { this.edges = edges; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The edges to make smooth, each listed once. Left out, every crease is taken away.
         * @default undefined
         * @optional true
         */
        edges?: Base.SubdEdge[] | undefined;
    }
    /**
     * A subdivision cage, the plane to mirror it in and how close a point must be to lie on the
     * plane, for `subd.edit.mirror` and `subd.edit.symmetrize`.
     * @beta
     */
    export class SubdMirrorDto {
        constructor(cage?: Base.SubdCage, plane?: Base.SubdSymmetry, tolerance?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (plane !== undefined) { this.plane = plane; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The plane, as a point on it and its normal. Left out, the cage's own `symmetry` plane
         * is used.
         * @default undefined
         * @optional true
         */
        plane?: Base.SubdSymmetry | undefined;
        /**
         * How close to the plane a point must be to lie on it, in model units; such points move
         * onto the plane and both halves share them.
         * @default 0.001
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.001
         */
        tolerance?: number | undefined = 0.001;
    }
    /**
     * A subdivision cage and how many times to split its faces, for `subd.edit.subdivide`.
     * @beta
     */
    export class SubdSubdivideDto {
        constructor(cage?: Base.SubdCage, levels?: number) {
            if (cage !== undefined) { this.cage = cage; }
            if (levels !== undefined) { this.levels = levels; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * How many times every face is split into four-sided faces, one at each of its corners;
         * each level makes about four times as many faces.
         * @default 1
         * @minimum 1
         * @maximum 8
         * @step 1
         */
        levels?: number | undefined = 1;
    }
    /**
     * A subdivision cage, the name of a tag and the faces to add to it, for `subd.edit.tagFaces`.
     * @beta
     */
    export class SubdTagFacesDto {
        constructor(cage?: Base.SubdCage, tag?: string, faces?: string[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (tag !== undefined) { this.tag = tag; }
            if (faces !== undefined) { this.faces = faces; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The name of the tag; it is made when the cage has no tag of that name yet.
         * @default undefined
         */
        tag!: string;
        /**
         * The ids of the faces to add, each listed once.
         * @default undefined
         */
        faces!: string[];
    }
    /**
     * A subdivision cage, the name of one of its tags and the faces to take out of it, for
     * `subd.edit.untag`.
     * @beta
     */
    export class SubdUntagDto {
        constructor(cage?: Base.SubdCage, tag?: string, faces?: string[]) {
            if (cage !== undefined) { this.cage = cage; }
            if (tag !== undefined) { this.tag = tag; }
            if (faces !== undefined) { this.faces = faces; }
        }
        /**
         * The cage, as the `subd.create` methods make it.
         * @default undefined
         */
        cage!: Base.SubdCage;
        /**
         * The name of a tag of the cage.
         * @default undefined
         */
        tag!: string;
        /**
         * The ids of the faces to take out, each listed once. Left out, the whole tag is removed.
         * @default undefined
         * @optional true
         */
        faces?: string[] | undefined;
    }
}
