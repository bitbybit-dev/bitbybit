import type { Base } from "../base-inputs";
import type { DrawBasicGeometryOptions, DrawManifoldOrCrossSectionOptions } from "./drawing";
import type { DrawOcctShapeOptions } from "./shapes";

/**
 * Feeds `draw.optionsFrame`: how a frame is drawn, as its three axes in their own colors and a
 * small grid in its plane that marks it as a plane.
 */
export class DrawFrameOptions {
    constructor(size?: number, colorX?: Base.Color, colorY?: Base.Color, colorZ?: Base.Color, drawPlane?: boolean, colorPlane?: Base.Color, lineWidth?: number, updatable?: boolean) {
        if (size !== undefined) { this.size = size; }
        if (colorX !== undefined) { this.colorX = colorX; }
        if (colorY !== undefined) { this.colorY = colorY; }
        if (colorZ !== undefined) { this.colorZ = colorZ; }
        if (drawPlane !== undefined) { this.drawPlane = drawPlane; }
        if (colorPlane !== undefined) { this.colorPlane = colorPlane; }
        if (lineWidth !== undefined) { this.lineWidth = lineWidth; }
        if (updatable !== undefined) { this.updatable = updatable; }
    }
    /**
     * Length of each axis, in model units; the grid in the plane is as wide, centered on the origin.
     * @default 1
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    size?: number | undefined = 1;
    /**
     * Color of the X axis, which runs along the frame's direction.
     * @default #ff0000
     */
    colorX?: Base.Color | undefined = "#ff0000";
    /**
     * Color of the Y axis.
     * @default #00ff00
     */
    colorY?: Base.Color | undefined = "#00ff00";
    /**
     * Color of the Z axis, which runs along the frame's normal.
     * @default #0000ff
     */
    colorZ?: Base.Color | undefined = "#0000ff";
    /**
     * Whether to draw the small grid in the frame's plane around its origin.
     * @default true
     */
    drawPlane?: boolean | undefined = true;
    /**
     * Color of the grid in the frame's plane.
     * @default #808080
     */
    colorPlane?: Base.Color | undefined = "#808080";
    /**
     * The width of the axis and grid lines, a hundredth of it in model units.
     * @default 2
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    lineWidth?: number | undefined = 2;
    /**
     * When true, handing the drawn frame back as `babylonMesh` changes it in place instead of
     * drawing a new one.
     * @default false
     */
    updatable?: boolean | undefined = false;
}
/**
 * Feeds `draw.optionsMechanism`: how a mechanism's pose is drawn, as a line for every link, the
 * axis and turning mark of every joint, and the three axes of every connector.
 * @beta
 */
export class DrawMechanismOptions {
    constructor(markSize?: number, linkWidth?: number, markWidth?: number, colorLinks?: Base.Color, colorJoints?: Base.Color, colorStopped?: Base.Color, colorX?: Base.Color, colorY?: Base.Color, colorZ?: Base.Color, drawShapes?: boolean, drawJoints?: boolean, drawConnectors?: boolean, updatable?: boolean) {
        if (markSize !== undefined) { this.markSize = markSize; }
        if (linkWidth !== undefined) { this.linkWidth = linkWidth; }
        if (markWidth !== undefined) { this.markWidth = markWidth; }
        if (colorLinks !== undefined) { this.colorLinks = colorLinks; }
        if (colorJoints !== undefined) { this.colorJoints = colorJoints; }
        if (colorStopped !== undefined) { this.colorStopped = colorStopped; }
        if (colorX !== undefined) { this.colorX = colorX; }
        if (colorY !== undefined) { this.colorY = colorY; }
        if (colorZ !== undefined) { this.colorZ = colorZ; }
        if (drawShapes !== undefined) { this.drawShapes = drawShapes; }
        if (drawJoints !== undefined) { this.drawJoints = drawJoints; }
        if (drawConnectors !== undefined) { this.drawConnectors = drawConnectors; }
        if (updatable !== undefined) { this.updatable = updatable; }
    }
    /**
     * How far a joint's axis reaches to each side, and how long the axes of a connector are, in
     * model units. Left out, it follows the length of the links.
     * @default undefined
     * @optional true
     * @minimum 0
     * @exclusiveMinimum true
     * @maximum Infinity
     * @step 0.1
     */
    markSize?: number | undefined;
    /**
     * The width of the link lines, a hundredth of it in model units. Left out, it follows the
     * length of the links.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    linkWidth?: number | undefined;
    /**
     * The width of the lines of the joints and connectors, measured like `linkWidth`. Left out, it
     * follows the length of the links.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    markWidth?: number | undefined;
    /**
     * Color of the lines that stand for the links.
     * @default #7d8fa3
     */
    colorLinks?: Base.Color | undefined = "#7d8fa3";
    /**
     * Color of the axes and marks of the joints.
     * @default #f0a020
     */
    colorJoints?: Base.Color | undefined = "#f0a020";
    /**
     * Color of the axis and mark of a joint that a limit keeps from moving as far as it is asked, or that
     * turns faster than it can.
     * @default #ff1744
     */
    colorStopped?: Base.Color | undefined = "#ff1744";
    /**
     * Color of the X axis of the connectors.
     * @default #ff5a5f
     */
    colorX?: Base.Color | undefined = "#ff5a5f";
    /**
     * Color of the Y axis of the connectors.
     * @default #5ad469
     */
    colorY?: Base.Color | undefined = "#5ad469";
    /**
     * Color of the Z axis of the connectors.
     * @default #4d9dff
     */
    colorZ?: Base.Color | undefined = "#4d9dff";
    /**
     * Whether a link that has a shape is drawn with it. Until the file of the shape is loaded, and
     * when it cannot be, the link is drawn with lines.
     * @default true
     */
    drawShapes?: boolean | undefined = true;
    /**
     * Whether to draw the axes and marks of the joints.
     * @default true
     */
    drawJoints?: boolean | undefined = true;
    /**
     * Whether to draw the axes of the connectors.
     * @default true
     */
    drawConnectors?: boolean | undefined = true;
    /**
     * When true, handing the drawn pose back as `babylonMesh` moves it in place instead of drawing a new
     * one.
     * @default false
     */
    updatable?: boolean | undefined = false;
}
/**
 * Feeds `draw.optionsCollisions`: how what a collision check found is drawn, the bodies in the color of
 * a warning, the outlines along which they cross, a line between those that are only near, and labels.
 * @beta
 */
export class DrawCollisionsOptions {
    constructor(colorTouching?: Base.Color, colorNear?: Base.Color, opacity?: number, lineWidth?: number, labelSize?: number, drawBodies?: boolean, drawLines?: boolean, drawLabels?: boolean) {
        if (colorTouching !== undefined) { this.colorTouching = colorTouching; }
        if (colorNear !== undefined) { this.colorNear = colorNear; }
        if (opacity !== undefined) { this.opacity = opacity; }
        if (lineWidth !== undefined) { this.lineWidth = lineWidth; }
        if (labelSize !== undefined) { this.labelSize = labelSize; }
        if (drawBodies !== undefined) { this.drawBodies = drawBodies; }
        if (drawLines !== undefined) { this.drawLines = drawLines; }
        if (drawLabels !== undefined) { this.drawLabels = drawLabels; }
    }
    /**
     * Color of the bodies that touch and of their label. The outline where they cross has it when
     * `drawBodies` is off; over colored bodies it is black or white.
     * @default #ff1744
     */
    colorTouching?: Base.Color | undefined = "#ff1744";
    /**
     * Color of the bodies that are only near each other and of their label. The line between them is
     * black or white, or this color when `drawBodies` is off.
     * @default #ffc400
     */
    colorNear?: Base.Color | undefined = "#ffc400";
    /**
     * How much of a body its warning color covers: 1 hides the body under it.
     * @default 0.6
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    opacity?: number | undefined = 0.6;
    /**
     * The width of those lines, a hundredth of it in model units. Left out, it follows the length
     * of the links.
     * @default undefined
     * @optional true
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    lineWidth?: number | undefined;
    /**
     * The size of the labels, in pixels.
     * @default 13
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    labelSize?: number | undefined = 13;
    /**
     * Whether to lay the warning color over the bodies.
     * @default true
     */
    drawBodies?: boolean | undefined = true;
    /**
     * Whether to draw the outlines where bodies cross and the lines between those that are near.
     * @default true
     */
    drawLines?: boolean | undefined = true;
    /**
     * Whether to write how near two bodies are beside them. Labels are tags, so they show where the page
     * shows those.
     * @default true
     */
    drawLabels?: boolean | undefined = true;
}
/**
 * How the meshes of a recipe, as `manifold.recipes.meshes` gives them, are drawn: the tag
 * naming an element, when a mesh placed many times becomes instances, the size of a merged
 * batch, and the look of roots without a color.
 */
export class DrawRecipeMeshesOptions {
    constructor(elementKey?: string, instancing?: boolean, minInstances?: number, maxBatchVertices?: number, defaultColour?: Base.Color, defaultOpacity?: number, metallic?: number, roughness?: number) {
        if (elementKey !== undefined) { this.elementKey = elementKey; }
        if (instancing !== undefined) { this.instancing = instancing; }
        if (minInstances !== undefined) { this.minInstances = minInstances; }
        if (maxBatchVertices !== undefined) { this.maxBatchVertices = maxBatchVertices; }
        if (defaultColour !== undefined) { this.defaultColour = defaultColour; }
        if (defaultOpacity !== undefined) { this.defaultOpacity = defaultOpacity; }
        if (metallic !== undefined) { this.metallic = metallic; }
        if (roughness !== undefined) { this.roughness = roughness; }
    }
    /**
     * The tag whose value names an element, so the roots sharing it show, hide, color and pick
     * as one.
     * @default globalId
     */
    elementKey?: string | undefined = "globalId";
    /**
     * When true, a mesh placed often enough by matrices that only turn and move is drawn as
     * instances, one draw call for all of them.
     * @default true
     */
    instancing?: boolean | undefined = true;
    /**
     * How many such placements of one mesh make it instances.
     * @default 2
     * @minimum 2
     * @maximum Infinity
     * @step 1
     */
    minInstances?: number | undefined = 2;
    /**
     * The most vertices one merged batch holds; more start another batch.
     * @default 1000000
     * @minimum 1
     * @maximum Infinity
     * @step 1000
     */
    maxBatchVertices?: number | undefined = 1000000;
    /**
     * The color of a root whose tag has no `rgba`.
     * @default #cccccc
     */
    defaultColour?: Base.Color | undefined = "#cccccc";
    /**
     * The opacity of such a root, from 0 to 1.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    defaultOpacity?: number | undefined = 1;
    /**
     * How metallic every surface is, from 0 to 1.
     * @default 0
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    metallic?: number | undefined = 0;
    /**
     * How rough every surface is, from 0 to 1.
     * @default 0.8
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    roughness?: number | undefined = 0.8;
}

/**
 * Elements of a drawn recipe to show or hide, by the values of their element tag.
 */
export class RecipeElementsVisibilityDto<T> {
    constructor(drawn?: T, keys?: string[], visible?: boolean) {
        if (drawn !== undefined) { this.drawn = drawn; }
        if (keys !== undefined) { this.keys = keys; }
        if (visible !== undefined) { this.visible = visible; }
    }
    /**
     * The drawn recipe, as drawing its meshes returned it.
     * @default undefined
     */
    drawn!: T;
    /**
     * The elements, by the values of their element tag, such as global ids.
     * @default undefined
     */
    keys!: string[];
    /**
     * Whether they are shown.
     * @default true
     */
    visible?: boolean | undefined = true;
}

/**
 * Elements of a drawn recipe to show in one color, or to give back their own, by the values
 * of their element tag.
 */
export class RecipeElementsColourDto<T> {
    constructor(drawn?: T, keys?: string[], colour?: Base.Color, opacity?: number) {
        if (drawn !== undefined) { this.drawn = drawn; }
        if (keys !== undefined) { this.keys = keys; }
        if (colour !== undefined) { this.colour = colour; }
        if (opacity !== undefined) { this.opacity = opacity; }
    }
    /**
     * The drawn recipe, as drawing its meshes returned it.
     * @default undefined
     */
    drawn!: T;
    /**
     * The elements, by the values of their element tag, such as global ids.
     * @default undefined
     */
    keys!: string[];
    /**
     * The color to show them in; left out, each takes its own color back.
     * @default undefined
     * @optional true
     */
    colour?: Base.Color | undefined;
    /**
     * The opacity that color is shown with, from 0 to 1; it shows only in an element drawn
     * see-through already.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    opacity?: number | undefined = 1;
}

/**
 * What a pick hit in a drawn recipe: the mesh, and the triangle or the instance the engine
 * reports for it.
 */
export class RecipeElementPickDto<T, M> {
    constructor(drawn?: T, mesh?: M, triangle?: number, instance?: number) {
        if (drawn !== undefined) { this.drawn = drawn; }
        if (mesh !== undefined) { this.mesh = mesh; }
        if (triangle !== undefined) { this.triangle = triangle; }
        if (instance !== undefined) { this.instance = instance; }
    }
    /**
     * The drawn recipe, as drawing its meshes returned it.
     * @default undefined
     */
    drawn!: T;
    /**
     * The mesh the pick hit.
     * @default undefined
     */
    mesh!: M;
    /**
     * The triangle the pick hit, which the engine reports for a merged batch.
     * @default undefined
     * @optional true
     */
    triangle?: number | undefined;
    /**
     * The instance the pick hit, which the engine reports for instances.
     * @default undefined
     * @optional true
     */
    instance?: number | undefined;
}

/**
 * The kind of geometry a draw call detected, in singular and plural forms - point, line, node,
 * polyline, Verb curve and surface, JSCAD mesh, and so on. Written onto a drawn object so that
 * handing it back finds the handler that made it, and readable so you can tell what a handle
 * refers to when updating or disposing it.
 *
 * The values are strings rather than ordinals, and the membership is the same in every renderer.
 * As ordinals they were neither: the three renderers listed different kinds, so the same number
 * meant a Manifold solid in one and a list of OCCT shapes in another, and a value written by one
 * renderer read as a different kind in the next. A string says what it is wherever it is read.
 */
export enum drawingTypes {
    point = "point",
    points = "points",
    line = "line",
    lines = "lines",
    node = "node",
    nodes = "nodes",
    polyline = "polyline",
    polylines = "polylines",
    frame = "frame",
    frames = "frames",
    mechanismPose = "mechanismPose",
    collisionReport = "collisionReport",
    verbCurve = "verbCurve",
    verbCurves = "verbCurves",
    verbSurface = "verbSurface",
    verbSurfaces = "verbSurfaces",
    jscadMesh = "jscadMesh",
    jscadMeshes = "jscadMeshes",
    jscadPath = "jscadPath",
    jscadPaths = "jscadPaths",
    occt = "occt",
    occtShapes = "occtShapes",
    manifold = "manifold",
    indexedMesh = "indexedMesh",
    recipeMeshes = "recipeMeshes",
    tag = "tag",
    tags = "tags",
    occtDocument = "occtDocument",
    occtAnnotations = "occtAnnotations",
    occtHatchedSection = "occtHatchedSection",
}
/**
 * The look `bitbybit.draw` gives what a script draws without options of its own, set once on the
 * context, typically by an app from its settings. Each kind's built-in defaults fill what is not
 * given here, and options a script passes to a draw call are used as they are.
 */
export interface DrawDefaults {
    /**
     * Defaults for OpenCascade shapes, in the fields `draw.optionsOcctShape` takes.
     */
    occt?: Partial<DrawOcctShapeOptions> | undefined;
    /**
     * Defaults for Manifold solids, meshes and cross sections.
     */
    manifold?: Partial<DrawManifoldOrCrossSectionOptions> | undefined;
    /**
     * Defaults for JSCAD meshes.
     */
    jscad?: Partial<DrawBasicGeometryOptions> | undefined;
    /**
     * Defaults for lines, polylines and curves.
     */
    lines?: Partial<DrawBasicGeometryOptions> | undefined;
    /**
     * How metallic the materials made from a face or back face color are, from 0 to 1; 1 when
     * not given.
     */
    metallic?: number | undefined;
    /**
     * How rough those materials are, from 0 for a mirror to 1 for chalk; 0.6 when not given.
     */
    roughness?: number | undefined;
}
