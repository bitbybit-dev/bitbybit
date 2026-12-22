/* eslint-disable @typescript-eslint/no-namespace */
import { Base } from "./base-inputs";


/**
 * Parameters for polygonal mesh geometry: vertex, index and normal data, the options for building and
 * inspecting a mesh, and the settings that control conversion between the mesh representations the
 * different kernels and the renderer expect.
 */
export namespace Mesh {
    /**
     * A point and a plane for `mesh.signedDistanceToPlane`.
     */
    export class SignedDistanceFromPlaneToPointDto {
        constructor(point?: Base.Point3, plane?: Base.TrianglePlane3) {
            if (point !== undefined) { this.point = point; }
            if (plane !== undefined) { this.plane = plane; }
        }
        /**
         * The point to measure from.
         * @default undefined
         */
        point!: Base.Point3;
        /**
         * The plane as a unit normal and its distance from the origin along that normal, such as
         * `calculateTrianglePlane` gives.
         * @default undefined
         */
        plane!: Base.TrianglePlane3;
    }

    /**
     * One triangle as three points, for methods that read it.
     */
    export class TriangleDto {
        constructor(triangle?: Base.Triangle3) {
            if (triangle !== undefined) { this.triangle = triangle; }
        }
        /**
         * The triangle as three points.
         * @default undefined
         */
        triangle!: Base.Triangle3;
    }
    /**
     * A point and a triangle for `mesh.closestPointOnTriangle`.
     */
    export class PointTriangleDto {
        constructor(point?: Base.Point3, triangle?: Base.Triangle3) {
            if (point !== undefined) { this.point = point; }
            if (triangle !== undefined) { this.triangle = triangle; }
        }
        /**
         * The point to measure from.
         * @default undefined
         */
        point!: Base.Point3;
        /**
         * The corners to search between, in the order the weights come back in.
         * @default undefined
         */
        triangle!: Base.Triangle3;
    }
    /**
     * A triangle and a tolerance for `mesh.calculateTrianglePlane`.
     */
    export class TriangleToleranceDto {
        constructor(triangle?: Base.Triangle3) {
            if (triangle !== undefined) { this.triangle = triangle; }
        }
        /**
         * The triangle as three points.
         * @default undefined
         */
        triangle!: Base.Triangle3;
        /**
         * A triangle whose normal is shorter than this counts as having no area.
         * @default 1e-7
         * @minimum 0
         * @maximum Infinity
         * @step 1e-7
         */
        tolerance?: number | undefined = 1e-7;
    }

    /**
     * Two triangles and a tolerance for `mesh.triangleTriangleIntersection`.
     */
    export class TriangleTriangleToleranceDto {
        constructor(triangle1?: Base.Triangle3, triangle2?: Base.Triangle3, tolerance?: number) {
            if (triangle1 !== undefined) { this.triangle1 = triangle1; }
            if (triangle2 !== undefined) { this.triangle2 = triangle2; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
        }
        /**
         * The first triangle as three points.
         * @default undefined
         */
        triangle1!: Base.Triangle3;
        /**
         * The second triangle as three points.
         * @default undefined
         */
        triangle2!: Base.Triangle3;
        /**
         * Distances below this, in model units, count as zero when deciding whether the triangles
         * touch.
         * @default 1e-7
         * @minimum 0
         * @maximum Infinity
         * @step 1e-7
         */
        tolerance?: number | undefined = 1e-7;
    }
    /**
     * Two meshes and a tolerance for `mesh.meshMeshIntersectionSegments`,
     * `mesh.meshMeshIntersectionPolylines` and `mesh.meshMeshIntersectionPoints`.
     */
    export class MeshMeshToleranceDto {
        constructor(mesh1?: Base.Mesh3, mesh2?: Base.Mesh3, tolerance?: number) {
            if (mesh1 !== undefined) { this.mesh1 = mesh1; }
            if (mesh2 !== undefined) { this.mesh2 = mesh2; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
        }
        /**
         * The first mesh, as a list of triangles.
         * @default undefined
         */
        mesh1!: Base.Mesh3;
        /**
         * The second mesh, as a list of triangles.
         * @default undefined
         */
        mesh2!: Base.Mesh3;
        /**
         * Distances below this, in model units, count as zero: when deciding whether triangles
         * touch and when joining segment ends into polylines.
         * @default 1e-7
         * @minimum 0
         * @maximum Infinity
         * @step 1e-7
         */
        tolerance?: number | undefined = 1e-7;
    }
    /**
     * A flat outline and the holes cut through it, for `mesh.triangulatePolygon`.
     */
    export class PolygonWithHolesDto {
        constructor(points?: Base.Point3[], holes?: Base.Point3[][]) {
            if (points !== undefined) { this.points = points; }
            if (holes !== undefined) { this.holes = holes; }
        }
        /**
         * The corners of the outline in order, all in one plane; the last need not repeat the first.
         * @default undefined
         */
        points!: Base.Point3[];
        /**
         * The holes, each a list of corners in the outline's plane and inside the outline.
         * @default undefined
         * @optional true
         */
        holes?: Base.Point3[][] | undefined;
    }
    /**
     * Closed loops lying in one plane and the rule that decides what they enclose, for
     * `mesh.triangulateLoops`.
     */
    export class TriangulateLoopsDto {
        constructor(loops?: Base.Point3[][], fillRule?: Base.loopFillRuleEnum) {
            if (loops !== undefined) { this.loops = loops; }
            if (fillRule !== undefined) { this.fillRule = fillRule; }
        }
        /**
         * The loops, each a list of corners in one plane; the last need not repeat the first, and loops
         * may run either way and nest.
         * @default undefined
         */
        loops!: Base.Point3[][];
        /**
         * How the loops decide what is inside: `evenOdd` leaves every loop inside another open
         * whichever way it runs, as letters are filled; `nonZero` lets their directions count.
         * @default evenOdd
         */
        fillRule?: Base.loopFillRuleEnum | undefined = Base.loopFillRuleEnum.evenOdd;
    }
    /**
     * Two triangle meshes and how close they may come, for `mesh.meshesWithin`.
     */
    export class MeshesWithinDto {
        constructor(mesh1?: Base.Mesh3, mesh2?: Base.Mesh3, distance?: number) {
            if (mesh1 !== undefined) { this.mesh1 = mesh1; }
            if (mesh2 !== undefined) { this.mesh2 = mesh2; }
            if (distance !== undefined) { this.distance = distance; }
        }
        /**
         * The first mesh, as a list of triangles.
         * @default undefined
         */
        mesh1!: Base.Mesh3;
        /**
         * The second mesh, as a list of triangles.
         * @default undefined
         */
        mesh2!: Base.Mesh3;
        /**
         * How close the meshes may come, in model units; 0 asks whether they touch or cross.
         * @default 0
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        distance?: number | undefined = 0;
    }
    /**
     * A closed triangle mesh and a point, for `mesh.isPointInside`.
     */
    export class MeshPointDto {
        constructor(mesh?: Base.Mesh3, point?: Base.Point3) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (point !== undefined) { this.point = point; }
        }
        /**
         * The closed mesh, as a list of triangles.
         * @default undefined
         */
        mesh!: Base.Mesh3;
        /**
         * The point to test.
         * @default undefined
         */
        point!: Base.Point3;
    }
    /**
     * A triangle mesh and the points to find the nearest places on it for, for `mesh.closestPointsOnMesh`.
     */
    export class MeshPointsDto {
        constructor(mesh?: Base.Mesh3, points?: Base.Point3[]) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (points !== undefined) { this.points = points; }
        }
        /**
         * The mesh, as a list of triangles; it need not be closed.
         * @default undefined
         */
        mesh!: Base.Mesh3;
        /**
         * The points, anywhere in space.
         * @default undefined
         */
        points!: Base.Point3[];
    }
    /**
     * A triangle mesh, for `mesh.signedVolume` and other methods that read one.
     */
    export class MeshDto {
        constructor(mesh?: Base.Mesh3) {
            if (mesh !== undefined) { this.mesh = mesh; }
        }
        /**
         * The mesh, as a list of triangles.
         * @default undefined
         */
        mesh!: Base.Mesh3;
    }
    /**
     * Where `mesh.icosphere` puts its sphere, how large it is and how finely it is triangulated.
     */
    export class IcosphereDto {
        constructor(center?: Base.Point3, radius?: number, detail?: number) {
            if (center !== undefined) { this.center = center; }
            if (radius !== undefined) { this.radius = radius; }
            if (detail !== undefined) { this.detail = detail; }
        }
        /**
         * The sphere's center.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The sphere's radius, in model units.
         * @default 1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        radius?: number | undefined = 1;
        /**
         * How many times each triangle of the starting icosahedron is split in four, from 0 (20
         * triangles) to 6 (81,920 triangles).
         * @default 2
         * @minimum 0
         * @maximum 6
         * @step 1
         */
        detail?: number | undefined = 2;
    }
    /**
     * The size and the number of sides of the cone or cylinder `mesh.frustum` makes.
     */
    export class FrustumDto {
        constructor(center?: Base.Point3, direction?: Base.Vector3, bottomRadius?: number, topRadius?: number, height?: number, sides?: number) {
            if (center !== undefined) { this.center = center; }
            if (direction !== undefined) { this.direction = direction; }
            if (bottomRadius !== undefined) { this.bottomRadius = bottomRadius; }
            if (topRadius !== undefined) { this.topRadius = topRadius; }
            if (height !== undefined) { this.height = height; }
            if (sides !== undefined) { this.sides = sides; }
        }
        /**
         * The center of the bottom.
         * @default [0, 0, 0]
         */
        center?: Base.Point3 | undefined = [0, 0, 0];
        /**
         * The direction the shape rises in from `center`; its length does not matter.
         * @default [0, 1, 0]
         */
        direction?: Base.Vector3 | undefined = [0, 1, 0];
        /**
         * The radius at the bottom, in model units; 0 makes a point.
         * @default 1
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        bottomRadius?: number | undefined = 1;
        /**
         * The radius at the top, in model units; 0 makes a point, the bottom radius a cylinder.
         * @default 0.5
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        topRadius?: number | undefined = 0.5;
        /**
         * How tall the shape is, in model units.
         * @default 2
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        height?: number | undefined = 2;
        /**
         * How many flat sides go around the shape, at least 3.
         * @default 24
         * @minimum 3
         * @maximum Infinity
         * @step 1
         */
        sides?: number | undefined = 24;
    }
    /**
     * A list of triangles and a tolerance for `mesh.toIndexed`.
     */
    export class MeshToIndexedDto {
        constructor(mesh?: Base.Mesh3, tolerance?: number) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (tolerance !== undefined) { this.tolerance = tolerance; }
        }
        /**
         * The mesh, as a list of triangles.
         * @default undefined
         */
        mesh!: Base.Mesh3;
        /**
         * Corners closer than this in every coordinate, in model units, become one point; 0 joins
         * none.
         * @default 1e-7
         * @minimum 0
         * @maximum Infinity
         * @step 1e-7
         */
        tolerance?: number | undefined = 1e-7;
    }
    /**
     * An indexed mesh for `mesh.fromIndexed`, `mesh.smoothNormals`, `mesh.windingPieces` and
     * `mesh.orientConsistently`.
     */
    export class IndexedMeshDto {
        constructor(mesh?: Base.IndexedMesh) {
            if (mesh !== undefined) { this.mesh = mesh; }
        }
        /**
         * The mesh, with its points stored once and its triangles as point numbers.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
    }
    /**
     * An indexed mesh and the angle of its sharp edges for `mesh.creasedNormals`.
     */
    export class CreasedNormalsDto {
        constructor(mesh?: Base.IndexedMesh, angle?: number) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (angle !== undefined) { this.angle = angle; }
        }
        /**
         * The mesh, with its points stored once and its triangles as point numbers.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
        /**
         * Triangles that turn from each other by more than this, in degrees, keep a sharp edge
         * between them; 0 shades every triangle flat and 180 smooths across every edge.
         * @default 30
         * @minimum 0
         * @maximum 180
         * @step 1
         */
        angle?: number | undefined = 30;
    }
    /**
     * An indexed mesh, the mapping that lays texture coordinates on it and where an image goes on
     * them, for `mesh.mappedUvs`.
     * @beta
     */
    export class MappedUvsDto {
        constructor(mesh?: Base.IndexedMesh, mapping?: Base.uvMappingEnum, frame?: Base.Frame, size?: Base.Vector2, rotation?: number, offset?: Base.Vector2) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (mapping !== undefined) { this.mapping = mapping; }
            if (frame !== undefined) { this.frame = frame; }
            if (size !== undefined) { this.size = size; }
            if (rotation !== undefined) { this.rotation = rotation; }
            if (offset !== undefined) { this.offset = offset; }
        }
        /**
         * The mesh, taken as one face, with `uvs` where the mapping reads its own coordinates and
         * `normals` to tell which side it is seen from.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
        /**
         * How the coordinates are laid on the mesh.
         * @default auto
         */
        mapping?: Base.uvMappingEnum | undefined = Base.uvMappingEnum.auto;
        /**
         * The frame mappings use: `planar` looks along its normal, `cylindrical` and `spherical`
         * wrap round it, `box` picks its axes, `surface` stands images upright along it; left out,
         * the Y-up ground.
         * @default undefined
         * @optional true
         */
        frame?: Base.Frame | undefined;
        /**
         * The width and height one copy of the image covers on the mesh, in model units; left out,
         * the coordinates stay in model units.
         * @default undefined
         * @optional true
         */
        size?: Base.Vector2 | undefined;
        /**
         * How far the image is turned, in degrees counterclockwise as the mesh is seen from outside.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        rotation?: number | undefined = 0;
        /**
         * How far the image is moved, right and up along its own sides, in model units.
         * @default [0, 0]
         */
        offset?: Base.Vector2 | undefined = [0, 0];
    }
    /**
     * An indexed mesh taken as a whole, such as a solid's, the mapping that lays texture coordinates
     * on it, where an image goes on them and the angle of its sharp edges, for `mesh.mappedMesh`.
     * @beta
     */
    export class MappedMeshDto {
        constructor(mesh?: Base.IndexedMesh, mapping?: Base.uvMappingEnum, frame?: Base.Frame, size?: Base.Vector2, rotation?: number, offset?: Base.Vector2, angle?: number) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (mapping !== undefined) { this.mapping = mapping; }
            if (frame !== undefined) { this.frame = frame; }
            if (size !== undefined) { this.size = size; }
            if (rotation !== undefined) { this.rotation = rotation; }
            if (offset !== undefined) { this.offset = offset; }
            if (angle !== undefined) { this.angle = angle; }
        }
        /**
         * The mesh, with `uvs` where the mapping reads its own coordinates. Its `normals` are not
         * read: the result's come from `angle`.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
        /**
         * How the coordinates are laid on the mesh. `auto`, `triplanar` and `unwrap` lay `box`.
         * @default auto
         */
        mapping?: Base.uvMappingEnum | undefined = Base.uvMappingEnum.auto;
        /**
         * The frame mappings use: `planar` looks along its normal, `cylindrical` and `spherical`
         * wrap round it, `box` picks its axes; left out, the Y-up ground.
         * @default undefined
         * @optional true
         */
        frame?: Base.Frame | undefined;
        /**
         * The width and height one copy of the image covers on the mesh, in model units; left out,
         * the coordinates stay in model units.
         * @default undefined
         * @optional true
         */
        size?: Base.Vector2 | undefined;
        /**
         * How far the image is turned, in degrees counterclockwise as the mesh is seen from outside.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        rotation?: number | undefined = 0;
        /**
         * How far the image is moved, right and up along its own sides, in model units.
         * @default [0, 0]
         */
        offset?: Base.Vector2 | undefined = [0, 0];
        /**
         * Triangles that turn from each other by more than this, in degrees, keep a sharp edge
         * between them; 0 shades every triangle flat and 180 smooths across every edge.
         * @default 30
         * @minimum 0
         * @maximum 180
         * @step 1
         */
        angle?: number | undefined = 30;
    }
    /**
     * A mesh and the frame, size and depth of a decal laid on it, for `mesh.decalMesh`.
     * @beta
     */
    export class DecalMeshDto {
        constructor(mesh?: Base.IndexedMesh, frame?: Base.Frame, size?: Base.Vector2, rotation?: number, depth?: number, lift?: number) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (frame !== undefined) { this.frame = frame; }
            if (size !== undefined) { this.size = size; }
            if (rotation !== undefined) { this.rotation = rotation; }
            if (depth !== undefined) { this.depth = depth; }
            if (lift !== undefined) { this.lift = lift; }
        }
        /**
         * The mesh the decal is laid on, with `normals` where it is curved.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
        /**
         * Where the decal sits: its middle at the origin, seen from the side the normal points to,
         * with the image's right along the direction.
         * @default undefined
         */
        frame!: Base.Frame;
        /**
         * The width and height the image covers, in model units.
         * @default undefined
         */
        size!: Base.Vector2;
        /**
         * How far the image is turned, in degrees counterclockwise as seen from the side the
         * normal points to.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        rotation?: number | undefined = 0;
        /**
         * How deep the decal reaches through the mesh, in model units, half in front of the frame
         * and half behind; left out, the larger of the width and the height.
         * @default undefined
         * @optional true
         */
        depth?: number | undefined;
        /**
         * How far the decal stands off the mesh along its normals, in model units, so it is drawn
         * over the mesh rather than in it.
         * @default 0
         * @minimum 0
         * @step 0.01
         */
        lift?: number | undefined = 0;
    }
    /**
     * A grid of points, row by row, for `mesh.fromPointGrid`.
     * @beta
     */
    export class PointGridDto {
        constructor(points?: Base.Point3[][]) {
            if (points !== undefined) { this.points = points; }
        }
        /**
         * The points row by row, at least two rows of at least two points, every row as long as
         * the first.
         * @default undefined
         */
        points!: Base.Point3[][];
    }
}
