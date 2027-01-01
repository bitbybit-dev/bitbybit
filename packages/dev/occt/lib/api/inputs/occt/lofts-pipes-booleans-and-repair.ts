import type { Base } from "@bitbybit-dev/base";
import { approxParametrizationTypeEnum, booleanStrategyEnum, geomFillTrihedronEnum, joinTypeEnum } from "./enums";

/**
 * Section wires and a solid flag for `operations.loft`, which stretches a surface through the
 * sections in list order.
 */
export class LoftDto<T> {
    constructor(shapes?: T[], makeSolid?: boolean) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (makeSolid !== undefined) { this.makeSolid = makeSolid; }
    }
    /**
     * The section wires, edges or faces, in the order the surface passes through them.
     * @default undefined
     */
    shapes!: T[];
    /**
     * When true, the loft is capped into a solid; the sections must be closed for that.
     * @default false
     */
    makeSolid?: boolean | undefined = false;
}
/**
 * Section wires and fitting options for `operations.loftAdvanced`: ruled or smooth patches, a
 * closed or periodic loop, end points and the approximation settings.
 */
export class LoftAdvancedDto<T> {
    constructor(shapes?: T[], makeSolid?: boolean, closed?: boolean, periodic?: boolean, straight?: boolean, nrPeriodicSections?: number, useSmoothing?: boolean, maxUDegree?: number, tolerance?: number, parType?: approxParametrizationTypeEnum, startVertex?: Base.Point3, endVertex?: Base.Point3) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (makeSolid !== undefined) { this.makeSolid = makeSolid; }
        if (closed !== undefined) { this.closed = closed; }
        if (periodic !== undefined) { this.periodic = periodic; }
        if (straight !== undefined) { this.straight = straight; }
        if (nrPeriodicSections !== undefined) { this.nrPeriodicSections = nrPeriodicSections; }
        if (useSmoothing !== undefined) { this.useSmoothing = useSmoothing; }
        if (maxUDegree !== undefined) { this.maxUDegree = maxUDegree; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
        if (parType !== undefined) { this.parType = parType; }
        if (startVertex !== undefined) { this.startVertex = startVertex; }
        if (endVertex !== undefined) { this.endVertex = endVertex; }
    }
    /**
     * The section wires, or edges, in the order the surface passes through them.
     * @default undefined
     */
    shapes!: T[];
    /**
     * When true, the loft is capped into a solid; the sections must be closed for that.
     * @default false
     */
    makeSolid?: boolean | undefined = false;
    /**
     * When true, the surface loops from the last section back to the first.
     * @default false
     */
    closed?: boolean | undefined = false;
    /**
     * When true, the closed loop is made smooth across the seam by resampling the sections; needs
     * `closed`.
     * @default false
     */
    periodic?: boolean | undefined = false;
    /**
     * When true, the patches between sections are ruled surfaces with straight lines instead of a
     * smooth blend.
     * @default false
     */
    straight?: boolean | undefined = false;
    /**
     * How many points each section is resampled into for a periodic loft.
     * @default 10
     * @minimum 1
     * @maximum Infinity
     * @step 1
     */
    nrPeriodicSections?: number | undefined = 10;
    /**
     * When true, the kernel smooths the fitted surface.
     * @default false
     */
    useSmoothing?: boolean | undefined = false;
    /**
     * The highest polynomial degree the surface may use across the sections, a whole number up to
     * 25; 0 leaves the kernel's own limit.
     * @default 3
     * @minimum 0
     * @maximum 25
     * @step 1
     */
    maxUDegree?: number | undefined = 3;
    /**
     * How far the fitted surface may stray from the sections, in model units.
     * @default 1.0e-7
     * @minimum 0
     * @maximum Infinity
     * @step 0.000001
     */
    tolerance?: number | undefined = 1.0e-7;
    /**
     * How the sections are parametrized before fitting: by chord length, centripetal, or
     * isoparametric; centripetal handles uneven sections best.
     * @default approxCentripetal
     */
    parType?: approxParametrizationTypeEnum | undefined = approxParametrizationTypeEnum.approxCentripetal;
    /**
     * A point the loft closes to before the first section, making a pointed end; leave it out for
     * an open end.
     * @default undefined
     * @optional true
     */
    startVertex?: Base.Point3 | undefined;
    /**
     * A point the loft closes to after the last section, making a pointed end; leave it out for an
     * open end.
     * @default undefined
     * @optional true
     */
    endVertex?: Base.Point3 | undefined;
}
/**
 * A shape and a distance for `operations.offset`, which moves the shape's boundary outward or
 * inward with rounded corners.
 */
export class OffsetDto<T, U> {
    constructor(shape?: T, face?: U, distance?: number, tolerance?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (face !== undefined) { this.face = face; }
        if (distance !== undefined) { this.distance = distance; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The shape to offset: a wire, edge, face, shell or solid.
     * @default undefined
     */
    shape!: T;
    /**
     * For a wire or edge, a face whose surface the offset is drawn on; leave it out to offset in
     * the wire's own plane.
     * @default undefined
     * @optional true
     */
    face?: U | undefined;
    /**
     * How far the boundary moves, in model units; negative moves it inward, 0 returns the shape as
     * it is.
     * @default 0.2
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    distance?: number | undefined = 0.2;
    /**
     * How close two points must be to count as the same when the offset is built, in model units.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    tolerance?: number | undefined = 0.1;
}
/**
 * A shape, a distance and corner options for `operations.offsetAdv`, which moves the shape's
 * boundary outward or inward.
 */
export class OffsetAdvancedDto<T, U> {
    constructor(shape?: T, face?: U, distance?: number, tolerance?: number, joinType?: joinTypeEnum, removeIntEdges?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (face !== undefined) { this.face = face; }
        if (distance !== undefined) { this.distance = distance; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
        if (joinType !== undefined) { this.joinType = joinType; }
        if (removeIntEdges !== undefined) { this.removeIntEdges = removeIntEdges; }
    }
    /**
     * The shape to offset: a wire, edge, face, shell or solid.
     * @default undefined
     */
    shape!: T;
    /**
     * For a wire or edge, a face whose surface the offset is drawn on; leave it out to offset in
     * the wire's own plane.
     * @default undefined
     * @optional true
     */
    face?: U | undefined;
    /**
     * How far the boundary moves, in model units; negative moves it inward, 0 returns the shape as
     * it is.
     * @default 0.2
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    distance?: number | undefined = 0.2;
    /**
     * How close two points must be to count as the same when the offset is built, in model units.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    tolerance?: number | undefined = 0.1;
    /**
     * How the offset pieces meet at corners: `arc` rounds them, `intersection` extends them to a
     * sharp corner, `tangent` keeps them tangent.
     * @default arc
     */
    joinType?: joinTypeEnum | undefined = joinTypeEnum.arc;
    /**
     * When true, the internal edges the offset can leave behind are removed from the result.
     * @default false
     */
    removeIntEdges?: boolean | undefined = false;
}
/**
 * A profile, an angle and an axis for `operations.revolve`, which spins the profile about the axis
 * through the origin.
 */
export class RevolveDto<T> {
    constructor(shape?: T, angle?: number, direction?: Base.Vector3, copy?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (angle !== undefined) { this.angle = angle; }
        if (direction !== undefined) { this.direction = direction; }
        if (copy !== undefined) { this.copy = copy; }
    }
    /**
     * The profile to spin: a wire gives a shell, a face a solid; it must not cross the axis.
     * @default undefined
     */
    shape!: T;
    /**
     * How far to spin, in degrees; a negative angle spins the other way, 360 or more either way
     * gives a full turn, and 0 is not allowed.
     * @default 360
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    angle?: number | undefined = 360;
    /**
     * The direction of the axis, which passes through the origin. An axis off a flat profile's
     * plane by a ten-thousandth of its size or less is put into it.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * When true, the profile's geometry is copied instead of shared with the result.
     * @default false
     */
    copy?: boolean | undefined = false;
}
/**
 * A path wire and profile shapes for `operations.pipe`, and generally one shape with a list of
 * others, as in `shapes.wire.addEdgesAndWiresToWire`.
 */
export class ShapeShapesDto<T, U> {
    constructor(shape?: T, shapes?: U[]) {
        if (shape !== undefined) { this.shape = shape; }
        if (shapes !== undefined) { this.shapes = shapes; }
    }
    /**
     * The main shape: the path wire for a pipe, the wire to extend when adding edges.
     * @default undefined
     */
    shape!: T;
    /**
     * The other shapes: the profiles placed on the path (wires, edges or faces), or the edges and
     * wires to add.
     * @default undefined
     */
    shapes!: U[];
}
/**
 * Flat wires and a face for `shapes.wire.placeWiresOnFace`, which maps the wires onto the face's
 * surface.
 */
export class WiresOnFaceDto<T, U> {
    constructor(wires?: T[], face?: U) {
        if (wires !== undefined) { this.wires = wires; }
        if (face !== undefined) { this.face = face; }
    }
    /**
     * The wires drawn on the ground plane; their Z coordinate becomes U and their X coordinate V.
     * @default undefined
     */
    wires!: T[];
    /**
     * The face whose surface the wires are mapped onto.
     * @default undefined
     */
    face!: U;
}
/**
 * How a round tube is swept along a path, shared by `PipeWireCylindricalDto` and
 * `PipeWiresCylindricalDto`: its radius, whether it is solid, how its profile turns, smoothing, and the
 * bend at each corner.
 */
export abstract class PipeWireCylindricalSharedDto {
    /**
     * The radius of each tube, in model units.
     * @default 0.1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    radius?: number | undefined = 0.1;
    /**
     * When true, each tube is a solid; when false it is an open shell.
     * @default true
     */
    makeSolid?: boolean | undefined = true;
    /**
     * How the profile turns as it follows the path; `isConstantNormal` keeps it steady, the Frenet
     * modes follow the curve's bending.
     * @default isConstantNormal
     */
    trihedronEnum?: geomFillTrihedronEnum | undefined = geomFillTrihedronEnum.isConstantNormal;
    /**
     * When true, a swept surface that came out with kinks is refitted to be smooth.
     * @default false
     */
    forceApproxC1?: boolean | undefined = false;
    /**
     * The radius every corner of the path is bent round first, so a polyline gives an exact tube; 0
     * leaves corners sharp. Each bend must fit its edges.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.5
     */
    bendRadius?: number | undefined = 0;
}
/**
 * Path wires, a radius and sweep options for `operations.pipeWiresCylindrical`, which makes a round
 * tube along each wire.
 */
export class PipeWiresCylindricalDto<T> extends PipeWireCylindricalSharedDto {
    constructor(shapes?: T[], radius?: number, makeSolid?: boolean, trihedronEnum?: geomFillTrihedronEnum, forceApproxC1?: boolean, bendRadius?: number) {
        super();
        if (shapes !== undefined) { this.shapes = shapes; }
        if (radius !== undefined) { this.radius = radius; }
        if (makeSolid !== undefined) { this.makeSolid = makeSolid; }
        if (trihedronEnum !== undefined) { this.trihedronEnum = trihedronEnum; }
        if (forceApproxC1 !== undefined) { this.forceApproxC1 = forceApproxC1; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
    }
    /**
     * The path wires, one tube per wire.
     * @default undefined
     */
    shapes!: T[];
}
/**
 * A path wire, a radius and sweep options for `operations.pipeWireCylindrical`, which makes a round
 * tube along the wire.
 */
export class PipeWireCylindricalDto<T> extends PipeWireCylindricalSharedDto {
    constructor(shape?: T, radius?: number, makeSolid?: boolean, trihedronEnum?: geomFillTrihedronEnum, forceApproxC1?: boolean, bendRadius?: number) {
        super();
        if (shape !== undefined) { this.shape = shape; }
        if (radius !== undefined) { this.radius = radius; }
        if (makeSolid !== undefined) { this.makeSolid = makeSolid; }
        if (trihedronEnum !== undefined) { this.trihedronEnum = trihedronEnum; }
        if (forceApproxC1 !== undefined) { this.forceApproxC1 = forceApproxC1; }
        if (bendRadius !== undefined) { this.bendRadius = bendRadius; }
    }
    /**
     * The path wire the tube follows.
     * @default undefined
     */
    shape!: T;
}
/**
 * A path wire, a polygon size and sweep options for `operations.pipePolylineWireNGon`, which makes
 * a tube with flat sides along the wire.
 */
export class PipePolygonWireNGonDto<T> {
    constructor(shape?: T, radius?: number, nrCorners?: number, makeSolid?: boolean, trihedronEnum?: geomFillTrihedronEnum, forceApproxC1?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (radius !== undefined) { this.radius = radius; }
        if (nrCorners !== undefined) { this.nrCorners = nrCorners; }
        if (makeSolid !== undefined) { this.makeSolid = makeSolid; }
        if (trihedronEnum !== undefined) { this.trihedronEnum = trihedronEnum; }
        if (forceApproxC1 !== undefined) { this.forceApproxC1 = forceApproxC1; }
    }
    /**
     * The path wire the tube follows.
     * @default undefined
     */
    shape!: T;
    /**
     * The distance from the path to each corner of the polygon, in model units.
     * @default 0.1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 1
     */
    radius?: number | undefined = 0.1;
    /**
     * How many corners, and so flat sides, the tube has, from 3 to 1000.
     * @default 6
     * @minimum 3
     * @maximum 1000
     * @step 1
     */
    nrCorners?: number | undefined = 6;
    /**
     * When true, the tube is a solid; when false it is an open shell.
     * @default true
     */
    makeSolid?: boolean | undefined = true;
    /**
     * How the profile turns as it follows the path; `isConstantNormal` keeps it steady, the Frenet
     * modes follow the curve's bending.
     * @default isConstantNormal
     */
    trihedronEnum?: geomFillTrihedronEnum | undefined = geomFillTrihedronEnum.isConstantNormal;
    /**
     * When true, a swept surface that came out with kinks is refitted to be smooth.
     * @default false
     */
    forceApproxC1?: boolean | undefined = false;
}
/**
 * A shape and a vector for `operations.extrude`, which sweeps the shape in a straight line.
 */
export class ExtrudeDto<T> {
    constructor(shape?: T, direction?: Base.Vector3) {
        if (shape !== undefined) { this.shape = shape; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The shape to sweep: a face gives a solid, a wire a shell, an edge a face.
     * @default undefined
     */
    shape!: T;
    /**
     * The direction and distance of the sweep as one vector, in model units.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
}

/**
 * Shapes and a vector for `operations.extrudeShapes`, which sweeps every shape in the same straight
 * line.
 */
export class ExtrudeShapesDto<T> {
    constructor(shapes?: T[], direction?: Base.Vector3) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The shapes to sweep, one result per shape.
     * @default undefined
     */
    shapes!: T[];
    /**
     * The direction and distance of the sweep as one vector, in model units.
     * @default [0, 1, 0]
     */
    direction?: Base.Vector3 | undefined = [0, 1, 0];
}

/**
 * A flat profile and the face or body that ends it for `operations.extrudeUntil`, with the way to go
 * and what becomes of a part of the profile that is not stopped all over.
 * @beta
 */
export class ExtrudeUntilDto<T> {
    constructor(shape?: T, until?: T, direction?: Base.Vector3, skipUnstopped?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (until !== undefined) { this.until = until; }
        if (direction !== undefined) { this.direction = direction; }
        if (skipUnstopped !== undefined) { this.skipUnstopped = skipUnstopped; }
    }
    /**
     * The profile to sweep: a flat face, or a shape holding faces in one plane. A wire has to be made a
     * face first.
     * @default undefined
     */
    shape!: T;
    /**
     * What ends the extrusion: a face, which goes on past its edges as far as its surface does, or a
     * body, passed where it covers only part of the profile.
     * @default undefined
     */
    until!: T;
    /**
     * The way to go, of any length. Left out, the extrusion goes square to the profile, to the side
     * where `until` lies; needed when it lies on both sides.
     * @default undefined
     * @optional true
     */
    direction?: Base.Vector3 | undefined;
    /**
     * When true, a part of the profile that is not stopped all over is left out, not refused; where
     * `until` runs through the profile, the side it stops is kept.
     * @default false
     */
    skipUnstopped?: boolean | undefined = false;
}

/**
 * A shape and the shapes to cut it with for `operations.splitShapeWithShapes`.
 */
export class SplitDto<T> {
    constructor(shape?: T, shapes?: T[]) {
        if (shape !== undefined) { this.shape = shape; }
        if (shapes !== undefined) { this.shapes = shapes; }
    }
    /**
     * The shape to cut into pieces.
     * @default undefined
     */
    shape!: T;
    /**
     * The shapes that do the cutting, such as faces or solids passing through the shape.
     * @default undefined
     */
    shapes!: T[];
    /**
     * How far apart geometry may be and still count as touching, in model units; helps when faces
     * nearly coincide.
     * @default 1.0e-4
     * @minimum 0
     * @maximum Infinity
     * @step 0.000001
     */
    localFuzzyTolerance?: number | undefined = 1.0e-4;
    /**
     * When true, the inputs stay untouched and the result holds the pieces of every shape involved;
     * when false only the pieces of `shape` come back.
     * @default true
     */
    nonDestructive?: boolean | undefined = true;
}
/**
 * Shapes and an edge flag for `booleans.union`, which fuses them into one.
 */
export class UnionDto<T> {
    constructor(shapes?: T[], keepEdges?: boolean, strategy?: booleanStrategyEnum) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (keepEdges !== undefined) { this.keepEdges = keepEdges; }
        if (strategy !== undefined) { this.strategy = strategy; }
    }
    /**
     * The shapes to fuse, in order; the pieces of a compound are fused as separate shapes.
     * @default undefined
     */
    shapes!: T[];
    /**
     * When false, faces that end up on one surface are merged and their seams removed; when true
     * every edge of the inputs stays.
     * @default false
     */
    keepEdges?: boolean | undefined = false;
    /**
     * One shape per step suits any; in groups is faster for shapes apart but numbers faces
     * differently; all at once is fastest but wrong where shapes touch at a point.
     * @default oneAfterAnother
     */
    strategy?: booleanStrategyEnum | undefined = booleanStrategyEnum.oneAfterAnother;
}
/**
 * A main shape and the shapes to cut away from it for `booleans.difference`.
 */
export class DifferenceDto<T> {
    constructor(shape?: T, shapes?: T[], keepEdges?: boolean, strategy?: booleanStrategyEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (keepEdges !== undefined) { this.keepEdges = keepEdges; }
        if (strategy !== undefined) { this.strategy = strategy; }
    }
    /**
     * The shape material is removed from.
     * @default undefined
     */
    shape!: T;
    /**
     * The shapes whose volume is cut away, in order; the pieces of a compound are cut away as
     * separate shapes.
     * @default undefined
     */
    shapes!: T[];
    /**
     * When false, faces left on one surface are merged and their seams removed; when true every
     * edge stays.
     * @default false
     */
    keepEdges?: boolean | undefined = false;
    /**
     * One shape per step suits any; in groups is faster for shapes apart but numbers faces
     * differently; all at once is fastest but wrong where shapes touch at a point.
     * @default oneAfterAnother
     */
    strategy?: booleanStrategyEnum | undefined = booleanStrategyEnum.oneAfterAnother;
}

/**
 * Shapes and an edge flag for `booleans.intersection`, which keeps what the first shape shares with
 * each of the others.
 */
export class IntersectionDto<T> {
    constructor(shapes?: T[], keepEdges?: boolean) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (keepEdges !== undefined) { this.keepEdges = keepEdges; }
    }
    /**
     * The shapes; the first is intersected with every other one in turn.
     * @default undefined
     */
    shapes!: T[];
    /**
     * When false, faces on one surface are merged and their seams removed; when true every edge
     * stays.
     * @default false
     */
    keepEdges?: boolean | undefined = false;
}
/**
 * One shape for the many methods that take nothing else, such as `shapeFix.isValid`,
 * `shapes.face.getFaceArea` or `analysis.measure.tightBoundingBox`.
 */
export class ShapeDto<T> {
    constructor(shape?: T) {
        if (shape !== undefined) { this.shape = shape; }
    }
    /**
     * The shape to work on; it is not changed.
     * @default undefined
     */
    shape!: T;
}
/**
 * Two shapes and their meshing precisions for `booleans.meshMeshIntersectionWires` and
 * `meshMeshIntersectionPoints`.
 */
export class MeshMeshIntersectionTwoShapesDto<T> {
    constructor(shape1?: T, shape2?: T, precision1?: number, precision2?: number) {
        if (shape1 !== undefined) { this.shape1 = shape1; }
        if (shape2 !== undefined) { this.shape2 = shape2; }
        if (precision1 !== undefined) { this.precision1 = precision1; }
        if (precision2 !== undefined) { this.precision2 = precision2; }
    }
    /**
     * The first shape to intersect.
     * @default undefined
     */
    shape1!: T;
    /**
     * The meshing tolerance of the first shape in model units; smaller follows curves more closely
     * and costs more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     */
    precision1?: number | undefined = 0.01;
    /**
     * The second shape to intersect.
     * @default undefined
     */
    shape2!: T;
    /**
     * The meshing tolerance of the second shape in model units; smaller follows curves more closely
     * and costs more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     */
    precision2?: number | undefined = 0.01;
}
/**
 * A main shape, other shapes and their meshing precisions for
 * `booleans.meshMeshIntersectionOfShapesWires` and `meshMeshIntersectionOfShapesPoints`.
 */
export class MeshMeshesIntersectionOfShapesDto<T> {
    constructor(shape?: T, shapes?: T[], precision?: number, precisionShapes?: number[]) {
        if (shape !== undefined) { this.shape = shape; }
        if (shapes !== undefined) { this.shapes = shapes; }
        if (precision !== undefined) { this.precision = precision; }
        if (precisionShapes !== undefined) { this.precisionShapes = precisionShapes; }
    }
    /**
     * The main shape every other shape is intersected with.
     * @default undefined
     */
    shape!: T;
    /**
     * The meshing tolerance of the main shape in model units; smaller follows curves more closely
     * and costs more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     */
    precision?: number | undefined = 0.01;
    /**
     * The other shapes, each intersected with the main one.
     * @default undefined
     */
    shapes!: T[];
    /**
     * One meshing tolerance per other shape; leave it out to mesh them all at `precision`.
     * @default undefined
     * @optional true
     */
    precisionShapes?: number[] | undefined;
}
/**
 * Two shapes for `shapes.shape.isEqual`, `isNotEqual`, `isSame` and `isPartner`.
 */
export class CompareShapesDto<T> {
    constructor(shape?: T, otherShape?: T) {
        if (shape !== undefined) { this.shape = shape; }
        if (otherShape !== undefined) { this.otherShape = otherShape; }
    }
    /**
     * The first shape of the comparison.
     * @default undefined
     */
    shape!: T;
    /**
     * The second shape of the comparison.
     * @default undefined
     */
    otherShape!: T;
}
/**
 * A wire and a length for `shapeFix.fixSmallEdgeOnWire`, which removes edges shorter than that.
 */
export class FixSmallEdgesInWireDto<T> {
    constructor(shape?: T, lockvtx?: boolean, precsmall?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (lockvtx !== undefined) { this.lockvtx = lockvtx; }
        if (precsmall !== undefined) { this.precsmall = precsmall; }
    }
    /**
     * The wire to clean up.
     * @default undefined
     */
    shape!: T;
    /**
     * When true, the existing vertices are kept in place; when false they may move to close the
     * gaps.
     * @default false
     */
    lockvtx?: boolean | undefined = false;
    /**
     * Edges shorter than this, in model units, are removed; 0 uses the wire's own tolerance.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.0000000001
     */
    precsmall?: number | undefined = 0.0;
}
/**
 * A shape and tolerance bounds for `shapeFix.basicShapeRepair`, the kernel's general repair.
 */
export class BasicShapeRepairDto<T> {
    constructor(shape?: T, precision?: number, maxTolerance?: number, minTolerance?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (precision !== undefined) { this.precision = precision; }
        if (maxTolerance !== undefined) { this.maxTolerance = maxTolerance; }
        if (minTolerance !== undefined) { this.minTolerance = minTolerance; }
    }
    /**
     * The shape to repair; it stays as it is and a repaired copy comes back.
     * @default undefined
     */
    shape!: T;
    /**
     * The size of defect the repair looks for, in model units.
     * @default 0.001
     * @minimum 0
     * @maximum Infinity
     * @step 0.0000000001
     */
    precision?: number | undefined = 0.001;
    /**
     * The largest tolerance the repair may give a part of the shape while closing gaps, in model
     * units; a gap needing more stays open.
     * @default 0.01
     * @minimum 0
     * @maximum Infinity
     * @step 0.0000000001
     */
    maxTolerance?: number | undefined = 0.01;
    /**
     * The smallest tolerance the repair may use, in model units; edges shorter than this are
     * removed.
     * @default 0.0001
     * @minimum 0
     * @maximum Infinity
     * @step 0.0000000001
     */
    minTolerance?: number | undefined = 0.0001;
}
/**
 * A shape and a tolerance for `shapes.face.faceFromSurface`, `shapes.shell.sewFaces` and the other
 * methods that build within a tolerance.
 */
export class ShapeWithToleranceDto<T> {
    constructor(shape?: T, tolerance?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The shape or surface to work on.
     * @default undefined
     */
    shape!: T;
    /**
     * How close geometry must be to count as touching, in model units.
     * @default 1.0e-7
     * @minimum 0
     * @maximum Infinity
     * @step 0.000001
     */
    tolerance?: number | undefined = 1.0e-7;
}

/**
 * A shape and a position for `shapes.face.getFace`, `shapes.wire.getWire`, `shapes.solid.getSolid`
 * and the like.
 */
export class ShapeIndexDto<T> {
    constructor(shape?: T, index?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (index !== undefined) { this.index = index; }
    }
    /**
     * The shape to pick from.
     * @default undefined
     */
    shape!: T;
    /**
     * The position of the wanted part, counting from 0 in the order the kernel walks the shape;
     * beyond the last one throws.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    index?: number | undefined = 0;
}
/**
 * A shape and a position for `shapes.edge.getEdge`.
 */
export class EdgeIndexDto<T> {
    constructor(shape?: T, index?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (index !== undefined) { this.index = index; }
    }
    /**
     * The shape to pick the edge from.
     * @default undefined
     */
    shape!: T;
    /**
     * The position of the wanted edge, counting from 0 in the order the kernel walks the shape;
     * beyond the last one throws.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    index?: number | undefined = 0;
}
/**
 * A flat profile, a height and a twist for `operations.rotatedExtrude`, which extrudes the profile
 * up along Y while turning it.
 */
export class RotationExtrudeDto<T> {
    constructor(shape?: T, height?: number, angle?: number, makeSolid?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (height !== undefined) { this.height = height; }
        if (angle !== undefined) { this.angle = angle; }
        if (makeSolid !== undefined) { this.makeSolid = makeSolid; }
    }
    /**
     * The flat profile to extrude, a wire or a face lying on the ground.
     * @default undefined
     */
    shape!: T;
    /**
     * How far the profile is extruded along Y, in model units; 0 leaves nothing to twist along.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    height?: number | undefined = 1;
    /**
     * How far the profile turns about the Y axis over the height, in degrees.
     * @default 360
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    angle?: number | undefined = 360;
    /**
     * When true, a face profile gives a closed solid; when false the result is a shell.
     * @default true
     */
    makeSolid?: boolean | undefined = true;
}
