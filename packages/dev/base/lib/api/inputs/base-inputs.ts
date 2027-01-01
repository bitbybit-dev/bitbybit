/* eslint-disable @typescript-eslint/no-namespace */
/**
 * Base namespace containing foundational types and enums used across all bitbybit packages.
 * This is the single source of truth - other packages extend this via module augmentation.
 */
export namespace Base {
    /**
     * A color as a CSS string - a hex value such as #ff8800, or any other form the browser
     * accepts. This is the form every draw option and material takes; use the color API to convert
     * to and from RGB and HSL.
     */
    export type Color = string;
    /**
     * A color as separate red, green and blue channels, each 0-255. Use it when you need to compute
     * with the channels; convert to a Color string before handing it to a draw call.
     */
    export type ColorRGB = { r: number, g: number, b: number };
    /**
     * Red, green and blue channels plus an alpha channel for transparency. Alpha 0 is fully
     * transparent, 1 fully opaque.
     */
    export type ColorRGBA = { r: number, g: number, b: number, a: number };
    /**
     * An engine material object, passed through untyped because its shape depends on which renderer
     * is in use. Create one through the engine's material API rather than by hand.
     */
    export type Material = any;
    /**
     * A point in the plane as [x, y]. Points and vectors share the same array shape - the difference
     * is meaning, not structure: a point is a position, a vector is a direction and a magnitude.
     */
    export type Point2 = [number, number];
    /**
     * A direction and magnitude in the plane as [x, y]. Structurally identical to Point2; use this
     * name where the value means a direction rather than a position.
     */
    export type Vector2 = [number, number];
    /**
     * A point in space as [x, y, z], and the single most common type in the whole API. Y is up.
     * A plain array, so it survives JSON, passes between kernels unchanged, and can be built by
     * ordinary array code without a constructor.
     */
    export type Point3 = [number, number, number];
    /**
     * A direction and magnitude in space as [x, y, z]. Structurally identical to Point3; use this
     * name where the value means a direction - a normal, an axis, an offset - rather than a position.
     * Many operations expect it normalized, and say so on the parameter.
     */
    export type Vector3 = [number, number, number];
    /**
     * A rotation as four numbers [x, y, z, w]: the axis scaled by the sine of half the angle, then
     * the cosine of half the angle. The order glTF and the renderers store rotations in; a
     * quaternion of length 1 is a pure rotation, and one of any other length is scaled to 1 where it
     * is read.
     */
    export type Quaternion = [number, number, number, number];
    /**
     * A rotation as the axis it turns about, of length 1, and the angle in degrees, positive
     * counter-clockwise when the axis points toward you.
     */
    export type AxisAngle = { axis: Vector3; angle: number; };
    /**
     * An axis in space: an origin point and a direction vector. Used wherever an operation needs both
     * a position and an orientation - rotating about an arbitrary line, revolving a profile, mirroring
     * across a line.
     */
    export type Axis3 = { origin: Base.Point3, direction: Base.Vector3 };
    /**
     * An axis in the plane: an origin point and a direction vector.
     */
    export type Axis2 = { origin: Base.Point2, direction: Base.Vector2 };
    /**
     * A finite straight segment in the plane as a pair of points, [start, end].
     */
    export type Segment2 = [Point2, Point2];
    /**
     * A finite straight segment in space as a pair of points, [start, end]. The array form, as opposed
     * to Line3 which names its ends; both describe the same thing and different APIs prefer different
     * shapes.
     */
    export type Segment3 = [Point3, Point3];
    /** Triangle plane is efficient definition described by a normal vector and d value (N dot X = d) */
    export type TrianglePlane3 = { normal: Vector3; d: number; }
    /**
     * A triangle as three points. The winding order decides which way the face points, so reversing it
     * flips the normal.
     */
    export type Triangle3 = [Base.Point3, Base.Point3, Base.Point3];
    /**
     * The point of a triangle nearest to another point, with the share of each corner in it:
     * `point` is `weights[0]` times the first corner plus `weights[1]` times the second plus
     * `weights[2]` times the third, and the weights add up to 1.
     */
    export type TrianglePoint3 = { point: Point3; weights: Vector3; };
    /**
     * Where a ray meets a mesh: the `point`, the number of the `triangle` it lies on, counted from 0,
     * how much each corner of that triangle counts towards the point, and its `distance` from the
     * start of the ray, in model units. The `weights` add up to 1, so a value the corners carry, such
     * as a temperature, is at the point `weights[0]` times the first corner's plus `weights[1]` times
     * the second's plus `weights[2]` times the third's.
     */
    export type MeshRayHit3 = { point: Point3; triangle: number; weights: Vector3; distance: number; };
    /**
     * A mesh as a flat list of triangles. The simplest possible mesh representation - no shared
     * vertices and no index buffer - which makes it easy to build and to reason about, at the cost of
     * repeating coordinates.
     */
    export type Mesh3 = Triangle3[];
    /**
     * A mesh whose points are stored once and whose triangles refer to them by number, the layout
     * glTF and game engines draw. `positions` holds x, y, z for each point in turn, `indices` three
     * point numbers, counted from 0, for each triangle, and `normals`, when present, one direction
     * x, y, z for each point, and `uvs`, when present, two texture coordinates for each point.
     * Triangles that share a corner share its number, which is how the mesh knows its neighbours.
     */
    export type IndexedMesh = { positions: number[], indices: number[], normals?: number[], uvs?: number[] };
    /**
     * The connected pieces of a mesh, and the triangles to turn over so that each piece is wound one
     * way. `turnOver` and `pieces` hold one entry per triangle, in the mesh's order; pieces are
     * numbered from 0 and `count` says how many there are.
     */
    export type MeshWindingPieces = { turnOver: boolean[], pieces: number[], count: number };
    /**
     * A mesh made ready for many distance questions. `mesh.prepare` makes one; keep it for as long as
     * the mesh keeps its shape and move it with a transformation instead of making it again. Its
     * contents are for the library alone. Experimental: the shape may still change.
     * @beta
     */
    export interface PreparedMesh {
        /**
         * Part of the prepared data.
         */
        corners: Float64Array;
        /**
         * Part of the prepared data.
         */
        boxes: Float64Array;
        /**
         * Part of the prepared data.
         */
        starts: Uint32Array;
        /**
         * Part of the prepared data.
         */
        counts: Uint32Array;
        /**
         * Part of the prepared data.
         */
        lefts: Int32Array;
        /**
         * Part of the prepared data.
         */
        rights: Int32Array;
    }
    /**
     * How near two meshes come: the `distance` in model units, 0 where they touch, cross or one holds
     * the other, the nearest points `point1` on the first mesh and `point2` on the second, and the
     * numbers of the triangles they lie on, counted from 0 in the order of the prepared meshes.
     * Experimental: the shape may still change.
     * @beta
     */
    export type MeshClearance3 = { distance: number; point1: Point3; point2: Point3; triangle1: number; triangle2: number; };
    /**
     * How hard a body is to turn about a point, along the axes X, Y and Z: the six numbers of its inertia
     * tensor, as a URDF file writes them. The last three are 0 for a body that lies evenly about the
     * axes. Experimental: the shape may still change.
     * @beta
     */
    export interface InertiaTensor {
        /**
         * About the X axis.
         */
        xx: number;
        /**
         * About the Y axis.
         */
        yy: number;
        /**
         * About the Z axis.
         */
        zz: number;
        /**
         * Between X and Y: below 0 where the weight lies along their diagonal.
         */
        xy: number;
        /**
         * Between X and Z.
         */
        xz: number;
        /**
         * Between Y and Z.
         */
        yz: number;
    }
    /**
     * What a body of an even material weighs, where its middle is and how hard it is to turn about that.
     * Experimental: the shape may still change.
     * @beta
     */
    export interface MassProperties {
        /**
         * The space it takes, in cubic model units.
         */
        volume: number;
        /**
         * The volume times the density.
         */
        mass: number;
        /**
         * The middle of its mass.
         */
        center: Point3;
        /**
         * The inertia about that middle, in the unit of the mass times square model units.
         */
        inertia: InertiaTensor;
    }
    /**
     * A NURBS curve as plain data: control points the curve is pulled towards, optional weights, and
     * knots that say where along the curve each control point acts. The knots are given as STEP and
     * IFC write them, distinct and rising, with how many times each repeats. Experimental: the shape
     * may still change.
     * @beta
     */
    export interface NurbsCurve {
        /**
         * The degree, from 1 to 25: 1 is a polyline, 2 a quadratic, 3 a cubic.
         */
        degree: number;
        /**
         * The control points, at least the degree plus one.
         */
        poles: Base.Point3[];
        /**
         * One weight above zero per control point, the largest at most 1e12 times the smallest; a
         * larger weight pulls the curve closer to its point. Left out, every weight is 1.
         */
        weights?: number[] | undefined;
        /**
         * The distinct knots, rising; the curve runs from the knot at index `degree` of the repeated
         * list to the one `degree` from its end.
         */
        knots: number[];
        /**
         * How many times each knot repeats. They add up to the number of control points plus the
         * degree plus one, or, for a periodic curve, to the number of control points plus the last.
         */
        multiplicities: number[];
        /**
         * Whether the curve closes on itself as smoothly as it runs elsewhere; its first and last
         * multiplicities are then equal and its control points wrap around.
         */
        periodic?: boolean | undefined;
    }
    /**
     * A NURBS surface as plain data: a net of control points in rows along U, each row running
     * along V, with optional weights, and its knots in each direction as distinct values with how
     * many times each repeats. Experimental: the shape may still change.
     * @beta
     */
    export interface NurbsSurface {
        /**
         * The degree along U, from 1 to 25.
         */
        degreeU: number;
        /**
         * The degree along V, from 1 to 25.
         */
        degreeV: number;
        /**
         * The control net: `poles[i][j]` is the point at row `i` along U and column `j` along V. Every
         * row holds the same number of points.
         */
        poles: Base.Point3[][];
        /**
         * One weight above zero per control point, in the same rows and columns as `poles`, the
         * largest at most 1e12 times the smallest. Left out, every weight is 1.
         */
        weights?: number[][] | undefined;
        /**
         * The distinct knots along U, rising.
         */
        knotsU: number[];
        /**
         * How many times each knot along U repeats; they add up to the number of rows plus
         * `degreeU` plus one, or, when periodic along U, to the number of rows plus the last.
         */
        multiplicitiesU: number[];
        /**
         * The distinct knots along V, rising.
         */
        knotsV: number[];
        /**
         * How many times each knot along V repeats; they add up to the number of columns plus
         * `degreeV` plus one, or, when periodic along V, to the number of columns plus the last.
         */
        multiplicitiesV: number[];
        /**
         * Whether the surface closes on itself along U as smoothly as it runs elsewhere.
         */
        periodicU?: boolean | undefined;
        /**
         * Whether the surface closes on itself along V as smoothly as it runs elsewhere.
         */
        periodicV?: boolean | undefined;
    }
    /**
     * Two sides of NURBS patches that run along the same curve and are joined into one edge: a patch
     * by its position in a list of patches, and a side by where it lies, `uStart` where u is at its
     * start, `uEnd`, `vStart` or `vEnd`. Both sides may belong to one patch, which closes it into a
     * tube. Experimental: the shape may still change.
     * @beta
     */
    export interface NurbsSeam {
        /**
         * The position of the first patch in the list, counted from 0.
         */
        patch: number;
        /**
         * The side of the first patch that the seam runs along.
         */
        side: "uStart" | "uEnd" | "vStart" | "vEnd";
        /**
         * The position of the second patch in the list, counted from 0; the same as `patch` for a
         * seam that joins two sides of one patch.
         */
        otherPatch: number;
        /**
         * The side of the second patch that the seam runs along.
         */
        otherSide: "uStart" | "uEnd" | "vStart" | "vEnd";
    }
    /**
     * A NURBS surface's preview grid compiled for one shape of control net: for each sample, the
     * control points it depends on and how much each one counts for its position and its two
     * derivatives. Applied to the net's points it gives positions and normals without evaluating the
     * surface again, as long as the degrees, knots and weights stay the same. Experimental: the shape
     * may still change.
     * @beta
     */
    export interface NurbsSurfaceMap {
        /**
         * The number of rows of control points along U the map applies to.
         */
        poleCountU: number;
        /**
         * The number of control points in each row, along V.
         */
        poleCountV: number;
        /**
         * The number of samples along U, the first on the start of the surface and the last on its
         * end.
         */
        samplesU: number;
        /**
         * The number of samples along V, the first on the start of the surface and the last on its
         * end.
         */
        samplesV: number;
        /**
         * The parameter of each sample along U, increasing: the even samples and any parameters the
         * map was compiled to sample as well.
         */
        parametersU: number[];
        /**
         * The parameter of each sample along V, increasing: the even samples and any parameters the
         * map was compiled to sample as well.
         */
        parametersV: number[];
        /**
         * How many control points each sample depends on: the degree along U plus one times the
         * degree along V plus one.
         */
        entriesPerSample: number;
        /**
         * For each sample in turn, the control points it depends on, each as its row times
         * `poleCountV` plus its column. Samples run along V first: sample `i` times `samplesV` plus `j`.
         */
        indices: number[];
        /**
         * The share of each listed control point in the sample's position, in the order of `indices`.
         */
        weights: number[];
        /**
         * The share of each listed control point in the sample's derivative along U.
         */
        weightsU: number[];
        /**
         * The share of each listed control point in the sample's derivative along V.
         */
        weightsV: number[];
        /**
         * The preview grid's triangles, three sample numbers each, facing the way the surface's
         * normal points.
         */
        triangles: number[];
    }
    /**
     * An edge of a subdivision cage, named by the ids of the two points it joins; either end may come
     * first. Experimental: the shape may still change.
     * @beta
     */
    export interface SubdEdge {
        /**
         * The id of the point at one end of the edge.
         */
        a: string;
        /**
         * The id of the point at the other end of the edge.
         */
        b: string;
    }

    /**
     * An edge of a subdivision cage held sharp: the edge between two points, named by their ids, and
     * how many levels of subdivision it stays sharp for. Experimental: the shape may still change.
     * @beta
     */
    export interface SubdCrease extends SubdEdge {
        /**
         * How sharp the edge stays, from 0 to 10. Each level of subdivision takes 1 away, so 2 keeps the
         * edge sharp for two levels and then lets it relax; a fraction blends the smooth and the sharp
         * shape, and 10 keeps it sharp at every level.
         */
        sharpness: number;
    }

    /**
     * A plane a subdivision cage is meant to be mirror symmetric about, as a point on it and its normal.
     * Experimental: the shape may still change.
     * @beta
     */
    export interface SubdSymmetry {
        /**
         * A point on the plane.
         */
        origin: Base.Point3;
        /**
         * The plane's normal; it need not be of length 1, but it may not be of length 0.
         */
        normal: Base.Vector3;
    }

    /**
     * A subdivision cage as plain data: points joined into faces, which a smooth surface follows the way
     * Catmull-Clark subdivision rounds them, with creases that keep edges sharp and corners held in
     * place. Every point and face has an id that later steps name it by; ids left out are `p0`, `p1`
     * and so on for points and `f0`, `f1` and so on for faces. Experimental: the shape may still change.
     * @beta
     */
    export interface SubdCage {
        /**
         * The points the faces join, in model units.
         */
        points: Base.Point3[];
        /**
         * Each face as the positions of its points in `points`, counted from 0, running
         * counterclockwise seen from outside. A face has at least three points and visits each once.
         */
        faces: number[][];
        /**
         * One id per point, each used once. Left out, the points are `p0`, `p1` and so on.
         */
        pointIds?: string[] | undefined;
        /**
         * One id per face, each used once. Left out, the faces are `f0`, `f1` and so on.
         */
        faceIds?: string[] | undefined;
        /**
         * The edges held sharp, each between two points that share an edge. An edge on the cage's
         * boundary is sharp without being listed.
         */
        creases?: SubdCrease[] | undefined;
        /**
         * The ids of points held in place: the surface passes through them. A point on the boundary
         * with only one face is held without being listed.
         */
        corners?: string[] | undefined;
        /**
         * Named sets of face ids, such as `neck` or `handle`.
         */
        tags?: Record<string, string[]> | undefined;
        /**
         * The plane the cage is meant to be mirror symmetric about, carried along unchanged.
         */
        symmetry?: SubdSymmetry | undefined;
        /**
         * Texture coordinates for the cage's corners, which the smooth surface carries across its
         * faces and the edit functions carry into the cages they make. Left out, the cage has none.
         */
        uvs?: SubdUvs | undefined;
    }

    /**
     * Texture coordinates on a subdivision cage: a list of coordinates and, for each face, which of them
     * sits at each of its corners. Faces that share an edge and give its two ends the same coordinates
     * join smoothly across it; where they give different ones, the edge is a seam and the texture is cut
     * there. The coordinates are in image units, so 0 to 1 spans an image once. Experimental: the shape
     * may still change.
     * @beta
     */
    export interface SubdUvs {
        /**
         * The coordinates as [u, v] pairs; v runs down the image, as glTF reads it.
         */
        coordinates: Base.Point2[];
        /**
         * Each face as the positions of its corners' coordinates in `coordinates`, counted from 0, in
         * the order of the face's points. Left out, there is one coordinate per cage point, in the
         * order of `points`, and the cage has no seams.
         */
        faces?: number[][] | undefined;
    }

    /**
     * A place on a surface: the id of a face and two parameters from 0 to 1 across it. On a cage face of
     * four points `u` runs from its first point toward its second and `v` from its first point toward its
     * last. A face of three, five or more points is addressed by its corner quads: `f3.0` is the quad at
     * the first point of `f3`, its `u` running toward the middle of the side to the next point and its
     * `v` toward the middle of the side from the point before. Experimental: the shape may still change.
     * @beta
     */
    export interface SurfaceAddress {
        /**
         * The face id, or the id of a corner quad of a face that is not four-sided.
         */
        face: string;
        /**
         * The first parameter across the face, from 0 to 1.
         */
        u: number;
        /**
         * The second parameter across the face, from 0 to 1.
         */
        v: number;
    }

    /**
     * NURBS patches that together follow the smooth surface of a subdivision cage, the seams that
     * join them, and where on the cage each patch lies. Experimental: the shape may still change.
     * @beta
     */
    export interface SubdPatches {
        /**
         * One bicubic patch per face of four points, or per corner quad when the cage has faces of
         * three, five or more points.
         */
        patches: NurbsSurface[];
        /**
         * The pairs of patch sides that meet along an edge of the cage; a side on the cage's
         * boundary is in no seam.
         */
        seams: NurbsSeam[];
        /**
         * The id of the cage face each patch lies in, in the order of `patches`.
         */
        faceIds: string[];
        /**
         * The face each patch covers as a surface address names it: the face id, or a corner quad id
         * such as `f3.0`.
         */
        quadIds: string[];
        /**
         * For a cage with texture coordinates, one patch of them per patch, in the order of
         * `patches` and over the same parameters: each control point is [u, v, 0]. Left out when the
         * cage has none.
         */
        uvPatches?: NurbsSurface[] | undefined;
    }

    /**
     * A subdivision cage's limit mesh compiled for one shape of cage: for each point of the limit mesh,
     * the cage points it depends on and how much each one counts. Applied to the cage's points it gives
     * the limit mesh without subdividing again, as long as the faces, creases and corners stay the same.
     * Experimental: the shape may still change.
     * @beta
     */
    export interface SubdMap {
        /**
         * The topology signature of the cage it was compiled from, as `subd.inspect.signature` gives it;
         * a cage whose signature differs needs a new map.
         */
        signature: string;
        /**
         * The level of subdivision it was compiled at.
         */
        level: number;
        /**
         * The number of cage points it reads.
         */
        pointCount: number;
        /**
         * The number of points of the limit mesh it gives: the cage's own points first, then the points
         * each level added.
         */
        limitPointCount: number;
        /**
         * Where the entries of each limit point start in `column` and `weight`, with the number of
         * entries last, so it holds one more value than there are limit points.
         */
        rowStart: number[];
        /**
         * For each entry, the cage point it reads, by its position in the cage's points.
         */
        column: number[];
        /**
         * For each entry, how much its cage point counts; the weights of each limit point add up to one.
         */
        weight: number[];
        /**
         * The limit mesh's triangles, three limit point numbers each and two per quad, facing the way the
         * cage's faces do.
         */
        triangles: number[];
        /**
         * For each triangle of `triangles`, the position among the cage's faces of the face it lies in,
         * counted from 0.
         */
        triangleFaces: number[];
        /**
         * For each cage edge, the limit point numbers along its smooth image, one more than 2 to the
         * power of `level`, from its lower-numbered cage point to the other.
         */
        edgeLines: number[][];
    }

    /**
     * What a subdivision cage is made of: its counts, the valence of each point, where it is not a
     * regular grid of quads, its open boundaries, and the budget its topology sets for irregular points.
     * Experimental: the shape may still change.
     * @beta
     */
    export interface SubdInfo {
        /**
         * The number of points.
         */
        pointCount: number;
        /**
         * The number of edges, each shared by one or two faces.
         */
        edgeCount: number;
        /**
         * The number of faces.
         */
        faceCount: number;
        /**
         * How many edges meet at each point, in the order of the cage's points.
         */
        valences: number[];
        /**
         * The ids of the points where the cage is not a regular grid of quads: inside, a valence other
         * than 4; on a boundary, other than 3, a boundary point with one face counting as regular.
         */
        extraordinaryPoints: string[];
        /**
         * Each open boundary as the ids of its points in order, running the way the faces along it run,
         * from its first point in the cage's order.
         */
        boundaryLoops: string[][];
        /**
         * Whether the cage has no open boundary.
         */
        closed: boolean;
        /**
         * Whether every face has four points.
         */
        quadsOnly: boolean;
        /**
         * Points minus edges plus faces: 2 for a closed cage shaped like a sphere, 0 for a torus, 1 for a
         * disc.
         */
        eulerCharacteristic: number;
        /**
         * The sum of 4 minus the valence over the inside points, 3 minus the valence over the boundary
         * points, and 4 minus the number of points over the faces. It always equals 4 times
         * `eulerCharacteristic`, so on a closed cage of quads it says how much the valences must stray
         * from 4: 8 for a shape like a sphere, such as eight points of valence 3.
         */
        budget: number;
    }
    /**
     * A coordinate frame: an origin, a normal (its z axis) and a direction (its x axis, square to the
     * normal); its y axis is the normal crossed with the direction, so the frame is right-handed. A
     * frame places things: shapes land on it, profiles are drawn in its plane.
     */
    export type Frame = { origin: Base.Point3, normal: Base.Vector3, direction: Base.Vector3 };
    /**
     * An infinite plane: an origin point, a normal vector, and a direction vector that fixes the
     * plane's rotation about its own normal.
     * @deprecated Use `Frame`, the same three fields; `Plane3` is removed in the next major version.
     */
    export type Plane3 = Frame;
    /**
     * The axis-aligned box enclosing a shape, as a min and a max corner, with the center and the
     * width, height and length filled in as a convenience. Use it to size a camera to a model, to lay
     * objects out without overlap, or to check a part fits a build volume.
     */
    export type BoundingBox = { min: Base.Point3, max: Base.Point3, center?: Base.Point3, width?: number, height?: number, length?: number };
    /**
     * A finite straight line in the plane, named as start and end.
     */
    export type Line2 = { start: Base.Point2, end: Base.Point2 };
    /**
     * A finite straight line in space, named as start and end. The named form, as opposed to Segment3
     * which is a pair of points; different APIs prefer different shapes.
     */
    export type Line3 = { start: Base.Point3, end: Base.Point3 };
    /**
     * A connected chain of points in space, optionally closed, with an optional color: a hex text
     * such as `#ff0000`, or `[r, g, b]` values from 0 to 1. Closing it turns the chain into an
     * outline that can become a face.
     */
    export type Polyline3 = { points: Base.Point3[], isClosed?: boolean, color?: string | number[] };
    /**
     * A connected chain of points in the plane, optionally closed, with an optional color: a hex
     * text such as `#ff0000`, or `[r, g, b]` values from 0 to 1.
     */
    export type Polyline2 = { points: Base.Point2[], isClosed?: boolean, color?: string | number[] };
    /**
     * A 3x3 transformation matrix as 9 numbers, for transforms in the plane.
     */
    export type TransformMatrix3x3 = [number, number, number, number, number, number, number, number, number];
    /**
     * A list of 3x3 transformation matrices, applied one after another, first to last, as one
     * combined transform in the plane.
     */
    export type TransformMatrixes3x3 = TransformMatrix3x3[];
    /**
     * A 4x4 transformation matrix as 16 numbers in column-major order, so the translation sits at
     * indices 12 to 14. Translation, rotation and scale combined into one value that any geometry
     * API will accept, so the same transform applies equally to points, curves and solids.
     */
    export type TransformMatrix = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
    /**
     * A list of 4x4 transformation matrices, applied one after another, first to last, as one
     * combined transform. A method that takes a list gives one result, not one per matrix.
     */
    export type TransformMatrixes = TransformMatrix[];

    /**
     * A run of numbers in one of a recipe's buffers: where it starts and how many numbers it holds.
     * @beta
     */
    export type RecipeRange = [number, number];
    /**
     * The numbers a recipe's nodes point into: coordinates in `f64`, triangle indices in `i32`.
     * @beta
     */
    export interface RecipeBuffers {
        /**
         * Coordinates: flat `x, y` pairs for polygons, `x, y, z` triples for triangle positions and
         * vertices, sixteen numbers for each frame of a loft, and the control points, weights and
         * knots of a brep node's curves and surfaces. Every number in it is finite and between minus
         * and plus one billion.
         */
        f64: Float64Array;
        /**
         * Triangle corners as positions counted from 0, three per triangle.
         */
        i32: Int32Array;
    }
    /**
     * A flat region in the XY plane: everything its boundary encloses, less everything any of its
     * holes encloses. The boundary and each hole are a range of `x, y` pairs without the first point
     * repeated, in either winding; a boundary that crosses itself keeps every loop it makes.
     * @beta
     */
    export interface RecipePolygonNode {
        /**
         * Always `polygon`.
         */
        op: "polygon";
        /**
         * The boundary, clockwise or counterclockwise.
         */
        points: RecipeRange;
        /**
         * The holes, clockwise or counterclockwise; they may overlap each other or reach past the
         * boundary, and only what lies inside the boundary is cut away.
         */
        holes: RecipeRange[];
    }
    /**
     * A flat disc in the XY plane. How many straight sides approximate it is left to the kernel that
     * builds the recipe.
     * @beta
     */
    export interface RecipeCircleNode {
        /**
         * Always `circle`.
         */
        op: "circle";
        /**
         * The centre, as `[x, y]`.
         */
        center: Point2;
        /**
         * The radius, above zero.
         */
        radius: number;
    }
    /**
     * A solid made by sweeping a polygon or circle node along a direction.
     * @beta
     */
    export interface RecipeExtrudeNode {
        /**
         * Always `extrude`.
         */
        op: "extrude";
        /**
         * The index of the polygon or circle node to sweep.
         */
        profile: number;
        /**
         * The direction of the sweep, which must not lie in the XY plane.
         */
        direction: Vector3;
        /**
         * How far to sweep along `direction`, which is normalised first, above zero.
         */
        depth: number;
    }
    /**
     * Everything on one side of a plane: the side `normal` points to. Used only as a tool of a
     * difference node, to cut a solid by the plane.
     * @beta
     */
    export interface RecipeHalfSpaceNode {
        /**
         * Always `halfSpace`.
         */
        op: "halfSpace";
        /**
         * A point on the plane.
         */
        origin: Point3;
        /**
         * The plane's normal, pointing into the half-space.
         */
        normal: Vector3;
    }
    /**
     * A solid with other solids or half-spaces cut away.
     * @beta
     */
    export interface RecipeDifferenceNode {
        /**
         * Always `difference`.
         */
        op: "difference";
        /**
         * The index of the solid to cut.
         */
        of: number;
        /**
         * The indices of what is cut away, all at once. A solid tool that ends within the recipe's
         * `tolerance` of a face of the solid, as the half-spaces before it leave the solid, passes
         * through that face: a side of the solid's bounding box, or a face inside it that the tool's end
         * lies wholly on.
         */
        tools: number[];
    }
    /**
     * A node moved, turned or scaled by a matrix.
     * @beta
     */
    export interface RecipeTransformNode {
        /**
         * Always `transform`.
         */
        op: "transform";
        /**
         * The index of the node to transform.
         */
        of: number;
        /**
         * Sixteen numbers in column-major order, with 0, 0, 0, 1 as the bottom row: a move, a turn,
         * a mirror and a scale, never a projection.
         */
        matrix: TransformMatrix;
    }
    /**
     * A host solid with openings cut through it, such as a wall with its doors' and windows' holes.
     * The same as a difference, kept apart so an executor can cut openings through flat hosts in 2D.
     * An opening that ends within the recipe's `tolerance` of a face of the host passes through that
     * face, a side of the host's bounding box or a face inside it that the opening's end lies wholly on,
     * so an opening as deep as its wall cuts through it however its placement rounds.
     * @beta
     */
    export interface RecipeVoidsNode {
        /**
         * Always `voids`.
         */
        op: "voids";
        /**
         * The index of the host solid.
         */
        host: number;
        /**
         * The indices of the opening solids.
         */
        openings: number[];
    }
    /**
     * A triangle mesh: positions and the triangles between them.
     * @beta
     */
    export interface RecipeTrianglesNode {
        /**
         * Always `triangles`.
         */
        op: "triangles";
        /**
         * A range of `x, y, z` triples in `f64`.
         */
        positions: RecipeRange;
        /**
         * A range of `i32` indices into the positions, three per triangle.
         */
        indices: RecipeRange;
    }
    /**
     * Several solids taken together as one, filling the space any of them fills. Parts that
     * overlap may come back joined into one solid, depending on the kernel that builds it.
     * @beta
     */
    export interface RecipeCompoundNode {
        /**
         * Always `compound`.
         */
        op: "compound";
        /**
         * The indices of the solids.
         */
        of: number[];
    }
    /**
     * Several solids joined into one, filling the space any of them fills, with no faces left where
     * they meet.
     * @beta
     */
    export interface RecipeUnionNode {
        /**
         * Always `union`.
         */
        op: "union";
        /**
         * The indices of the solids, at least one.
         */
        of: number[];
    }
    /**
     * The space every one of several solids fills.
     * @beta
     */
    export interface RecipeIntersectionNode {
        /**
         * Always `intersection`.
         */
        op: "intersection";
        /**
         * The indices of the solids, at least two.
         */
        of: number[];
    }
    /**
     * A solid made by turning a polygon or circle node about an axis in the XY plane, such as a pipe
     * bend or a round column's capital. The profile must lie on one side of the axis.
     * @beta
     */
    export interface RecipeRevolveNode {
        /**
         * Always `revolve`.
         */
        op: "revolve";
        /**
         * The index of the polygon or circle node to turn.
         */
        profile: number;
        /**
         * A point on the axis, as `[x, y]`.
         */
        origin: Point2;
        /**
         * The axis direction, as `[x, y]`; not a zero vector.
         */
        direction: Vector2;
        /**
         * How far to turn, in radians, above zero and at most a whole turn. The turn follows the
         * right-hand rule about `direction`.
         */
        angle: number;
    }
    /**
     * A solid made by placing polygon or circle nodes one after another by frames and joining each to
     * the next by straight sides, closed at both ends: a profile swept along a path when one profile
     * is placed by many frames, or a taper from one profile to another.
     * @beta
     */
    export interface RecipeLoftNode {
        /**
         * Always `loft`.
         */
        op: "loft";
        /**
         * The indices of the polygon or circle nodes: one, placed by every frame, or one per frame.
         * Profiles that differ should have as many corners in each loop, so a mesh kernel can join
         * them corner to corner.
         */
        profiles: number[];
        /**
         * A range of `f64` holding sixteen numbers per frame, at least two frames: each a column-major
         * matrix with 0, 0, 0, 1 as its bottom row, placing a profile's XY plane.
         */
        frames: RecipeRange;
    }
    /**
     * Where a curve or surface of a brep node sits: an origin, its local Z axis and its local X
     * axis, as IFC's and STEP's axis placements give them. The X axis is made square to the Z axis
     * before use.
     * @beta
     */
    export interface RecipeBrepPlacement {
        /**
         * The local origin.
         */
        origin: Point3;
        /**
         * The local Z axis: the normal of a plane, the axis of a cylinder, cone, sphere, torus or
         * circle. Not a zero vector.
         */
        axis: Vector3;
        /**
         * The local X axis, where a circle's or a surface's parameters start. Not a zero vector, and
         * not along `axis`.
         */
        xDirection: Vector3;
    }
    /**
     * A straight line through `origin` along `direction`.
     * @beta
     */
    export interface RecipeBrepLine {
        /**
         * Always `line`.
         */
        kind: "line";
        /**
         * A point on the line.
         */
        origin: Point3;
        /**
         * The line's direction, not a zero vector.
         */
        direction: Vector3;
    }
    /**
     * A circle about its placement's axis, starting on its X axis.
     * @beta
     */
    export interface RecipeBrepCircle extends RecipeBrepPlacement {
        /**
         * Always `circle`.
         */
        kind: "circle";
        /**
         * The radius, above zero.
         */
        radius: number;
    }
    /**
     * An ellipse about its placement's axis, with one semi-axis along its X axis and the other
     * square to it; either may be the longer.
     * @beta
     */
    export interface RecipeBrepEllipse extends RecipeBrepPlacement {
        /**
         * Always `ellipse`.
         */
        kind: "ellipse";
        /**
         * The semi-axis along the placement's X axis, above zero.
         */
        xRadius: number;
        /**
         * The semi-axis square to it, above zero.
         */
        yRadius: number;
    }
    /**
     * A B-spline curve, rational when it has weights, with its knots and their multiplicities as
     * STEP and IFC write them: knots rising, and the multiplicities adding up to the number of
     * control points plus the degree plus one.
     * @beta
     */
    export interface RecipeBrepBSplineCurve {
        /**
         * Always `bspline`.
         */
        kind: "bspline";
        /**
         * The degree, from 1 to 25.
         */
        degree: number;
        /**
         * A range of `x, y, z` triples in `f64`: the control points, at least the degree plus one.
         */
        points: RecipeRange;
        /**
         * A range in `f64` with one weight above zero per control point, the largest at most 1e12
         * times the smallest; left out for a curve that is not rational.
         */
        weights?: RecipeRange | undefined;
        /**
         * A range in `f64` holding the distinct knots, rising.
         */
        knots: RecipeRange;
        /**
         * How many times each knot repeats, one whole number above zero per knot.
         */
        multiplicities: number[];
    }
    /**
     * A curve an edge of a brep node lies on.
     * @beta
     */
    export type RecipeBrepCurve = RecipeBrepLine | RecipeBrepCircle | RecipeBrepEllipse | RecipeBrepBSplineCurve;
    /**
     * A plane through its placement's origin, square to its axis.
     * @beta
     */
    export interface RecipeBrepPlane extends RecipeBrepPlacement {
        /**
         * Always `plane`.
         */
        kind: "plane";
    }
    /**
     * A cylinder about its placement's axis.
     * @beta
     */
    export interface RecipeBrepCylinder extends RecipeBrepPlacement {
        /**
         * Always `cylinder`.
         */
        kind: "cylinder";
        /**
         * The radius, above zero.
         */
        radius: number;
    }
    /**
     * A cone about its placement's axis, widening along it.
     * @beta
     */
    export interface RecipeBrepCone extends RecipeBrepPlacement {
        /**
         * Always `cone`.
         */
        kind: "cone";
        /**
         * The radius in the plane through the origin square to the axis, zero or above.
         */
        radius: number;
        /**
         * The angle between the axis and the cone's side, in radians, above zero and below a
         * quarter turn.
         */
        semiAngle: number;
    }
    /**
     * A sphere about its placement's origin.
     * @beta
     */
    export interface RecipeBrepSphere extends RecipeBrepPlacement {
        /**
         * Always `sphere`.
         */
        kind: "sphere";
        /**
         * The radius, above zero.
         */
        radius: number;
    }
    /**
     * A torus about its placement's axis.
     * @beta
     */
    export interface RecipeBrepTorus extends RecipeBrepPlacement {
        /**
         * Always `torus`.
         */
        kind: "torus";
        /**
         * The distance from the axis to the centre of the tube, above zero.
         */
        majorRadius: number;
        /**
         * The radius of the tube, above zero.
         */
        minorRadius: number;
    }
    /**
     * A B-spline surface, rational when it has weights. Its control points form a net of
     * `uCount` rows of `vCount` points, row by row, as STEP's list of lists does.
     * @beta
     */
    export interface RecipeBrepBSplineSurface {
        /**
         * Always `bspline`.
         */
        kind: "bspline";
        /**
         * The degree along u, from 1 to 25.
         */
        uDegree: number;
        /**
         * The degree along v, from 1 to 25.
         */
        vDegree: number;
        /**
         * How many rows of control points there are along u.
         */
        uCount: number;
        /**
         * How many control points each row holds, along v.
         */
        vCount: number;
        /**
         * A range of `x, y, z` triples in `f64`: `uCount` times `vCount` control points.
         */
        points: RecipeRange;
        /**
         * A range in `f64` with one weight above zero per control point, the largest at most 1e12
         * times the smallest; left out for a surface that is not rational.
         */
        weights?: RecipeRange | undefined;
        /**
         * A range in `f64` holding the distinct knots along u, rising.
         */
        uKnots: RecipeRange;
        /**
         * How many times each knot along u repeats; they add up to `uCount` plus `uDegree` plus one.
         */
        uMultiplicities: number[];
        /**
         * A range in `f64` holding the distinct knots along v, rising.
         */
        vKnots: RecipeRange;
        /**
         * How many times each knot along v repeats; they add up to `vCount` plus `vDegree` plus one.
         */
        vMultiplicities: number[];
    }
    /**
     * The surface a curve sweeps turning about an axis.
     * @beta
     */
    export interface RecipeBrepRevolution {
        /**
         * Always `revolution`.
         */
        kind: "revolution";
        /**
         * The index of the curve that turns, among the node's curves.
         */
        curve: number;
        /**
         * A point on the axis.
         */
        origin: Point3;
        /**
         * The axis direction, not a zero vector.
         */
        axis: Vector3;
    }
    /**
     * The surface a curve sweeps moving along a direction.
     * @beta
     */
    export interface RecipeBrepExtrusion {
        /**
         * Always `extrusion`.
         */
        kind: "extrusion";
        /**
         * The index of the curve that moves, among the node's curves.
         */
        curve: number;
        /**
         * The direction it moves along, not a zero vector.
         */
        direction: Vector3;
    }
    /**
     * A surface a face of a brep node lies on.
     * @beta
     */
    export type RecipeBrepSurface = RecipeBrepPlane | RecipeBrepCylinder | RecipeBrepCone | RecipeBrepSphere | RecipeBrepTorus | RecipeBrepBSplineSurface | RecipeBrepRevolution | RecipeBrepExtrusion;
    /**
     * An edge of a brep node: the part of a curve between two vertices. Faces that meet along an
     * edge name the same edge.
     * @beta
     */
    export interface RecipeBrepEdge {
        /**
         * The index of the curve, among the node's curves.
         */
        curve: number;
        /**
         * The index of the vertex the edge starts at.
         */
        start: number;
        /**
         * The index of the vertex the edge ends at; the same as `start` for a closed edge, such as a
         * whole circle.
         */
        end: number;
        /**
         * Whether the edge runs from `start` to `end` the way the curve runs; left out, it does.
         * A closed edge with no `parameters` takes the whole curve.
         */
        sameSense?: boolean | undefined;
        /**
         * The curve's parameters at the start and the end; left out, they are found from the
         * vertices.
         */
        parameters?: [number, number] | undefined;
    }
    /**
     * A loop bounding a face: edges in order, each run forward or backward, end to end.
     * @beta
     */
    export interface RecipeBrepBound {
        /**
         * Whether this is the face's outer boundary; a face has at most one.
         */
        outer: boolean;
        /**
         * The indices of the edges, in the order the loop runs.
         */
        edges: number[];
        /**
         * For each edge, whether the loop runs it from its start to its end.
         */
        forward: boolean[];
    }
    /**
     * A face of a brep node: the part of a surface its bounds enclose.
     * @beta
     */
    export interface RecipeBrepFace {
        /**
         * The index of the surface, among the node's surfaces.
         */
        surface: number;
        /**
         * Whether the face's outward side is the surface's normal side.
         */
        sameSense: boolean;
        /**
         * The loops bounding the face, at least one.
         */
        bounds: RecipeBrepBound[];
    }
    /**
     * One solid of a brep node: the faces of its outer shell and of each cavity inside it, by their
     * indices among the node's faces, as STEP's brep with voids gives them.
     * @beta
     */
    export interface RecipeBrepSolid {
        /**
         * The faces of the outer shell, at least one.
         */
        outer: number[];
        /**
         * The faces of each cavity's shell; left out for a solid without cavities.
         */
        voids?: number[][] | undefined;
    }
    /**
     * A boundary representation given exactly, as STEP and IFC describe one: vertices, edges on
     * curves, and faces on surfaces bounded by loops of those edges. Faces meet on shared edges, so
     * a closed set of faces is a solid.
     *
     * A kernel that builds no exact surfaces builds `fallback` instead, a node describing the same
     * faces approximately, such as their triangles.
     * @beta
     */
    export interface RecipeBrepNode {
        /**
         * Always `brep`.
         */
        op: "brep";
        /**
         * A range of `x, y, z` triples in `f64`: the vertices.
         */
        vertices: RecipeRange;
        /**
         * The curves the edges lie on, and the curves surfaces of revolution and extrusion sweep.
         */
        curves: RecipeBrepCurve[];
        /**
         * The surfaces the faces lie on.
         */
        surfaces: RecipeBrepSurface[];
        /**
         * The edges.
         */
        edges: RecipeBrepEdge[];
        /**
         * The faces, at least one.
         */
        faces: RecipeBrepFace[];
        /**
         * Whether the faces close a volume, so the result is a solid rather than a shell.
         */
        closed: boolean;
        /**
         * The solids the faces make, each an outer shell and its cavities; left out, a closed node's
         * shells are found from the edges the faces share and a shell inside another is its cavity.
         * Every face belongs to one shell at most.
         */
        solids?: RecipeBrepSolid[] | undefined;
        /**
         * The index of an earlier node to build where exact surfaces cannot be, or are not built.
         */
        fallback?: number | undefined;
    }
    /**
     * One step of a recipe. A node refers only to nodes before it, by their position in the list.
     * @beta
     */
    export type RecipeNode = RecipePolygonNode | RecipeCircleNode | RecipeExtrudeNode | RecipeHalfSpaceNode | RecipeDifferenceNode | RecipeTransformNode | RecipeVoidsNode | RecipeTrianglesNode | RecipeCompoundNode | RecipeUnionNode | RecipeIntersectionNode | RecipeRevolveNode | RecipeLoftNode | RecipeBrepNode;
    /**
     * A value a recipe carries through to its results untouched.
     * @beta
     */
    export type RecipeTagValue = string | number | boolean | number[];
    /**
     * What a recipe builds: one node, placed by a matrix, labelled by a tag. Several roots may place
     * the same node, so a repeated part is described once.
     * @beta
     */
    export interface RecipeRoot {
        /**
         * The index of the node to build.
         */
        node: number;
        /**
         * Where the result is placed: sixteen numbers in column-major order, with 0, 0, 0, 1 as the
         * bottom row.
         */
        matrix: TransformMatrix;
        /**
         * Labels handed back with the result unchanged, such as an element's `globalId`.
         */
        tag: Record<string, RecipeTagValue>;
        /**
         * The index of the group the result belongs to, such as the storey an element stands on;
         * left out for a result that belongs to none.
         */
        group?: number | undefined;
    }
    /**
     * A named group of a recipe's results, such as a storey or an assembly of parts, which may lie
     * in another group. An executor that builds a structure, such as an assembly document, nests its
     * results by their groups; one that only builds shapes ignores them.
     *
     * Experimental: the recipe format may still change before it is declared stable.
     * @beta
     */
    export interface RecipeGroup {
        /**
         * What the group is called, such as `Ground floor`.
         */
        name: string;
        /**
         * The index of the group this one lies in, which comes earlier in the list; left out for a
         * group at the top.
         */
        parent?: number | undefined;
        /**
         * Labels handed back with the group unchanged, such as a storey's `globalId`.
         */
        tag: Record<string, RecipeTagValue>;
    }
    /**
     * Solids described as data rather than built: a list of steps (polygons, extrusions, turns and
     * lofts, cuts and unions, transforms, meshes) and the results to build from them. Every number is already resolved, so
     * a recipe has no variables or expressions; how finely circles are divided is left to the kernel
     * that builds it.
     *
     * Experimental: the recipe format may still change before it is declared stable.
     * @beta
     */
    export interface Recipe {
        /**
         * Always `bitbybit.recipe`.
         */
        format: "bitbybit.recipe";
        /**
         * The recipe format's version, 1.
         */
        version: 1;
        /**
         * How many millimetres one unit of the recipe is, for whoever reads the results: the
         * coordinates are in the recipe's own units, and an executor builds in them unscaled.
         */
        millimetresPerUnit: number;
        /**
         * The distance below which two positions count as the same, in the recipe's units, as the
         * recipe's source measured it. Every executor applies it to cuts: an opening of a `voids` step,
         * or a solid tool of a `difference`, that ends within it of a face of what it cuts passes through
         * that face, whether a side of the bounding box of what it cuts or a face inside it that the cut's
         * end lies wholly on. An executor that cannot move such an end out without moving more of the
         * cut, as beside a shallow chamfer of it, or with a part of what it cuts just beyond the end,
         * leaves it as drawn. Elsewhere an executor may use it where it compares positions, or not.
         */
        tolerance: number;
        /**
         * The numbers the nodes point into.
         */
        buffers: RecipeBuffers;
        /**
         * The steps, each referring only to steps before it.
         */
        nodes: RecipeNode[];
        /**
         * The results to build.
         */
        roots: RecipeRoot[];
        /**
         * The groups the results belong to, each after the group it lies in; left out when the
         * results are not grouped.
         */
        groups?: RecipeGroup[] | undefined;
    }

    /**
     * Horizontal alignment of content against its anchor: left, center or right.
     */
    export enum horizontalAlignEnum {
        left = "left",
        center = "center",
        right = "right",
    }
    /**
     * Vertical alignment of content against its anchor: top, middle or bottom.
     */
    export enum verticalAlignmentEnum {
        top = "top",
        middle = "middle",
        bottom = "bottom",
    }
    /**
     * Which of the two ends of something to act on - the top or the bottom. Used where an operation
     * can cap, extend or trim one end of a shape.
     */
    export enum topBottomEnum {
        top = "top",
        bottom = "bottom",
    }
    /**
     * Alignment against a nine-cell grid, combining a horizontal and a vertical position into one
     * value - topLeft through bottomRight. Used to place text and 2D content without needing two
     * separate alignment settings.
     */
    export enum basicAlignmentEnum {
        topLeft = "topLeft",
        topMid = "topMid",
        topRight = "topRight",
        midLeft = "midLeft",
        midMid = "midMid",
        midRight = "midRight",
        bottomLeft = "bottomLeft",
        bottomMid = "bottomMid",
        bottomRight = "bottomRight"
    }
    /**
     * A unit of length: millimetres, centimetres, metres or inches. Model units carry no unit of
     * their own; this names the one they are in where a file, a standard's sizes or a conversion
     * needs to know it. The values are the short codes design documents and assembly structures use.
     */
    export enum unitOfLengthEnum {
        millimetre = "mm",
        centimetre = "cm",
        metre = "m",
        inch = "in",
    }
    /**
     * The coordinate system the numbers of a model are in: left-handed, as a default Babylon.js
     * scene is, or right-handed, as three.js, PlayCanvas and CAD files are. Y is up in both. It
     * decides how a file, a drawing or a shape that names a hand maps to those numbers.
     */
    export enum coordinateSystemEnum {
        leftHanded = "leftHanded",
        rightHanded = "rightHanded",
    }
    /**
     * How a result is turned between the two up axes geometry comes in: `keep` leaves it as it is,
     * `zUpToYUp` turns a Z-up file or recipe into this library's Y-up, and `yUpToZUp` turns a Y-up
     * model into Z-up for a tool that treats Z as up. Each method says which of them it takes.
     */
    export enum upAxisConversionEnum {
        keep = "keep",
        zUpToYUp = "zUpToYUp",
        yUpToZUp = "yUpToZUp",
    }
    /**
     * How closed loops decide what lies inside them. Under `evenOdd` a point is inside when a ray
     * from it crosses the loops an odd number of times, whichever way each loop runs, so the loop
     * inside an `O` leaves its middle open; under `nonZero` the loops' directions count, and a loop
     * inside another running the same way fills it.
     */
    export enum loopFillRuleEnum {
        evenOdd = "evenOdd",
        nonZero = "nonZero",
    }
    /**
     * How texture coordinates are laid on a face. `auto` projects a flat face along the frame axis
     * closest to its normal and scales a curved face's own parameters to model units; `planar`
     * projects along the frame's Z axis; `box` along the frame axis closest to the face's normal;
     * `cylindrical` and `spherical` wrap round the frame's Z axis and its origin, and a face that
     * closes all the way round needs its points split where the image's edges meet; `surface` scales
     * the face's own parameters to model units; `triplanar`, which a renderer blends with no
     * coordinates, gives the `box` ones; `uv` keeps the coordinates the mesh carries; `unwrap`,
     * which a drawing of a kernel shape lays by flattening its faces, cut along edges, gives the
     * `box` ones on a mesh alone.
     * @beta
     */
    export enum uvMappingEnum {
        auto = "auto",
        planar = "planar",
        box = "box",
        cylindrical = "cylindrical",
        spherical = "spherical",
        surface = "surface",
        triplanar = "triplanar",
        uv = "uv",
        unwrap = "unwrap",
    }
    /**
     * How smoothly a surface meets its neighbour across one of its sides: `position` only touches
     * it, `tangent` also meets it without a crease, and `curvature` also bends as it does there. The
     * values are the ones the occt package's patch filling uses.
     * @beta
     */
    export enum surfaceContinuityEnum {
        position = "position",
        tangent = "tangent",
        curvature = "curvature",
    }
    /**
     * How smoothly the patches made from a subdivision cage meet: `position` only touches, and
     * `tangent` also meets without a crease across the cage's smooth edges.
     * @beta
     */
    export enum patchContinuityEnum {
        position = "position",
        tangent = "tangent",
    }
    /**
     * Which side of a subdivision cage's faces `subd.edit.thicken` grows the second skin on:
     * `inside` behind the faces, so the cage stays the outer skin; `outside` on the side the faces
     * face; `both` half each way, so the cage lies in the middle.
     * @beta
     */
    export enum thickenSideEnum {
        inside = "inside",
        outside = "outside",
        both = "both",
    }
}
