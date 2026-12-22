import { Base } from "@bitbybit-dev/base";
import { IO } from "@bitbybit-dev/base/lib/api/inputs/io-inputs";
import { dxfAcadVersionEnum, dxfColorFormatEnum, fileTypeEnum, surfaceAnalysisEnum } from "./enums";

/**
 * Faces of a shape to lay flat together as texture coordinates, and the edges to cut so that they
 * open, for `shapeToMesh` and `shapesToMeshes`. Experimental: the inputs may still change.
 * @beta
 */
export class UnwrapFacesDto {
    constructor(faces?: number[], exceptFaces?: number[], seams?: number[], frame?: Base.Frame, id?: string) {
        if (faces !== undefined) { this.faces = faces; }
        if (exceptFaces !== undefined) { this.exceptFaces = exceptFaces; }
        if (seams !== undefined) { this.seams = seams; }
        if (frame !== undefined) { this.frame = frame; }
        if (id !== undefined) { this.id = id; }
    }
    /**
     * The faces by index, in the order `shapes.face.getFaces` uses. Left out, every face; an index
     * the shape has no face at is passed over.
     * @default undefined
     * @optional true
     */
    faces?: number[] | undefined;
    /**
     * Faces to leave out of the set, by index.
     * @default undefined
     * @optional true
     */
    exceptFaces?: number[] | undefined;
    /**
     * The edges to cut, by index, as `shapes.edge.getEdges` orders them. Left out, they are found so
     * that nothing stretches where the shape allows it; an empty list cuts none.
     * @default undefined
     * @optional true
     */
    seams?: number[] | undefined;
    /**
     * The frame images stand upright in, in the shape's coordinates: its normal is up, its direction
     * right on a level face. Left out, the Y-up ground; its origin moves nothing.
     * @default undefined
     * @optional true
     */
    frame?: Base.Frame | undefined;
    /**
     * A name for the set, given back with its layout.
     * @default undefined
     * @optional true
     */
    id?: string | undefined;
}
/**
 * A shape and meshing settings for `shapeToMesh`, which triangulates the shape for drawing, and can
 * add each face's iso curves, a surface analysis value at every vertex and faces laid flat together.
 */
export class ShapeToMeshDto<T> {
    constructor(shape?: T, precision?: number, adjustYtoZ?: boolean, computeMetadata?: boolean, keepMeshData?: boolean, allowQualityDecrease?: boolean, forceFaceDeflection?: boolean, isoCurvesU?: number, isoCurvesV?: number, surfaceAnalysis?: surfaceAnalysisEnum, draftDirection?: Base.Vector3, angularDeflection?: number, relativeDeflection?: boolean, precisionShare?: number, upAxis?: Base.upAxisConversionEnum, unwraps?: UnwrapFacesDto[]) {
        if (shape !== undefined) { this.shape = shape; }
        if (precision !== undefined) { this.precision = precision; }
        if (adjustYtoZ !== undefined) { this.adjustYtoZ = adjustYtoZ; }
        if (computeMetadata !== undefined) { this.computeMetadata = computeMetadata; }
        if (keepMeshData !== undefined) { this.keepMeshData = keepMeshData; }
        if (allowQualityDecrease !== undefined) { this.allowQualityDecrease = allowQualityDecrease; }
        if (forceFaceDeflection !== undefined) { this.forceFaceDeflection = forceFaceDeflection; }
        if (isoCurvesU !== undefined) { this.isoCurvesU = isoCurvesU; }
        if (isoCurvesV !== undefined) { this.isoCurvesV = isoCurvesV; }
        if (surfaceAnalysis !== undefined) { this.surfaceAnalysis = surfaceAnalysis; }
        if (draftDirection !== undefined) { this.draftDirection = draftDirection; }
        if (angularDeflection !== undefined) { this.angularDeflection = angularDeflection; }
        if (relativeDeflection !== undefined) { this.relativeDeflection = relativeDeflection; }
        if (precisionShare !== undefined) { this.precisionShare = precisionShare; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
        if (unwraps !== undefined) { this.unwraps = unwraps; }
    }
    /**
     * The shape to triangulate.
     * @default undefined
     */
    shape!: T;
    /**
     * The meshing tolerance in model units; a smaller value follows curved surfaces more closely
     * with more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     */
    precision?: number | undefined = 0.01;
    /**
     * The largest angle, in radians, a curved face may turn between neighbouring triangles; smaller
     * follows curvature more closely with more triangles.
     * @default 0.5
     * @minimum 0.001
     * @maximum 3.14159
     * @step 0.05
     */
    angularDeflection?: number | undefined = 0.5;
    /**
     * When true, `precision` is a fraction of each edge's and face's size instead of model units, so
     * small and large parts get triangles in proportion to their size.
     * @default false
     */
    relativeDeflection?: boolean | undefined = false;
    /**
     * Raises `precision` to this share of the longest side of the shape's bounding box, so large
     * shapes mesh coarser and small ones keep `precision`. Ignored with `relativeDeflection`.
     * @default 0
     * @minimum 0
     * @maximum 1
     * @step 0.00001
     */
    precisionShare?: number | undefined = 0;
    /**
     * `yUpToZUp` makes the mesh Z-up for tools that treat Z as up, turned about X when right-handed,
     * else with Y and Z swapped; `keep` leaves it. `zUpToYUp` is refused.
     * @default keep
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.keep;
    /**
     * When true, the mesh turns as `upAxis` `yUpToZUp` does; false, its old default, decides nothing.
     * True wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustYtoZ?: boolean | undefined;
    /**
     * When true, each face and edge entry also carries its area or length, center of mass, surface
     * or curve type, tolerance and neighbors, at extra cost.
     * @default false
     */
    computeMetadata?: boolean | undefined = false;
    /**
     * When true, the triangulation stays on the shape for the next mesh with the same settings to
     * reuse; when false it is cleared. A mesh retention budget keeps every mesh.
     * @default false
     */
    keepMeshData?: boolean | undefined = false;
    /**
     * When true, a face whose triangulation is not within 10% of the precision it needs is meshed
     * again; when false, a finer one is kept.
     * @default true
     */
    allowQualityDecrease?: boolean | undefined = true;
    /**
     * When true, every face is meshed at exactly the requested precision; when false, a face's
     * precision is raised to the average of its edges' and to twice its tolerance.
     * @default false
     */
    forceFaceDeflection?: boolean | undefined = false;
    /**
     * How many iso curves of constant u each face gets in `isoCurveList`, spread evenly inside its
     * u range and trimmed to the face; 0 gives none.
     * @default 0
     * @minimum 0
     * @maximum 1000
     * @step 1
     */
    isoCurvesU?: number | undefined = 0;
    /**
     * How many iso curves of constant v each face gets in `isoCurveList`, spread evenly inside its
     * v range and trimmed to the face; 0 gives none.
     * @default 0
     * @minimum 0
     * @maximum 1000
     * @step 1
     */
    isoCurvesV?: number | undefined = 0;
    /**
     * What each face's `analysisValues` hold, one value per vertex: a curvature, the smallest bending
     * radius, or the draft angle in degrees. `none` leaves them out.
     * @default none
     */
    surfaceAnalysis?: surfaceAnalysisEnum | undefined = surfaceAnalysisEnum.none;
    /**
     * The pull direction the draft angles are measured against; read only by `draftAngle`.
     * @default [0, 1, 0]
     */
    draftDirection?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * Sets of faces to lay flat together as texture coordinates, each answered in the mesh's
     * `unwraps`. Left out, none are.
     * @default undefined
     * @optional true
     * @beta
     */
    unwraps?: UnwrapFacesDto[] | undefined;
}
/**
 * A shape and meshing settings for `shapeFacesToPolygonPoints`, which returns every triangle of the
 * shape as three points.
 */
export class ShapeFacesToPolygonPointsDto<T> {
    constructor(shape?: T, precision?: number, adjustYtoZ?: boolean, reversedPoints?: boolean, upAxis?: Base.upAxisConversionEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (precision !== undefined) { this.precision = precision; }
        if (adjustYtoZ !== undefined) { this.adjustYtoZ = adjustYtoZ; }
        if (reversedPoints !== undefined) { this.reversedPoints = reversedPoints; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The shape to triangulate.
     * @default undefined
     */
    shape!: T;
    /**
     * The meshing tolerance in model units; a smaller value follows curved surfaces more closely
     * with more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     */
    precision?: number | undefined = 0.01;
    /**
     * `yUpToZUp` makes the points Z-up for tools that treat Z as up, turned about X when right-handed,
     * else with Y and Z swapped; `keep` leaves them. `zUpToYUp` is refused.
     * @default keep
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.keep;
    /**
     * When true, the points turn as `upAxis` `yUpToZUp` does; false, its old default, decides nothing.
     * True wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustYtoZ?: boolean | undefined;
    /**
     * When true, the three points of each triangle come in the opposite order, for tools that wind
     * triangles the other way.
     * @default false
     */
    reversedPoints?: boolean | undefined = false;
}
/**
 * A shape and a meshing precision for `shapeToManifoldMesh`, which meshes the shape into one indexed
 * mesh for the Manifold kernel.
 */
export class ShapeToManifoldMeshDto<T> {
    constructor(shape?: T, precision?: number) {
        if (shape !== undefined) { this.shape = shape; }
        if (precision !== undefined) { this.precision = precision; }
    }
    /**
     * The shape to mesh; a closed solid gives a closed mesh.
     * @default undefined
     */
    shape!: T;
    /**
     * The meshing tolerance in model units; a smaller value follows curved surfaces more closely
     * with more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     */
    precision?: number | undefined = 0.01;
}
/**
 * Shapes and meshing settings for `shapesToMeshes`, which triangulates each shape with the same
 * settings, iso curves and surface analysis included, and lays faces of each flat as asked.
 */
export class ShapesToMeshesDto<T> {
    constructor(shapes?: T[], precision?: number, adjustYtoZ?: boolean, computeMetadata?: boolean, keepMeshData?: boolean, allowQualityDecrease?: boolean, forceFaceDeflection?: boolean, isoCurvesU?: number, isoCurvesV?: number, surfaceAnalysis?: surfaceAnalysisEnum, draftDirection?: Base.Vector3, angularDeflection?: number, relativeDeflection?: boolean, precisionShare?: number, upAxis?: Base.upAxisConversionEnum, unwraps?: UnwrapFacesDto[][]) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (precision !== undefined) { this.precision = precision; }
        if (adjustYtoZ !== undefined) { this.adjustYtoZ = adjustYtoZ; }
        if (computeMetadata !== undefined) { this.computeMetadata = computeMetadata; }
        if (keepMeshData !== undefined) { this.keepMeshData = keepMeshData; }
        if (allowQualityDecrease !== undefined) { this.allowQualityDecrease = allowQualityDecrease; }
        if (forceFaceDeflection !== undefined) { this.forceFaceDeflection = forceFaceDeflection; }
        if (isoCurvesU !== undefined) { this.isoCurvesU = isoCurvesU; }
        if (isoCurvesV !== undefined) { this.isoCurvesV = isoCurvesV; }
        if (surfaceAnalysis !== undefined) { this.surfaceAnalysis = surfaceAnalysis; }
        if (draftDirection !== undefined) { this.draftDirection = draftDirection; }
        if (angularDeflection !== undefined) { this.angularDeflection = angularDeflection; }
        if (relativeDeflection !== undefined) { this.relativeDeflection = relativeDeflection; }
        if (precisionShare !== undefined) { this.precisionShare = precisionShare; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
        if (unwraps !== undefined) { this.unwraps = unwraps; }
    }
    /**
     * The shapes to triangulate, one mesh per shape.
     * @default undefined
     */
    shapes!: T[];
    /**
     * The meshing tolerance in model units; a smaller value follows curved surfaces more closely
     * with more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     */
    precision?: number | undefined = 0.01;
    /**
     * The largest angle, in radians, a curved face may turn between neighbouring triangles; smaller
     * follows curvature more closely with more triangles.
     * @default 0.5
     * @minimum 0.001
     * @maximum 3.14159
     * @step 0.05
     */
    angularDeflection?: number | undefined = 0.5;
    /**
     * When true, `precision` is a fraction of each edge's and face's size instead of model units, so
     * small and large parts get triangles in proportion to their size.
     * @default false
     */
    relativeDeflection?: boolean | undefined = false;
    /**
     * Raises `precision` to this share of the longest side of each shape's bounding box, so large
     * shapes mesh coarser and small ones keep `precision`. Ignored with `relativeDeflection`.
     * @default 0
     * @minimum 0
     * @maximum 1
     * @step 0.00001
     */
    precisionShare?: number | undefined = 0;
    /**
     * `yUpToZUp` makes the meshes Z-up for tools that treat Z as up, turned about X when right-handed,
     * else with Y and Z swapped; `keep` leaves them. `zUpToYUp` is refused.
     * @default keep
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.keep;
    /**
     * When true, the meshes turn as `upAxis` `yUpToZUp` does; false, its old default, decides nothing.
     * True wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustYtoZ?: boolean | undefined;
    /**
     * When true, each face and edge entry also carries its area or length, center of mass, surface
     * or curve type, tolerance and neighbors, at extra cost.
     * @default false
     */
    computeMetadata?: boolean | undefined = false;
    /**
     * When true, the triangulations stay on the shapes for the next mesh with the same settings to
     * reuse; when false they are cleared. A mesh retention budget keeps every mesh.
     * @default false
     */
    keepMeshData?: boolean | undefined = false;
    /**
     * When true, a face whose triangulation is not within 10% of the precision it needs is meshed
     * again; when false, a finer one is kept.
     * @default true
     */
    allowQualityDecrease?: boolean | undefined = true;
    /**
     * When true, every face is meshed at exactly the requested precision; when false, a face's
     * precision is raised to the average of its edges' and to twice its tolerance.
     * @default false
     */
    forceFaceDeflection?: boolean | undefined = false;
    /**
     * How many iso curves of constant u each face gets in `isoCurveList`, spread evenly inside its
     * u range and trimmed to the face; 0 gives none.
     * @default 0
     * @minimum 0
     * @maximum 1000
     * @step 1
     */
    isoCurvesU?: number | undefined = 0;
    /**
     * How many iso curves of constant v each face gets in `isoCurveList`, spread evenly inside its
     * v range and trimmed to the face; 0 gives none.
     * @default 0
     * @minimum 0
     * @maximum 1000
     * @step 1
     */
    isoCurvesV?: number | undefined = 0;
    /**
     * What each face's `analysisValues` hold, one value per vertex: a curvature, the smallest bending
     * radius, or the draft angle in degrees. `none` leaves them out.
     * @default none
     */
    surfaceAnalysis?: surfaceAnalysisEnum | undefined = surfaceAnalysisEnum.none;
    /**
     * The pull direction the draft angles are measured against; read only by `draftAngle`.
     * @default [0, 1, 0]
     */
    draftDirection?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * For each of `shapes`, in order, the sets of its faces to lay flat together as texture
     * coordinates, answered in its mesh's `unwraps`; an empty list for none.
     * @default undefined
     * @optional true
     * @beta
     */
    unwraps?: UnwrapFacesDto[][] | undefined;
}
/**
 * An assembly document and meshing settings for `docToMesh`, which triangulates its top-level
 * shapes into one mesh with the document's colors.
 */
export class DocToMeshDto<U> {
    constructor(document?: U, precision?: number, adjustYtoZ?: boolean, computeMetadata?: boolean, keepMeshData?: boolean, allowQualityDecrease?: boolean, forceFaceDeflection?: boolean, angularDeflection?: number, relativeDeflection?: boolean, upAxis?: Base.upAxisConversionEnum) {
        if (document !== undefined) { this.document = document; }
        if (precision !== undefined) { this.precision = precision; }
        if (adjustYtoZ !== undefined) { this.adjustYtoZ = adjustYtoZ; }
        if (computeMetadata !== undefined) { this.computeMetadata = computeMetadata; }
        if (keepMeshData !== undefined) { this.keepMeshData = keepMeshData; }
        if (allowQualityDecrease !== undefined) { this.allowQualityDecrease = allowQualityDecrease; }
        if (forceFaceDeflection !== undefined) { this.forceFaceDeflection = forceFaceDeflection; }
        if (angularDeflection !== undefined) { this.angularDeflection = angularDeflection; }
        if (relativeDeflection !== undefined) { this.relativeDeflection = relativeDeflection; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The assembly document whose top-level shapes are meshed together; their face colors end up in
     * the mesh's color groups.
     * @default undefined
     */
    document!: U;
    /**
     * The meshing tolerance in model units; a smaller value follows curved surfaces more closely
     * with more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     */
    precision?: number | undefined = 0.01;
    /**
     * The largest angle, in radians, a curved face may turn between neighbouring triangles; smaller
     * follows curvature more closely with more triangles.
     * @default 0.5
     * @minimum 0.001
     * @maximum 3.14159
     * @step 0.05
     */
    angularDeflection?: number | undefined = 0.5;
    /**
     * When true, `precision` is a fraction of each edge's and face's size instead of model units, so
     * small and large parts get triangles in proportion to their size.
     * @default false
     */
    relativeDeflection?: boolean | undefined = false;
    /**
     * `zUpToYUp` turns the mesh from the file's Z-up into Y-up, as `io.loadSTEPorIGES` turns a
     * shape; `yUpToZUp` makes it Z-up for tools that treat Z as up; `keep` leaves it.
     * @default keep
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.keep;
    /**
     * When true, the mesh turns as `upAxis` `yUpToZUp` does; false, its old default, decides nothing.
     * True wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustYtoZ?: boolean | undefined;
    /**
     * When true, each face and edge entry also carries its area or length, center of mass, surface
     * or curve type, tolerance, neighbors and ids, at extra cost.
     * @default false
     */
    computeMetadata?: boolean | undefined = false;
    /**
     * When true, the triangulations stay on the shapes for the next mesh with the same settings to
     * reuse; when false they are cleared. A mesh retention budget keeps every mesh.
     * @default false
     */
    keepMeshData?: boolean | undefined = false;
    /**
     * When true, a face whose triangulation is not within 10% of the precision it needs is meshed
     * again; when false, a finer one is kept.
     * @default true
     */
    allowQualityDecrease?: boolean | undefined = true;
    /**
     * When true, every face is meshed at exactly the requested precision; when false, a face's
     * precision is raised to the average of its edges' and to twice its tolerance.
     * @default false
     */
    forceFaceDeflection?: boolean | undefined = false;
}
/**
 * An assembly document and meshing settings for `docToMeshes`, which triangulates each top-level
 * shape into its own mesh with the document's colors.
 */
export class DocToMeshesDto<U> {
    constructor(document?: U, precision?: number, adjustYtoZ?: boolean, computeMetadata?: boolean, keepMeshData?: boolean, allowQualityDecrease?: boolean, forceFaceDeflection?: boolean, angularDeflection?: number, relativeDeflection?: boolean, upAxis?: Base.upAxisConversionEnum) {
        if (document !== undefined) { this.document = document; }
        if (precision !== undefined) { this.precision = precision; }
        if (adjustYtoZ !== undefined) { this.adjustYtoZ = adjustYtoZ; }
        if (computeMetadata !== undefined) { this.computeMetadata = computeMetadata; }
        if (keepMeshData !== undefined) { this.keepMeshData = keepMeshData; }
        if (allowQualityDecrease !== undefined) { this.allowQualityDecrease = allowQualityDecrease; }
        if (forceFaceDeflection !== undefined) { this.forceFaceDeflection = forceFaceDeflection; }
        if (angularDeflection !== undefined) { this.angularDeflection = angularDeflection; }
        if (relativeDeflection !== undefined) { this.relativeDeflection = relativeDeflection; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The assembly document whose top-level shapes are meshed one by one; each shape's face colors
     * end up in its mesh's color groups.
     * @default undefined
     */
    document!: U;
    /**
     * The meshing tolerance in model units; a smaller value follows curved surfaces more closely
     * with more triangles.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.001
     */
    precision?: number | undefined = 0.01;
    /**
     * The largest angle, in radians, a curved face may turn between neighbouring triangles; smaller
     * follows curvature more closely with more triangles.
     * @default 0.5
     * @minimum 0.001
     * @maximum 3.14159
     * @step 0.05
     */
    angularDeflection?: number | undefined = 0.5;
    /**
     * When true, `precision` is a fraction of each edge's and face's size instead of model units, so
     * small and large parts get triangles in proportion to their size.
     * @default false
     */
    relativeDeflection?: boolean | undefined = false;
    /**
     * `zUpToYUp` turns the meshes from the file's Z-up into Y-up, as `io.loadSTEPorIGES` turns a
     * shape; `yUpToZUp` makes them Z-up for tools that treat Z as up; `keep` leaves them.
     * @default keep
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.keep;
    /**
     * When true, the meshes turn as `upAxis` `yUpToZUp` does; false, its old default, decides nothing.
     * True wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustYtoZ?: boolean | undefined;
    /**
     * When true, each face and edge entry also carries its area or length, center of mass, surface
     * or curve type, tolerance, neighbors and ids, at extra cost.
     * @default false
     */
    computeMetadata?: boolean | undefined = false;
    /**
     * When true, the triangulations stay on the shapes for the next mesh with the same settings to
     * reuse; when false they are cleared. A mesh retention budget keeps every mesh.
     * @default false
     */
    keepMeshData?: boolean | undefined = false;
    /**
     * When true, a face whose triangulation is not within 10% of the precision it needs is meshed
     * again; when false, a finer one is kept.
     * @default true
     */
    allowQualityDecrease?: boolean | undefined = true;
    /**
     * When true, every face is meshed at exactly the requested precision; when false, a face's
     * precision is raised to the average of its edges' and to twice its tolerance.
     * @default false
     */
    forceFaceDeflection?: boolean | undefined = false;
}
/**
 * A shape, a file name and axis options for `io.saveShapeSTEP`, which writes the shape as a STEP
 * file.
 */
export class SaveStepDto<T> {
    constructor(shape?: T, fileName?: string, adjustYtoZ?: boolean, tryDownload?: boolean, unit?: Base.unitOfLengthEnum, upAxis?: Base.upAxisConversionEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (fileName !== undefined) { this.fileName = fileName; }
        if (adjustYtoZ !== undefined) { this.adjustYtoZ = adjustYtoZ; }
        if (tryDownload !== undefined) { this.tryDownload = tryDownload; }
        if (unit !== undefined) { this.unit = unit; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The shape written to the file.
     * @default undefined
     */
    shape!: T;
    /**
     * The name the downloaded file gets; `.step` is appended when missing.
     * @default shape.step
     */
    fileName?: string | undefined = "shape.step";
    /**
     * `yUpToZUp` writes the file Z-up for CAD programs, Y and Z swapped when no conventions are set;
     * `keep` writes the model's axes. `zUpToYUp` is refused.
     * @default keep
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.keep;
    /**
     * When true, the file is turned as `upAxis` `yUpToZUp` does; false, its old default, decides
     * nothing. True wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustYtoZ?: boolean | undefined;
    /**
     * When true, `upAxis` `yUpToZUp` turns the shape 90 degrees about X instead of swapping, for a
     * right-handed scene.
     * @deprecated Set the conventions once instead, `bitbybit.setConventions(1)`, which maps
     * every file for the engine in use.
     * @default false
     */
    fromRightHanded?: boolean | undefined = false;
    /**
     * When true, a browser download of the file is started where that is possible; the kernel
     * itself only returns the text.
     * @default true
     */
    tryDownload?: boolean | undefined = true;
    /**
     * The unit the shape's numbers are in. The file is written in millimetres, the shape scaled
     * from this unit, so any CAD tool opens it at its true size.
     * @default millimetre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
}
/**
 * A shape, a file name and meshing options for `io.saveShapeStl`, which triangulates the shape and
 * writes it as an STL file.
 */
export class SaveStlDto<T> {
    constructor(shape?: T, fileName?: string, precision?: number, adjustYtoZ?: boolean, tryDownload?: boolean, binary?: boolean, upAxis?: Base.upAxisConversionEnum) {
        if (shape !== undefined) { this.shape = shape; }
        if (fileName !== undefined) { this.fileName = fileName; }
        if (precision !== undefined) { this.precision = precision; }
        if (adjustYtoZ !== undefined) { this.adjustYtoZ = adjustYtoZ; }
        if (tryDownload !== undefined) { this.tryDownload = tryDownload; }
        if (binary !== undefined) { this.binary = binary; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The shape written to the file.
     * @default undefined
     */
    shape!: T;
    /**
     * The name the downloaded file gets.
     * @default shape.stl
     */
    fileName?: string | undefined = "shape.stl";
    /**
     * The meshing tolerance in model units; a smaller value follows curved surfaces more closely
     * and makes a bigger file.
     * @default 0.01
     */
    precision?: number | undefined = 0.01;
    /**
     * `yUpToZUp` writes the file Z-up for CAD programs, Y and Z swapped when no conventions are set;
     * `keep` writes the model's axes. `zUpToYUp` is refused.
     * @default keep
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.keep;
    /**
     * When true, the file is turned as `upAxis` `yUpToZUp` does; false, its old default, decides
     * nothing. True wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustYtoZ?: boolean | undefined;
    /**
     * When true, a browser download of the file is started where that is possible; the kernel
     * itself only returns the text or the bytes.
     * @default true
     */
    tryDownload?: boolean | undefined = true;
    /**
     * When true, the STL is written in its binary form, which is much smaller than the text form, and
     * comes back as bytes; when false, as ASCII text.
     * @default false
     */
    binary?: boolean | undefined = false;
}

/**
 * A shape and deflection settings for `io.shapeToDxfPaths`, which traces the shape's wires into DXF
 * path records.
 */
export class ShapeToDxfPathsDto<T> {
    constructor(shape?: T, angularDeflection?: number, curvatureDeflection?: number, minimumOfPoints?: number, uTolerance?: number, minimumLength?: number, exactCurves?: boolean) {
        if (shape !== undefined) { this.shape = shape; }
        if (angularDeflection !== undefined) { this.angularDeflection = angularDeflection; }
        if (curvatureDeflection !== undefined) { this.curvatureDeflection = curvatureDeflection; }
        if (minimumOfPoints !== undefined) { this.minimumOfPoints = minimumOfPoints; }
        if (uTolerance !== undefined) { this.uTolerance = uTolerance; }
        if (minimumLength !== undefined) { this.minimumLength = minimumLength; }
        if (exactCurves !== undefined) { this.exactCurves = exactCurves; }
    }
    /**
     * The shape whose wires are traced, seen along Y: X stays X and Z becomes the drawing's Y (-Z
     * under right-handed conventions), so a flat shape keeps its size.
     * @default undefined
     */
    shape!: T;
    /**
     * The largest angle, in radians, the traced polyline may turn between two points; smaller
     * follows curves more closely.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    angularDeflection?: number | undefined = 0.1;
    /**
     * The largest distance, in model units, the traced polyline may stray from the curve; smaller
     * follows it more closely.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.001
     */
    curvatureDeflection?: number | undefined = 0.1;
    /**
     * The fewest points any edge is traced with, however straight.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    minimumOfPoints?: number | undefined = 2;
    /**
     * How close two parameter values must be to count as the same point.
     * @default 1.0e-9
     * @minimum 0
     * @maximum Infinity
     * @step 1.0e-9
     */
    uTolerance?: number | undefined = 1.0e-9;
    /**
     * Edges shorter than this, in model units, are traced with the minimum number of points.
     * @default 1.0e-7
     * @minimum 0
     * @maximum Infinity
     * @step 1.0e-7
     */
    minimumLength?: number | undefined = 1.0e-7;
    /**
     * When true, ellipses and splines stay exact, and other curves become cubic splines within
     * `curvatureDeflection`; when false, curves other than lines and circles are traced as points.
     * @default true
     */
    exactCurves?: boolean | undefined = true;
}

/**
 * DXF paths, a layer and a color for `io.dxfPathsWithLayer`, which makes them one part of a DXF
 * drawing.
 */
export class DxfPathsWithLayerDto {
    constructor(paths?: IO.DrawingPathDto[], layer?: string, color?: Base.Color, lineType?: IO.lineTypeEnum) {
        if (paths !== undefined) { this.paths = paths; }
        if (layer !== undefined) { this.layer = layer; }
        if (color !== undefined) { this.color = color; }
        if (lineType !== undefined) { this.lineType = lineType; }
    }
    /**
     * The paths from `io.shapeToDxfPaths`.
     * @default undefined
     */
    paths!: IO.DrawingPathDto[];
    /**
     * The name of the DXF layer the paths go on.
     * @default Default
     */
    layer?: string | undefined = "Default";
    /**
     * The color of the paths as a hex string such as `#000000`.
     * @default #000000
     */
    color?: Base.Color | undefined = "#000000";
    /**
     * Whether the lines are whole or dashed, such as `hidden` for edges a view cannot see.
     * @default continuous
     */
    lineType?: IO.lineTypeEnum | undefined = IO.lineTypeEnum.continuous;
}

/**
 * Layered DXF parts and file options for `io.dxfCreate`, which writes them into one DXF file.
 */
export class DxfPathsPartsListDto {
    constructor(pathsParts?: IO.DrawingPartDto[], colorFormat?: dxfColorFormatEnum, acadVersion?: dxfAcadVersionEnum, tryDownload?: boolean, unit?: Base.unitOfLengthEnum, curveTolerance?: number) {
        if (pathsParts !== undefined) { this.pathsParts = pathsParts; }
        if (colorFormat !== undefined) { this.colorFormat = colorFormat; }
        if (acadVersion !== undefined) { this.acadVersion = acadVersion; }
        if (tryDownload !== undefined) { this.tryDownload = tryDownload; }
        if (unit !== undefined) { this.unit = unit; }
        if (curveTolerance !== undefined) { this.curveTolerance = curveTolerance; }
    }
    /**
     * The parts from `io.dxfPathsWithLayer`, each with its own layer and color.
     * @default undefined
     */
    pathsParts!: IO.DrawingPartDto[];
    /**
     * How colors are written: `aci`, the nearest of AutoCAD's 255 indexed colors, or `truecolor`,
     * the exact color beside that index (`AC1015` only).
     * @default aci
     */
    colorFormat?: dxfColorFormatEnum | undefined = dxfColorFormatEnum.aci;
    /**
     * The DXF version: `AC1015` (AutoCAD 2000) keeps splines and ellipses exact; `AC1009` (R12), for
     * old software, writes them as polylines within `curveTolerance`.
     * @default AC1015
     */
    acadVersion?: dxfAcadVersionEnum | undefined = dxfAcadVersionEnum.AC1015;
    /**
     * The largest distance, in model units, between a curve and the polyline that stands in for it
     * where the version cannot hold the curve exactly.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     */
    curveTolerance?: number | undefined = 0.01;
    /**
     * The unit the drawing is in, written into its header so CAD programs open it at true size;
     * `AC1015` only. Left out, no unit is stated.
     * @default undefined
     * @optional true
     */
    unit?: Base.unitOfLengthEnum | undefined;
    /**
     * The name the downloaded file gets.
     * @default bitbybit-dev.dxf
     */
    fileName?: string | undefined = "bitbybit-dev.dxf";
    /**
     * When true, a browser download of the file is started where that is possible; the kernel
     * itself only returns the text.
     * @default true
     */
    tryDownload?: boolean | undefined = true;
}

/**
 * Shapes, a layer name, a color and a line type for `io.svgLayer`, which makes them one layer of an
 * SVG drawing.
 */
export class SvgLayerDto<T> {
    constructor(shapes?: T[], layer?: string, color?: Base.Color, lineType?: IO.lineTypeEnum) {
        if (shapes !== undefined) { this.shapes = shapes; }
        if (layer !== undefined) { this.layer = layer; }
        if (color !== undefined) { this.color = color; }
        if (lineType !== undefined) { this.lineType = lineType; }
    }
    /**
     * The shapes whose wires are drawn on this layer.
     * @default undefined
     */
    shapes!: T[];
    /**
     * The name of the layer, the group Inkscape shows for it.
     * @default Default
     */
    layer?: string | undefined = "Default";
    /**
     * The color of the lines as a hex string such as `#000000`.
     * @default #000000
     */
    color?: Base.Color | undefined = "#000000";
    /**
     * Whether the lines are whole or dashed, such as `hidden` for edges a view cannot see.
     * @default continuous
     */
    lineType?: IO.lineTypeEnum | undefined = IO.lineTypeEnum.continuous;
}

/**
 * Layers of shapes and file options for `io.svgCreate`, which draws them into one SVG file.
 */
export class SvgLayersDto<T> {
    constructor(layers?: SvgLayerDto<T>[], unit?: Base.unitOfLengthEnum, strokeWidth?: number, margin?: number, tolerance?: number, fileName?: string, tryDownload?: boolean) {
        if (layers !== undefined) { this.layers = layers; }
        if (unit !== undefined) { this.unit = unit; }
        if (strokeWidth !== undefined) { this.strokeWidth = strokeWidth; }
        if (margin !== undefined) { this.margin = margin; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
        if (fileName !== undefined) { this.fileName = fileName; }
        if (tryDownload !== undefined) { this.tryDownload = tryDownload; }
    }
    /**
     * The layers from `io.svgLayer`; each becomes a group Inkscape reads as a layer.
     * @default undefined
     */
    layers!: SvgLayerDto<T>[];
    /**
     * The unit the shapes are modelled in, which gives the file its true width and height. Left out,
     * the file states no size and viewers fit it to the window.
     * @default undefined
     * @optional true
     */
    unit?: Base.unitOfLengthEnum | undefined;
    /**
     * How wide the lines are, in model units. Left out, a five-hundredth of the drawing's larger
     * side.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     */
    strokeWidth?: number | undefined;
    /**
     * The empty border around the drawing, in model units. Left out, a fortieth of the drawing's
     * larger side.
     * @default undefined
     * @optional true
     * @minimum 0
     */
    margin?: number | undefined;
    /**
     * The largest distance, in model units, between a curve SVG cannot draw exactly and the cubic
     * curves that stand in for it.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     */
    tolerance?: number | undefined = 0.01;
    /**
     * The name the downloaded file gets.
     * @default bitbybit-dev.svg
     */
    fileName?: string | undefined = "bitbybit-dev.svg";
    /**
     * When true, a browser download of the file is started where that is possible; the kernel
     * itself only returns the text.
     * @default true
     */
    tryDownload?: boolean | undefined = true;
}
/**
 * STEP or IGES text and its kind for the core `occt.io.loadSTEPorIGESFromText`, which reads it into
 * a shape.
 */
export class ImportStepIgesFromTextDto {
    constructor(text?: string, fileType?: fileTypeEnum, adjustZtoY?: boolean, unit?: Base.unitOfLengthEnum, upAxis?: Base.upAxisConversionEnum) {
        if (text !== undefined) { this.text = text; }
        if (fileType !== undefined) { this.fileType = fileType; }
        if (adjustZtoY !== undefined) { this.adjustZtoY = adjustZtoY; }
        if (unit !== undefined) { this.unit = unit; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The full text of the STEP or IGES file.
     * @default undefined
     */
    text!: string;
    /**
     * Whether the text is STEP or IGES.
     * @default step
     */
    fileType?: fileTypeEnum | undefined = fileTypeEnum.step;
    /**
     * Whether the shape turns: `zUpToYUp` turns the file's Z-up into this library's Y-up, and `keep`
     * leaves the file's axes. `yUpToZUp` is refused.
     * @default zUpToYUp
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.zUpToYUp;
    /**
     * When false, the shape keeps its axes as `keep` does; true, its old default, decides nothing.
     * False wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustZtoY?: boolean | undefined;
    /**
     * The unit the shape comes back in, scaled from whatever unit the file is written in.
     * @default millimetre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
}
/**
 * A STEP or IGES file for the core `occt.io.loadSTEPorIGES`, which reads it into a shape.
 */
export class ImportStepIgesDto {
    constructor(assetFile?: File, adjustZtoY?: boolean, unit?: Base.unitOfLengthEnum, upAxis?: Base.upAxisConversionEnum) {
        if (assetFile !== undefined) { this.assetFile = assetFile; }
        if (adjustZtoY !== undefined) { this.adjustZtoY = adjustZtoY; }
        if (unit !== undefined) { this.unit = unit; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The file to read; its extension decides whether it is STEP or IGES.
     * @default undefined
     */
    assetFile!: File;
    /**
     * Whether the shape turns: `zUpToYUp` turns the file's Z-up into this library's Y-up, and `keep`
     * leaves the file's axes. `yUpToZUp` is refused.
     * @default zUpToYUp
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.zUpToYUp;
    /**
     * When false, the shape keeps its axes as `keep` does; true, its old default, decides nothing.
     * False wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustZtoY?: boolean | undefined;
    /**
     * The unit the shape comes back in, scaled from whatever unit the file is written in.
     * @default millimetre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
}

/**
 * File content, a file name and an axis option for `io.loadSTEPorIGES`, which reads STEP or IGES
 * into a shape.
 */
export class LoadStepOrIgesDto {
    constructor(filetext?: string | ArrayBuffer, fileName?: string, adjustZtoY?: boolean, unit?: Base.unitOfLengthEnum, upAxis?: Base.upAxisConversionEnum) {
        if (filetext !== undefined) { this.filetext = filetext; }
        if (fileName !== undefined) { this.fileName = fileName; }
        if (adjustZtoY !== undefined) { this.adjustZtoY = adjustZtoY; }
        if (unit !== undefined) { this.unit = unit; }
        if (upAxis !== undefined) { this.upAxis = upAxis; }
    }
    /**
     * The file's text for `.step`, `.stp`, `.iges` and `.igs`, or an ArrayBuffer for the compressed
     * `.stpz` and `.igz` forms.
     * @default undefined
     */
    filetext!: string | ArrayBuffer;
    /**
     * The file name; its extension decides whether it is read as STEP or IGES and whether it is
     * compressed.
     * @default shape.step
     */
    fileName?: string | undefined = "shape.step";
    /**
     * Whether the shape turns: `zUpToYUp` turns the file's Z-up into this library's Y-up, and `keep`
     * leaves the file's axes. `yUpToZUp` is refused.
     * @default zUpToYUp
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.zUpToYUp;
    /**
     * When false, the shape keeps its axes as `keep` does; true, its old default, decides nothing.
     * False wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustZtoY?: boolean | undefined;
    /**
     * The unit the shape comes back in, scaled from whatever unit the file is written in.
     * `io.fileLengthUnit` tells which that is.
     * @default millimetre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
}
/**
 * A STEP or IGES file for `io.fileLengthUnit`, which reads the unit its lengths are written in.
 */
export class FileLengthUnitDto {
    constructor(filetext?: string | ArrayBuffer, fileName?: string) {
        if (filetext !== undefined) { this.filetext = filetext; }
        if (fileName !== undefined) { this.fileName = fileName; }
    }
    /**
     * The file's text, or an ArrayBuffer of its bytes, the compressed `.stpz` and `.igz` forms
     * included.
     * @default undefined
     */
    filetext!: string | ArrayBuffer;
    /**
     * The file name; its extension decides whether it is read as STEP or IGES.
     * @default shape.step
     */
    fileName?: string | undefined = "shape.step";
}

/**
 * A STEP file for `io.parseStepToJson`, which reads its assembly structure without building
 * geometry.
 */
export class ParseStepAssemblyToJsonDto {
    constructor(stepData?: string | ArrayBuffer | Uint8Array | File | Blob) {
        if (stepData !== undefined) { this.stepData = stepData; }
    }
    /**
     * The STEP file as text, ArrayBuffer, Uint8Array, File or Blob; gzip-compressed `.stpz` content
     * is unpacked on its own.
     * @default undefined
     */
    stepData!: string | ArrayBuffer | Uint8Array | File | Blob;
}

/**
 * A STEP file and meshing settings for `io.convertStepToGltf`, which converts it into a binary
 * glTF.
 */
export class ConvertStepToGltfDto {
    constructor(stepData?: string | ArrayBuffer | Uint8Array | File | Blob) {
        if (stepData !== undefined) { this.stepData = stepData; }
    }
    /**
     * The STEP file as text, ArrayBuffer, Uint8Array, File or Blob; gzip-compressed `.stpz` content
     * is unpacked on its own.
     * @default undefined
     */
    stepData!: string | ArrayBuffer | Uint8Array | File | Blob;
    /**
     * How closely triangles follow curved surfaces: with `meshRelative` true a fraction of each
     * edge's length, otherwise an absolute distance in model units.
     * @default 0.005
     * @minimum 0.0001
     * @maximum Infinity
     * @step 0.001
     */
    meshPrecision?: number | undefined = 0.005;
    /**
     * The largest angle, in radians, between the normals of neighboring triangles; smaller gives
     * smoother curves and more triangles.
     * @default 0.5
     * @minimum 0.01
     * @maximum 3.141592653589793
     * @step 0.05
     */
    meshAngle?: number | undefined = 0.5;
    /**
     * When true, `meshPrecision` scales with each part's size, so small fasteners and large
     * housings both mesh well; when false it is an absolute distance.
     * @default true
     */
    meshRelative?: boolean | undefined = true;
    /**
     * When true, flat and cylindrical faces get vertices inside them, not only along their edges;
     * when false, triangles can cut straight across a wide cylindrical face such as a bore.
     * @default true
     */
    internalVerticesMode?: boolean | undefined = true;
    /**
     * When true, an extra pass refines triangles that bulge beyond the precision, at the cost of
     * speed.
     * @default false
     */
    controlSurfaceDeflection?: boolean | undefined = false;
}

/**
 * A STEP file, meshing settings and Draco settings for `io.convertStepToGltfWithDraco`, which
 * converts it into a Draco-compressed binary glTF.
 */
export class ConvertStepToGltfWithDracoDto extends ConvertStepToGltfDto {
    constructor(stepData?: string | ArrayBuffer | Uint8Array | File | Blob) {
        super(stepData);
    }
    /**
     * When true, the geometry is compressed with Draco.
     * @default true
     */
    useDraco?: boolean | undefined = true;
    /**
     * How hard Draco compresses, from 0 for fastest and largest to 10 for slowest and smallest.
     * @default 7
     * @minimum 0
     * @maximum 10
     * @step 1
     */
    dracoCompressionLevel?: number | undefined = 7;
    /**
     * How many bits each vertex position keeps; fewer bits mean a smaller file and less precision.
     * @default 14
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizePositionBits?: number | undefined = 14;
    /**
     * How many bits each normal keeps; fewer bits mean a smaller file and less precision.
     * @default 10
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeNormalBits?: number | undefined = 10;
    /**
     * How many bits each texture coordinate keeps; fewer bits mean a smaller file and less
     * precision.
     * @default 12
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeTexcoordBits?: number | undefined = 12;
    /**
     * How many bits each vertex color keeps; fewer bits mean a smaller file and less precision.
     * @default 8
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeColorBits?: number | undefined = 8;
    /**
     * How many bits other vertex attributes keep; fewer bits mean a smaller file and less
     * precision.
     * @default 12
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeGenericBits?: number | undefined = 12;
    /**
     * When true, one quantization grid is used for every attribute instead of one per attribute.
     * @default false
     */
    dracoUnifiedQuantization?: boolean | undefined = false;
}

/**
 * glTF node/mesh naming format options.
 * Controls how node and mesh names are generated in the output glTF.
 */
export enum gltfNameFormatEnum {
    /** Omit the name */
    empty = "empty",
    /** Use product name (shared by multiple instances) */
    product = "product",
    /** Use instance name */
    instance = "instance",
    /** Use instance name, fall back to product name */
    instanceOrProduct = "instanceOrProduct",
    /** Use product name, fall back to instance name */
    productOrInstance = "productOrInstance",
    /** Use both product and instance names "Product [Instance]" */
    productAndInstance = "productAndInstance",
    /** Verbose naming combining Product+Instance+OCAF (for debugging) */
    productAndInstanceAndOcaf = "productAndInstanceAndOcaf"
}

/**
 * glTF transformation format options.
 * Controls how node transformations are encoded in the output glTF.
 */
export enum gltfTransformFormatEnum {
    /** Compact format - uses TRS when possible, Mat4 otherwise */
    compact = "compact",
    /** Always use 4x4 matrix format */
    mat4 = "mat4",
    /** Always use Translation-Rotation-Scale format */
    trs = "trs"
}

/**
 * A STEP file with every reading, meshing and writing option for `io.convertStepToGltfAdvanced`;
 * switch off what is not needed for a faster conversion.
 */
export class ConvertStepToGltfAdvancedDto {
    constructor(stepData?: string | ArrayBuffer | Uint8Array | File | Blob) {
        if (stepData !== undefined) { this.stepData = stepData; }
    }

    /**
     * The STEP file as text, ArrayBuffer, Uint8Array, File or Blob; gzip-compressed `.stpz` content
     * is unpacked on its own.
     * @default undefined
     */
    stepData!: string | ArrayBuffer | Uint8Array | File | Blob;

    /**
     * When true, colors are read from the file; needed for a colored glTF.
     * @default true
     */
    readColors?: boolean | undefined = true;

    /**
     * When true, part names are read from the file; switch it off for faster parsing when names are
     * not needed.
     * @default true
     */
    readNames?: boolean | undefined = true;

    /**
     * When true, materials are read from the file; needed for material properties in the glTF.
     * @default true
     */
    readMaterials?: boolean | undefined = true;

    /**
     * When true, layer information is read from the file; rarely needed for glTF.
     * @default false
     */
    readLayers?: boolean | undefined = false;

    /**
     * When true, validation properties are read from the file; rarely needed for glTF.
     * @default false
     */
    readProps?: boolean | undefined = false;

    /**
     * How closely triangles follow curved surfaces: with `meshRelative` true a fraction of each
     * edge's length, otherwise an absolute distance in model units.
     * @default 0.005
     * @minimum 0.0001
     * @maximum Infinity
     * @step 0.001
     */
    meshDeflection?: number | undefined = 0.005;

    /**
     * The largest angle, in radians, between the normals of neighboring triangles; smaller gives
     * smoother curves and more triangles.
     * @default 0.5
     * @minimum 0.01
     * @maximum 3.141592653589793
     * @step 0.1
     */
    meshAngle?: number | undefined = 0.5;

    /**
     * When true, faces are meshed on several threads where the build allows it.
     * @default true
     */
    meshParallel?: boolean | undefined = true;

    /**
     * Above this many faces the assembly is meshed solid by solid to save memory; -1 meshes
     * everything in one pass, which is fastest.
     * @default -1
     * @minimum -1
     * @maximum Infinity
     * @step 10000
     */
    faceCountThreshold?: number | undefined = -1;

    /**
     * When true, `meshDeflection` scales with each part's size, so small fasteners and large
     * housings both mesh well; when false it is an absolute distance.
     * @default true
     */
    meshRelative?: boolean | undefined = true;

    /**
     * When true, flat and cylindrical faces get vertices inside them, not only along their edges;
     * when false, triangles can cut straight across a wide cylindrical face such as a bore.
     * @default true
     */
    internalVerticesMode?: boolean | undefined = true;

    /**
     * When true, an extra pass refines triangles that bulge beyond the precision, at the cost of
     * speed.
     * @default false
     */
    controlSurfaceDeflection?: boolean | undefined = false;

    /**
     * When true, the faces of a part are joined into one mesh, which makes a smaller file.
     * @default true
     */
    mergeFaces?: boolean | undefined = true;

    /**
     * When true, merged meshes use 16-bit indexes where they fit, which makes a smaller file.
     * @default true
     */
    splitIndices16?: boolean | undefined = true;

    /**
     * When true, the glTF is written on several threads, which helps with large files.
     * @default true
     */
    parallelWrite?: boolean | undefined = true;

    /**
     * When true, textures are embedded in the GLB instead of referenced as separate files.
     * @default true
     */
    embedTextures?: boolean | undefined = true;

    /**
     * When true, texture coordinates are written even for meshes without textures.
     * @default false
     */
    forceUVExport?: boolean | undefined = false;

    /**
     * What the glTF nodes are named after: the instance, the product, a combination, or nothing.
     * @default instance
     */
    nodeNameFormat?: gltfNameFormatEnum | undefined = gltfNameFormatEnum.instance;

    /**
     * What the glTF meshes are named after: the instance, the product, a combination, or nothing.
     * @default instance
     */
    meshNameFormat?: gltfNameFormatEnum | undefined = gltfNameFormatEnum.instance;

    /**
     * How node placements are written: `compact` as translation, rotation and scale where possible,
     * `mat4` always as a matrix, `trs` always as the three parts.
     * @default compact
     */
    transformFormat?: gltfTransformFormatEnum | undefined = gltfTransformFormatEnum.compact;

    /**
     * Whether the model turns: `zUpToYUp` turns the file's Z-up into glTF's Y-up, and `keep` keeps
     * Z up. `yUpToZUp` is refused.
     * @default zUpToYUp
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.zUpToYUp;
    /**
     * When false, the model keeps its axes as `keep` does; true, its old default, decides nothing.
     * False wins over `upAxis` at its default; beside another chosen turn it is refused.
     * @deprecated Give `upAxis` instead; this flag goes in the next major version.
     * @default undefined
     * @optional true
     */
    adjustZtoY?: boolean | undefined;

    /**
     * A factor applied to the whole model, such as 0.001 to turn millimeters into meters; 1 keeps
     * the size.
     * @default 1.0
     * @minimum 0.000001
     * @maximum 1000000
     * @step 0.001
     */
    scale?: number | undefined = 1.0;
}

/**
 * A STEP file with every reading, meshing and writing option plus Draco settings for
 * `io.convertStepToGltfAdvancedWithDraco`.
 */
export class ConvertStepToGltfAdvancedWithDracoDto extends ConvertStepToGltfAdvancedDto {
    constructor(stepData?: string | ArrayBuffer | Uint8Array | File | Blob) {
        super(stepData);
    }
    /**
     * When true, the geometry is compressed with Draco.
     * @default true
     */
    useDraco?: boolean | undefined = true;
    /**
     * How hard Draco compresses, from 0 for fastest and largest to 10 for slowest and smallest.
     * @default 7
     * @minimum 0
     * @maximum 10
     * @step 1
     */
    dracoCompressionLevel?: number | undefined = 7;
    /**
     * How many bits each vertex position keeps; fewer bits mean a smaller file and less precision.
     * @default 14
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizePositionBits?: number | undefined = 14;
    /**
     * How many bits each normal keeps; fewer bits mean a smaller file and less precision.
     * @default 10
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeNormalBits?: number | undefined = 10;
    /**
     * How many bits each texture coordinate keeps; fewer bits mean a smaller file and less
     * precision.
     * @default 12
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeTexcoordBits?: number | undefined = 12;
    /**
     * How many bits each vertex color keeps; fewer bits mean a smaller file and less precision.
     * @default 8
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeColorBits?: number | undefined = 8;
    /**
     * How many bits other vertex attributes keep; fewer bits mean a smaller file and less
     * precision.
     * @default 12
     * @minimum 0
     * @maximum 31
     * @step 1
     */
    dracoQuantizeGenericBits?: number | undefined = 12;
    /**
     * When true, one quantization grid is used for every attribute instead of one per attribute.
     * @default false
     */
    dracoUnifiedQuantization?: boolean | undefined = false;
}

