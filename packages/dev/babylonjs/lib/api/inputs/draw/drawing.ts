import type * as BABYLON from "@babylonjs/core";
import type { LiveValue } from "@bitbybit-dev/base";
import type * as Inputs from "../index";
import { Base } from "../base-inputs";
import { Draw as SharedDraw } from "@bitbybit-dev/core/lib/api/inputs";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import type { DrawHatchedSectionOptions, DrawOcctDocumentOptions, DrawOcctShapeMaterialOptions, DrawOcctShapeOptions, DrawOcctShapeSimpleOptions, DrawOcctSheetOptions } from "./shapes";
import type { DrawCollisionsOptions, DrawFrameOptions, DrawMechanismOptions, DrawRecipeMeshesOptions, drawingTypes } from "./frames-mechanisms-and-recipes";

export import Look = SharedDraw.Look;

/**
 * The union of every option shape a draw call accepts. Which one applies depends on what is being
 * drawn - basic geometry, a Manifold solid or cross section, an OCCT shape, an assembly document,
 * a hatched section, or a node - and the draw API picks the right one from the entity you pass.
 * Reach for the specific option class when you want type checking on the fields.
 */
export type DrawOptions = DrawBasicGeometryOptions | DrawManifoldOrCrossSectionOptions | DrawOcctShapeOptions | DrawOcctSheetOptions | DrawOcctShapeSimpleOptions | DrawOcctShapeMaterialOptions | DrawNodeOptions | DrawFrameOptions | DrawMechanismOptions | DrawCollisionsOptions | DrawRecipeMeshesOptions | DrawOcctDocumentOptions | DrawHatchedSectionOptions | CustomDrawOptions;
/**
 * A kernel shape with the looks to draw it in: a base look for the whole shape and groups of
 * faces that override it, by the face indexes `shapes.face.getFaces` gives, with the colors of
 * its edges. A part that `occt.design.build` returns is one already, and so is a shape with
 * roles, such as a sheet metal part, drawn in the colors of the options, or a sheet metal part
 * in its looks given `draw.optionsOcctSheet`; drawn, the shape becomes one mesh.
 */
export interface ShapeWithAppearance {
    /** The shape to draw, as the Bitbybit OCCT Kernel returns it. */
    shape: Inputs.OCCT.TopoDSShapePointer;
    /**
     * How the shape looks. Each `faces` entry gives its values to the faces it lists, `edgeColor`
     * colors the edges and each `edges` entry the edges it lists, by the indexes
     * `shapes.edge.getEdges` gives; left out, the shape takes the colors of the options.
     */
    appearance?: Models.OCCT.DesignBuiltAppearance | undefined;
}
/**
 * Everything a draw call will accept: points, lines, segments and polylines; Verb curves and
 * surfaces; the handles the OCCT, Manifold and JSCAD kernels return; indexed meshes of positions
 * and triangle indices, with or without normals; kernel shapes with their
 * appearance and what `occt.design.build` returns; an assembly document and the annotations
 * `occt.assembly.query.getDocumentAnnotations` reads from one; a hatched section from
 * `occt.operations.hatchedSectionByFrame`; tags; a BabylonJS node, which
 * draws as an axis triad; whatever a layer above these packages has taught the call to draw;
 * and a list of any one of them. This union is what makes one draw call able to render
 * anything these packages produce without you having to say which kind it is.
 *
 * A design build draws every placement as a thin instance. Drawn again into the mesh it returned,
 * passed as `babylonMesh`, with the same parts at the same component paths, it only moves them, so
 * animating from joint values never meshes again.
 *
 * The list arms are one per kind rather than a single list of the union, because that is what is
 * true: drawing a list applies one set of options to one kind of thing, and every plural handler
 * reads its list as homogeneous. A mixed list is not something this call can draw, and saying so
 * here is what stops one being written.
 *
 * `Base.Vector3` is not listed and is still accepted: it is the same type as `Base.Point3`.
 *
 * `number[]` and `number[][]` are listed, and are the loosest members here on purpose. A point is
 * the tuple `Base.Point3`, but the vector services are honestly `number[]` - they operate on a
 * vector of any length - so every result of `vector.add`, `cross`, `lerp` and their siblings is a
 * `number[]`, and drawing one is ordinary. Dropping these arms would narrow the union at the cost
 * of making the library's own output undrawable without a cast.
 */
export type Entity =
    | number[]
    | Base.Point3
    | Base.Line3
    | Base.Segment3
    | Base.Polyline3
    | Base.Frame
    | Inputs.Simulation.MechanismPose
    | Inputs.Simulation.CollisionReport
    | LiveValue<unknown>
    | Base.VerbCurve
    | Base.VerbSurface
    | Inputs.OCCT.TopoDSShapePointer
    | ShapeWithAppearance
    | Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer>
    | Models.OCCT.DesignSection<Inputs.OCCT.TopoDSShapePointer>
    | Inputs.OCCT.TDocStdDocumentPointer
    | Models.OCCT.DocumentAnnotations
    | Models.OCCT.HatchedSection<Inputs.OCCT.TopoDSShapePointer>
    | Inputs.OCCT.DecomposedMeshDto
    | Inputs.Manifold.ManifoldPointer
    | Inputs.Manifold.CrossSectionPointer
    | Inputs.Manifold.DecomposedManifoldMeshDto
    | Inputs.Manifold.RecipeMeshesDto
    | Base.IndexedMesh
    | Inputs.JSCAD.JSCADEntity
    | Inputs.Tag.TagDto
    | CustomGeometryDrawable
    | CustomOverlayDrawable
    | BABYLON.TransformNode
    | number[][]
    | Base.Point3[]
    | Base.Line3[]
    | Base.Segment3[]
    | Base.Polyline3[]
    | Base.Frame[]
    | Base.VerbCurve[]
    | Base.VerbSurface[]
    | Inputs.OCCT.TopoDSShapePointer[]
    | ShapeWithAppearance[]
    | (Inputs.OCCT.TopoDSShapePointer | ShapeWithAppearance)[]
    | Inputs.OCCT.DecomposedMeshDto[]
    | Inputs.Manifold.ManifoldPointer[]
    | Inputs.Manifold.CrossSectionPointer[]
    | Inputs.Manifold.DecomposedManifoldMeshDto[]
    | Base.IndexedMesh[]
    | Inputs.JSCAD.JSCADEntity[]
    | Inputs.Tag.TagDto[]
    | BABYLON.TransformNode[];

/**
 * The options of a tag drawn without any: only whether a later draw may change it in place.
 */
export interface DrawnTagOptions {
    updatable: boolean;
}

/**
 * Metadata a drawn tag carries so that handing it back updates it in place.
 */
export interface DrawnTagMeta {
    type: drawingTypes;
    /** Whatever options the draw was given. Drawing a tag without any records only updatability. */
    options: DrawOptions | DrawnTagOptions;
}

/**
 * A drawn tag. Drawing a tag produces the tag itself rather than a mesh, because a tag is rendered
 * as an HTML overlay positioned from the scene rather than as geometry in it. The drawing entry
 * points still declare a mesh, which is the type every drawable output is described by, so a drawn
 * tag reaches a caller through that declaration.
 */
export interface DrawnTag extends Inputs.Tag.TagDto {
    metadata?: DrawnTagMeta | undefined;
}

/**
 * A list of drawn tags. The list itself carries the metadata as well as each tag does, because an
 * update is driven by handing back what drawing returned, which for a list of tags is the list.
 */
export type DrawnTags = DrawnTag[] & { metadata?: DrawnTagMeta | undefined };

/**
 * What every drawn output has in common: it can be released. A layer above these packages that
 * draws an overlay - a label, a dimension, a marker - hands back one of these rather than a
 * mesh, because positioning something from the scene is not the same as being geometry in it.
 */
export interface DrawnOverlay { dispose(): void }

/**
 * Options for a drawable a layer above these packages taught the draw call to render, made by that
 * layer's own options methods. `type` says which drawable they are for.
 */
export interface CustomDrawOptions { readonly type: string }

/**
 * A drawable a layer above these packages taught the draw call to render, drawn as geometry.
 * `type` is the discriminant it is matched on, the same convention the kernels already follow
 * at runtime with "occ-shape" and "manifold-shape".
 */
export interface CustomGeometryDrawable { readonly type: string; readonly name: string }

/** The same, for a drawable that draws an overlay rather than geometry. */
export interface CustomOverlayDrawable { readonly type: string; readonly entityName: string }

/**
 * Everything drawing can produce, for the dispatch that runs before the kind is known. A caller
 * does know, and gets the one arm that applies through `Drawn`.
 *
 * The node arm is not the mesh arm: drawing a node draws an axis triad, which is a
 * `TransformNode` and not geometry, and saying so is what lets that path return what it builds
 * instead of asserting it is a mesh.
 */
export type DrawnAny<T> = T | BABYLON.TransformNode | BABYLON.TransformNode[] | DrawnTag | DrawnTags | DrawnOverlay | undefined;

/**
 * What drawing a particular entity resolves to.
 *
 * One call draws a dozen kinds of thing, and what comes back depends on which kind went in: a
 * tag becomes the tag itself, because it renders as an HTML overlay positioned from the scene
 * rather than as geometry in it; an overlay a host application resolves becomes a handle that
 * only knows how to dispose itself; a node becomes the node, because drawing one draws an axis
 * triad parented to it rather than replacing it with geometry; everything else becomes a mesh.
 * Spelling that out here is what lets a caller use what it gets back without first narrowing a
 * union it already knows the answer to.
 *
 * A mesh is matched before a node in the single-entity arms so that handing a drawn mesh back to
 * update it in place still resolves to a mesh - `Mesh` extends `TransformNode`, so the node arm
 * would otherwise swallow it and hand back the wider type. The list arms do not repeat that:
 * there is no update path that takes a list, so a list of meshes is drawn as the list of nodes
 * it is, and claiming a single mesh there would describe a result nothing can produce.
 *
 * An `E` that is not known - the whole `Entity` union, or an `any` - resolves to the union of
 * every branch, which is the honest answer for a caller that does not know either.
 *
 * The empty-list arm is not decoration. `{ entity: [] }` infers `E` as `never[]`, and `never`
 * satisfies every other branch, so without it a literal empty list types as drawn tags.
 */
export type Drawn<E, T> =
    E extends readonly unknown[]
        ? ([E[number]] extends [never] ? undefined
            : E[number] extends Inputs.Tag.TagDto ? DrawnTags
            : E[number] extends BABYLON.TransformNode ? BABYLON.TransformNode[]
            : T)
        : E extends Inputs.Tag.TagDto ? DrawnTag
        : E extends CustomOverlayDrawable ? DrawnOverlay
        : E extends BABYLON.Mesh ? T
        : E extends BABYLON.TransformNode ? BABYLON.TransformNode
        : T;

/**
 * Feeds `draw.drawAnyAsync` and `drawAny`: the entity to draw, the options for its kind and,
 * when redrawing, the scene object from the previous draw.
 */
export class DrawAny<E extends Entity = Entity> {
    constructor(entity?: E, options?: DrawOptions | LiveValue<DrawOptions>, babylonMesh?: BABYLON.Mesh | BABYLON.LinesMesh) {
        if (entity !== undefined) { this.entity = entity; }
        if (options !== undefined) { this.options = options; }
        if (babylonMesh !== undefined) { this.babylonMesh = babylonMesh; }
    }
    /**
     * What to draw: a point, line, polyline, frame, curve, surface, kernel shape, mesh, tag or
     * node, several of one kind, or a live value. Kernel shapes need `draw.drawAnyAsync`.
     * @default undefined
     */
    entity!: E;
    /**
     * How the drawing looks, live or not, for its entity: basic options for points, lines, polylines
     * and JSCAD meshes, OCCT options for shapes, and so on; left out, defaults apply
     * @default undefined
     * @optional true
     */
    options?: DrawOptions | LiveValue<DrawOptions> | undefined;
    /**
     * A mesh an earlier draw returned. Kinds drawn with `updatable` set change in place, a design
     * build only moves its parts, and without `options` its earlier options apply.
     * @default undefined
     * @optional true
     */
    babylonMesh?: BABYLON.Mesh | BABYLON.LinesMesh | undefined;
}

/**
 * Feeds `draw.drawGridMesh` and `draw.drawGridMeshNoReturn`: the size of the grid on the ground
 * plane, how far apart its lines are and which are drawn thicker, and the color and opacity of its
 * lines.
 */
export class SceneDrawGridMeshDto {
    constructor(width?: number, height?: number, subdivisions?: number, majorUnitFrequency?: number, minorUnitVisibility?: number, gridRatio?: number, opacity?: number, backFaceCulling?: boolean, mainColor?: Base.Color, secondaryColor?: Base.Color) {
        if (width !== undefined) { this.width = width; }
        if (height !== undefined) { this.height = height; }
        if (subdivisions !== undefined) { this.subdivisions = subdivisions; }
        if (majorUnitFrequency !== undefined) { this.majorUnitFrequency = majorUnitFrequency; }
        if (minorUnitVisibility !== undefined) { this.minorUnitVisibility = minorUnitVisibility; }
        if (gridRatio !== undefined) { this.gridRatio = gridRatio; }
        if (opacity !== undefined) { this.opacity = opacity; }
        if (backFaceCulling !== undefined) { this.backFaceCulling = backFaceCulling; }
        if (mainColor !== undefined) { this.mainColor = mainColor; }
        if (secondaryColor !== undefined) { this.secondaryColor = secondaryColor; }
    }
    /**
     * The size of the grid along X, in model units; the grid is centered on the origin.
     * @default 400
     * @minimum 0
     * @maximum Infinity
     * @step 10
     */
    width?: number | undefined = 400;
    /**
     * The size of the grid along Z, its depth on the ground plane, in model units.
     * @default 400
     * @minimum 0
     * @maximum Infinity
     * @step 10
     */
    height?: number | undefined = 400;
    /**
     * How many segments the ground mesh is cut into along each side; the spacing of the lines comes
     * from `gridRatio`, not from this.
     * @default 10
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    subdivisions?: number | undefined = 10;
    /**
     * How many lines it takes from one thick major line to the next; the thinner lines between them
     * are the minor lines.
     * @default 10
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    majorUnitFrequency?: number | undefined = 10;
    /**
     * How strongly the thin minor lines between the major ones show, from 0 for hidden to 1 for
     * full.
     * @default 0.45
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    minorUnitVisibility?: number | undefined = 0.45;
    /**
     * The distance between two neighboring lines, in model units.
     * @default 0.5
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    gridRatio?: number | undefined = 0.5;
    /**
     * How opaque the grid lines are, from 0 for invisible to 1 for opaque.
     * @default 0.5
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    opacity?: number | undefined = 0.5;
    /**
     * When true, the grid is not drawn when seen from below.
     * @default false
     */
    backFaceCulling?: boolean | undefined = false;
    /**
     * The color between the lines, as a hex string. This grid draws only its lines, so the color
     * does not show.
     * @default #ffffff
     */
    mainColor?: Base.Color | undefined = "#ffffff";
    /**
     * The color of the grid lines, as a hex string.
     * @default #ffffff
     */
    secondaryColor?: Base.Color | undefined = "#ffffff";
}

/**
 * Built by `draw.optionsSimple` for points, lines, polylines, JSCAD paths and meshes, and Verb
 * curves and surfaces: colors, size, opacity, back faces and arrow heads. Drawn with no options,
 * lines, polylines and curves get `size` 2 in magenta.
 */
export class DrawBasicGeometryOptions {
    constructor(colours?: string | string[], size?: number, opacity?: number, updatable?: boolean, hidden?: boolean, drawTwoSided?: boolean, backFaceColour?: Base.Color, backFaceOpacity?: number, colorMapStrategy?: Base.colorMapStrategyEnum, arrowSize?: number, arrowAngle?: number) {
        if (colours !== undefined) { this.colours = colours; }
        if (size !== undefined) { this.size = size; }
        if (opacity !== undefined) { this.opacity = opacity; }
        if (updatable !== undefined) { this.updatable = updatable; }
        if (hidden !== undefined) { this.hidden = hidden; }
        if (drawTwoSided !== undefined) { this.drawTwoSided = drawTwoSided; }
        if (backFaceColour !== undefined) { this.backFaceColour = backFaceColour; }
        if (backFaceOpacity !== undefined) { this.backFaceOpacity = backFaceOpacity; }
        if (colorMapStrategy !== undefined) { this.colorMapStrategy = colorMapStrategy; }
        if (arrowSize !== undefined) { this.arrowSize = arrowSize; }
        if (arrowAngle !== undefined) { this.arrowAngle = arrowAngle; }
    }
    /**
     * One hex color for everything drawn, or a list with one per point, line, polyline, surface or
     * JSCAD mesh; a polyline or JSCAD mesh with its own color keeps it.
     * @default #ff0000
     */
    colours?: string | string[] | undefined = "#ff0000";
    /**
     * How a `colours` list shorter than what is drawn is spread: first color for all, last for the
     * rest, repeating, or back and forth. JSCAD meshes and curves ignore it.
     * @default lastColorRemainder
     */
    colorMapStrategy?: Base.colorMapStrategyEnum | undefined = Base.colorMapStrategyEnum.lastColorRemainder;
    /**
     * The diameter of each point in model units and the width of lines, a hundredth of it in model
     * units. Lines drawn without options get 2.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    size?: number | undefined = 0.1;
    /**
     * The opacity of points, lines, surfaces and JSCAD meshes, from 0 for invisible to 1 for
     * opaque.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    opacity?: number | undefined = 1;
    /**
     * When true, handing the drawn object back as `babylonMesh` changes it in place instead of
     * drawing a new one.
     * @default false
     */
    updatable?: boolean | undefined = false;
    /**
     * When true, surfaces and JSCAD meshes are drawn but not shown until made visible; points and
     * lines ignore it.
     * @default false
     */
    hidden?: boolean | undefined = false;
    /**
     * When true, the back of each surface and JSCAD mesh is drawn in `backFaceColour`, which shows
     * which way it faces.
     * @default true
     */
    drawTwoSided?: boolean | undefined = true;
    /**
     * The color of the back of surfaces and JSCAD meshes, as a hex string; used with
     * `drawTwoSided`.
     * @default #0000ff
     */
    backFaceColour?: Base.Color | undefined = "#0000ff";
    /**
     * How opaque the back of surfaces and JSCAD meshes is, from 0 for invisible to 1 for opaque;
     * used with `drawTwoSided`.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    backFaceOpacity?: number | undefined = 1;
    /**
     * The length of the arrow head at the end of each line and polyline, showing its direction, in
     * model units; 0 draws none.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    arrowSize?: number | undefined = 0;
    /**
     * The angle, in degrees, between each line of an arrow head and the line it ends; larger
     * spreads the head wider.
     * @default 15
     * @minimum 0
     * @maximum 90
     * @step 1
     */
    arrowAngle?: number | undefined = 15;
}

/**
 * Feeds `draw.optionsBabylonNode`: a node is drawn as three colored lines along its own X, Y and Z
 * axes, each ending in a small arrow tip, and these set their colors and length.
 */
export class DrawNodeOptions {
    constructor(colorX?: Base.Color, colorY?: Base.Color, colorZ?: Base.Color, size?: number) {
        if (colorX !== undefined) { this.colorX = colorX; }
        if (colorY !== undefined) { this.colorY = colorY; }
        if (colorZ !== undefined) { this.colorZ = colorZ; }
        if (size !== undefined) { this.size = size; }
    }
    /**
     * The color of the line along the node's X axis, as a hex string.
     * @default #ff0000
     */
    colorX?: Base.Color | undefined = "#ff0000";
    /**
     * The color of the line along the node's Y axis, as a hex string.
     * @default #00ff00
     */
    colorY?: Base.Color | undefined = "#00ff00";
    /**
     * The color of the line along the node's Z axis, as a hex string.
     * @default #0000ff
     */
    colorZ?: Base.Color | undefined = "#0000ff";
    /**
     * The length of each axis line in the node's own space, so a scaled node scales its axes too.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     */
    size?: number | undefined = 2;
}
/**
 * Feeds `draw.optionsManifoldShapeMaterial`: how a Manifold solid or mesh, or an indexed mesh, is
 * drawn, by face color or engine material, with its shading and back faces, and how the outline of
 * a cross-section is drawn.
 */
export class DrawManifoldOrCrossSectionOptions {
    /**
     * Provide options without default values
     */
    constructor(faceOpacity?: number, faceMaterial?: Base.Material, faceColour?: Base.Color, crossSectionColour?: Base.Color, crossSectionWidth?: number, crossSectionOpacity?: number, computeNormals?: boolean, drawTwoSided?: boolean, backFaceColour?: Base.Color, backFaceOpacity?: number, minSharpAngle?: number, look?: Models.OCCT.DesignBuiltAppearance, partLooks?: Inputs.Draw.Look.PartLookDto[]) {
        if (faceOpacity !== undefined) { this.faceOpacity = faceOpacity; }
        if (faceMaterial !== undefined) { this.faceMaterial = faceMaterial; }
        if (faceColour !== undefined) { this.faceColour = faceColour; }
        if (crossSectionColour !== undefined) { this.crossSectionColour = crossSectionColour; }
        if (crossSectionWidth !== undefined) { this.crossSectionWidth = crossSectionWidth; }
        if (crossSectionOpacity !== undefined) { this.crossSectionOpacity = crossSectionOpacity; }
        if (computeNormals !== undefined) { this.computeNormals = computeNormals; }
        if (drawTwoSided !== undefined) { this.drawTwoSided = drawTwoSided; }
        if (backFaceColour !== undefined) { this.backFaceColour = backFaceColour; }
        if (backFaceOpacity !== undefined) { this.backFaceOpacity = backFaceOpacity; }
        if (minSharpAngle !== undefined) { this.minSharpAngle = minSharpAngle; }
        if (look !== undefined) { this.look = look; }
        if (partLooks !== undefined) { this.partLooks = partLooks; }
    }
    /**
     * How opaque the faces are, from 0 for invisible to 1 for opaque; a `faceMaterial` replaces it.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    faceOpacity?: number | undefined = 1;
    /**
     * The color of the faces of solids and meshes, as a hex string; a `faceMaterial` replaces it.
     * @default #ff0000
     */
    faceColour?: Base.Color | undefined = "#ff0000";
    /**
     * An engine material for the faces, such as `draw.createPBRMaterial` makes; given, it replaces
     * `faceColour` and `faceOpacity`.
     * @default undefined
     * @optional true
     */
    faceMaterial?: Base.Material | undefined;
    /**
     * The color of the outline of a cross-section, as a hex string.
     * @default #ff00ff
     */
    crossSectionColour?: Base.Color | undefined = "#ff00ff";
    /**
     * The width of the outline of a cross-section, a hundredth of it in model units.
     * @default 2
     */
    crossSectionWidth?: number | undefined = 2;
    /**
     * How opaque the outline of a cross-section is, from 0 for invisible to 1 for opaque.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    crossSectionOpacity?: number | undefined = 1;
    /**
     * When true, the mesh shades smoothly across edges flatter than `minSharpAngle` and keeps
     * sharper ones crisp; when false, every face is shaded flat.
     * @default true
     */
    computeNormals?: boolean | undefined = true;
    /**
     * The angle between two faces, in degrees, above which their shared edge is drawn sharp when
     * `computeNormals` is true.
     * @default 40
     * @minimum 0
     * @maximum 180
     * @step 5
     */
    minSharpAngle?: number | undefined = 40;
    /**
     * When true, the back of the faces of solids and meshes is drawn in `backFaceColour`, which
     * shows which way they face.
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
     * A look for the faces, such as `draw.look.materialPreset` makes, in place of `faceColour`;
     * its images use a solid's own coordinates, or its mapping lays them. `faceMaterial` wins.
     * @default undefined
     * @optional true
     * @beta
     */
    look?: Models.OCCT.DesignBuiltAppearance | undefined;
    /**
     * Looks for the parts of a solid made by booleans, as `draw.look.forPart` pairs them with
     * original solids' ids; other parts wear `look`, and `faceMaterial` wins over all.
     * @default undefined
     * @optional true
     * @beta
     */
    partLooks?: Inputs.Draw.Look.PartLookDto[] | undefined;
}
