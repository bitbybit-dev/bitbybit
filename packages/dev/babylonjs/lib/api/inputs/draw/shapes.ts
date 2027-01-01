import * as Inputs from "../index";
import { Base } from "../base-inputs";

/**
 * Built by `draw.optionsOcctShape` for OCCT shapes: meshing, which faces, edges, vertices and
 * labels show in what colors, iso curves, surface analysis and caching. Shapes with an appearance
 * and design builds skip vertices, labels, arrows, iso curves, analysis and `faceMaterial`.
 */
export class DrawOcctShapeOptions {
    /**
     * Provide options without default values
     */
    constructor(faceOpacity?: number, edgeOpacity?: number, edgeColour?: Base.Color, faceMaterial?: Base.Material, faceColour?: Base.Color, edgeWidth?: number, drawEdges?: boolean, drawFaces?: boolean, drawVertices?: boolean, vertexColour?: Base.Color, vertexSize?: number, precision?: number, drawEdgeIndexes?: boolean, edgeIndexHeight?: number, edgeIndexColour?: Base.Color, drawFaceIndexes?: boolean, faceIndexHeight?: number, faceIndexColour?: Base.Color, drawTwoSided?: boolean, backFaceColour?: Base.Color, backFaceOpacity?: number, edgeArrowSize?: number, edgeArrowAngle?: number, keepMeshData?: boolean, allowQualityDecrease?: boolean, forceFaceDeflection?: boolean, drawIsoCurves?: boolean, isoCurvesU?: number, isoCurvesV?: number, isoCurvesColour?: Base.Color, surfaceAnalysis?: Inputs.OCCT.surfaceAnalysisEnum, draftDirection?: Base.Vector3, analysisMin?: number, analysisMax?: number, edgeContrast?: number, angularDeflection?: number, relativeDeflection?: boolean, precisionShare?: number, edgeWidthBySize?: boolean, wireColour?: Base.Color, shownIn?: Base.coordinateSystemEnum) {
        if (faceOpacity !== undefined) { this.faceOpacity = faceOpacity; }
        if (edgeOpacity !== undefined) { this.edgeOpacity = edgeOpacity; }
        if (edgeColour !== undefined) { this.edgeColour = edgeColour; }
        if (faceMaterial !== undefined) { this.faceMaterial = faceMaterial; }
        if (faceColour !== undefined) { this.faceColour = faceColour; }
        if (vertexColour !== undefined) { this.vertexColour = vertexColour; }
        if (vertexSize !== undefined) { this.vertexSize = vertexSize; }
        if (edgeWidth !== undefined) { this.edgeWidth = edgeWidth; }
        if (drawEdges !== undefined) { this.drawEdges = drawEdges; }
        if (drawFaces !== undefined) { this.drawFaces = drawFaces; }
        if (drawVertices !== undefined) { this.drawVertices = drawVertices; }
        if (precision !== undefined) { this.precision = precision; }
        if (drawEdgeIndexes !== undefined) { this.drawEdgeIndexes = drawEdgeIndexes; }
        if (edgeIndexHeight !== undefined) { this.edgeIndexHeight = edgeIndexHeight; }
        if (edgeIndexColour !== undefined) { this.edgeIndexColour = edgeIndexColour; }
        if (drawFaceIndexes !== undefined) { this.drawFaceIndexes = drawFaceIndexes; }
        if (faceIndexHeight !== undefined) { this.faceIndexHeight = faceIndexHeight; }
        if (faceIndexColour !== undefined) { this.faceIndexColour = faceIndexColour; }
        if (drawTwoSided !== undefined) { this.drawTwoSided = drawTwoSided; }
        if (backFaceColour !== undefined) { this.backFaceColour = backFaceColour; }
        if (backFaceOpacity !== undefined) { this.backFaceOpacity = backFaceOpacity; }
        if (edgeArrowSize !== undefined) { this.edgeArrowSize = edgeArrowSize; }
        if (edgeArrowAngle !== undefined) { this.edgeArrowAngle = edgeArrowAngle; }
        if (keepMeshData !== undefined) { this.keepMeshData = keepMeshData; }
        if (allowQualityDecrease !== undefined) { this.allowQualityDecrease = allowQualityDecrease; }
        if (forceFaceDeflection !== undefined) { this.forceFaceDeflection = forceFaceDeflection; }
        if (drawIsoCurves !== undefined) { this.drawIsoCurves = drawIsoCurves; }
        if (isoCurvesU !== undefined) { this.isoCurvesU = isoCurvesU; }
        if (isoCurvesV !== undefined) { this.isoCurvesV = isoCurvesV; }
        if (isoCurvesColour !== undefined) { this.isoCurvesColour = isoCurvesColour; }
        if (surfaceAnalysis !== undefined) { this.surfaceAnalysis = surfaceAnalysis; }
        if (draftDirection !== undefined) { this.draftDirection = draftDirection; }
        if (analysisMin !== undefined) { this.analysisMin = analysisMin; }
        if (analysisMax !== undefined) { this.analysisMax = analysisMax; }
        if (edgeContrast !== undefined) { this.edgeContrast = edgeContrast; }
        if (angularDeflection !== undefined) { this.angularDeflection = angularDeflection; }
        if (relativeDeflection !== undefined) { this.relativeDeflection = relativeDeflection; }
        if (precisionShare !== undefined) { this.precisionShare = precisionShare; }
        if (edgeWidthBySize !== undefined) { this.edgeWidthBySize = edgeWidthBySize; }
        if (wireColour !== undefined) { this.wireColour = wireColour; }
        if (shownIn !== undefined) { this.shownIn = shownIn; }
    }
    /**
     * How opaque the faces are, from 0 for invisible to 1 for opaque, multiplied into each look's
     * own opacity. A `faceMaterial` replaces it.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    faceOpacity?: number | undefined = 1;
    /**
     * How opaque the edge and iso curve lines are, from 0 for invisible to 1 for opaque.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    edgeOpacity?: number | undefined = 1;
    /**
     * The color of the edges, as a hex string, unless `edgeContrast` derives it from the faces; the
     * edge colors of an appearance win over both.
     * @default #ffffff
     */
    edgeColour?: Base.Color | undefined = "#ffffff";
    /**
     * Edges take their faces' color moved toward black, or toward white on dark faces, by this
     * amount from 0 to 1, instead of `edgeColour`. Appearance edge colors still win.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum 1
     * @step 0.05
     */
    edgeContrast?: number | undefined;
    /**
     * The color of the edges of a shape drawn without faces (a wire, an edge, or `drawFaces` off), in
     * place of `edgeColour` and `edgeContrast`; appearance edge colors still win.
     * @default undefined
     * @optional true
     */
    wireColour?: Base.Color | undefined;
    /**
     * The color of the faces, as a hex string. A `faceMaterial` or a `surfaceAnalysis` takes its
     * place, and the colors of an appearance win over it.
     * @default #ff0000
     */
    faceColour?: Base.Color | undefined = "#ff0000";
    /**
     * The color of the vertex markers, as a hex string; used with `drawVertices`.
     * @default #ff00ff
     */
    vertexColour?: Base.Color | undefined = "#ff00ff";
    /**
     * An engine material for the faces, such as `draw.createPBRMaterial` makes; it replaces
     * `faceColour` and `faceOpacity`, and a `surfaceAnalysis` replaces it in turn.
     * @default undefined
     * @optional true
     */
    faceMaterial?: Base.Material | undefined;
    /**
     * The width of the edge and iso curve lines, a hundredth of it in model units.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    edgeWidth?: number | undefined = 2;
    /**
     * When true, `edgeWidth` scales with the diagonal of what is drawn, as if it were 10 model units,
     * so edges look alike at any size; not for design builds.
     * @default false
     */
    edgeWidthBySize?: boolean | undefined = false;
    /**
     * The diameter of the vertex markers, in model units; used with `drawVertices`.
     * @default 0.03
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    vertexSize?: number | undefined = 0.03;
    /**
     * When false, the edges are not drawn. Drawn edges or iso curves push the faces back slightly
     * in depth so the lines show on top.
     * @default true
     */
    drawEdges?: boolean | undefined = true;
    /**
     * When false, the faces and their backs are not drawn and no `surfaceAnalysis` is computed; the
     * face index labels still are.
     * @default true
     */
    drawFaces?: boolean | undefined = true;
    /**
     * When true, each vertex of the shape is drawn as a small sphere in `vertexColour`,
     * `vertexSize` across.
     * @default false
     */
    drawVertices?: boolean | undefined = false;
    /**
     * The largest distance, in model units, the triangles and edge lines may stray from the curved
     * shape; smaller is finer and heavier.
     * @default 0.01
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    precision?: number | undefined = 0.01;
    /**
     * The largest angle, in radians, a curved face may turn between neighboring triangles; smaller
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
     * When true, each edge's index is written beside the middle of the edge, handy for picking
     * edges to fillet.
     * @default false
     */
    drawEdgeIndexes?: boolean | undefined = false;
    /**
     * The height of the edge index labels, in model units; they are drawn as lines in a plane
     * parallel to XY.
     * @default 0.06
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    edgeIndexHeight?: number | undefined = 0.06;
    /**
     * The color of the edge index labels, as a hex string.
     * @default #ff00ff
     */
    edgeIndexColour?: Base.Color | undefined = "#ff00ff";
    /**
     * When true, each face's index is written near the middle of the face, handy for picking faces.
     * @default false
     */
    drawFaceIndexes?: boolean | undefined = false;
    /**
     * The height of the face index labels, in model units; they are drawn as lines in a plane
     * parallel to XY.
     * @default 0.06
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    faceIndexHeight?: number | undefined = 0.06;
    /**
     * The color of the face index labels, as a hex string.
     * @default #0000ff
     */
    faceIndexColour?: Base.Color | undefined = "#0000ff";
    /**
     * When true, the back of each face is drawn in `backFaceColour`, which shows which way faces
     * point. A design build draws no backs.
     * @default true
     */
    drawTwoSided?: boolean | undefined = true;
    /**
     * The color of the back of the faces, as a hex string; used with `drawTwoSided`.
     * @default #0000ff
     */
    backFaceColour?: Base.Color | undefined = "#0000ff";
    /**
     * How opaque the back of the faces is, from 0 for invisible to 1 for opaque; used with
     * `drawTwoSided`.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    backFaceOpacity?: number | undefined = 1;
    /**
     * The length of an arrow head at the end of each edge, showing its direction, in model units; 0
     * draws none.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    edgeArrowSize?: number | undefined = 0;
    /**
     * The angle, in degrees, between each line of an arrow head and its edge; larger spreads the
     * head wider.
     * @default 15
     * @minimum 0
     * @maximum 90
     * @step 1
     */
    edgeArrowAngle?: number | undefined = 15;
    /**
     * When true, the triangulation stays cached on each shape after drawing; when false it is
     * cleared so memory does not grow across draws.
     * @default false
     */
    keepMeshData?: boolean | undefined = false;
    /**
     * When true, a shape already meshed more finely may be remeshed at the coarser precision asked
     * for.
     * @default true
     */
    allowQualityDecrease?: boolean | undefined = true;
    /**
     * When true, every face is remeshed at the requested precision even when a triangulation is
     * cached.
     * @default false
     */
    forceFaceDeflection?: boolean | undefined = false;
    /**
     * When true, each face's iso curves are drawn with the shape, as its edges are: at `edgeWidth`
     * and `edgeOpacity`, in `isoCurvesColour`.
     * @default false
     */
    drawIsoCurves?: boolean | undefined = false;
    /**
     * How many iso curves of constant u each face gets with `drawIsoCurves`, at values spread evenly
     * inside its u range and trimmed to the face.
     * @default 5
     * @minimum 0
     * @maximum 1000
     * @step 1
     */
    isoCurvesU?: number | undefined = 5;
    /**
     * How many iso curves of constant v each face gets with `drawIsoCurves`, at values spread evenly
     * inside its v range and trimmed to the face.
     * @default 5
     * @minimum 0
     * @maximum 1000
     * @step 1
     */
    isoCurvesV?: number | undefined = 5;
    /**
     * The color of the iso curves as a hex string.
     * @default #808080
     */
    isoCurvesColour?: Base.Color | undefined = "#808080";
    /**
     * The surface analysis coloring the faces instead of `faceColour` and `faceMaterial`, from blue at
     * `analysisMin` through green to red at `analysisMax`; vertices without a value keep `faceColour`.
     * @default none
     */
    surfaceAnalysis?: Inputs.OCCT.surfaceAnalysisEnum | undefined = Inputs.OCCT.surfaceAnalysisEnum.none;
    /**
     * The pull direction the draft angles, in degrees, are measured against; read only when
     * `surfaceAnalysis` is `draftAngle`.
     * @default [0, 1, 0]
     */
    draftDirection?: Base.Vector3 | undefined = [0, 1, 0];
    /**
     * The analysis value drawn blue, and anything below it; left out, the lowest finite value
     * found.
     * @default undefined
     * @optional true
     */
    analysisMin?: number | undefined;
    /**
     * The analysis value drawn red, and anything above it; left out, the highest finite value
     * found.
     * @default undefined
     * @optional true
     */
    analysisMax?: number | undefined;
    /**
     * The coordinate system a mirror shows the drawing in, so its images read the right way round
     * there; left out, the scene's.
     * @default undefined
     * @optional true
     */
    shownIn?: Base.coordinateSystemEnum | undefined;
}

/**
 * Feeds `draw.optionsOcctSheet`: sheet metal parts, alone or in a list, drawn in their looks, a
 * color per kind of face, edges and bend lines. Other shape options take the scene's defaults; a
 * list's other shapes take the region color.
 */
export class DrawOcctSheetOptions {
    constructor(regionColour?: Base.Color, bendColour?: Base.Color, formedColour?: Base.Color, formColour?: Base.Color, wallColour?: Base.Color, insideColour?: Base.Color, outsideColour?: Base.Color, edgeColour?: Base.Color, edgeWidth?: number, tangentEdgeColour?: Base.Color, drawBendLines?: boolean, bendLineKind?: Inputs.OCCT.sheetMetalBendLineEnum, bendLineColour?: Base.Color, bendLineWidth?: number) {
        if (regionColour !== undefined) { this.regionColour = regionColour; }
        if (bendColour !== undefined) { this.bendColour = bendColour; }
        if (formedColour !== undefined) { this.formedColour = formedColour; }
        if (formColour !== undefined) { this.formColour = formColour; }
        if (wallColour !== undefined) { this.wallColour = wallColour; }
        if (insideColour !== undefined) { this.insideColour = insideColour; }
        if (outsideColour !== undefined) { this.outsideColour = outsideColour; }
        if (edgeColour !== undefined) { this.edgeColour = edgeColour; }
        if (edgeWidth !== undefined) { this.edgeWidth = edgeWidth; }
        if (tangentEdgeColour !== undefined) { this.tangentEdgeColour = tangentEdgeColour; }
        if (drawBendLines !== undefined) { this.drawBendLines = drawBendLines; }
        if (bendLineKind !== undefined) { this.bendLineKind = bendLineKind; }
        if (bendLineColour !== undefined) { this.bendLineColour = bendLineColour; }
        if (bendLineWidth !== undefined) { this.bendLineWidth = bendLineWidth; }
    }
    /**
     * The color of the flat regions' faces, and of every face no other color here names.
     * @default #ffffff
     */
    regionColour?: Base.Color | undefined = "#ffffff";
    /**
     * The color of the bends' faces, their ends through the thickness included.
     * @default #9fb8d6
     */
    bendColour?: Base.Color | undefined = "#9fb8d6";
    /**
     * The color of the faces of formed regions, the smooth regions a formed loft makes.
     * @default #c6d2e0
     */
    formedColour?: Base.Color | undefined = "#c6d2e0";
    /**
     * The color of the forms' faces: dimples, louvers, bridges, extruded holes, embosses, beads,
     * gussets and pockets.
     * @default #ff4400
     */
    formColour?: Base.Color | undefined = "#ff4400";
    /**
     * The color of the faces through the thickness round the regions' outlines. Left out or empty,
     * the region color.
     * @default undefined
     * @optional true
     */
    wallColour?: Base.Color | undefined;
    /**
     * The color of the material's inside, which bends turn toward when they bend up, through
     * every bend; bend ends, walls and forms keep theirs. Left out or empty, none.
     * @default undefined
     * @optional true
     */
    insideColour?: Base.Color | undefined;
    /**
     * The color of the material's outside, the side opposite `insideColour`'s, painted the same
     * way. Left out or empty, none.
     * @default undefined
     * @optional true
     */
    outsideColour?: Base.Color | undefined;
    /**
     * The color of the part's edges.
     * @default #5f6773
     */
    edgeColour?: Base.Color | undefined = "#5f6773";
    /**
     * The width of the part's edge lines, read as a shape's `edgeWidth`; half a shape's by default,
     * as a sheet has many short edges through its thickness.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    edgeWidth?: number | undefined = 1;
    /**
     * The color of the edges where the bends meet their flat regions, on both layers; the edge color
     * by default, so give it another to mark them.
     * @default #5f6773
     */
    tangentEdgeColour?: Base.Color | undefined = "#5f6773";
    /**
     * When true, the bends' lines are drawn over the part, as `occt.fabrication.sheetMetal.bendLines` gives
     * them.
     * @default false
     */
    drawBendLines?: boolean | undefined = false;
    /**
     * Which lines of each bend are drawn: where it meets its regions on the inside or the outside
     * layer, or halfway round it.
     * @default insideTangents
     */
    bendLineKind?: Inputs.OCCT.sheetMetalBendLineEnum | undefined = Inputs.OCCT.sheetMetalBendLineEnum.insideTangents;
    /**
     * The color of the bend lines, the wire accent, as faces and wires are white in light looks.
     * @default #ff6a00
     */
    bendLineColour?: Base.Color | undefined = "#ff6a00";
    /**
     * The width of the bend lines, read as a shape's `edgeWidth`.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    bendLineWidth?: number | undefined = 2;
}

/**
 * Built by `draw.optionsMeshing` for the `meshing` of `DrawOcctDocumentOptions`: how closely the
 * triangles of an assembly document follow its curved faces. Left out, these defaults apply.
 * @beta
 */
export class DrawMeshingOptions {
    constructor(precision?: number, angularDeflection?: number, relativeDeflection?: boolean, forceFaceDeflection?: boolean, allowQualityDecrease?: boolean) {
        if (precision !== undefined) { this.precision = precision; }
        if (angularDeflection !== undefined) { this.angularDeflection = angularDeflection; }
        if (relativeDeflection !== undefined) { this.relativeDeflection = relativeDeflection; }
        if (forceFaceDeflection !== undefined) { this.forceFaceDeflection = forceFaceDeflection; }
        if (allowQualityDecrease !== undefined) { this.allowQualityDecrease = allowQualityDecrease; }
    }
    /**
     * The largest distance, in model units, the triangles and edge lines may stray from the curved
     * faces; smaller is finer and heavier.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @beta
     */
    precision?: number | undefined = 0.01;
    /**
     * The largest angle, in radians, a curved face may turn between neighboring triangles; smaller
     * follows curvature more closely with more triangles.
     * @default 0.5
     * @minimum 0.001
     * @maximum 3.14159
     * @step 0.05
     * @beta
     */
    angularDeflection?: number | undefined = 0.5;
    /**
     * When true, `precision` is a fraction of each edge's and face's size instead of model units, so
     * small and large parts get triangles in proportion to their size.
     * @default false
     * @beta
     */
    relativeDeflection?: boolean | undefined = false;
    /**
     * When true, every face is meshed at exactly `precision`; when false, a face's precision is
     * raised to the average of its edges' and to twice its tolerance.
     * @default false
     * @beta
     */
    forceFaceDeflection?: boolean | undefined = false;
    /**
     * When true, a part already meshed more finely may be meshed again at the coarser `precision`.
     * @default true
     * @beta
     */
    allowQualityDecrease?: boolean | undefined = true;
}

/**
 * Built by `draw.optionsEdges` for the `edges` of `DrawOcctDocumentOptions` and
 * `DrawHatchedSectionOptions`: the color, width and opacity of the edge lines. Left out, these
 * defaults apply.
 * @beta
 */
export class DrawEdgesOptions {
    constructor(edgeColour?: Base.Color, edgeWidth?: number, edgeOpacity?: number) {
        if (edgeColour !== undefined) { this.edgeColour = edgeColour; }
        if (edgeWidth !== undefined) { this.edgeWidth = edgeWidth; }
        if (edgeOpacity !== undefined) { this.edgeOpacity = edgeOpacity; }
    }
    /**
     * The color of the edge lines, as a hex string.
     * @default #000000
     * @beta
     */
    edgeColour?: Base.Color | undefined = "#000000";
    /**
     * The width of the edge lines, a hundredth of it in model units.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     * @beta
     */
    edgeWidth?: number | undefined = 2;
    /**
     * How opaque the edge lines are, from 0 for invisible to 1 for opaque.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     * @beta
     */
    edgeOpacity?: number | undefined = 1;
}

/**
 * Built by `draw.optionsAnnotations` for the `annotations` of `DrawOcctDocumentOptions`: which
 * saved view's dimensions, tolerances and datums are drawn, and in what color and width. Left
 * out, these defaults apply.
 * @beta
 */
export class DrawAnnotationsOptions {
    constructor(annotationsView?: string, annotationColour?: Base.Color, annotationWidth?: number, annotationsFilled?: boolean) {
        if (annotationsView !== undefined) { this.annotationsView = annotationsView; }
        if (annotationColour !== undefined) { this.annotationColour = annotationColour; }
        if (annotationWidth !== undefined) { this.annotationWidth = annotationWidth; }
        if (annotationsFilled !== undefined) { this.annotationsFilled = annotationsFilled; }
    }
    /**
     * The name of a view the file saved, such as `FRONT`, whose annotations alone are drawn; left
     * out, all are. A name no saved view bears is refused.
     * @default undefined
     * @optional true
     * @beta
     */
    annotationsView?: string | undefined;
    /**
     * The color of the annotations' lines and letters, as a hex string.
     * @default #0047ab
     * @beta
     */
    annotationColour?: Base.Color | undefined = "#0047ab";
    /**
     * The width of the annotations' lines, a hundredth of it in model units, as an edge's is.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     * @beta
     */
    annotationWidth?: number | undefined = 2;
    /**
     * When true, the annotations' letters are filled, as a PMI viewer shows them; when false only
     * their outlines are drawn, the lighter choice for a document with many annotations.
     * @default true
     * @beta
     */
    annotationsFilled?: boolean | undefined = true;
}

/**
 * Built by `draw.optionsOcctDocument` for an assembly document and for the annotations
 * `occt.assembly.query.getDocumentAnnotations` reads: how the document turns, how it is meshed,
 * and whether its edges and annotations are drawn. Its faces, front and back, always show the
 * document's colors.
 * @beta
 */
export class DrawOcctDocumentOptions {
    constructor(upAxis?: Base.upAxisConversionEnum, meshing?: DrawMeshingOptions, drawEdges?: boolean, edges?: DrawEdgesOptions, drawAnnotations?: boolean, annotations?: DrawAnnotationsOptions) {
        if (upAxis !== undefined) { this.upAxis = upAxis; }
        if (meshing !== undefined) { this.meshing = meshing; }
        if (drawEdges !== undefined) { this.drawEdges = drawEdges; }
        if (edges !== undefined) { this.edges = edges; }
        if (drawAnnotations !== undefined) { this.drawAnnotations = drawAnnotations; }
        if (annotations !== undefined) { this.annotations = annotations; }
    }
    /**
     * How the document and its annotations turn: `zUpToYUp` from the file's Z-up into Y-up, as
     * `occt.io.loadSTEPorIGES` turns a shape, `yUpToZUp` into Z-up, and `keep` leaves its own axes.
     * @default zUpToYUp
     * @beta
     */
    upAxis?: Base.upAxisConversionEnum | undefined = Base.upAxisConversionEnum.zUpToYUp;
    /**
     * How finely the document is meshed, as `draw.optionsMeshing` builds it; left out, its defaults.
     * @default undefined
     * @optional true
     * @beta
     */
    meshing?: DrawMeshingOptions | undefined;
    /**
     * When false, the edges of the parts are not drawn.
     * @default true
     * @beta
     */
    drawEdges?: boolean | undefined = true;
    /**
     * The color, width and opacity of the edges, as `draw.optionsEdges` builds them; left out, its
     * defaults.
     * @default undefined
     * @optional true
     * @beta
     */
    edges?: DrawEdgesOptions | undefined;
    /**
     * When true, the document's dimensions, tolerances and datums are drawn with it, as a STEP
     * AP242 file shows them.
     * @default false
     * @beta
     */
    drawAnnotations?: boolean | undefined = false;
    /**
     * Which annotations are drawn and how, as `draw.optionsAnnotations` builds them; left out, its
     * defaults.
     * @default undefined
     * @optional true
     * @beta
     */
    annotations?: DrawAnnotationsOptions | undefined;
}

/**
 * Built by `draw.optionsHatchedSection` for what `occt.operations.hatchedSectionByFrame` returns:
 * the cut faces in `faceColour`, their outlines as `edges` sets them, and the hatch lines in their
 * own color and width, curves followed within `precision`.
 * @beta
 */
export class DrawHatchedSectionOptions {
    constructor(precision?: number, faceColour?: Base.Color, drawEdges?: boolean, edges?: DrawEdgesOptions, hatchColour?: Base.Color, hatchWidth?: number) {
        if (precision !== undefined) { this.precision = precision; }
        if (faceColour !== undefined) { this.faceColour = faceColour; }
        if (drawEdges !== undefined) { this.drawEdges = drawEdges; }
        if (edges !== undefined) { this.edges = edges; }
        if (hatchColour !== undefined) { this.hatchColour = hatchColour; }
        if (hatchWidth !== undefined) { this.hatchWidth = hatchWidth; }
    }
    /**
     * The largest distance, in model units, the outlines of the cut faces may stray from their
     * curves; smaller is finer and heavier.
     * @default 0.01
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.01
     * @beta
     */
    precision?: number | undefined = 0.01;
    /**
     * The color of the cut faces, as a hex string.
     * @default #ffffff
     * @beta
     */
    faceColour?: Base.Color | undefined = "#ffffff";
    /**
     * When false, the outlines of the cut faces are not drawn.
     * @default true
     * @beta
     */
    drawEdges?: boolean | undefined = true;
    /**
     * The color, width and opacity of the outlines, as `draw.optionsEdges` builds them; left out,
     * its defaults.
     * @default undefined
     * @optional true
     * @beta
     */
    edges?: DrawEdgesOptions | undefined;
    /**
     * The color of the hatch lines, and of the regions a solid hatch fills, as a hex string.
     * @default #000000
     * @beta
     */
    hatchColour?: Base.Color | undefined = "#000000";
    /**
     * The width of the hatch lines, in the unit the edges' width is given in.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     * @beta
     */
    hatchWidth?: number | undefined = 1;
}

/**
 * Feeds `draw.optionsOcctShapeSimple`: the most used OCCT drawing options, precision, face and edge
 * colors and the two-sided rendering. Every option it leaves out takes the default
 * `draw.optionsOcctShape` gives.
 */
export class DrawOcctShapeSimpleOptions {
    constructor(precision?: number, drawFaces?: boolean, faceColour?: Base.Color, drawEdges?: boolean, edgeColour?: Base.Color, edgeWidth?: number, drawTwoSided?: boolean, backFaceColour?: Base.Color, backFaceOpacity?: number) {
        if (precision !== undefined) { this.precision = precision; }
        if (drawFaces !== undefined) { this.drawFaces = drawFaces; }
        if (faceColour !== undefined) { this.faceColour = faceColour; }
        if (drawEdges !== undefined) { this.drawEdges = drawEdges; }
        if (edgeColour !== undefined) { this.edgeColour = edgeColour; }
        if (edgeWidth !== undefined) { this.edgeWidth = edgeWidth; }
        if (drawTwoSided !== undefined) { this.drawTwoSided = drawTwoSided; }
        if (backFaceColour !== undefined) { this.backFaceColour = backFaceColour; }
        if (backFaceOpacity !== undefined) { this.backFaceOpacity = backFaceOpacity; }
    }
    /**
     * The largest distance, in model units, the triangles and edge lines may stray from the curved
     * shape; smaller is finer and heavier.
     * @default 0.01
     * @minimum 0
     * @maximum Infinity
     */
    precision?: number | undefined = 0.01;
    /**
     * When false, the faces and their backs are not drawn.
     * @default true
     */
    drawFaces?: boolean | undefined = true;
    /**
     * The color of the faces, as a hex string.
     * @default #ff0000
     */
    faceColour?: Base.Color | undefined = "#ff0000";
    /**
     * When false, the edges are not drawn.
     * @default true
     */
    drawEdges?: boolean | undefined = true;
    /**
     * The color of the edges, as a hex string.
     * @default #ffffff
     */
    edgeColour?: Base.Color | undefined = "#ffffff";
    /**
     * The width of the edge and iso curve lines, a hundredth of it in model units.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     */
    edgeWidth?: number | undefined = 2;
    /**
     * When true, the back of each face is drawn in `backFaceColour`, which shows which way faces
     * point.
     * @default true
     */
    drawTwoSided?: boolean | undefined = true;
    /**
     * The color of the back of the faces, as a hex string; used with `drawTwoSided`.
     * @default #0000ff
     */
    backFaceColour?: Base.Color | undefined = "#0000ff";
    /**
     * How opaque the back of the faces is, from 0 for invisible to 1 for opaque; used with
     * `drawTwoSided`.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    backFaceOpacity?: number | undefined = 1;
}

/**
 * Feeds `draw.optionsOcctShapeMaterial`: an OCCT shape whose faces wear an engine material, with
 * the precision and the edge style. Every option it leaves out takes the default
 * `draw.optionsOcctShape` gives, so the backs of the faces show in blue.
 */
export class DrawOcctShapeMaterialOptions {
    constructor(precision?: number, faceMaterial?: Base.Material, drawEdges?: boolean, edgeColour?: Base.Color, edgeWidth?: number) {
        if (precision !== undefined) { this.precision = precision; }
        if (faceMaterial !== undefined) { this.faceMaterial = faceMaterial; }
        if (drawEdges !== undefined) { this.drawEdges = drawEdges; }
        if (edgeColour !== undefined) { this.edgeColour = edgeColour; }
        if (edgeWidth !== undefined) { this.edgeWidth = edgeWidth; }
    }
    /**
     * The largest distance, in model units, the triangles and edge lines may stray from the curved
     * shape; smaller is finer and heavier.
     * @default 0.01
     * @minimum 0
     * @maximum Infinity
     */
    precision?: number | undefined = 0.01;
    /**
     * The engine material the faces are drawn with, such as `draw.createPBRMaterial` makes; it sets
     * their color and opacity.
     * @default undefined
     */
    faceMaterial!: Base.Material;

    /**
     * When false, the edges are not drawn.
     * @default true
     */
    drawEdges?: boolean | undefined = true;
    /**
     * The color of the edges, as a hex string.
     * @default #ffffff
     */
    edgeColour?: Base.Color | undefined = "#ffffff";
    /**
     * The width of the edge and iso curve lines, a hundredth of it in model units.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     */
    edgeWidth?: number | undefined = 2;
}

