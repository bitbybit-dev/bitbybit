import { Base } from "@bitbybit-dev/base";

/**
 * Shapes for `shapes.compound.makeCompound`, which packs them into one compound without joining
 * their geometry.
 */
export class CompoundShapesDto<T> {
    constructor(shapes?: T[]) {
        if (shapes !== undefined) { this.shapes = shapes; }
    }
    /**
     * The shapes to pack together; any kinds may be mixed.
     * @default undefined
     */
    shapes!: T[];
}
/**
 * A face or shell and a thickness for `operations.makeThickSolidSimple`, which turns it into a
 * solid slab.
 */
export class ThisckSolidSimpleDto<T> {
    constructor(shape?: T, offset?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (offset !== undefined) { this.offset = offset; }
    }
    /**
     * The face or shell to give a thickness to.
     * @default undefined
     */
    shape!: T;
    /**
     * The thickness in model units, along the surface normal for a positive value and the other way
     * for a negative one.
     * @default 1
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    offset?: number | undefined = 1;
}
/**
 * A wire, an offset and a direction for `operations.offset3DWire`, which offsets a wire that does
 * not lie in one plane across that direction.
 */
export class Offset3DWireDto<T> {
    constructor(shape?: T, offset?: number, direction?: Base.Vector3) {
        if (shape !== undefined) { this.shape = shape; }
        if (offset !== undefined) { this.offset = offset; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The wire to offset; smooth wires work best, so fillet sharp corners first.
     * @default undefined
     */
    shape!: T;
    /**
     * How far every point moves, in model units. A positive offset moves a loop that runs
     * counterclockwise, seen from the tip of `direction`, inwards.
     * @default 1
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    offset?: number | undefined = 1;
    /**
     * The direction the offset is taken across: every point moves at right angles to both it and the
     * wire. It must cross the wire everywhere, never running along it.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
}
/**
 * A closed wire and a planar flag for `shapes.face.createFaceFromWire`.
 */
export class FaceFromWireDto<T> {
    constructor(shape?: T, planar?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (planar !== undefined) { this.planar = planar; }
    }
    /**
     * The closed wire that becomes the face's boundary.
     * @default undefined
     */
    shape!: T;
    /**
     * When true the wire must lie in a plane and the face is flat; when false a smooth surface is
     * fitted through the wire's edges.
     * @default false
     */
    planar?: boolean | undefined = false;
}
/**
 * A wire, a guiding face and a side for `shapes.face.createFaceFromWireOnFace`, which cuts a face
 * out of the guiding face's surface.
 */
export class FaceFromWireOnFaceDto<T, U> {
    constructor(wire?: T, face?: U, inside?: boolean) {
        if (wire !== undefined) { this.wire = wire; }
        if (face !== undefined) { this.face = face; }
        if (inside !== undefined) { this.inside = inside; }
    }
    /**
     * The wire lying on the guiding face's surface that bounds the new face.
     * @default undefined
     */
    wire!: T;
    /**
     * The face whose surface the new face is cut from.
     * @default undefined
     */
    face!: U;
    /**
     * When true, the wire is turned so the face is the region it encloses; when false the wire's
     * own direction decides.
     * @default true
     */
    inside?: boolean | undefined = true;
}
/**
 * Wires, a guiding face and a side for `shapes.face.createFacesFromWiresOnFace`, which cuts one
 * face per wire out of the guiding face's surface.
 */
export class FacesFromWiresOnFaceDto<T, U> {
    constructor(wires?: T[], face?: U, inside?: boolean) {
        if (wires !== undefined) { this.wires = wires; }
        if (face !== undefined) { this.face = face; }
        if (inside !== undefined) { this.inside = inside; }
    }
    /**
     * The wires lying on the guiding face's surface, one face per wire.
     * @default undefined
     */
    wires!: T[];
    /**
     * The face whose surface the new faces are cut from.
     * @default undefined
     */
    face!: U;
    /**
     * When true, each wire is turned so its face is the region it encloses; when false the wire's
     * own direction decides.
     * @default true
     */
    inside?: boolean | undefined = true;
}
/**
 * Wires and a planar flag for `shapes.face.createFaceFromWires`, which makes one face with the
 * first wire as its boundary and the others as holes.
 */
export class FaceFromWiresDto<T> {
    constructor(shapes?: T[], planar?: boolean) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (planar !== undefined) { this.planar = planar; }
    }
    /**
     * The wires: the first is the outer boundary, every further one cuts a hole.
     * @default undefined
     */
    shapes!: T[];
    /**
     * When true the wires must lie in one plane and the face is flat.
     * @default false
     */
    planar?: boolean | undefined = false;
}
/**
 * Wires and a planar flag for `shapes.face.createFacesFromWires`, which makes one face per wire.
 */
export class FacesFromWiresDto<T> {
    constructor(shapes?: T[], planar?: boolean) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (planar !== undefined) { this.planar = planar; }
    }
    /**
     * The closed wires, one face per wire.
     * @default undefined
     */
    shapes!: T[];
    /**
     * When true each wire must lie in a plane and its face is flat; when false a smooth surface is
     * fitted through each.
     * @default false
     */
    planar?: boolean | undefined = false;
}
/**
 * Wires, a guiding face and a side for `shapes.face.createFaceFromWiresOnFace`, which makes one
 * face on the guiding surface with holes.
 */
export class FaceFromWiresOnFaceDto<T, U> {
    constructor(wires?: T[], face?: U, inside?: boolean) {
        if (wires !== undefined) { this.wires = wires; }
        if (face !== undefined) { this.face = face; }
        if (inside !== undefined) { this.inside = inside; }
    }
    /**
     * The wires on the guiding surface: the first is the outer boundary, every further one cuts a
     * hole.
     * @default undefined
     */
    wires!: T[];
    /**
     * The face whose surface the new face is cut from.
     * @default undefined
     */
    face!: U;
    /**
     * Applies to the first wire: when true it is turned so the face is the region it encloses; when
     * false its own direction decides.
     * @default true
     */
    inside?: boolean | undefined = true;
}
/**
 * Wires and a guiding face for `shapes.face.createFaceBoundedByWiresOnFace`, which makes the one face
 * of the guiding surface the wires bound.
 */
export class FaceBoundedByWiresOnFaceDto<T, U> {
    constructor(wires?: T[], face?: U) {
        if (wires !== undefined) { this.wires = wires; }
        if (face !== undefined) { this.face = face; }
    }
    /**
     * The wires on the guiding surface, in any order and either way round: the outer boundary and the
     * holes, or two loops that go round a closed surface.
     * @default undefined
     */
    wires!: T[];
    /**
     * The face whose surface the new face is cut from.
     * @default undefined
     */
    face!: U;
}
/**
 * Faces and a tolerance for `shapes.shell.sewFaces` and its twin with history, and for
 * `shapes.solid.fromFaces`, which stitch faces that share edges into one shell or solid.
 */
export class SewDto<T> {
    constructor(shapes?: T[], tolerance?: number) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The faces to stitch together; their shared edges must line up within the tolerance.
     * @default undefined
     */
    shapes!: T[];
    /**
     * How far apart two edges may be and still be sewn together, in model units.
     * @default 1.0e-7
     * @minimum 0
     * @maximum Infinity
     * @step 0.00001
     */
    tolerance?: number | undefined = 1.0e-7;
}
/**
 * NURBS patches and the seams that join them, for `shapes.shell.fromNurbsPatches`, which makes one
 * shell of them.
 * @beta
 */
export class ShellFromNurbsPatchesDto {
    constructor(patches?: Base.NurbsSurface[], seams?: Base.NurbsSeam[], tolerance?: number) {
        if (patches !== undefined) { this.patches = patches; }
        if (seams !== undefined) { this.seams = seams; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The patches, each a surface with four sides that does not close on itself.
     * @default undefined
     */
    patches!: Base.NurbsSurface[];
    /**
     * The pairs of sides joined into one edge each, the patches named by their position in
     * `patches`. A side in no seam stays a free edge.
     * @default undefined
     */
    seams!: Base.NurbsSeam[];
    /**
     * How far apart two sides in a seam, and the corners where seams meet, may lie, in model units.
     * @default 1e-4
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.0001
     */
    tolerance?: number | undefined = 1e-4;
}
/**
 * A subdivision cage, how smoothly its patches meet, how many times it is subdivided first and how
 * far apart patch sides may lie, for `shapes.shell.fromSubd` and `shapes.solid.fromSubd`.
 * @beta
 */
export class SubdToShapeDto {
    constructor(cage?: Base.SubdCage, continuity?: Base.patchContinuityEnum, levels?: number, tolerance?: number) {
        if (cage !== undefined) { this.cage = cage; }
        if (continuity !== undefined) { this.continuity = continuity; }
        if (levels !== undefined) { this.levels = levels; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The cage, as the `subd.create` methods make it.
     * @default undefined
     */
    cage!: Base.SubdCage;
    /**
     * How smoothly the faces meet: `position` only touching, `tangent` also without a kink
     * across smooth edges, except next to corners of the surface and points on only two edges.
     * @default tangent
     */
    continuity?: Base.patchContinuityEnum | undefined = Base.patchContinuityEnum.tangent;
    /**
     * How many times the cage is subdivided before faces are made, once more when a face has
     * other than four sides. Left out, the fewest its continuity and creases need.
     * @default undefined
     * @optional true
     * @minimum 1
     * @maximum 5
     * @step 1
     */
    levels?: number | undefined;
    /**
     * How far apart the sides of neighboring faces, and the corners where they meet, may lie, in
     * model units.
     * @default 1e-4
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.0001
     */
    tolerance?: number | undefined = 1e-4;
}
/**
 * A subdivision cage, the edges its texture is cut at and how much of the model one image spans, for
 * `shapes.shell.unwrapSubd`.
 * @beta
 */
export class UnwrapSubdDto {
    constructor(cage?: Base.SubdCage, seams?: Base.SubdEdge[], imageSize?: number, frame?: Base.Frame) {
        if (cage !== undefined) { this.cage = cage; }
        if (seams !== undefined) { this.seams = seams; }
        if (imageSize !== undefined) { this.imageSize = imageSize; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * The cage, as the `subd.create` methods make it.
     * @default undefined
     */
    cage!: Base.SubdCage;
    /**
     * The edges the texture is cut at, each named by the ids of its two points and listed once. An
     * empty list keeps the cage in one piece.
     * @default undefined
     */
    seams!: Base.SubdEdge[];
    /**
     * How much of the model one image spans, in model units. Left out, one image covers every piece.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    imageSize?: number | undefined;
    /**
     * The frame images stand upright in: its normal is up, and on a level face its direction runs to
     * the right. Left out, the Y-up ground; its origin moves nothing.
     * @default undefined
     * @optional true
     */
    frame?: Base.Frame | undefined;
}
/**
 * A center, a major axis direction and two radii for `geom.curves.geom2dEllipse`, a 2D construction
 * curve.
 */
export class Geom2dEllipseDto {
    constructor(center?: Base.Point2, direction?: Base.Vector2, radiusMinor?: number, radiusMajor?: number, sense?: boolean) {
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (radiusMinor !== undefined) { this.radiusMinor = radiusMinor; }
        if (radiusMajor !== undefined) { this.radiusMajor = radiusMajor; }
        if (sense !== undefined) { this.sense = sense; }
    }
    /**
     * The center of the ellipse as a 2D point.
     * @default [0,0]
     */
    center?: Base.Point2 | undefined = [0, 0];
    /**
     * The direction of the major axis in the plane.
     * @default [1,0]
     */
    direction?: Base.Vector2 | undefined = [1, 0];
    /**
     * The half-width across the ellipse's short axis, above 0; must not exceed `radiusMajor`.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radiusMinor?: number | undefined = 1;
    /**
     * The half-width along the ellipse's long axis, above 0.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radiusMajor?: number | undefined = 2;
    /**
     * When true, the curve runs the other way round.
     * @default false
     */
    sense?: boolean | undefined = false;
}
/**
 * A center, a start direction and a radius for `geom.curves.geom2dCircle`, a 2D construction curve.
 */
export class Geom2dCircleDto {
    constructor(center?: Base.Point2, direction?: Base.Vector2, radius?: number, sense?: boolean) {
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (radius !== undefined) { this.radius = radius; }
        if (sense !== undefined) { this.sense = sense; }
    }
    /**
     * The center of the circle as a 2D point.
     * @default [0,0]
     */
    center?: Base.Point2 | undefined = [0, 0];
    /**
     * The direction in the plane where the curve's parameter starts.
     * @default [1,0]
     */
    direction?: Base.Vector2 | undefined = [1, 0];
    /**
     * The distance from the center to the curve, above 0.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 1;
    /**
     * When true, the curve runs the other way round.
     * @default false
     */
    sense?: boolean | undefined = false;
}
/**
 * The proportions of a stylized Christmas tree for `shapes.wire.createChristmasTreeWire` and
 * `shapes.face.createChristmasTreeFace`, which stand it in the XY plane by default.
 */
export class ChristmasTreeDto {
    constructor(height?: number, innerDist?: number, outerDist?: number, nrSkirts?: number, trunkHeight?: number, trunkWidth?: number, half?: boolean, rotation?: number, origin?: Base.Point3, direction?: Base.Vector3) {
        if (height !== undefined) { this.height = height; }
        if (innerDist !== undefined) { this.innerDist = innerDist; }
        if (outerDist !== undefined) { this.outerDist = outerDist; }
        if (nrSkirts !== undefined) { this.nrSkirts = nrSkirts; }
        if (trunkHeight !== undefined) { this.trunkHeight = trunkHeight; }
        if (trunkWidth !== undefined) { this.trunkWidth = trunkWidth; }
        if (half !== undefined) { this.half = half; }
        if (rotation !== undefined) { this.rotation = rotation; }
        if (origin !== undefined) { this.origin = origin; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The height of the tree without the trunk, in model units.
     * @default 6
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    height?: number | undefined = 6;
    /**
     * How far the branches reach from the trunk line at the notches of the lowest skirt, in model
     * units.
     * @default 1.5
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerDist?: number | undefined = 1.5;
    /**
     * How far the branches reach from the trunk line at the tips of the lowest skirt, in model
     * units.
     * @default 3
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    outerDist?: number | undefined = 3;
    /**
     * How many layers of branches, the triangle-like skirts, the tree has.
     * @default 5
     * @minimum 1
     * @maximum Infinity
     * @step 1
     */
    nrSkirts?: number | undefined = 5;
    /**
     * The height of the trunk below the branches, in model units; 0 leaves the trunk out.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    trunkHeight?: number | undefined = 1;
    /**
     * The width of the trunk, in model units; used only when the trunk height is above 0.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    trunkWidth?: number | undefined = 1;
    /**
     * When true, only one side of the tree is built, as an open wire.
     * @default false
     */
    half?: boolean | undefined = false;
    /**
     * How far the tree is spun about its trunk-to-tip axis, in degrees.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 15
     */
    rotation?: number | undefined = 0;
    /**
     * The point at the base of the trunk.
     * @default [0, 0, 0]
     */
    origin?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The direction from the trunk to the tip; the default stands the tree up along Y.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
}
/**
 * The proportions of a star for `shapes.wire.createStarWire` and `shapes.face.createStarFace`,
 * which lay it flat on the ground unless `direction` says otherwise.
 */
export class StarDto {
    constructor(outerRadius?: number, innerRadius?: number, numRays?: number, center?: Base.Point3, direction?: Base.Vector3, offsetOuterEdges?: number, half?: boolean) {
        if (outerRadius !== undefined) { this.outerRadius = outerRadius; }
        if (innerRadius !== undefined) { this.innerRadius = innerRadius; }
        if (numRays !== undefined) { this.numRays = numRays; }
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (offsetOuterEdges !== undefined) { this.offsetOuterEdges = offsetOuterEdges; }
        if (half !== undefined) { this.half = half; }
    }
    /**
     * The point the star is centered on.
     * @default [0,0,0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The normal of the plane the star lies in; the default lays it flat on the ground.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * How many points the star has.
     * @default 7
     * @minimum 3
     * @maximum Infinity
     * @step 1
     */
    numRays?: number | undefined = 7;
    /**
     * The distance from the center to the tip of each ray, in model units.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    outerRadius?: number | undefined = 2;
    /**
     * The distance from the center to the notch between two rays, in model units.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    innerRadius?: number | undefined = 1;
    /**
     * Lifts the ray tips out of the plane along the normal, in model units, making a 3D star; keep
     * it 0 for a face.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    offsetOuterEdges?: number | undefined = 0;
    /**
     * When true, only the first half of the rays are built, as an open wire.
     * @default false
     */
    half?: boolean | undefined = false;
}
/**
 * The size, lean and placement of a parallelogram for `shapes.wire.createParallelogramWire` and
 * `shapes.face.createParallelogramFace`.
 */
export class ParallelogramDto {
    constructor(center?: Base.Point3, direction?: Base.Vector3, aroundCenter?: boolean, width?: number, height?: number, angle?: number) {
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (aroundCenter !== undefined) { this.aroundCenter = aroundCenter; }
        if (width !== undefined) { this.width = width; }
        if (height !== undefined) { this.height = height; }
        if (angle !== undefined) { this.angle = angle; }
    }
    /**
     * The point the shape is centered on, or starts from when `aroundCenter` is false.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The normal of the plane the shape lies in; the default lays it flat on the ground.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * When true the shape is centered on `center`; when false it starts there and extends in the
     * positive directions.
     * @default true
     */
    aroundCenter?: boolean | undefined = true;
    /**
     * The width of the shape's bounding rectangle, in model units.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    width?: number | undefined = 2;
    /**
     * The height of the shape's bounding rectangle, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    height?: number | undefined = 1;
    /**
     * How far the sides lean over from a rectangle, in degrees; 0 gives a rectangle.
     * @default 15
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    angle?: number | undefined = 15;
}
/**
 * The size and placement of a heart outline for `shapes.wire.createHeartWire` and
 * `shapes.face.createHeartFace`.
 */
export class Heart2DDto {
    constructor(center?: Base.Point3, direction?: Base.Vector3, rotation?: number, sizeApprox?: number) {
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (rotation !== undefined) { this.rotation = rotation; }
        if (sizeApprox !== undefined) { this.sizeApprox = sizeApprox; }
    }
    /**
     * The point the heart is centered on.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The normal of the plane the heart lies in; the default lays it flat on the ground.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * How far the heart is turned in its plane, in degrees.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 15
     */
    rotation?: number | undefined = 0;
    /**
     * The side of the square the heart roughly fits into, in model units.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    sizeApprox?: number | undefined = 2;
}
/**
 * A corner count, a radius and a placement for `shapes.wire.createNGonWire` and
 * `shapes.face.createNGonFace`, a regular polygon.
 */
export class NGonWireDto {
    constructor(center?: Base.Point3, direction?: Base.Vector3, nrCorners?: number, radius?: number) {
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (nrCorners !== undefined) { this.nrCorners = nrCorners; }
        if (radius !== undefined) { this.radius = radius; }
    }
    /**
     * The point the polygon is centered on.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The normal of the plane the polygon lies in; the default lays it flat on the ground.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * How many corners, and so how many equal sides, the polygon has.
     * @default 6
     * @minimum 3
     * @maximum Infinity
     * @step 1
     */
    nrCorners?: number | undefined = 6;
    /**
     * The distance from the center to each corner, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 1;
}
/**
 * A center, a plane normal and two radii for the ellipse edge, wire and face methods of `shapes`
 * and `geom.curves.geomEllipseCurve`.
 */
export class EllipseDto {
    constructor(center?: Base.Point3, direction?: Base.Vector3, radiusMinor?: number, radiusMajor?: number) {
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (radiusMinor !== undefined) { this.radiusMinor = radiusMinor; }
        if (radiusMajor !== undefined) { this.radiusMajor = radiusMajor; }
    }
    /**
     * The point the ellipse is centered on.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The normal of the plane the ellipse lies in; the default lays it flat on the ground.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * The half-width across the ellipse's short axis, in model units, above 0; must not
     * exceed `radiusMajor`.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radiusMinor?: number | undefined = 1;
    /**
     * The half-width along the ellipse's long axis, in model units, above 0.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radiusMajor?: number | undefined = 2;
}
/**
 * The size of a coil for `shapes.wire.createHelixWire`: its radius, how much it climbs per turn and
 * its total height.
 */
export class HelixWireDto {
    constructor(radius?: number, pitch?: number, height?: number, center?: Base.Point3, direction?: Base.Vector3, clockwise?: boolean, tolerance?: number) {
        if (radius !== undefined) { this.radius = radius; }
        if (pitch !== undefined) { this.pitch = pitch; }
        if (height !== undefined) { this.height = height; }
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (clockwise !== undefined) { this.clockwise = clockwise; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The distance from the axis to the coil, in model units, above 0.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 1;
    /**
     * How far the coil climbs along the axis in one full turn, in model units, above 0.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    pitch?: number | undefined = 1;
    /**
     * The total climb of the coil along the axis, in model units, above 0.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    height?: number | undefined = 5;
    /**
     * The point on the axis where the coil starts climbing from.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The direction of the axis the coil climbs along.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * When true, the coil winds clockwise seen from the tip of the axis.
     * @default false
     */
    clockwise?: boolean | undefined = false;
    /**
     * How far the fitted curve may stray from the exact helix, in model units.
     * @default 0.0001
     * @minimum 0
     * @maximum Infinity
     * @step 0.0001
     */
    tolerance?: number | undefined = 0.0001;
}
/**
 * The size of a coil for `shapes.wire.createHelixWireByTurns`: its radius, how much it climbs per
 * turn and how many turns it makes.
 */
export class HelixWireByTurnsDto {
    constructor(radius?: number, pitch?: number, numTurns?: number, center?: Base.Point3, direction?: Base.Vector3, clockwise?: boolean, tolerance?: number) {
        if (radius !== undefined) { this.radius = radius; }
        if (pitch !== undefined) { this.pitch = pitch; }
        if (numTurns !== undefined) { this.numTurns = numTurns; }
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (clockwise !== undefined) { this.clockwise = clockwise; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The distance from the axis to the coil, in model units, above 0.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 1;
    /**
     * How far the coil climbs along the axis in one full turn, in model units, above 0.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    pitch?: number | undefined = 1;
    /**
     * How many full turns the coil makes, above 0; fractions are allowed.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.5
     */
    numTurns?: number | undefined = 5;
    /**
     * The point on the axis where the coil starts climbing from.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The direction of the axis the coil climbs along.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * When true, the coil winds clockwise seen from the tip of the axis.
     * @default false
     */
    clockwise?: boolean | undefined = false;
    /**
     * How far the fitted curve may stray from the exact helix, in model units.
     * @default 0.0001
     * @minimum 0
     * @maximum Infinity
     * @step 0.0001
     */
    tolerance?: number | undefined = 0.0001;
}
/**
 * The size of a conical coil for `shapes.wire.createTaperedHelixWire`: the radius at each end, the
 * climb per turn and the total height.
 */
export class TaperedHelixWireDto {
    constructor(startRadius?: number, endRadius?: number, pitch?: number, height?: number, center?: Base.Point3, direction?: Base.Vector3, clockwise?: boolean, tolerance?: number) {
        if (startRadius !== undefined) { this.startRadius = startRadius; }
        if (endRadius !== undefined) { this.endRadius = endRadius; }
        if (pitch !== undefined) { this.pitch = pitch; }
        if (height !== undefined) { this.height = height; }
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (clockwise !== undefined) { this.clockwise = clockwise; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The distance from the axis to the coil at its base, in model units, above 0.
     * @default 2
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    startRadius?: number | undefined = 2;
    /**
     * The distance from the axis to the coil at its top, in model units, above 0.
     * @default 0.5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    endRadius?: number | undefined = 0.5;
    /**
     * How far the coil climbs along the axis in one full turn, in model units, above 0.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    pitch?: number | undefined = 1;
    /**
     * The total climb of the coil along the axis, in model units, above 0.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    height?: number | undefined = 5;
    /**
     * The point on the axis where the coil starts climbing from.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The direction of the axis the coil climbs along.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * When true, the coil winds clockwise seen from the tip of the axis.
     * @default false
     */
    clockwise?: boolean | undefined = false;
    /**
     * How far the fitted curve may stray from the exact helix, in model units.
     * @default 0.0001
     * @minimum 0
     * @maximum Infinity
     * @step 0.0001
     */
    tolerance?: number | undefined = 0.0001;
}
/**
 * The size of a flat spiral for `shapes.wire.createFlatSpiralWire`: the radius at each end and the
 * number of turns between them.
 */
export class FlatSpiralWireDto {
    constructor(startRadius?: number, endRadius?: number, numTurns?: number, center?: Base.Point3, direction?: Base.Vector3, clockwise?: boolean, tolerance?: number) {
        if (startRadius !== undefined) { this.startRadius = startRadius; }
        if (endRadius !== undefined) { this.endRadius = endRadius; }
        if (numTurns !== undefined) { this.numTurns = numTurns; }
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
        if (clockwise !== undefined) { this.clockwise = clockwise; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The distance from the center where the spiral starts, in model units.
     * @default 0.5
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    startRadius?: number | undefined = 0.5;
    /**
     * The distance from the center where the spiral ends, in model units, above 0.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    endRadius?: number | undefined = 5;
    /**
     * How many full turns the spiral makes between the two radii, above 0; fractions are
     * allowed.
     * @default 5
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.5
     */
    numTurns?: number | undefined = 5;
    /**
     * The point the spiral winds around.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The normal of the plane the spiral lies in; the default lays it flat on the ground.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * When true, the spiral winds clockwise seen from the tip of the normal.
     * @default false
     */
    clockwise?: boolean | undefined = false;
    /**
     * How far the fitted curve may stray from the exact spiral, in model units.
     * @default 0.0001
     * @minimum 0
     * @maximum Infinity
     * @step 0.0001
     */
    tolerance?: number | undefined = 0.0001;
}
/**
 * Text and its layout for `shapes.wire.textWires` and `textWiresWithData`, which write it as stroke
 * wires on the ground plane in the single-line Hershey font.
 */
export class TextWiresDto {
    constructor(text?: string, xOffset?: number, yOffset?: number, height?: number, lineSpacing?: number, letterSpacing?: number, align?: Base.horizontalAlignEnum, extrudeOffset?: number, centerOnOrigin?: boolean) {
        if (text !== undefined) { this.text = text; }
        if (xOffset !== undefined) { this.xOffset = xOffset; }
        if (yOffset !== undefined) { this.yOffset = yOffset; }
        if (height !== undefined) { this.height = height; }
        if (lineSpacing !== undefined) { this.lineSpacing = lineSpacing; }
        if (letterSpacing !== undefined) { this.letterSpacing = letterSpacing; }
        if (align !== undefined) { this.align = align; }
        if (extrudeOffset !== undefined) { this.extrudeOffset = extrudeOffset; }
        if (centerOnOrigin !== undefined) { this.centerOnOrigin = centerOnOrigin; }
    }
    /**
     * The text to write; a line break starts a new line.
     * @default Hello World
     */
    text?: string | undefined = "Hello World";
    /**
     * How far the whole block is shifted along X, in model units.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    xOffset?: number | undefined = 0;
    /**
     * How far the whole block is shifted along the second axis of the text plane, in model units.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    yOffset?: number | undefined = 0;
    /**
     * The height of a capital letter, in model units.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    height?: number | undefined = 1;
    /**
     * The distance between lines as a multiple of the height.
     * @default 2
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    lineSpacing?: number | undefined = 2;
    /**
     * Extra space between characters as a multiple of the height; 0 uses the font's own spacing.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    letterSpacing?: number | undefined = 0;
    /**
     * How lines of different length line up: at their left edge, their center or their right edge.
     * @default left
     */
    align?: Base.horizontalAlignEnum | undefined = Base.horizontalAlignEnum.left;
    /**
     * A margin in model units taken off the height and split above and below each character, so
     * extruded text keeps its full size.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    extrudeOffset?: number | undefined = 0;
    /**
     * When true, the middle of the whole text block is moved to the origin.
     * @default false
     */
    centerOnOrigin?: boolean | undefined = false;
}
/**
 * A radius and an axis for `geom.surfaces.cylindricalSurface`, an infinite construction surface.
 */
export class GeomCylindricalSurfaceDto {
    constructor(radius?: number, center?: Base.Point3, direction?: Base.Vector3) {
        if (radius !== undefined) { this.radius = radius; }
        if (center !== undefined) { this.center = center; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The distance from the axis to the surface, in model units, above 0.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    radius?: number | undefined = 1;
    /**
     * A point on the axis of the cylinder.
     * @default [0, 0, 0]
     */
    center?: Base.Point3 | undefined = [0, 0, 0];
    /**
     * The direction of the axis of the cylinder.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
}
/**
 * A 2D curve and two parameters for `geom.curves.geom2dTrimmedCurve`, which keeps the piece between
 * them.
 */
export class Geom2dTrimmedCurveDto<T> {
    constructor(shape?: T, u1?: number, u2?: number, sense?: boolean, adjustPeriodic?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (u1 !== undefined) { this.u1 = u1; }
        if (u2 !== undefined) { this.u2 = u2; }
        if (sense !== undefined) { this.sense = sense; }
        if (adjustPeriodic !== undefined) { this.adjustPeriodic = adjustPeriodic; }
    }
    /**
     * The 2D curve to cut a piece out of.
     * @default undefined
     */
    shape!: T;
    /**
     * The parameter where the piece starts; the piece runs from `u1` to `u2`, whichever is larger.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    u1?: number | undefined = 0;
    /**
     * The parameter where the piece ends.
     * @default 1
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    u2?: number | undefined = 1;
    /**
     * On a closed curve, which of the two possible pieces is kept: true keeps the one running the
     * curve's own way.
     * @default true
     */
    sense?: boolean | undefined = true;
    /**
     * When true, the parameters of a periodic curve are brought into its period first.
     * @default true
     */
    adjustPeriodic?: boolean | undefined = true;
}
/**
 * Two 2D points for `geom.curves.geom2dSegment`, a straight construction curve between them.
 */
export class Geom2dSegmentDto {
    constructor(start?: Base.Point2, end?: Base.Point2) {
        if (start !== undefined) { this.start = start; }
        if (end !== undefined) { this.end = end; }
    }
    /**
     * The 2D point the segment starts at.
     * @default [0, 0]
     */
    start?: Base.Point2 | undefined = [0, 0];
    /**
     * The 2D point the segment ends at.
     * @default [1, 0]
     */
    end?: Base.Point2 | undefined = [1, 0];
}
/**
 * A solid, a spacing and a direction for `operations.slice`, which cuts it into parallel slices.
 */
export class SliceDto<T> {
    constructor(shape?: T, step?: number, direction?: Base.Vector3) {
        if (shape !== undefined) { this.shape = shape; }
        if (step !== undefined) { this.step = step; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The solid, or shape holding solids, to slice.
     * @default undefined
     */
    shape!: T;
    /**
     * The distance between slices, in model units; must be above 0.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    step?: number | undefined = 0.1;
    /**
     * The direction the slices are stacked along; each cutting plane is perpendicular to it.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
}
/**
 * A solid, a pattern of spacings and a direction for `operations.sliceInStepPattern`, which cuts it
 * into parallel slices with repeating gaps.
 */
export class SliceInStepPatternDto<T> {
    constructor(shape?: T, steps?: number[], direction?: Base.Vector3) {
        if (shape !== undefined) { this.shape = shape; }
        if (steps !== undefined) { this.steps = steps; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The solid, or shape holding solids, to slice.
     * @default undefined
     */
    shape!: T;
    /**
     * The gaps between slices in model units, applied in turn from the bottom and repeated until
     * the top is reached; they must add up to more than 0.
     * @default [0.1, 0.2]
     */
    steps?: number[] | undefined = [0.1, 0.2];
    /**
     * The direction the slices are stacked along; each cutting plane is perpendicular to it.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
}
