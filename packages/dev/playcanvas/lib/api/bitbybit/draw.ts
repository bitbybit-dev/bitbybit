import * as pc from "playcanvas";
import type { Look, Tag } from "@bitbybit-dev/core";
import { DrawCore, LiveBodies, LiveDrawings, checkDrawableMesh, documentDrawOptionsOf, hatchedSectionDrawOptionsOf, isSheetDrawOptions, sheetDrawOptionsOf, asShapesWithAppearance } from "@bitbybit-dev/core";
import * as Inputs from "../inputs";
import type { Base } from "@bitbybit-dev/core/lib/api/inputs/base-inputs";
import type { Context } from "../context";
import type { DrawHelper } from "../draw-helper";
import { watchEntity } from "../live-drawing-scene";
import { GEOMETRY_DEFAULTS, DEFAULT_COLORS, MECHANISM_LINE_WIDTHS } from "../constants";
import { PlayCanvasSceneControls } from "./scene-controls";
import { messageOf, resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../resolved-inputs";
import { CHANNEL_MAX, HEXADECIMAL } from "@bitbybit-dev/core/lib/api/draw-numbers.constants";
import type * as Models from "@bitbybit-dev/core/lib/api/models";

type BitByBitEntity = Inputs.Draw.BitByBitEntity;

interface TextureTransformData {
    uScale: number;
    vScale: number;
    uOffset: number;
    vOffset: number;
    wAng: number;
    invertZ: boolean;
}

type TextureWithTransform = pc.Texture & { _bitbybitTransform?: TextureTransformData };
type TextureMapSlot = "diffuseMap" | "normalMap" | "emissiveMap" | "metalnessMap" | "aoMap";

type StillDrawing = Inputs.Draw.DrawAny<pc.Entity> & { options?: Inputs.Draw.DrawOptions | undefined };

/**
 * Drawing anything into the scene: kernel shapes, points, lines, polylines, frames, curves, meshes
 * and tags all go through `drawAnyAsync`, which picks the right renderer for the entity and returns
 * the drawn object. The `options` methods build the drawing options with defaults for each kind of
 * entity, `createPBRMaterial` and `createTexture` make materials for the face slots, and a drawn
 * object can be redrawn in place by passing it back. `look` makes looks of the texture library's
 * material presets and dresses shapes in them.
 */
export class Draw extends DrawCore {
    private defaultBasicOptions = new Inputs.Draw.DrawBasicGeometryOptions();
    private defaultPolylineOptions: Inputs.Draw.DrawBasicGeometryOptions = {
        ...new Inputs.Draw.DrawBasicGeometryOptions(),
        size: GEOMETRY_DEFAULTS.LINE_WIDTH,
        colours: DEFAULT_COLORS.POLYLINE,
    };
    private defaultFrameOptions = new Inputs.Draw.DrawFrameOptions();
    private defaultMechanismOptions = new Inputs.Draw.DrawMechanismOptions();
    private defaultCollisionsOptions = new Inputs.Draw.DrawCollisionsOptions();

    /**
     * Looks for shapes: the material presets of the texture library, and shapes dressed in a look so
     * they draw with it.
     */
    public readonly look: Look;
    private readonly liveDrawings: LiveDrawings<pc.Entity>;
    private readonly liveBodies: LiveBodies<pc.Entity>;

    constructor(
        public readonly drawHelper: DrawHelper,
        public readonly context: Context,
        public readonly tag: Tag,
        look: Look,
    ) {
        super();
        this.look = look;
        this.liveBodies = new LiveBodies(context.live, watchEntity);
        this.liveDrawings = new LiveDrawings({
            scene: drawHelper.liveScene, tag, live: context.live,
            kindOf: entity => this.kindOf(entity),
            draw: ({ entity, kind, options, earlier }) => {
                const inputs = { entity, options, group: earlier } as StillDrawing;
                return kind !== undefined && kind in this.syncHandlers() ? this.drawResolved(inputs) : this.drawResolvedAsync(inputs);
            },
            labelsOf: (entity, options) => this.collisionLabelsOf(entity, () => resolveDto(Inputs.Draw.DrawCollisionsOptions, options ?? {}) as Resolved.Draw.DrawCollisionsOptions),
            controlsFor: options => context.view && new PlayCanvasSceneControls(context).create({ ...context.view, ...options }),
        });
    }

    /**
     * Draws any entity the library produces and gives back the drawn object: kernel shapes, design
     * builds, points, lines, polylines, frames, curves, meshes, tags and nodes. A live value, as
     * `time.live` returns it, keeps its drawing up to date by itself.
     *
     * The options are matched to the entity; pass the previous result back in the update slot to
     * redraw in place.
     * @param inputs - The entity to draw, the optional drawing options and the previous result when updating
     * @returns What drawing the entity produces: a scene object for geometry, the tag or tags for a tag, an axis triad for a node; undefined for an empty list
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 10, length: 10, height: 10, center: [0, 0, 0] });
     * const options = bitbybit.draw.optionsOcctShapeSimple({ precision: 0.01, drawFaces: true, faceColour: "#ff0000", drawEdges: true, edgeColour: "#ffffff", edgeWidth: 2, drawTwoSided: true, backFaceColour: "#0000ff", backFaceOpacity: 1 });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: box, options });
     * ```
     */
    async drawAnyAsync<E extends Inputs.Draw.Entity>(
        inputs: Inputs.Draw.DrawAny<pc.Entity, E>,
    ): Promise<Inputs.Draw.Drawn<E, Inputs.Draw.BitByBitEntity>> {
        const { entity, options, group: earlier } = inputs;
        const drawn = this.liveDrawings.isLive(entity, options)
            ? await this.liveDrawings.drawAsync({ entity, options, earlier })
            : await this.drawResolvedAsync(this.withoutLiveDrawing(inputs));
        return drawn as Inputs.Draw.Drawn<E, Inputs.Draw.BitByBitEntity>;
    }

    private cachedSyncHandlers: Record<string, (inputs: StillDrawing) => Inputs.Draw.DrawnEntity> | undefined;

    private syncHandlers(): Record<string, (inputs: StillDrawing) => Inputs.Draw.DrawnEntity> {
        return this.cachedSyncHandlers ??= {
            line: (i) => this.handleLine(i),
            point: (i) => this.handlePoint(i),
            jscadPath: (i) => this.handleJscadPath(i),
            polyline: (i) => this.handlePolyline(i),
            frame: (i) => this.handleFrames(i),
            mechanismPose: (i) => this.handleMechanismPose(i),
            collisionReport: (i) => this.handleCollisionReport(i),
            verbCurve: (i) => this.handleVerbCurve(i),
            verbSurface: (i) => this.handleVerbSurface(i),
            jscadPaths: (i) => this.handleJscadPaths(i),
            polylines: (i) => this.handlePolylines(i),
            frames: (i) => this.handleFrames(i),
            lines: (i) => this.handleLines(i),
            points: (i) => this.handlePoints(i),
            verbCurves: (i) => this.handleVerbCurves(i),
            verbSurfaces: (i) => this.handleVerbSurfaces(i),
            tag: (i) => this.handleTag(i),
            tags: (i) => this.handleTags(i),
        };
    }

    private cachedAsyncHandlers: Record<string, (inputs: StillDrawing, entity: unknown) => Promise<Inputs.Draw.DrawnEntity>> | undefined;

    private asyncHandlers(): Record<string, (inputs: StillDrawing, entity: unknown) => Promise<Inputs.Draw.DrawnEntity>> {
        return this.cachedAsyncHandlers ??= {
            jscadMesh: (i, e) => this.detectJscadMesh(e) ? this.handleJscadMesh(i, e) : Promise.resolve(undefined),
            occtShape: (i) => this.handleOcctShape(i),
            occtShapes: (i) => this.handleOcctShapes(i),
            occtShapeWithAppearance: (i) => this.handleShapeWithAppearance(i),
            occtShapesWithAppearance: (i) => this.handleShapesWithAppearance(i),
            occtMixedShapes: (i) => this.handleShapesWithAppearance(i),
            designBuild: (i) => this.handleDesignBuild(i),
            occtDocument: (i) => this.handleAsync(i, new Inputs.Draw.DrawOcctDocumentOptions(), (options) => this.drawHelper.drawDocument(i.entity as Inputs.OCCT.TDocStdDocumentPointer, documentDrawOptionsOf(this.occtOptions({}), options, Inputs.Draw)), Inputs.Draw.drawingTypes.occtDocument),
            documentAnnotations: (i) => this.handleAsync(i, new Inputs.Draw.DrawOcctDocumentOptions(), (options) => Promise.resolve(this.drawHelper.drawDocumentAnnotations(i.entity as Models.OCCT.DocumentAnnotations, documentDrawOptionsOf(this.occtOptions({}), options, Inputs.Draw))), Inputs.Draw.drawingTypes.occtAnnotations),
            hatchedSection: (i) => this.handleAsync(i, new Inputs.Draw.DrawHatchedSectionOptions(), (options) => Promise.resolve(this.drawHelper.drawHatchedSection(i.entity as Models.OCCT.HatchedSection<Inputs.OCCT.TopoDSShapePointer>, hatchedSectionDrawOptionsOf(this.occtOptions({}), options, Inputs.Draw))), Inputs.Draw.drawingTypes.occtHatchedSection),
            jscadMeshes: (i, e) => this.detectJscadMeshes(e) ? this.handleJscadMeshes(i, e) : Promise.resolve(undefined),
            manifoldShape: (i) => this.handleManifoldShape(i),
            manifoldShapes: (i) => this.handleManifoldShapes(i),
            decomposedMeshes: (i) => this.handleDecomposedMeshes(i),
            decomposedMesh: (i) => this.handleDecomposedMeshShape(i),
            manifoldMesh: (i) => this.handleManifoldMesh(i),
            manifoldMeshes: (i) => this.handleManifoldMeshes(i),
            indexedMesh: (i) => this.handleIndexedMesh(i),
            indexedMeshes: (i) => this.handleIndexedMeshes(i),
            recipeMeshes: (i) => this.handleRecipeMeshes(i),
        };
    }

    /**
     * Every branch of the asynchronous dispatch, typed as what it can actually produce.
     *
     * A package that adds entity kinds overrides this rather than the public signature: two
     * unresolved conditional types over the same `E` have no provable relation to each other, so a
     * narrower override of `drawAnyAsync` cannot typecheck however correct it is.
     * @ignore true
     */
    protected async drawResolvedAsync(inputs: StillDrawing): Promise<Inputs.Draw.DrawnEntity> {
        if (!this.isValidDrawInput(inputs.entity)) {
            return Promise.resolve(undefined);
        }
        
        const entity = inputs.entity;
        const handlers = this.asyncHandlers();
        const kind = this.resolveDrawableKind(entity, "async", (k) => k in handlers);
        if (kind) {
            return handlers[kind]!(inputs, entity);
        }
        const drawn = this.drawResolved(inputs);
        await this.drawHelper.mechanismShapesArrived(drawn);
        return drawn;
    }

    private handleDecomposedMeshShape(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawOcctShapeOptions(), async (options) => {
            const decomposedMesh = inputs.entity as Inputs.OCCT.DecomposedMeshDto;
            const merged = this.drawHelper.withSurfaceAnalysisRange(this.occtOptions(options), [decomposedMesh]);
            return this.drawHelper.keepSurfaceAnalysisRange(await this.drawHelper.handleDecomposedMesh(merged, decomposedMesh, merged), merged);
        }, Inputs.Draw.drawingTypes.occt);
    }

    private handleDecomposedMeshes(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawOcctShapeOptions(), async (options) => {
            const decomposedMeshes = inputs.entity as Inputs.OCCT.DecomposedMeshDto[];
            const merged = this.drawHelper.withSurfaceAnalysisRange(this.occtOptions(options), decomposedMeshes);
            if (merged.drawFaces) {
                decomposedMeshes.forEach(checkDrawableMesh);
            }
            const drawn = await Promise.all(decomposedMeshes.map(dm => this.drawHelper.handleDecomposedMesh(
                merged, dm, merged)));
            const container = new pc.Entity("decomposedMeshesContainer");
            const scene = drawn.find(entity => entity)?.parent;
            if (scene) { scene.addChild(container); }
            drawn.forEach(entity => { if (entity) { container.addChild(entity); } });
            return this.drawHelper.keepSurfaceAnalysisRange(container, merged);
        }, Inputs.Draw.drawingTypes.occtShapes);
    }

    /**
     * Draws an entity that needs no kernel work into the scene right away and gives back the drawn
     * object: points, lines, polylines, frames, tags and nodes.
     *
     * Kernel shapes from OCCT, JSCAD and Manifold must go through `drawAnyAsync`, which waits for
     * the kernel to mesh them.
     * @param inputs - The entity to draw, the optional drawing options and the previous result when updating
     * @returns What drawing the entity produces: a scene object for geometry, the tag or tags for a tag, an axis triad for a node; undefined for an empty list
     * @group draw sync
     * @shortname draw sync
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsSimple({ colours: "#00ff00", size: 0.5, opacity: 1, updatable: false, hidden: false, drawTwoSided: true, backFaceColour: "#0000ff", backFaceOpacity: 1, colorMapStrategy: Bit.Inputs.Base.colorMapStrategyEnum.lastColorRemainder, arrowSize: 0, arrowAngle: 15 });
     * const drawn = bitbybit.draw.drawAny({ entity: [[0, 0, 0], [5, 5, 5], [10, 0, 0]], options });
     * ```
     */
    drawAny<E extends Inputs.Draw.Entity>(
        inputs: Inputs.Draw.DrawAny<pc.Entity, E>,
    ): Inputs.Draw.Drawn<E, Inputs.Draw.BitByBitEntity> {
        const { entity, options, group: earlier } = inputs;
        const drawn = this.liveDrawings.isLive(entity, options)
            ? this.liveDrawings.draw({ entity, options, earlier })
            : this.drawResolved(this.withoutLiveDrawing(inputs));
        return drawn as Inputs.Draw.Drawn<E, Inputs.Draw.BitByBitEntity>;
    }

    private withoutLiveDrawing(inputs: StillDrawing): StillDrawing {
        return this.liveDrawings.replace(inputs.group) ? { ...inputs, group: undefined } : inputs;
    }

    private kindOf(entity: unknown): string | undefined {
        return this.resolveDrawableKind(entity, "async", kind => kind in this.asyncHandlers())
            ?? this.resolveDrawableKind(entity, "sync", kind => kind in this.syncHandlers());
    }

    /**
     * Every branch of the synchronous dispatch, typed as what it can actually produce. Overridden
     * instead of the public signature, for the reason given on its asynchronous twin.
     * @ignore true
     */
    protected drawResolved(inputs: StillDrawing): Inputs.Draw.DrawnEntity {
        if (!this.isValidDrawInput(inputs.entity)) {
            return undefined;
        }
        
        let result;
        const entity = inputs.entity;
        if (!inputs.group && !(inputs.entity instanceof pc.Entity)) {
            const handlers = this.syncHandlers();
            const kind = this.resolveDrawableKind(entity, "sync", (k) => k in handlers);
            if (kind) {
                result = handlers[kind]!(inputs);
            }
        } else {
            result = this.updateAny(inputs);
        }
        return result;
    }

    /**
     * Builds drawing options for points, lines, polylines, curves, surfaces and JSCAD meshes:
     * colors, size, opacity, two-sided rendering and arrow heads on lines, with defaults for what
     * is left out.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname simple
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsSimple({ colours: "#ff0000", size: 2, opacity: 1, updatable: false, hidden: false, drawTwoSided: true, backFaceColour: "#0000ff", backFaceOpacity: 1, colorMapStrategy: Bit.Inputs.Base.colorMapStrategyEnum.lastColorRemainder, arrowSize: 0, arrowAngle: 15 });
     * ```
     */
    optionsSimple(inputs: Inputs.Draw.DrawBasicGeometryOptions): Inputs.Draw.DrawBasicGeometryOptions {
        return resolveDto(Inputs.Draw.DrawBasicGeometryOptions, inputs);
    }

    /**
     * Builds drawing options for frames: how long the axes are and their colors, whether the small
     * grid in the frame's plane is drawn and in which color, the line width and whether the frame
     * can be redrawn in place, with defaults for what is left out.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname frame
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsFrame({ size: 2, colorX: "#ff0000", colorY: "#00ff00", colorZ: "#0000ff", drawPlane: true, colorPlane: "#808080", lineWidth: 2, updatable: false });
     * const drawn = bitbybit.draw.drawAny({ entity: bitbybit.frame.world(), options });
     * ```
     */
    optionsFrame(inputs: Inputs.Draw.DrawFrameOptions): Inputs.Draw.DrawFrameOptions {
        return resolveDto(Inputs.Draw.DrawFrameOptions, inputs);
    }

    /**
     * Builds drawing options for a mechanism's pose: how long and wide its marks are, the colors of its
     * links, joints and connectors, which of them are drawn and whether the drawing can be moved in
     * place, with defaults for what is left out.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname mechanism
     * @beta
     * @example
     * ```typescript
     * const { mechanisms } = bitbybit.simulation;
     * const hinge = mechanisms.joint({ name: "hinge", child: "arm", frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });
     * const tip = mechanisms.connector({ name: "tip", link: "arm", frame: { origin: [5, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });
     * const mechanism = mechanisms.create({ joints: [hinge], connectors: [tip] });
     * const options = bitbybit.draw.optionsMechanism({ colorLinks: "#7d8fa3", colorJoints: "#f0a020", updatable: true });
     * const drawn = bitbybit.draw.drawAny({ entity: mechanisms.pose({ mechanism, values: [30] }), options });
     * ```
     */
    optionsMechanism(inputs: Inputs.Draw.DrawMechanismOptions): Inputs.Draw.DrawMechanismOptions {
        return resolveDto(Inputs.Draw.DrawMechanismOptions, inputs);
    }

    /**
     * Builds drawing options for what a collision check found: the colors of what touches and of what is
     * near, and whether the bodies, the lines and the labels are drawn, with defaults for what is left
     * out.
     *
     * Pass the drawn report back in the update slot to show the next one in its place.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname collisions
     * @beta
     * @example
     * ```typescript
     * const { collisions, mechanisms, robots } = bitbybit.simulation;
     * const pose = mechanisms.pose({ mechanism: robots.universalRobots({ shapes: true }), values: [0, -90, 160, 0, 0, 0] });
     * const report = await collisions.check({ poses: [pose], distance: 0.02 });
     * const options = bitbybit.draw.optionsCollisions({ colorTouching: "#ff1744", opacity: 0.5 });
     * const drawn = bitbybit.draw.drawAny({ entity: report, options });
     * ```
     */
    optionsCollisions(inputs: Inputs.Draw.DrawCollisionsOptions): Inputs.Draw.DrawCollisionsOptions {
        return resolveDto(Inputs.Draw.DrawCollisionsOptions, inputs);
    }

    /**
     * Moves a drawn object along with one link of a mechanism, as if it were fastened to it.
     *
     * Draw the object once, where the link is modelled, then call this for each new pose, or once with a
     * live pose. The object is moved, not drawn again, in the space of its parent.
     * @param inputs - The drawn object, the name of the link and the pose
     * @returns The same object, standing where the link stands
     * @group mechanism
     * @shortname move with link
     * @beta
     * @example
     * ```typescript
     * const { mechanisms } = bitbybit.simulation;
     * const hinge = mechanisms.joint({ name: "hinge", child: "arm", frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });
     * const mechanism = mechanisms.create({ joints: [hinge] });
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 5, length: 1, height: 1, center: [2.5, 0, 0] });
     * const body = await bitbybit.draw.drawAnyAsync({ entity: box });
     * bitbybit.draw.moveWithLink({ body, link: "arm", pose: mechanisms.pose({ mechanism, values: [30] }) });
     * ```
     */
    moveWithLink(inputs: Inputs.Simulation.MoveWithLinkDto<pc.Entity>): pc.Entity {
        const { body, link, pose } = inputs;
        this.liveBodies.move(body, pose, now => { this.drawHelper.moveWithLink(body, this.linkMatrix({ body, link, pose: now })); });
        return body;
    }

    /**
     * Builds the full drawing options for OCCT shapes: meshing precision, face, edge and vertex
     * colors and sizes, index labels, arrows on edges, two-sided rendering, iso curves, a surface
     * analysis coloring the faces and the triangulation cache, with defaults for what is left out.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname occt shape
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsOcctShape({ faceOpacity: 1, edgeOpacity: 1, edgeColour: "#ffffff", faceColour: "#ff0000", edgeWidth: 2, drawEdges: true, drawFaces: true, drawVertices: false, vertexColour: "#ff00ff", vertexSize: 0.03, precision: 0.01, drawEdgeIndexes: false, edgeIndexHeight: 0.06, edgeIndexColour: "#ff00ff", drawFaceIndexes: false, faceIndexHeight: 0.06, faceIndexColour: "#0000ff", drawTwoSided: true, backFaceColour: "#0000ff", backFaceOpacity: 1, edgeArrowSize: 0, edgeArrowAngle: 15, keepMeshData: false, allowQualityDecrease: true, forceFaceDeflection: false, drawIsoCurves: true, isoCurvesU: 5, isoCurvesV: 5, isoCurvesColour: "#808080", surfaceAnalysis: Bit.Inputs.OCCT.surfaceAnalysisEnum.gaussian, draftDirection: [0, 1, 0] });
     * ```
     */
    optionsOcctShape(inputs: Inputs.Draw.DrawOcctShapeOptions): Inputs.Draw.DrawOcctShapeOptions {
        return resolveDto(Inputs.Draw.DrawOcctShapeOptions, inputs);
    }

    /**
     * Builds the drawing options for a sheet metal part, as an `occt.fabrication.sheetMetal` operation returns it:
     * a color for each kind of face, the edges' color and width, the edges where bends meet regions,
     * and the bend lines when asked, with defaults for what is left out.
     *
     * Drawn with them, a part shows the looks `occt.fabrication.sheetMetal.colorByKind` gives it.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname occt sheet
     * @beta
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsOcctSheet({ bendColour: "#7f9cc0", drawBendLines: true, bendLineKind: Bit.Inputs.OCCT.sheetMetalBendLineEnum.insideCenter });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: bracket, options });
     * ```
     */
    optionsOcctSheet(inputs: Inputs.Draw.DrawOcctSheetOptions): Inputs.Draw.DrawOcctSheetOptions {
        return resolveDto(Inputs.Draw.DrawOcctSheetOptions, inputs);
    }

    /**
     * Builds the drawing options for an assembly document, as `occt.assembly.manager.loadStepToDoc`
     * returns it: how it turns, how finely it is meshed, and whether its edges and its dimensions,
     * tolerances and datums are drawn, with defaults for what is left out.
     *
     * Faces show the document's own colors, an uncolored part grey; the annotations
     * `occt.assembly.query.getDocumentAnnotations` reads take these options too.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group document options
     * @shortname occt document
     * @beta
     * @example
     * ```typescript
     * const document = await bitbybit.occt.assembly.manager.loadStepToDoc({ stepData });
     * const meshing = bitbybit.draw.optionsMeshing({ precision: 0.05 });
     * const annotations = bitbybit.draw.optionsAnnotations({ annotationColour: "#0047ab", annotationsFilled: true });
     * const options = bitbybit.draw.optionsOcctDocument({ upAxis: Bit.Inputs.Base.upAxisConversionEnum.zUpToYUp, meshing, drawAnnotations: true, annotations });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: document, options });
     * ```
     */
    optionsOcctDocument(inputs: Inputs.Draw.DrawOcctDocumentOptions): Inputs.Draw.DrawOcctDocumentOptions {
        return resolveDto(Inputs.Draw.DrawOcctDocumentOptions, inputs);
    }

    /**
     * Builds how finely an assembly document is meshed for drawing, for the `meshing` of
     * `optionsOcctDocument`, with defaults for what is left out.
     * @param inputs - The meshing settings to start from
     * @returns The meshing settings
     * @group document options
     * @shortname meshing
     * @beta
     * @example
     * ```typescript
     * const meshing = bitbybit.draw.optionsMeshing({ precision: 0.05, angularDeflection: 0.3 });
     * const options = bitbybit.draw.optionsOcctDocument({ meshing });
     * ```
     */
    optionsMeshing(inputs: Inputs.Draw.DrawMeshingOptions): Inputs.Draw.DrawMeshingOptions {
        return resolveDto(Inputs.Draw.DrawMeshingOptions, inputs);
    }

    /**
     * Builds the color, width and opacity of the edge lines, for the `edges` of
     * `optionsOcctDocument` and `optionsHatchedSection`, with defaults for what is left out.
     * @param inputs - The edge settings to start from
     * @returns The edge settings
     * @group document options
     * @shortname edges
     * @beta
     * @example
     * ```typescript
     * const edges = bitbybit.draw.optionsEdges({ edgeColour: "#333333", edgeWidth: 1, edgeOpacity: 1 });
     * const options = bitbybit.draw.optionsOcctDocument({ drawEdges: true, edges });
     * ```
     */
    optionsEdges(inputs: Inputs.Draw.DrawEdgesOptions): Inputs.Draw.DrawEdgesOptions {
        return resolveDto(Inputs.Draw.DrawEdgesOptions, inputs);
    }

    /**
     * Builds which of a document's dimensions, tolerances and datums are drawn and how, for the
     * `annotations` of `optionsOcctDocument`, with defaults for what is left out.
     * @param inputs - The annotation settings to start from
     * @returns The annotation settings
     * @group document options
     * @shortname annotations
     * @beta
     * @example
     * ```typescript
     * const annotations = bitbybit.draw.optionsAnnotations({ annotationsView: "FRONT", annotationColour: "#0047ab", annotationWidth: 2, annotationsFilled: true });
     * const options = bitbybit.draw.optionsOcctDocument({ drawAnnotations: true, annotations });
     * ```
     */
    optionsAnnotations(inputs: Inputs.Draw.DrawAnnotationsOptions): Inputs.Draw.DrawAnnotationsOptions {
        return resolveDto(Inputs.Draw.DrawAnnotationsOptions, inputs);
    }

    /**
     * Builds the drawing options for a hatched section, as `occt.operations.hatchedSectionByFrame`
     * returns it: the cut faces in `faceColour`, their outlines as `edges` sets them, and the hatch
     * lines in their own color and width, with defaults for what is left out.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group document options
     * @shortname hatched section
     * @beta
     * @example
     * ```typescript
     * const section = await bitbybit.occt.operations.hatchedSectionByFrame({ shapes: [housing], frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });
     * const edges = bitbybit.draw.optionsEdges({ edgeColour: "#000000", edgeWidth: 2 });
     * const options = bitbybit.draw.optionsHatchedSection({ faceColour: "#ffffff", edges, hatchColour: "#000000", hatchWidth: 1 });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: section, options });
     * ```
     */
    optionsHatchedSection(inputs: Inputs.Draw.DrawHatchedSectionOptions): Inputs.Draw.DrawHatchedSectionOptions {
        return resolveDto(Inputs.Draw.DrawHatchedSectionOptions, inputs);
    }

    /**
     * Builds drawing options for the meshes of a recipe, as `manifold.recipes.meshes` gives them:
     * the tag naming an element, the batch size, and the color and surface of roots without a
     * color. PlayCanvas draws every placement into merged batches, instancing left aside.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname recipe meshes draw options
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsRecipeMeshes({ elementKey: "globalId", maxBatchVertices: 1000000, defaultColour: "#cccccc", defaultOpacity: 1, metallic: 0, roughness: 0.8 });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: meshes, options });
     * ```
     */
    optionsRecipeMeshes(inputs: Inputs.Draw.DrawRecipeMeshesOptions): Inputs.Draw.DrawRecipeMeshesOptions {
        return resolveDto(Inputs.Draw.DrawRecipeMeshesOptions, inputs);
    }

    /**
     * Shows or hides elements of a recipe drawn from its meshes, such as one storey's walls, by the
     * values of their element tag, rewriting the triangles of the batches they are in.
     * @param inputs - The drawn recipe, the elements and whether they are shown
     * @group recipe elements
     * @shortname show recipe elements
     * @drawable false
     * @example
     * ```typescript
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: meshes });
     * bitbybit.draw.setRecipeElementsVisible({ drawn, keys: ["2O2Fr$t4X7Zf8NOew3FLOH"], visible: false });
     * ```
     */
    setRecipeElementsVisible(inputs: Inputs.Draw.RecipeElementsVisibilityDto<pc.Entity>): void {
        const resolved = resolveDto(Inputs.Draw.RecipeElementsVisibilityDto, inputs) as Resolved.Draw.RecipeElementsVisibilityDto<pc.Entity>;
        this.drawHelper.setRecipeElementsVisible(resolved);
    }

    /**
     * Shows elements of a recipe drawn from its meshes in one color, such as the ones selected, or
     * with no color gives each its own back, by the values of their element tag.
     * @param inputs - The drawn recipe, the elements, and the color and opacity, or none
     * @group recipe elements
     * @shortname color recipe elements
     * @drawable false
     * @example
     * ```typescript
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: meshes });
     * bitbybit.draw.setRecipeElementsColour({ drawn, keys: ["2O2Fr$t4X7Zf8NOew3FLOH"], colour: "#ffaa00" });
     * bitbybit.draw.setRecipeElementsColour({ drawn, keys: ["2O2Fr$t4X7Zf8NOew3FLOH"] });
     * ```
     */
    setRecipeElementsColour(inputs: Inputs.Draw.RecipeElementsColourDto<pc.Entity>): void {
        const resolved = resolveDto(Inputs.Draw.RecipeElementsColourDto, inputs) as Resolved.Draw.RecipeElementsColourDto<pc.Entity>;
        this.drawHelper.setRecipeElementsColour(resolved);
    }

    /**
     * Gives the element a pick hit in a recipe drawn from its meshes, as the value of its element
     * tag, from the mesh instance hit and the triangle a ray test found in it.
     * @param inputs - The drawn recipe, the mesh instance hit and its triangle
     * @returns The value of the element's tag, or undefined when the pick hit no element of it
     * @group recipe elements
     * @shortname recipe element of pick
     * @drawable false
     * @example
     * ```typescript
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: meshes });
     * const globalId = bitbybit.draw.recipeElementOfPick({ drawn, mesh: meshInstance, triangle });
     * ```
     */
    recipeElementOfPick(inputs: Inputs.Draw.RecipeElementPickDto<pc.Entity, pc.MeshInstance>): string | undefined {
        return this.drawHelper.recipeElementOfPick(inputs);
    }

    /**
     * Creates an image texture from a URL for the texture slots of `createPBRMaterial`, with
     * tiling, offset, rotation and filtering that mean the same in every renderer.
     * @param inputs - The image URL and the tiling, offset, rotation, flip and sampling options
     * @returns The engine's texture
     * @group material
     * @shortname create texture
     * @disposableOutput true
     * @example
     * ```typescript
     * const texture = bitbybit.draw.createTexture({ url: "https://example.com/wood.jpg", name: "wood", uScale: 2, vScale: 2, uOffset: 0, vOffset: 0, wAng: 0, invertY: false, invertZ: false, samplingMode: Bit.Inputs.Draw.samplingModeEnum.trilinear });
     * ```
     */
    createTexture(inputs: Inputs.Draw.GenericTextureDto): pc.Texture {
        const resolved = resolveDto(Inputs.Draw.GenericTextureDto, inputs) as Resolved.Draw.GenericTextureDto;
        const app = this.context.app;
        
        const texture = new pc.Texture(app.graphicsDevice, {
            name: resolved.name,
            addressU: pc.ADDRESS_REPEAT,
            addressV: pc.ADDRESS_REPEAT,
            flipY: !resolved.invertY,
        });
        
        (texture as TextureWithTransform)._bitbybitTransform = {
            uScale: resolved.uScale,
            vScale: resolved.vScale,
            uOffset: resolved.uOffset,
            vOffset: resolved.vOffset,
            wAng: resolved.wAng,
            invertZ: resolved.invertZ,
        };
        
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.onload = () => {
            texture.setSource(image);
            
            switch (resolved.samplingMode) {
                case Inputs.Draw.samplingModeEnum.nearest:
                    texture.minFilter = pc.FILTER_NEAREST;
                    texture.magFilter = pc.FILTER_NEAREST;
                    break;
                case Inputs.Draw.samplingModeEnum.bilinear:
                    texture.minFilter = pc.FILTER_LINEAR;
                    texture.magFilter = pc.FILTER_LINEAR;
                    break;
                case Inputs.Draw.samplingModeEnum.trilinear:
                    texture.minFilter = pc.FILTER_LINEAR_MIPMAP_LINEAR;
                    texture.magFilter = pc.FILTER_LINEAR;
                    break;
            }
        };
        image.src = resolved.url;
        
        return texture;
    }

    /**
     * Creates a physically based material from settings that mean the same in every renderer: base
     * color, metallic and roughness, opacity, emissive glow, the texture slots and the alpha and
     * side options; put it in the `faceMaterial` of the drawing options.
     * @param inputs - The name, colors, metallic and roughness values, opacity, textures and rendering options
     * @returns The engine's material
     * @group material
     * @shortname create pbr material
     * @disposableOutput true
     * @example
     * ```typescript
     * const material = bitbybit.draw.createPBRMaterial({ name: "steel", baseColor: "#c0c0c0", metallic: 1, roughness: 0.4, alpha: 1, emissiveColor: "#000000", emissiveIntensity: 1, zOffset: 0, zOffsetUnits: 0, alphaMode: Bit.Inputs.Draw.alphaModeEnum.opaque, alphaCutoff: 0.5, doubleSided: false, wireframe: false, unlit: false });
     * const options = bitbybit.draw.optionsOcctShapeMaterial({ precision: 0.01, faceMaterial: material, drawEdges: true, edgeColour: "#ffffff", edgeWidth: 2 });
     * ```
     */
    createPBRMaterial(inputs: Inputs.Draw.GenericPBRMaterialDto): pc.StandardMaterial {
        const resolved = resolveDto(Inputs.Draw.GenericPBRMaterialDto, inputs) as Resolved.Draw.GenericPBRMaterialDto;
        const mat = new pc.StandardMaterial();
        mat.name = resolved.name;
        
        const baseColor = this.hexToRgb(resolved.baseColor);
        mat.diffuse = new pc.Color(baseColor.r, baseColor.g, baseColor.b);
        
        mat.metalness = resolved.metallic;
        mat.gloss = 1 - resolved.roughness;
        mat.useMetalness = true;
        mat.opacity = resolved.alpha;
        
        if (resolved.emissiveColor) {
            const emissive = this.hexToRgb(resolved.emissiveColor);
            mat.emissive = new pc.Color(emissive.r, emissive.g, emissive.b);
            mat.emissiveIntensity = resolved.emissiveIntensity;
        }
        
        mat.cull = resolved.doubleSided ? pc.CULLFACE_NONE : pc.CULLFACE_BACK;
        
        if (resolved.zOffset !== 0) {
            mat.depthBias = resolved.zOffset;
            mat.slopeDepthBias = resolved.zOffsetUnits;
        }
        
        if (resolved.baseColorTexture) {
            mat.diffuseMap = resolved.baseColorTexture as pc.Texture;
            this.applyTextureTransform(mat, resolved.baseColorTexture as TextureWithTransform, "diffuseMap");
        }
        if (resolved.metallicRoughnessTexture) {
            mat.metalnessMap = resolved.metallicRoughnessTexture as pc.Texture;
            mat.glossMap = resolved.metallicRoughnessTexture as pc.Texture;
            this.applyTextureTransform(mat, resolved.metallicRoughnessTexture as TextureWithTransform, "metalnessMap");
        }
        if (resolved.normalTexture) {
            mat.normalMap = resolved.normalTexture as pc.Texture;
            this.applyTextureTransform(mat, resolved.normalTexture as TextureWithTransform, "normalMap");
        }
        if (resolved.emissiveTexture) {
            mat.emissiveMap = resolved.emissiveTexture as pc.Texture;
            this.applyTextureTransform(mat, resolved.emissiveTexture as TextureWithTransform, "emissiveMap");
        }
        if (resolved.occlusionTexture) {
            mat.aoMap = resolved.occlusionTexture as pc.Texture;
            this.applyTextureTransform(mat, resolved.occlusionTexture as TextureWithTransform, "aoMap");
        }
        
        switch (resolved.alphaMode) {
            case Inputs.Draw.alphaModeEnum.opaque:
                mat.blendType = pc.BLEND_NONE;
                break;
            case Inputs.Draw.alphaModeEnum.mask:
                mat.blendType = pc.BLEND_NONE;
                mat.alphaTest = resolved.alphaCutoff;
                break;
            case Inputs.Draw.alphaModeEnum.blend:
                mat.blendType = pc.BLEND_NORMAL;
                break;
        }
        
        mat.update();
        return mat;
    }

    private applyTextureTransform(
        mat: pc.StandardMaterial, 
        texture: TextureWithTransform, 
        mapType: TextureMapSlot
    ): void {
        const transform = texture._bitbybitTransform;
        if (!transform) {
            return;
        }

        const propertyMap: Record<string, TextureMapSlot> = {
            "diffuseMap": "diffuseMap",
            "normalMap": "normalMap",
            "emissiveMap": "emissiveMap",
            "metalnessMap": "metalnessMap",
            "aoMap": "aoMap",
        };
        
        const prefix = propertyMap[mapType];
        if (!prefix) {
            return;
        }

        const vScaleMultiplier = transform.invertZ ? -1 : 1;
        mat[`${prefix}Tiling` as const] = new pc.Vec2(
            transform.uScale, 
            transform.vScale * vScaleMultiplier
        );
        
        mat[`${prefix}Offset` as const] = new pc.Vec2(
            transform.uOffset, 
            transform.vOffset
        );
        
        mat[`${prefix}Rotation` as const] = transform.wAng;
    }

    private hexToRgb(hex: string): Inputs.Base.ColorRGB {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        if (result) {
            return {
                r: parseInt(result[1]!, HEXADECIMAL) / CHANNEL_MAX,
                g: parseInt(result[2]!, HEXADECIMAL) / CHANNEL_MAX,
                b: parseInt(result[3]!, HEXADECIMAL) / CHANNEL_MAX
            };
        }
        return { r: 0, g: 0, b: 1 };
    }

    private handleJscadMesh(inputs: StillDrawing, mesh: Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3): Promise<pc.Entity> {
        return this.handleAsync(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawSolidOrPolygonMesh({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                jscadMesh: inputs.group,
                mesh,
            });
        }, Inputs.Draw.drawingTypes.jscadMesh);
    }

    private handleJscadMeshes(inputs: StillDrawing, meshes: (Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3)[]): Promise<pc.Entity> {
        return this.handleAsync(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawSolidOrPolygonMeshes({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                jscadMesh: inputs.group,
                meshes,
            });
        }, Inputs.Draw.drawingTypes.jscadMeshes);
    }

    private handleManifoldShape(inputs: StillDrawing): Promise<pc.Entity | undefined> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), (options) => {
            return this.drawHelper.drawManifoldOrCrossSection({
                ...this.manifoldOptions(options),
                manifoldOrCrossSection: inputs.entity as Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer,
            });
        }, Inputs.Draw.drawingTypes.occt);
    }

    private handleManifoldShapes(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), (options) => {
            return this.drawHelper.drawManifoldsOrCrossSections({
                ...this.manifoldOptions(options),
                manifoldsOrCrossSections: inputs.entity as (Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer)[],
            });
        }, Inputs.Draw.drawingTypes.occt);
    }

    private handleManifoldMesh(inputs: StillDrawing): Promise<pc.Entity | undefined> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), (options) => {
            return Promise.resolve(this.drawHelper.drawManifoldMesh(inputs.entity as Inputs.Manifold.DecomposedManifoldMeshDto, this.manifoldOptions(options)));
        }, Inputs.Draw.drawingTypes.manifold);
    }

    private handleManifoldMeshes(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), (options) => {
            return Promise.resolve(this.drawHelper.drawManifoldMeshes(inputs.entity as Inputs.Manifold.DecomposedManifoldMeshDto[], this.manifoldOptions(options)));
        }, Inputs.Draw.drawingTypes.manifold);
    }

    private handleIndexedMesh(inputs: StillDrawing): Promise<pc.Entity | undefined> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), (options) => {
            return Promise.resolve(this.drawHelper.drawIndexedMesh(inputs.entity as Inputs.Base.IndexedMesh, this.manifoldOptions(options)));
        }, Inputs.Draw.drawingTypes.indexedMesh);
    }

    private handleIndexedMeshes(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), (options) => {
            return Promise.resolve(this.drawHelper.drawIndexedMeshes(inputs.entity as Inputs.Base.IndexedMesh[], this.manifoldOptions(options)));
        }, Inputs.Draw.drawingTypes.indexedMesh);
    }

    private handleRecipeMeshes(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawRecipeMeshesOptions(), (options) => {
            return Promise.resolve(this.drawHelper.drawRecipeMeshes(inputs.entity as Inputs.Manifold.RecipeMeshesDto, options as Inputs.Draw.DrawRecipeMeshesOptions));
        }, Inputs.Draw.drawingTypes.recipeMeshes);
    }

    private handleOcctShape(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawOcctShapeOptions(), (options) => {
            return this.drawHelper.drawShape({
                ...this.occtOptions(options),
                shape: inputs.entity as Inputs.OCCT.TopoDSShapePointer,
            });
        }, Inputs.Draw.drawingTypes.occt);
    }

    private handleShapeWithAppearance(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawOcctShapeOptions(), (options) => {
            if (isSheetDrawOptions(options) && this.detectSheetPart(inputs.entity)) {
                return this.drawHelper.drawSheetPart(inputs.entity, sheetDrawOptionsOf(this.occtOptions(options), options, Inputs.Draw));
            }
            return this.drawHelper.drawShapeWithAppearance(inputs.entity as Inputs.Draw.ShapeWithAppearance, this.occtOptions(options));
        }, Inputs.Draw.drawingTypes.occt);
    }

    private handleShapesWithAppearance(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawOcctShapeOptions(), (options) => {
            const entities = asShapesWithAppearance(inputs.entity as (Inputs.OCCT.TopoDSShapePointer | Inputs.Draw.ShapeWithAppearance)[]);
            if (isSheetDrawOptions(options) && entities.some(entity => this.detectSheetPart(entity))) {
                return this.drawHelper.drawSheetParts(entities, sheetDrawOptionsOf(this.occtOptions(options), options, Inputs.Draw));
            }
            return this.drawHelper.drawShapesWithAppearance(entities, this.occtOptions(options));
        }, Inputs.Draw.drawingTypes.occtShapes);
    }

    private handleDesignBuild(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawOcctShapeOptions(), (options) => {
            return this.drawHelper.drawDesignBuild(inputs.entity as Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSection<Inputs.OCCT.TopoDSShapePointer>, this.occtOptions(options), inputs.group);
        }, Inputs.Draw.drawingTypes.occtShapes);
    }

    private handleOcctShapes(inputs: StillDrawing): Promise<pc.Entity> {
        return this.handleAsync(inputs, new Inputs.Draw.DrawOcctShapeOptions(), (options) => {
            return this.drawHelper.drawShapes({
                ...this.occtOptions(options),
                shapes: inputs.entity as Inputs.OCCT.TopoDSShapePointer[],
            });
        }, Inputs.Draw.drawingTypes.occtShapes);
    }

    private handleLine(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawPolylinesWithColours({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                polylinesMesh: inputs.group,
                polylines: [{ points: this.endsOfLine(inputs.entity as Inputs.Base.Line3 | Inputs.Base.Segment3) }],
            });
        }, Inputs.Draw.drawingTypes.line);
    }

    private handlePoint(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultBasicOptions, (options) => {
            return this.drawHelper.drawPoint({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                pointMesh: inputs.group,
                point: inputs.entity as Inputs.Base.Point3,
            });
        }, Inputs.Draw.drawingTypes.point);
    }

    private handleJscadPath(inputs: StillDrawing): pc.Entity {
        const points = this.pathToPolylinePoints(inputs.entity as Inputs.JSCAD.JSCADPath2);
        return this.handlePolyline({ ...inputs, entity: { points } }, Inputs.Draw.drawingTypes.jscadPath);
    }

    private handleJscadPaths(inputs: StillDrawing): pc.Entity {
        const paths = inputs.entity as Inputs.JSCAD.JSCADPath2[];
        const polylines = paths.map(path => ({ points: this.pathToPolylinePoints(path) }));
        return this.handlePolylines({ ...inputs, entity: polylines }, Inputs.Draw.drawingTypes.jscadPaths);
    }

    private handlePolyline(inputs: StillDrawing, type = Inputs.Draw.drawingTypes.polyline): pc.Entity {
        return this.handle(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawPolylineClose({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                polylineMesh: inputs.group,
                polyline: inputs.entity as Inputs.Base.Polyline3,
            });
        }, type);
    }

    private handleVerbCurve(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawCurve({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                curveMesh: inputs.group,
                curve: inputs.entity,
            } as Inputs.Verb.DrawCurveDto<pc.Entity>);
        }, Inputs.Draw.drawingTypes.verbCurve);
    }

    private handleVerbSurface(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawSurface({
                ...this.basicOptions(options),
                surfaceMesh: inputs.group,
                surface: inputs.entity,
            });
        }, Inputs.Draw.drawingTypes.verbSurface);
    }

    private handleFrames(inputs: StillDrawing): pc.Entity | undefined {
        const options = this.resolveDrawOptions(inputs, this.defaultFrameOptions);
        const style = resolveDto(Inputs.Draw.DrawFrameOptions, options) as Resolved.Draw.DrawFrameOptions;
        const entity: unknown = inputs.entity;
        const frames: Inputs.Base.Frame[] = this.detectFrames(entity) ? entity : this.detectFrame(entity) ? [entity] : [];
        const type = Array.isArray(entity) ? Inputs.Draw.drawingTypes.frames : Inputs.Draw.drawingTypes.frame;
        const { polylines, colours } = this.frameMarkerLines(frames, style);
        if (polylines.length === 0) {
            if (style.updatable && inputs.group) {
                inputs.group.destroy();
            }
            return undefined;
        }
        const result = this.drawHelper.drawPolylinesWithColours({
            polylinesMesh: inputs.group,
            polylines,
            colours,
            size: style.lineWidth,
            opacity: 1,
            updatable: style.updatable,
            colorMapStrategy: Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(type, options, result);
        return result;
    }

    private handleMechanismPose(inputs: StillDrawing): pc.Entity | undefined {
        const options = this.resolveDrawOptions(inputs, this.defaultMechanismOptions);
        const style = resolveDto(Inputs.Draw.DrawMechanismOptions, options) as Resolved.Draw.DrawMechanismOptions;
        return this.drawHelper.drawMechanism({
            pose: this.mechanismPoseOf(inputs.entity), style, widths: MECHANISM_LINE_WIDTHS, earlier: inputs.group,
            finish: drawn => { this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.mechanismPose, options, drawn); },
        });
    }

    private handleCollisionReport(inputs: StillDrawing): pc.Entity | undefined {
        const options = this.resolveDrawOptions(inputs, this.defaultCollisionsOptions);
        const style = resolveDto(Inputs.Draw.DrawCollisionsOptions, options) as Resolved.Draw.DrawCollisionsOptions;
        return this.drawHelper.drawCollisions({
            report: this.collisionReportOf(inputs.entity), style, widths: MECHANISM_LINE_WIDTHS, earlier: inputs.group,
            finish: drawn => { this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.collisionReport, { ...options, updatable: true }, drawn); },
        });
    }

    private handlePolylines(inputs: StillDrawing, type = Inputs.Draw.drawingTypes.polylines): pc.Entity {
        return this.handle(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawPolylinesWithColours({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                polylinesMesh: inputs.group,
                polylines: inputs.entity as Inputs.Base.Polyline3[],
            });
        }, type);
    }

    private handleLines(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawPolylinesWithColours({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                polylinesMesh: inputs.group,
                polylines: (inputs.entity as (Inputs.Base.Line3 | Inputs.Base.Segment3)[]).map(line => ({ points: this.endsOfLine(line) })),
            });
        }, Inputs.Draw.drawingTypes.lines);
    }

    private handlePoints(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultBasicOptions, (options) => {
            return this.drawHelper.drawPoints({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                pointsMesh: inputs.group,
                points: inputs.entity as Inputs.Base.Point3[],
            });
        }, Inputs.Draw.drawingTypes.points);
    }

    private handleVerbCurves(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultPolylineOptions, (options) => {
            return this.drawHelper.drawCurves({
                ...options as Inputs.Draw.DrawBasicGeometryOptions,
                curvesMesh: inputs.group,
                curves: inputs.entity as Base.VerbCurve[],
            } as Inputs.Verb.DrawCurvesDto<pc.Entity>);
        }, Inputs.Draw.drawingTypes.verbCurves);
    }

    private handleVerbSurfaces(inputs: StillDrawing): pc.Entity {
        return this.handle(inputs, this.defaultBasicOptions, (options) => {
            return this.drawHelper.drawSurfacesMultiColour({
                ...this.basicOptions(options),
                surfacesMesh: inputs.group,
                surfaces: inputs.entity as Base.VerbSurface[],
            });
        }, Inputs.Draw.drawingTypes.verbSurfaces);
    }

    private handleTag(inputs: StillDrawing): Inputs.Draw.DrawnTag {
        const options = this.resolveDrawOptions(inputs, { ...this.defaultBasicOptions, updatable: false });

        if (!this.isTagDto(inputs.entity)) {
            throw new Error("Entity must be a TagDto for drawTag operation");
        }

        const result = this.tag.drawTag({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            tagVariable: inputs.group && this.isTagDto(inputs.group) ? inputs.group : undefined,
            tag: inputs.entity,
        });

        return this.attachTagMetadata(result, Inputs.Draw.drawingTypes.tag, options);
    }

    private handleTags(inputs: StillDrawing): Inputs.Draw.DrawnTags {
        const options = this.resolveDrawOptions(inputs, { ...this.defaultBasicOptions, updatable: false });

        if (!this.isTagDtoArray(inputs.entity)) {
            throw new Error("Entity must be a TagDto array for drawTags operation");
        }

        const result = this.tag.drawTags({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            tagsVariable: inputs.group && this.isTagDtoArray(inputs.group) ? inputs.group : undefined,
            tags: inputs.entity,
        });

        result.forEach(tag => { this.attachTagMetadata(tag, Inputs.Draw.drawingTypes.tags, options); });
        const drawnTags = result as Inputs.Draw.DrawnTags;
        drawnTags.bitbybitMeta = { type: Inputs.Draw.drawingTypes.tags, options };
        return drawnTags;
    }

    private updateAny(inputs: StillDrawing): Inputs.Draw.DrawnEntity {
        let result;
        const group = inputs.group as BitByBitEntity;
        if (group && group.bitbybitMeta) {
            const type = group.bitbybitMeta.type;
            switch (type) {
                case Inputs.Draw.drawingTypes.point:
                    result = this.handlePoint(inputs);
                    break;
                case Inputs.Draw.drawingTypes.points:
                    result = this.handlePoints(inputs);
                    break;
                case Inputs.Draw.drawingTypes.line:
                    result = this.handleLine(inputs);
                    break;
                case Inputs.Draw.drawingTypes.lines:
                    result = this.handleLines(inputs);
                    break;
                case Inputs.Draw.drawingTypes.polyline:
                    result = this.handlePolyline(inputs);
                    break;
                case Inputs.Draw.drawingTypes.polylines:
                    result = this.handlePolylines(inputs);
                    break;
                case Inputs.Draw.drawingTypes.frame:
                case Inputs.Draw.drawingTypes.frames:
                    result = this.handleFrames(inputs);
                    break;
                case Inputs.Draw.drawingTypes.mechanismPose:
                    result = this.handleMechanismPose(inputs);
                    break;
                case Inputs.Draw.drawingTypes.collisionReport:
                    result = this.handleCollisionReport(inputs);
                    break;
                case Inputs.Draw.drawingTypes.jscadPath:
                    result = this.handleJscadPath(inputs);
                    break;
                case Inputs.Draw.drawingTypes.jscadPaths:
                    result = this.handleJscadPaths(inputs);
                    break;
                case Inputs.Draw.drawingTypes.verbCurve:
                    result = this.handleVerbCurve(inputs);
                    break;
                case Inputs.Draw.drawingTypes.verbCurves:
                    result = this.handleVerbCurves(inputs);
                    break;
                case Inputs.Draw.drawingTypes.verbSurface:
                    result = this.handleVerbSurface(inputs);
                    break;
                case Inputs.Draw.drawingTypes.verbSurfaces:
                    result = this.handleVerbSurfaces(inputs);
                    break;
                case Inputs.Draw.drawingTypes.tag:
                    result = this.handleTag(inputs);
                    break;
                case Inputs.Draw.drawingTypes.tags:
                    result = this.handleTags(inputs);
                    break;
                default:
                    break;
            }
        }
        return result;
    }

    private basicOptions(options: Inputs.Draw.DrawOptions): Resolved.Draw.DrawBasicGeometryOptions {
        return resolveDto(Inputs.Draw.DrawBasicGeometryOptions, options) as Resolved.Draw.DrawBasicGeometryOptions;
    }

    private occtOptions(options: Inputs.Draw.DrawOptions): Resolved.Draw.DrawOcctShapeOptions {
        return resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
    }

    private manifoldOptions(options: Inputs.Draw.DrawOptions): Resolved.Draw.DrawManifoldOrCrossSectionOptions {
        return resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
    }

    private handle(
        inputs: StillDrawing, 
        defaultOptions: Inputs.Draw.DrawOptions, 
        action: (options: Inputs.Draw.DrawOptions) => pc.Entity, 
        type: Inputs.Draw.drawingTypes
    ): pc.Entity {
        try {
            const options = this.resolveDrawOptions(inputs, defaultOptions);
            const result = action(options);
            
            if (result) {
                this.applyGlobalSettingsAndMetadataAndShadowCasting(type, options, result);
            }
            
            return result;
        } catch (error) {
            const typeName = Inputs.Draw.drawingTypes[type];
            console.error(`Error in sync draw operation for ${typeName}:`, error);
            throw error;
        }
    }

    private async handleAsync<T extends pc.Entity | undefined>(
        inputs: StillDrawing, 
        defaultOptions: Inputs.Draw.DrawOptions, 
        action: (options: Inputs.Draw.DrawOptions) => Promise<T>, 
        type: Inputs.Draw.drawingTypes
    ): Promise<T> {
        try {
            const options = this.resolveDrawOptions(inputs, defaultOptions);
            const result = await action(options);
            
            if (result) {
                this.applyGlobalSettingsAndMetadataAndShadowCasting(type, options, result);
            } else {
                console.warn(`Drawing operation returned null/undefined for type: ${Inputs.Draw.drawingTypes[type]}`);
            }
            
            return result;
        } catch (error) {
            const typeName = Inputs.Draw.drawingTypes[type];
            console.error(`Error in async draw operation for ${typeName}:`, error);
            
            const errorMessage = messageOf(error);
            throw new Error(`Failed to draw ${typeName}: ${errorMessage}`, { cause: error });
        }
    }

    private applyGlobalSettingsAndMetadataAndShadowCasting(type: Inputs.Draw.drawingTypes, options: Inputs.Draw.DrawOptions, result: pc.Entity | undefined): void {
        if (result) {
            const bitByBitResult = result as BitByBitEntity;
            const typemeta: Inputs.Draw.BitByBitMeta = { type, options };
            bitByBitResult.bitbybitMeta = bitByBitResult.bitbybitMeta ? { ...bitByBitResult.bitbybitMeta, ...typemeta } : typemeta;
        }
    }

    private resolveDrawOptions(
        inputs: StillDrawing,
        defaultOptions: Inputs.Draw.DrawOptions
    ): Inputs.Draw.DrawOptions {
        if (inputs.options) {
            return inputs.options;
        }
        
        const group = inputs.group as BitByBitEntity;
        if (group?.bitbybitMeta?.options) {
            return group.bitbybitMeta.options;
        }
        
        return defaultOptions;
    }

    private attachTagMetadata(
        tag: Inputs.Tag.TagDto,
        type: Inputs.Draw.drawingTypes,
        options: Inputs.Draw.DrawOptions
    ): Inputs.Draw.DrawnTag {
        const drawnTag = tag as Inputs.Draw.DrawnTag;
        drawnTag.bitbybitMeta = { type, options };
        return drawnTag;
    }

}
