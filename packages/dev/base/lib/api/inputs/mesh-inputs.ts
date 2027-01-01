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
     * Two prepared meshes, where each stands and how far to look, for `mesh.clearance`.
     * @beta
     */
    export class MeshClearanceDto {
        constructor(mesh1?: Base.PreparedMesh, mesh2?: Base.PreparedMesh, transformation1?: Base.TransformMatrixes | Base.TransformMatrix, transformation2?: Base.TransformMatrixes | Base.TransformMatrix, within?: number, before?: Base.MeshClearance3) {
            if (mesh1 !== undefined) { this.mesh1 = mesh1; }
            if (mesh2 !== undefined) { this.mesh2 = mesh2; }
            if (transformation1 !== undefined) { this.transformation1 = transformation1; }
            if (transformation2 !== undefined) { this.transformation2 = transformation2; }
            if (within !== undefined) { this.within = within; }
            if (before !== undefined) { this.before = before; }
        }
        /**
         * The first mesh, as `mesh.prepare` makes it.
         * @default undefined
         */
        mesh1!: Base.PreparedMesh;
        /**
         * The second mesh, as `mesh.prepare` makes it.
         * @default undefined
         */
        mesh2!: Base.PreparedMesh;
        /**
         * Where the first mesh stands, as a transformation that only moves and turns; without it the
         * mesh stays where it is.
         * @default undefined
         * @optional true
         */
        transformation1?: Base.TransformMatrixes | Base.TransformMatrix | undefined;
        /**
         * Where the second mesh stands, as a transformation that only moves and turns; without it the
         * mesh stays where it is.
         * @default undefined
         * @optional true
         */
        transformation2?: Base.TransformMatrixes | Base.TransformMatrix | undefined;
        /**
         * How far to look, in model units: meshes farther apart give no answer, which is much quicker.
         * Without it the distance is always found.
         * @default undefined
         * @optional true
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        within?: number | undefined;
        /**
         * The last answer for the same two meshes, where the search starts; it makes the next one
         * quicker when they moved only a little and never changes the distance.
         * @default undefined
         * @optional true
         */
        before?: Base.MeshClearance3 | undefined;
    }
    /**
     * Two prepared meshes and where each stands, for `mesh.crossingLines`.
     * @beta
     */
    export class CrossingLinesDto {
        constructor(mesh1?: Base.PreparedMesh, mesh2?: Base.PreparedMesh, transformation1?: Base.TransformMatrixes | Base.TransformMatrix, transformation2?: Base.TransformMatrixes | Base.TransformMatrix) {
            if (mesh1 !== undefined) { this.mesh1 = mesh1; }
            if (mesh2 !== undefined) { this.mesh2 = mesh2; }
            if (transformation1 !== undefined) { this.transformation1 = transformation1; }
            if (transformation2 !== undefined) { this.transformation2 = transformation2; }
        }
        /**
         * The first mesh, as `mesh.prepare` makes it.
         * @default undefined
         */
        mesh1!: Base.PreparedMesh;
        /**
         * The second mesh, as `mesh.prepare` makes it.
         * @default undefined
         */
        mesh2!: Base.PreparedMesh;
        /**
         * Where the first mesh stands, as a transformation that only moves and turns; without it the
         * mesh stays where it is.
         * @default undefined
         * @optional true
         */
        transformation1?: Base.TransformMatrixes | Base.TransformMatrix | undefined;
        /**
         * Where the second mesh stands, as a transformation that only moves and turns; without it the
         * mesh stays where it is.
         * @default undefined
         * @optional true
         */
        transformation2?: Base.TransformMatrixes | Base.TransformMatrix | undefined;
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
     * A triangle mesh and a ray that may meet it, for `mesh.rayHit`.
     */
    export class MeshRayDto {
        constructor(mesh?: Base.Mesh3, origin?: Base.Point3, direction?: Base.Vector3) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (origin !== undefined) { this.origin = origin; }
            if (direction !== undefined) { this.direction = direction; }
        }
        /**
         * The mesh, as a list of triangles; it need not be closed.
         * @default undefined
         */
        mesh!: Base.Mesh3;
        /**
         * The point the ray starts from.
         * @default undefined
         */
        origin!: Base.Point3;
        /**
         * The way the ray runs, without end; its length does not matter.
         * @default undefined
         */
        direction!: Base.Vector3;
    }
    /**
     * A triangle mesh and the plane that cuts it, for `mesh.planeSection`.
     */
    export class MeshPlaneDto {
        constructor(mesh?: Base.Mesh3, origin?: Base.Point3, normal?: Base.Vector3) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (origin !== undefined) { this.origin = origin; }
            if (normal !== undefined) { this.normal = normal; }
        }
        /**
         * The mesh, as a list of triangles; it need not be closed.
         * @default undefined
         */
        mesh!: Base.Mesh3;
        /**
         * A point the plane runs through.
         * @default undefined
         */
        origin!: Base.Point3;
        /**
         * The way the plane faces, square to it; its length does not matter.
         * @default undefined
         */
        normal!: Base.Vector3;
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
     * A half section and the frame it is turned about, for `mesh.revolve`.
     * @beta
     */
    export class RevolveDto {
        constructor(profile?: Base.Point2[], rounding?: number, frame?: Base.Frame, segments?: number) {
            if (profile !== undefined) { this.profile = profile; }
            if (rounding !== undefined) { this.rounding = rounding; }
            if (frame !== undefined) { this.frame = frame; }
            if (segments !== undefined) { this.segments = segments; }
        }
        /**
         * The corners of the half section, each a distance from the axis and a height along it, in
         * either direction round; the last joins back to the first.
         * @default undefined
         */
        profile!: Base.Point2[];
        /**
         * The radius the corners are rounded with, in model units; a corner whose sides are too short
         * for it takes less, and one on the axis stays sharp.
         * @default 0
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        rounding?: number | undefined = 0;
        /**
         * Where the solid stands: heights count from the frame's origin along its normal; left out, up
         * the Y axis from the origin.
         * @default undefined
         * @optional true
         */
        frame?: Base.Frame | undefined;
        /**
         * How many flat pieces go around, at least 3. With 10 or fewer the edges between upright ones
         * stay sharp, so 6 makes a hexagonal bar.
         * @default 48
         * @minimum 3
         * @maximum Infinity
         * @step 1
         */
        segments?: number | undefined = 48;
    }
    /**
     * A flat outline and how it is raised to a solid, for `mesh.extrude`.
     * @beta
     */
    export class ExtrudeDto {
        constructor(outline?: Base.Point2[], holes?: Base.Point2[][], depth?: number, cornerRadius?: number, rounding?: number, twist?: number, scales?: Base.Point2[], frame?: Base.Frame, segments?: number) {
            if (outline !== undefined) { this.outline = outline; }
            if (holes !== undefined) { this.holes = holes; }
            if (depth !== undefined) { this.depth = depth; }
            if (cornerRadius !== undefined) { this.cornerRadius = cornerRadius; }
            if (rounding !== undefined) { this.rounding = rounding; }
            if (twist !== undefined) { this.twist = twist; }
            if (scales !== undefined) { this.scales = scales; }
            if (frame !== undefined) { this.frame = frame; }
            if (segments !== undefined) { this.segments = segments; }
        }
        /**
         * The outline's corners in order, in either direction; the last joins back to the first.
         * @default undefined
         */
        outline!: Base.Point2[];
        /**
         * Outlines inside it that stay open through the whole depth, each its own list of corners.
         * @default undefined
         * @optional true
         */
        holes?: Base.Point2[][] | undefined;
        /**
         * How far the outline is raised, in model units.
         * @default 1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        depth?: number | undefined = 1;
        /**
         * The radius the corners of the outline and the holes are rounded with, in model units; a corner
         * whose sides are too short for it takes less.
         * @default 0
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        cornerRadius?: number | undefined = 0;
        /**
         * The radius of the edges round the bottom and the top, in model units; it is made smaller
         * where the solid is too thin for it.
         * @default 0
         * @minimum 0
         * @maximum Infinity
         * @step 0.1
         */
        rounding?: number | undefined = 0;
        /**
         * How far the top is turned against the bottom about the frame's normal, in degrees, as the
         * flutes of a drill are.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 15
         */
        twist?: number | undefined = 0;
        /**
         * How large it is at each height, roundings included, about the frame's origin: pairs of a rising
         * height, 0 to 1, and a scale. Left out, 1 throughout.
         * @default undefined
         * @optional true
         */
        scales?: Base.Point2[] | undefined;
        /**
         * Where the outline lies: its X along the frame's direction, raised along the normal. Left out,
         * it lies on the ground, its Y along minus Z.
         * @default undefined
         * @optional true
         */
        frame?: Base.Frame | undefined;
        /**
         * How many straight pieces draw a quarter turn of a rounded corner or of the twist. A rounded
         * edge takes half as many, at least 3.
         * @default 8
         * @minimum 1
         * @maximum Infinity
         * @step 1
         */
        segments?: number | undefined = 8;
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
     * An indexed mesh for `mesh.fromIndexed`, `mesh.smoothNormals`, `mesh.windingPieces`,
     * `mesh.orientConsistently`, `mesh.isClosed` and `mesh.prepare`.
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
     * An indexed mesh and where to put it, for `mesh.transformMesh`.
     * @beta
     */
    export class TransformMeshDto {
        constructor(mesh?: Base.IndexedMesh, transformation?: Base.TransformMatrixes | Base.TransformMatrix) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (transformation !== undefined) { this.transformation = transformation; }
        }
        /**
         * The mesh, with its points stored once and its triangles as point numbers.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
        /**
         * The matrix to move the mesh by, or a list of them applied in order, as `transforms` gives them.
         * @default undefined
         */
        transformation!: Base.TransformMatrixes | Base.TransformMatrix;
    }
    /**
     * The indexed meshes that `mesh.joinMeshes` puts into one.
     * @beta
     */
    export class JoinMeshesDto {
        constructor(meshes?: Base.IndexedMesh[]) {
            if (meshes !== undefined) { this.meshes = meshes; }
        }
        /**
         * The meshes, in the order their points and triangles follow in the joined one.
         * @default undefined
         */
        meshes!: Base.IndexedMesh[];
    }
    /**
     * A closed indexed mesh and the density of what it is made of, for `mesh.massProperties`.
     * @beta
     */
    export class MassPropertiesDto {
        constructor(mesh?: Base.IndexedMesh, density?: number) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (density !== undefined) { this.density = density; }
        }
        /**
         * The mesh, closed, with its points stored once and its triangles as point numbers.
         * @default undefined
         */
        mesh!: Base.IndexedMesh;
        /**
         * How heavy one cubic model unit of it is: steel is 7850 kg in a cubic meter, or 7.85e-6 kg in
         * a cubic millimeter. `simulation.physics` always takes cubic meters.
         * @default 1
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.1
         */
        density?: number | undefined = 1;
    }
    /**
     * Mass properties and where to take them, for `mesh.transformMassProperties`.
     * @beta
     */
    export class TransformMassPropertiesDto {
        constructor(properties?: Base.MassProperties, transformation?: Base.TransformMatrixes | Base.TransformMatrix) {
            if (properties !== undefined) { this.properties = properties; }
            if (transformation !== undefined) { this.transformation = transformation; }
        }
        /**
         * The mass properties, as `mesh.massProperties` gives them.
         * @default undefined
         */
        properties!: Base.MassProperties;
        /**
         * The matrix, or the matrices in order. They may turn and move, not mirror or resize.
         * @default undefined
         */
        transformation!: Base.TransformMatrixes | Base.TransformMatrix;
    }
    /**
     * The mass properties of several bodies, for `mesh.joinMassProperties`.
     * @beta
     */
    export class JoinMassPropertiesDto {
        constructor(properties?: Base.MassProperties[]) {
            if (properties !== undefined) { this.properties = properties; }
        }
        /**
         * The mass properties of each body, all in one coordinate system.
         * @default undefined
         */
        properties!: Base.MassProperties[];
    }
    /**
     * Points to wrap and how many corners the wrapping may have, for `mesh.convexHull`.
     * @beta
     */
    export class ConvexHullDto {
        constructor(points?: Base.Point3[], mostCorners?: number) {
            if (points !== undefined) { this.points = points; }
            if (mostCorners !== undefined) { this.mostCorners = mostCorners; }
        }
        /**
         * The points, in any order.
         * @default undefined
         */
        points!: Base.Point3[];
        /**
         * The most corners the hull may have. With fewer than it needs it stays a little inside the points.
         * Left out, it has as many as it needs.
         * @default undefined
         * @optional true
         * @minimum 4
         * @maximum Infinity
         * @step 1
         */
        mostCorners?: number | undefined;
    }
    /**
     * An indexed mesh and the angle of its sharp edges for `mesh.creasedNormals`.
     */
    export class CreasedNormalsDto {
        constructor(mesh?: Base.IndexedMesh, angle?: number, keepFlat?: boolean) {
            if (mesh !== undefined) { this.mesh = mesh; }
            if (angle !== undefined) { this.angle = angle; }
            if (keepFlat !== undefined) { this.keepFlat = keepFlat; }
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
        /**
         * Whether a whole flat face counts by its size, so it stays flat beside the roundings it meets.
         * An angle near 50 then suits most parts.
         * @default false
         */
        keepFlat?: boolean | undefined = false;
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
