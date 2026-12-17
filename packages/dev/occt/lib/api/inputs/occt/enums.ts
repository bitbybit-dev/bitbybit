
/**
 * How an offset fills the outside of a corner. arc rounds it, intersection extends both sides to
 * their meeting point and leaves a sharp corner, tangent continues each side tangentially. arc is
 * the safe default; intersection can fail on tight corners where the extensions do not meet.
 */
export enum joinTypeEnum {
    arc = "arc",
    intersection = "intersection",
    tangent = "tangent"
}
/**
 * How an offset treats the original shape. skin offsets the surface and keeps only the new skin,
 * pipe builds the swept volume between old and new, rectoVerso offsets in both directions at once.
 */
export enum bRepOffsetModeEnum {
    skin = "skin",
    pipe = "pipe",
    rectoVerso = "rectoVerso"
}
/**
 * How points are spaced along a curve when it is approximated. approxChordLength spaces by
 * distance, approxCentripetal reduces overshoot near sharp turns, approxIsoParametric spaces
 * evenly in parameter space. Centripetal is usually the best behaved for interpolation through
 * unevenly spaced points.
 */
export enum approxParametrizationTypeEnum {
    approxChordLength = "approxChordLength",
    approxCentripetal = "approxCentripetal",
    approxIsoParametric = "approxIsoParametric"
}
/**
 * Which side of the original geometry an operation works on: outside, inside, or centerd on it.
 */
export enum directionEnum {
    outside = "outside",
    inside = "inside",
    middle = "middle"
}
/**
 * The CAD interchange format for import and export: STEP or IGES. STEP is the modern choice and
 * preserves solids and assemblies; IGES is older and surface-oriented.
 */
export enum fileTypeEnum {
    iges = "iges",
    step = "step"
}
/**
 * A shape's orientation within its parent, in OpenCascade's own terms. forward and reversed decide
 * which way a face points and therefore which side is material; internal and external mark shapes
 * that lie inside or outside the volume without bounding it.
 */
export enum topAbsOrientationEnum {
    forward = "forward",
    reversed = "reversed",
    internal = "internal",
    external = "external"
}
/**
 * Where a point or a shape sits relative to another: in, out, on the boundary, or unknown. This is
 * what classification and containment queries return.
 */
export enum topAbsStateEnum {
    in = "in",
    out = "out",
    on = "on",
    unknown = "unknown"
}
/**
 * The kind of a topological shape - vertex, edge, wire, face, shell, solid, compound solid,
 * compound, or the generic shape. Used to filter the results of a query and to check what an
 * operation actually produced.
 */
export enum shapeTypeEnum {
    unknown = "unknown",
    vertex = "vertex",
    edge = "edge",
    wire = "wire",
    face = "face",
    shell = "shell",
    solid = "solid",
    compSolid = "compSolid",
    compound = "compound",
    shape = "shape",
}
/**
 * How a construction constraint qualifies the geometry it references: unqualified, enclosing,
 * enclosed, outside, or no qualifier. Constrained constructions - a circle tangent to two others -
 * can have several valid answers, and this narrows which one is wanted.
 */
export enum gccEntPositionEnum {
    unqualified = "unqualified",
    enclosing = "enclosing",
    enclosed = "enclosed",
    outside = "outside",
    noqualifier = "noqualifier",
}
/**
 * Which of the results of a two-sided construction to keep: the first side, the second, or all of
 * them.
 */
export enum positionResultEnum {
    keepSide1 = "keepSide1",
    keepSide2 = "keepSide2",
    all = "all",
}
/**
 * Whether a construction includes the referenced circle, and if so on which side: none, the first
 * side, or the second.
 */
export enum circleInclusionEnum {
    none = "none",
    keepSide1 = "keepSide1",
    keepSide2 = "keepSide2",
}
/**
 * Which combination of two circles a construction includes: neither, both outside, both inside, or
 * one of each in either order.
 */
export enum twoCircleInclusionEnum {
    none = "none",
    outside = "outside",
    inside = "inside",
    outsideInside = "outsideInside",
    insideOutside = "insideOutside",
}
/**
 * Which combination of sides a four-sided construction keeps: outside, inside, or one of the two
 * mixed orders.
 */
export enum fourSidesStrictEnum {
    outside = "outside",
    inside = "inside",
    outsideInside = "outsideInside",
    insideOutside = "insideOutside",
}
/**
 * Which side of a two-sided construction to keep: outside or inside.
 */
export enum twoSidesStrictEnum {
    outside = "outside",
    inside = "inside",
}
/**
 * How a list of circles is paired up when building faces between them: every circle with every
 * other, sequentially in order, or sequentially and then closing back to the first.
 */
export enum combinationCirclesForFaceEnum {
    allWithAll = "allWithAll",
    inOrder = "inOrder",
    inOrderClosed = "inOrderClosed",
}
/**
 * What kind of shape a generic operation should return - a curve, an edge, a wire or a face - when
 * the result could reasonably be expressed as more than one of them.
 */
export enum typeSpecificityEnum {
    curve,
    edge,
    wire,
    face,
}
/**
 * Which projected points to return when a projection has several solutions: all of them, the
 * closest, the furthest, or both extremes.
 */
export enum pointProjectionTypeEnum {
    all = "all",
    closest = "closest",
    furthest = "furthest",
    closestAndFurthest = "closestAndFurthest",
}
/**
 * How the profile is oriented as it travels along the path in a sweep. This is the setting that
 * decides whether a swept shape twists. isFrenet follows the path's natural curvature and can flip
 * at inflection points; isCorrectedFrenet removes that flipping and is the usual choice; isFixed
 * keeps the profile's orientation constant; the isGuide variants steer the profile using a second
 * guide curve.
 */
export enum geomFillTrihedronEnum {
    isCorrectedFrenet = "isCorrectedFrenet",
    isFixed = "isFixed",
    isFrenet = "isFrenet",
    isConstantNormal = "isConstantNormal",
    isDarboux = "isDarboux",
    isGuideAC = "isGuideAC",
    isGuidePlan = "isGuidePlan",
    isGuideACWithContact = "isGuideACWithContact",
    isGuidePlanWithContact = "isGuidePlanWithContact",
    isDiscreteTrihedron = "isDiscreteTrihedron",
}
/**
 * How colors are written into a DXF file: ACI index colors, which every DXF reader understands,
 * or true color, which is exact but less widely supported.
 */
export enum dxfColorFormatEnum {
    aci = "aci",
    truecolor = "truecolor",
}
/**
 * Which AutoCAD DXF version to write. AC1009 is R12, the most compatible; AC1015 is 2000 and
 * supports more entity types.
 */
export enum dxfAcadVersionEnum {
    AC1009 = "AC1009",
    AC1015 = "AC1015",
}
/**
 * How a dimension line terminates: with nothing, or with an arrowhead.
 */
export enum dimensionEndTypeEnum {
    none = "none",
    arrow = "arrow",
}
/**
 * How a wire is built through a list of points: polyline joins them with straight segments,
 * interpolated fits a smooth curve that passes through every one.
 */
export enum wireFromPointsTypeEnum {
    polyline = "polyline",
    interpolated = "interpolated",
}
/**
 * How corners are detected. auto handles any geometry; planarOnly restricts detection to planar
 * faces, which is faster and avoids false positives on curved surfaces.
 */
export enum cornerModeEnum {
    auto = "auto",
    planarOnly = "planarOnly",
}
/**
 * How a union or a difference goes through its shapes. oneAfterAnother takes one shape per step:
 * right for any shapes, and the edge and face numbering results have always had. inGroups puts shapes
 * whose boxes do not meet into one step: faster, numbered differently. allAtOnce takes every shape in
 * one step: fast, but wrong without an error where shapes touch each other at a single point.
 */
export enum booleanStrategyEnum {
    oneAfterAnother = "oneAfterAnother",
    inGroups = "inGroups",
    allAtOnce = "allAtOnce",
}
/**
 * The kind of surface a face lies on: the analytic ones (plane, cylinder, cone, sphere, torus), Bezier
 * and B-spline patches, surfaces of revolution and extrusion, offsets of another surface, and other.
 */
export enum surfaceTypeEnum {
    plane = "plane",
    cylinder = "cylinder",
    cone = "cone",
    sphere = "sphere",
    torus = "torus",
    bezier = "bezier",
    bspline = "bspline",
    revolution = "revolution",
    extrusion = "extrusion",
    offset = "offset",
    other = "other",
}
/**
 * The kind of curve an edge runs along: line, circle, ellipse, hyperbola, parabola, Bezier and
 * B-spline curves, offsets of another curve, and other.
 */
export enum curveTypeEnum {
    line = "line",
    circle = "circle",
    ellipse = "ellipse",
    hyperbola = "hyperbola",
    parabola = "parabola",
    bezier = "bezier",
    bspline = "bspline",
    offset = "offset",
    other = "other",
}
/**
 * How a frame follows a curve. frenet lies in the plane the curve bends in, its direction along the
 * tangent, and has no normal where the curve runs straight. perpendicular stands across the curve,
 * level with an up vector. rotationMinimizing stands across the curve and is carried along it from
 * the start without twisting, the way a swept profile rides.
 */
export enum curveFrameEnum {
    frenet = "frenet",
    perpendicular = "perpendicular",
    rotationMinimizing = "rotationMinimizing",
}
/**
 * What a surface analysis shows at each point of a face. none leaves the faces as they are; gaussian
 * and mean are the Gaussian and mean curvature, maxCurvature and minCurvature the two principal
 * curvatures, positive where the face bulges out; minRadius is 1 over the larger principal curvature,
 * infinite where the face is flat; draftAngle is the angle in degrees between the face and a pull
 * direction, positive where the face looks along the pull.
 */
export enum surfaceAnalysisEnum {
    none = "none",
    gaussian = "gaussian",
    mean = "mean",
    maxCurvature = "maxCurvature",
    minCurvature = "minCurvature",
    minRadius = "minRadius",
    draftAngle = "draftAngle",
}
/**
 * How a filled patch meets one of its boundary edges. position only passes through the edge; tangent
 * also meets the face beside the edge without a crease; curvature also bends as that face does there.
 */
export enum continuityEnum {
    position = "position",
    tangent = "tangent",
    curvature = "curvature",
}
/**
 * How a patch fills between its boundary edges. With three or four edges, coons blends the edges,
 * stretch is flatter and curved rounder. With two edges, stretch and coons join them as opposite
 * sides, while curved sweeps one along the other, so the two must share a corner.
 */
export enum fillingStyleEnum {
    stretch = "stretch",
    coons = "coons",
    curved = "curved",
}
/**
 * How far a boss or a pocket runs from its sketch face. length stops after the given length,
 * untilFace stops at a chosen face of the base, and throughAll runs through the whole base.
 */
export enum featureExtentEnum {
    length = "length",
    untilFace = "untilFace",
    throughAll = "throughAll",
}
/**
 * Which axis of a model points up: z, as STEP files and most CAD models have it, or y, as glTF and
 * the 3D engines have it.
 */
export enum upAxisEnum {
    y = "y",
    z = "z",
}
/**
 * What a design build does when a reference that carries a hint loses its faces: `never` fails the
 * feature and offers the faces most like the hint as repairs, as a headless build should; `report`
 * takes them when they stand clear of every other face and reports the feature `rebound`, as an
 * editor wants.
 */
export enum designRebindEnum {
    never = "never",
    report = "report",
}
/**
 * What cutting with several frames keeps: `behindAll` what lies behind every plane, such as the
 * inside of a box of six frames; `behindAny` what lies behind any of them, so only what lies in
 * front of every plane is taken away, such as a corner cut away by two frames.
 */
export enum sectionKeepEnum {
    behindAll = "behindAll",
    behindAny = "behindAny",
}
/**
 * Which way a sheet metal plate's thickness grows from the face it is drawn from: `back` behind the
 * face, which stays the inside face, looking where it looked; `front` along the face's normal;
 * `centered` half each way.
 */
export enum sheetMetalPlateSideEnum {
    back = "back",
    front = "front",
    centered = "centered",
}
/**
 * Where the thickness of a contour or swept flange lies against its drawn line, seen along the
 * direction it runs: `left` of the line as it is walked, `right` of it, or `centered` on it.
 */
export enum sheetMetalContourSideEnum {
    left = "left",
    right = "right",
    centered = "centered",
}
/**
 * Where a lofted flange's thickness goes from the surface between its profiles: `inside`, toward the
 * side the profiles curve toward, `outside`, away from it, or `centered`, half each way.
 */
export enum sheetMetalLoftSideEnum {
    inside = "inside",
    outside = "outside",
    centered = "centered",
}
/**
 * How a lofted flange is made. `bent` facets two convex profiles in parallel planes into flat
 * facets joined by press-brake bends; `formed` rules one smooth region between two open profiles of
 * lines and arcs, with no bends.
 */
export enum sheetMetalLoftMethodEnum {
    bent = "bent",
    formed = "formed",
}
/**
 * Which way a bend turns: `up` toward the side the inside face looks at, so the inside face becomes
 * the bend's concave side, or `down`, the other way.
 */
export enum sheetMetalBendDirectionEnum {
    up = "up",
    down = "down",
}
/**
 * What a flange's length is measured to, along each straight run: `outerSharp`, the point where the
 * outer faces would meet without the bend, `innerSharp`, the same for the inner faces, or `tangent`,
 * where the bend ends.
 */
export enum sheetMetalLengthReferenceEnum {
    outerSharp = "outerSharp",
    innerSharp = "innerSharp",
    tangent = "tangent",
}
/**
 * Where a flange's bend sits against its edge: `materialInside` keeps the flange's outer face flush
 * with the edge, `materialOutside` puts its inner face there, `bendOutside` starts the bend at the
 * edge.
 */
export enum sheetMetalFlangePositionEnum {
    materialInside = "materialInside",
    materialOutside = "materialOutside",
    bendOutside = "bendOutside",
}
/**
 * The relief notched into the sheet beside a bend that stops short of an end of its edge:
 * `rectangular`, `obround` (its floor a half circle), `tear` (a slit one kerf wide) or `none`.
 */
export enum sheetMetalReliefEnum {
    rectangular = "rectangular",
    obround = "obround",
    tear = "tear",
    none = "none",
}
/**
 * The relief where two mitered flanges' bends meet at a corner, or where a flange's or a hem's end
 * meets a bend: `bendRegion`, the square both bends would share, cut away; `circular` and `square`
 * add a round or a square hole there.
 */
export enum sheetMetalCornerReliefEnum {
    bendRegion = "bendRegion",
    circular = "circular",
    square = "square",
}
/**
 * The shape of a hem. `closed` and `open` fold back a half turn and run back over the sheet, flat on
 * it or with a gap; `teardrop` folds past a half turn; `rolled` is the fold alone; `double` rolls
 * the edge over twice, hiding it.
 */
export enum sheetMetalHemStyleEnum {
    closed = "closed",
    open = "open",
    teardrop = "teardrop",
    rolled = "rolled",
    double = "double",
}
/**
 * Where a hem lies against its edge: `inside` the sheet's outline, its outer face flush with the
 * edge, or `outside` it, starting at the edge.
 */
export enum sheetMetalHemPositionEnum {
    inside = "inside",
    outside = "outside",
}
/**
 * Where the material a fold takes lies against its line: `centerline` centers the bend on the line,
 * `bendOutside` starts it at the line, on the side that moves.
 */
export enum sheetMetalFoldPositionEnum {
    centerline = "centerline",
    bendOutside = "bendOutside",
}
/**
 * Which side of a fold's line stays where it is: `left` is the side the region's normal crossed with
 * the line's direction points to, `right` the other.
 */
export enum sheetMetalFixedSideEnum {
    left = "left",
    right = "right",
}
/**
 * Where a flange's slanted sides start: `tangent`, where its last bend ends, so the bend keeps square
 * ends, or `edge`, at the bend's start, so the slant runs through the bend.
 */
export enum sheetMetalTaperFromEnum {
    tangent = "tangent",
    edge = "edge",
}
/**
 * How two flanges close the corner between them: `overlap`, the first covers the second's edge,
 * `underlap`, the second covers the first's, or `butt`, both meet on the corner's miter.
 */
export enum sheetMetalClosureEnum {
    overlap = "overlap",
    underlap = "underlap",
    butt = "butt",
}
/**
 * Which blank corners of a region are rounded or beveled: `convex` ones, where the material's angle
 * is below a half turn, `concave` ones, or `all`.
 */
export enum sheetMetalCornerKindEnum {
    all = "all",
    convex = "convex",
    concave = "concave",
}
/**
 * How a blank corner is finished: `round`, a round of the size as its radius, or `bevel`, cut off flat
 * the size along both sides.
 */
export enum sheetMetalCornerStyleEnum {
    round = "round",
    bevel = "bevel",
}
/**
 * The stamped form to press into a region: `dimple`, `louver`, `bridge` and `extrudedHole` are placed
 * at points; `emboss` follows closed profiles and `bead` open or closed paths.
 */
export enum sheetMetalFormEnum {
    dimple = "dimple",
    louver = "louver",
    bridge = "bridge",
    extrudedHole = "extrudedHole",
    emboss = "emboss",
    bead = "bead",
}
/**
 * What a row of a bend table gives for its thickness, radius and angle: the bend's `kFactor`, its
 * bend `allowance` or its bend `deduction`, as shops keep them.
 */
export enum sheetMetalBendTableValueEnum {
    kFactor = "kFactor",
    allowance = "allowance",
    deduction = "deduction",
}
/**
 * Which lines of a bend `fabrication.sheetMetal.bendLines` draws: `insideTangents` and `outsideTangents`, where the
 * bend meets its flat regions on the inside or the outside layer, or `insideCenter` and
 * `outsideCenter`, halfway round the bend on that layer.
 */
export enum sheetMetalBendLineEnum {
    insideTangents = "insideTangents",
    outsideTangents = "outsideTangents",
    insideCenter = "insideCenter",
    outsideCenter = "outsideCenter",
}
/**
 * What `patterns.voronoi.cells2d` builds: `faces`, one face a cell, or `edges`, the cells' edges with each edge
 * two cells share made once.
 */
export enum voronoiCells2dOutputEnum {
    faces = "faces",
    edges = "edges",
}
/**
 * What `patterns.voronoi.cells3d` builds: `solids`, one solid a cell, `faces`, the cells' faces with each face
 * two cells share made once, or `edges`, the cells' edges with each edge made once.
 */
export enum voronoiCells3dOutputEnum {
    solids = "solids",
    faces = "faces",
    edges = "edges",
}
/**
 * What `patterns.voronoi.delaunay2d` builds: `edges`, a straight edge between every two seeds whose cells share
 * an edge, or `triangles`, a flat triangle between every three seeds whose cells meet at a point.
 */
export enum voronoiDelaunayOutputEnum {
    edges = "edges",
    triangles = "triangles",
}
/**
 * What the `voronoi` methods do with a seed outside the face or solid: `refuse` it, naming its
 * position in the list, or `drop` it, reporting its cell as `dropped`.
 */
export enum voronoiOutsideSeedsEnum {
    refuse = "refuse",
    drop = "drop",
}
/**
 * What the `voronoi` methods do with seeds too close together: `refuse` them, naming both positions,
 * or `merge` each into the first of them, reporting it as `merged`.
 */
export enum voronoiCoincidentSeedsEnum {
    refuse = "refuse",
    merge = "merge",
}
/**
 * How `patterns.voronoi.perforate`, `frames3d` and `foam` size an opening: `scale` shrinks a cell or face about
 * its centroid by a factor, `inset` moves each of its edges or faces inward by a distance.
 */
export enum voronoiShrinkEnum {
    scale = "scale",
    inset = "inset",
}
/**
 * How an affector's influence falls from its strength at the shape to 0 at its radius: `linear` evenly,
 * `smooth` gently at both ends, `inverse` steeply near the shape, `exponential` quickly, then slowly.
 */
export enum patternFalloffEnum {
    linear = "linear",
    smooth = "smooth",
    inverse = "inverse",
    exponential = "exponential",
}
/**
 * How the influences of several affectors combine at a point: `max` takes the strongest, `min` the
 * weakest, `sum` adds them up to at most 1, `mean` averages them, an affector out of reach counting 0.
 */
export enum patternCombineEnum {
    max = "max",
    min = "min",
    sum = "sum",
    mean = "mean",
}
/**
 * How `patterns.fields.affector` measures its shape: `auto` takes a solid or closed shell as a region and anything
 * else by distance; `region` gives full influence inside; `surface` measures to the boundary either side.
 */
export enum patternAffectorModeEnum {
    auto = "auto",
    region = "region",
    surface = "surface",
}
/**
 * How an affector's influence falls off, the members of `patternFalloffEnum`.
 * @deprecated Use `patternFalloffEnum`, the same members under the name of `patterns.fields`; this name goes in the next major version.
 */
export const voronoiFalloffEnum = patternFalloffEnum;
/**
 * How an affector's influence falls off, the members of `patternFalloffEnum`.
 * @deprecated Use `patternFalloffEnum`, the same members under the name of `patterns.fields`; this name goes in the next major version.
 */
export type voronoiFalloffEnum = patternFalloffEnum;
/**
 * How the influences of several affectors combine, the members of `patternCombineEnum`.
 * @deprecated Use `patternCombineEnum`, the same members under the name of `patterns.fields`; this name goes in the next major version.
 */
export const voronoiCombineEnum = patternCombineEnum;
/**
 * How the influences of several affectors combine, the members of `patternCombineEnum`.
 * @deprecated Use `patternCombineEnum`, the same members under the name of `patterns.fields`; this name goes in the next major version.
 */
export type voronoiCombineEnum = patternCombineEnum;
/**
 * How an affector measures its shape, the members of `patternAffectorModeEnum`.
 * @deprecated Use `patternAffectorModeEnum`, the same members under the name of `patterns.fields`; this name goes in the next major version.
 */
export const voronoiAffectorModeEnum = patternAffectorModeEnum;
/**
 * How an affector measures its shape, the members of `patternAffectorModeEnum`.
 * @deprecated Use `patternAffectorModeEnum`, the same members under the name of `patterns.fields`; this name goes in the next major version.
 */
export type voronoiAffectorModeEnum = patternAffectorModeEnum;
/**
 * How `patterns.voronoi.seeds2d` and `seeds3d` place seeds: `random` uniformly, `grid` on a square grid shifted at
 * random by a jitter, `poisson` evenly spaced, the spacing graded by affectors.
 */
export enum voronoiSeedMethodEnum {
    random = "random",
    grid = "grid",
    poisson = "poisson",
}
/**
 * What `patterns.voronoi.beams2d` and `beams3d` build: `solids`, a cylinder or prism a beam and a sphere at each
 * node, or `graph`, only the beams' edges, reported the same way.
 */
export enum voronoiBeamBuildEnum {
    solids = "solids",
    graph = "graph",
}
/**
 * What `patterns.voronoi.frames3d` makes of each cell: `none` frames each face flat, `scale` makes the cell a
 * hollow wall whose inside is the cell scaled toward its centroid, `inset` one whose inside is the cell with
 * every face moved inward.
 */
export enum voronoiWallEnum {
    none = "none",
    scale = "scale",
    inset = "inset",
}
/**
 * Whether `patterns.voronoi.foam` opens its voids into each other: `none` keeps every void sealed, `scale` cuts a
 * window in each face two voided cells share, the face scaled about its centroid, `inset` the face with every
 * edge moved inward.
 */
export enum voronoiWindowsEnum {
    none = "none",
    scale = "scale",
    inset = "inset",
}
/**
 * The pattern `patterns.reactionDiffusion` settles into: `spots` apart from each other, `holes` in a
 * sheet, `maze` of winding stripes, branching `coral`, or `custom`, from the `feed` and `kill` rates given.
 */
export enum reactionDiffusionPresetEnum {
    spots = "spots",
    holes = "holes",
    maze = "maze",
    coral = "coral",
    custom = "custom",
}
/**
 * Which side of a reaction-diffusion pattern's outlines `patterns.reactionDiffusion` takes: `high`, where its
 * value is above the level (the spots of `spots`), or `low`, the rest (the sheet around them).
 */
export enum reactionDiffusionPhaseEnum {
    high = "high",
    low = "low",
}
/**
 * How `patterns.reactionDiffusion` and `patterns.differentialGrowth` draw a curve along the points they trace:
 * `bspline` as smooth curves within a tolerance of the points, `polyline` as straight segments between them.
 */
export enum patternCurvesEnum {
    bspline = "bspline",
    polyline = "polyline",
}
/**
 * Which way `operations.thickenPlanarShell` thickens each face: `inward` into a closed shell, `normal` along each
 * face's normal, `reversed` against it.
 */
export enum planarThickenSideEnum {
    inward = "inward",
    normal = "normal",
    reversed = "reversed",
}
/**
 * What `operations.thickenPlanarShell` gives back: `solid`, the faces joined into one solid along their mitres, or
 * `pieces`, a compound of one solid a face in the faces' order.
 */
export enum planarThickenOutputEnum {
    solid = "solid",
    pieces = "pieces",
}
/**
 * What `operations.thickenPlanarShell` does with a hole whose tunnel would cut a mitre or a side of its piece:
 * `refuse` the call, naming the face and the hole, or `close` the hole and report it.
 */
export enum planarThickenCuttingHolesEnum {
    refuse = "refuse",
    close = "close",
}
