
import { uniqueName } from "../unique-name";
import * as BABYLON from "@babylonjs/core";
import * as Inputs from "../inputs";
import type { BabylonNode } from "./babylon/node";
import type { Look, Tag } from "@bitbybit-dev/core";
import { DrawCore, LiveBodies, LiveDrawings, annotationsDrawingOf, annotationsInView, checkDrawableMesh, documentDrawOptionsOf, hatchedSectionDrawOptionsOf, isSheetDrawOptions, sheetDrawOptionsOf, asShapesWithAppearance } from "@bitbybit-dev/core";
import type { DocumentDrawing, DrawableSheetPart, DrawSheetPieces, HatchedSectionDrawing } from "@bitbybit-dev/core";
import type { Context } from "../context";
import { GridMaterial } from "@babylonjs/materials";
import type { DrawHelper } from "../draw-helper";
import { watchNode } from "../live-drawing-scene";
import { freeWithItsLastUser } from "../material-lifetime";
import { MECHANISM_LINE_WIDTHS } from "../constants";
import { BabylonSceneControls } from "./scene-controls";
import { resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../resolved-inputs";
import type * as Models from "@bitbybit-dev/core/lib/api/models";

type StillDrawing = Inputs.Draw.DrawAny & { options?: Inputs.Draw.DrawOptions | undefined };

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
        size: 2,
        colours: "#ff00ff",
    };
    private defaultNodeOptions: Inputs.Draw.DrawNodeOptions = {
        colorX: "#ff0000",
        colorY: "#00ff00",
        colorZ: "#0000ff",
        size: 2,
    };
    private defaultFrameOptions = new Inputs.Draw.DrawFrameOptions();
    private defaultMechanismOptions = new Inputs.Draw.DrawMechanismOptions();
    private defaultCollisionsOptions = new Inputs.Draw.DrawCollisionsOptions();
    /**
     * Looks for shapes: the material presets of the texture library, and shapes dressed in a look so
     * they draw with it.
     */
    public readonly look: Look;
    private readonly liveDrawings: LiveDrawings<BABYLON.Mesh>;
    private readonly liveBodies: LiveBodies<BABYLON.TransformNode>;

    constructor(
        /**
         * @ignore true
         */
        public readonly drawHelper: DrawHelper,
        /**
         * @ignore true
         */
        public readonly node: BabylonNode,
        /**
         * @ignore true
         */
        public readonly tag: Tag,
        /**
         * @ignore true
         */
        public readonly context: Context,
        look: Look,
    ) {
        super();
        this.look = look;
        this.liveBodies = new LiveBodies(context.live, watchNode);
        this.liveDrawings = new LiveDrawings({
            scene: drawHelper.liveScene, tag, live: context.live,
            kindOf: entity => this.kindOf(entity),
            draw: ({ entity, kind, options, earlier }) => {
                const inputs = { entity, options, babylonMesh: earlier } as StillDrawing;
                return kind !== undefined && kind in this.syncHandlers() ? this.drawResolved(inputs) : this.drawResolvedAsync(inputs);
            },
            labelsOf: (entity, options) => this.collisionLabelsOf(entity, () => resolveDto(Inputs.Draw.DrawCollisionsOptions, options ?? {}) as Resolved.Draw.DrawCollisionsOptions),
            controlsFor: options => (context.scene.getEngine().getRenderingCanvas() ? new BabylonSceneControls(context).create(options) : undefined),
        });
    }

    /**
     * Draws any entity into the scene, as `drawAnyAsync` does, without giving the drawn object
     * back; for the last step of a script that only needs the result to appear.
     * @param inputs - The entity to draw and the optional drawing options
     * @group draw async
     * @shortname draw async void
     * @disposableOutput true
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 10, length: 10, height: 10, center: [0, 0, 0] });
     * await bitbybit.draw.drawAnyAsyncNoReturn({ entity: box });
     * ```
     */
    async drawAnyAsyncNoReturn(inputs: Inputs.Draw.DrawAny): Promise<void> {
        await this.drawAnyAsync(inputs);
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
     * @group draw async
     * @shortname draw async
     * @drawable true
     * @disposableOutput true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 10, length: 10, height: 10, center: [0, 0, 0] });
     * const options = bitbybit.draw.optionsOcctShapeSimple({ precision: 0.01, drawFaces: true, faceColour: "#ff0000", drawEdges: true, edgeColour: "#ffffff", edgeWidth: 2, drawTwoSided: true, backFaceColour: "#0000ff", backFaceOpacity: 1 });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: box, options });
     * ```
     */
    async drawAnyAsync<E extends Inputs.Draw.Entity>(
        inputs: Inputs.Draw.DrawAny<E>,
    ): Promise<Inputs.Draw.Drawn<E, BABYLON.Mesh>> {
        const { entity, options, babylonMesh: earlier } = inputs;
        const drawn = this.liveDrawings.isLive(entity, options)
            ? await this.liveDrawings.drawAsync({ entity, options, earlier })
            : await this.drawResolvedAsync(this.withoutLiveDrawing(inputs));
        return drawn as Inputs.Draw.Drawn<E, BABYLON.Mesh>;
    }

    /**
     * Every branch of the asynchronous dispatch, typed as what it can actually produce.
     *
     * A package that adds entity kinds overrides this rather than the public signature: two
     * unresolved conditional types over the same `E` have no provable relation to each other, so a
     * narrower override of `drawAnyAsync` cannot typecheck however correct it is.
     * @ignore true
     */
    protected async drawResolvedAsync(inputs: StillDrawing): Promise<Inputs.Draw.DrawnAny<BABYLON.Mesh>> {
        const entity = inputs.entity;
        if (entity === undefined || (Array.isArray(entity) && entity.length === 0)) {
            return Promise.resolve(undefined);
        }
        const handlers = this.asyncHandlers();
        const kind = this.resolveDrawableKind(entity, "async", (k) => k in handlers);
        if (kind) {
            return handlers[kind]!(inputs, entity);
        }
        const drawn = this.drawResolved(inputs);
        await this.drawHelper.mechanismShapesArrived(drawn);
        return drawn;
    }

    private mergedOcctShapeOptions(inputs: StillDrawing): Resolved.Draw.DrawOcctShapeOptions {
        return this.occtOptions(this.givenOcctOptions(inputs));
    }

    private mergedOcctDocumentOptions(given: Inputs.Draw.DrawOptions): Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing {
        return documentDrawOptionsOf(this.occtOptions({}), given, Inputs.Draw);
    }

    private mergedHatchedSectionOptions(given: Inputs.Draw.DrawOptions): Resolved.Draw.DrawOcctShapeOptions & HatchedSectionDrawing {
        return hatchedSectionDrawOptionsOf(this.occtOptions({}), given, Inputs.Draw);
    }

    private givenOrDrawnOptions(inputs: StillDrawing, builtIn: Inputs.Draw.DrawOptions): Inputs.Draw.DrawOptions {
        return inputs.options ?? inputs.babylonMesh?.metadata?.options ?? builtIn;
    }

    private givenOcctOptions(inputs: StillDrawing): Inputs.Draw.DrawOptions {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawOcctShapeOptions | undefined, new Inputs.Draw.DrawOcctShapeOptions(), this.context.drawDefaults?.occt);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        return options;
    }

    private withDefaults<T extends object>(given: T | null | undefined, builtIn: T, defaults: Partial<T> | undefined): T {
        if (given !== undefined && given !== null) {
            return given;
        }
        return defaults === undefined ? builtIn : { ...builtIn, ...defaults };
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

    private nodeOptions(options: Inputs.Draw.DrawOptions): Resolved.Draw.DrawNodeOptions {
        return resolveDto(Inputs.Draw.DrawNodeOptions, options) as Resolved.Draw.DrawNodeOptions;
    }

    private handleDecomposedMeshShape(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const options = this.mergedOcctShapeOptions(inputs);
        const decomposedMesh = inputs.entity as Inputs.OCCT.DecomposedMeshDto;
        const sized = this.drawHelper.withEdgeWidthSized(this.drawHelper.withSurfaceAnalysisRange(options, [decomposedMesh]), [decomposedMesh]);
        return this.drawHelper.handleDecomposedMesh(
            sized,
            decomposedMesh,
            sized
        ).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occt, options, r);
            return this.drawHelper.keepSurfaceAnalysisRange(r, sized);
        });
    }

    private async handleDecomposedMeshes(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const options = this.mergedOcctShapeOptions(inputs);
        const decomposedMeshes = inputs.entity as Inputs.OCCT.DecomposedMeshDto[];
        if (options.drawFaces) {
            decomposedMeshes.forEach(checkDrawableMesh);
        }
        const pooled = this.drawHelper.withEdgeWidthSized(this.drawHelper.withSurfaceAnalysisRange(options, decomposedMeshes), decomposedMeshes);
        const drawn = await Promise.all(decomposedMeshes.map(dm => this.drawHelper.handleDecomposedMesh(
            pooled, dm, pooled)));
        const container = new BABYLON.Mesh(`decomposedMeshesContainer-${++this.decomposedMeshesContainerCounter}`, this.context.scene);
        container.isVisible = false;
        drawn.forEach(mesh => { if (mesh) { mesh.parent = container; } });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occt, options, container);
        return this.drawHelper.keepSurfaceAnalysisRange(container, pooled);
    }

    private decomposedMeshesContainerCounter = 0;

    private updateAny(inputs: StillDrawing): Inputs.Draw.DrawnAny<BABYLON.Mesh> {
        let result: Inputs.Draw.DrawnAny<BABYLON.Mesh>;
        if (inputs.babylonMesh && inputs.babylonMesh.metadata) {

            const type = inputs.babylonMesh.metadata.type as Inputs.Draw.drawingTypes;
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
                case Inputs.Draw.drawingTypes.node:
                    result = this.handleNode(inputs);
                    break;
                case Inputs.Draw.drawingTypes.nodes:
                    result = this.handleNodes(inputs);
                    break;
                default:
                    break;
            }
        }
        return result;
    }

    /**
     * Draws an entity that needs no kernel work, as `drawAny` does, without giving the drawn object
     * back; points, lines, polylines, frames and tags qualify, kernel shapes do not.
     * @param inputs - The entity to draw and the optional drawing options
     * @group draw sync
     * @shortname draw sync void
     * @example
     * ```typescript
     * bitbybit.draw.drawAnyNoReturn({ entity: [[0, 0, 0], [5, 5, 5], [10, 0, 0]] });
     * ```
     */
    drawAnyNoReturn(inputs: Inputs.Draw.DrawAny): void {
        this.drawAny(inputs);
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
        inputs: Inputs.Draw.DrawAny<E>,
    ): Inputs.Draw.Drawn<E, BABYLON.Mesh> {
        const { entity, options, babylonMesh: earlier } = inputs;
        const drawn = this.liveDrawings.isLive(entity, options)
            ? this.liveDrawings.draw({ entity, options, earlier })
            : this.drawResolved(this.withoutLiveDrawing(inputs));
        return drawn as Inputs.Draw.Drawn<E, BABYLON.Mesh>;
    }

    private withoutLiveDrawing(inputs: StillDrawing): StillDrawing {
        return this.liveDrawings.replace(inputs.babylonMesh) ? { ...inputs, babylonMesh: undefined } : inputs;
    }

    private kindOf(entity: unknown): string | undefined {
        return this.resolveDrawableKind(entity, "async", kind => kind in this.asyncHandlers())
            ?? this.resolveDrawableKind(entity, "sync", kind => kind in this.syncHandlers());
    }

    private cachedSyncHandlers: Record<string, (inputs: StillDrawing) => Inputs.Draw.DrawnAny<BABYLON.Mesh>> | undefined;

    private syncHandlers(): Record<string, (inputs: StillDrawing) => Inputs.Draw.DrawnAny<BABYLON.Mesh>> {
        return this.cachedSyncHandlers ??= {
            line: (i) => this.handleLine(i),
            point: (i) => this.handlePoint(i),
            jscadPath: (i) => this.handleJscadPath(i),
            polyline: (i) => this.handlePolyline(i),
            frame: (i) => this.handleFrames(i),
            mechanismPose: (i) => this.handleMechanismPose(i),
            collisionReport: (i) => this.handleCollisionReport(i),
            node: (i) => this.handleNode(i),
            verbCurve: (i) => this.handleVerbCurve(i),
            verbSurface: (i) => this.handleVerbSurface(i),
            jscadPaths: (i) => this.handleJscadPaths(i),
            polylines: (i) => this.handlePolylines(i),
            frames: (i) => this.handleFrames(i),
            lines: (i) => this.handleLines(i),
            points: (i) => this.handlePoints(i),
            nodes: (i) => this.handleNodes(i),
            verbCurves: (i) => this.handleVerbCurves(i),
            verbSurfaces: (i) => this.handleVerbSurfaces(i),
            tag: (i) => this.handleTag(i),
            tags: (i) => this.handleTags(i),
        };
    }

    private cachedAsyncHandlers: Record<string, (inputs: StillDrawing, entity: unknown) => Promise<Inputs.Draw.DrawnAny<BABYLON.Mesh>>> | undefined;

    private asyncHandlers(): Record<string, (inputs: StillDrawing, entity: unknown) => Promise<Inputs.Draw.DrawnAny<BABYLON.Mesh>>> {
        return this.cachedAsyncHandlers ??= {
            jscadMesh: (i, e) => this.detectJscadMesh(e) ? this.handleJscadMesh(i, e) : Promise.resolve(undefined),
            occtShape: (i) => this.handleOcctShape(i),
            occtShapes: (i) => this.handleOcctShapes(i),
            occtShapeWithAppearance: (i) => this.handleShapeWithAppearance(i),
            occtShapesWithAppearance: (i) => this.handleShapesWithAppearance(i),
            occtMixedShapes: (i) => this.handleShapesWithAppearance(i),
            designBuild: (i) => this.handleDesignBuild(i),
            occtDocument: (i) => this.handleOcctDocument(i),
            documentAnnotations: (i) => this.handleDocumentAnnotations(i),
            hatchedSection: (i) => this.handleHatchedSection(i),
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
     * Whether the entity is a node this renderer can draw an axis triad for.
     *
     * The engine-agnostic check this replaces asks whether `id` is a string containing "node", which
     * any object can satisfy and most real nodes do not: it matched only the ones this library named
     * itself, so a node from a loaded model, or one a script constructed, typechecked as drawable
     * and then silently drew nothing. A node is a renderer's own concept, so the honest check lives
     * beside the renderer that has the type to ask about.
     * @ignore true
     */
    override detectNode(entity: unknown): entity is BABYLON.TransformNode {
        return entity instanceof BABYLON.TransformNode;
    }

    /**
     * @ignore true
     */
    override detectNodes(entity: unknown): entity is BABYLON.TransformNode[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectNode(el));
    }

    /**
     * Every branch of the synchronous dispatch, typed as what it can actually produce. Overridden
     * instead of the public signature, for the reason given on its asynchronous twin.
     * @ignore true
     */
    protected drawResolved(inputs: StillDrawing): Inputs.Draw.DrawnAny<BABYLON.Mesh> {
        let result: Inputs.Draw.DrawnAny<BABYLON.Mesh>;
        const entity = inputs.entity;
        if (!inputs.babylonMesh && !(entity instanceof BABYLON.Mesh)) {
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
     * Draws a grid on the ground plane, as `drawGridMesh` does, without giving the mesh back.
     * @param inputs - The size, line spacing, colors and opacity of the grid
     * @group grid
     * @shortname draw grid no return
     * @disposableOutput true
     * @example
     * ```typescript
     * bitbybit.draw.drawGridMeshNoReturn({ width: 400, height: 400, subdivisions: 10, majorUnitFrequency: 10, minorUnitVisibility: 0.45, gridRatio: 0.5, opacity: 0.5, backFaceCulling: false, mainColor: "#ffffff", secondaryColor: "#ffffff" });
     * ```
     */
    drawGridMeshNoReturn(inputs: Inputs.Draw.SceneDrawGridMeshDto): void {
        const resolved = resolveDto(Inputs.Draw.SceneDrawGridMeshDto, inputs) as Resolved.Draw.SceneDrawGridMeshDto;
        this.drawGridMesh(resolved);
    }

    /**
     * Draws a grid on the ground plane, the XZ plane through the origin, to give a sense of scale
     * and orientation; every tenth line is drawn thicker by default.
     * @param inputs - The size, line spacing, colors and opacity of the grid
     * @returns The grid mesh
     * @group grid
     * @shortname draw grid
     * @disposableOutput true
     * @example
     * ```typescript
     * const grid = bitbybit.draw.drawGridMesh({ width: 400, height: 400, subdivisions: 10, majorUnitFrequency: 10, minorUnitVisibility: 0.45, gridRatio: 0.5, opacity: 0.5, backFaceCulling: false, mainColor: "#ffffff", secondaryColor: "#ffffff" });
     * ```
     */
    drawGridMesh(inputs: Inputs.Draw.SceneDrawGridMeshDto): BABYLON.Mesh {
        const resolved = resolveDto(Inputs.Draw.SceneDrawGridMeshDto, inputs) as Resolved.Draw.SceneDrawGridMeshDto;
        try {
            const groundMaterial = new GridMaterial(uniqueName("groundMaterial"), this.context.scene);
            groundMaterial.majorUnitFrequency = resolved.majorUnitFrequency;
            groundMaterial.minorUnitVisibility = resolved.minorUnitVisibility;
            groundMaterial.gridRatio = resolved.gridRatio;
            groundMaterial.backFaceCulling = resolved.backFaceCulling;
            groundMaterial.mainColor = BABYLON.Color3.FromHexString(resolved.mainColor);
            groundMaterial.lineColor = BABYLON.Color3.FromHexString(resolved.secondaryColor);
            groundMaterial.opacity = resolved.opacity;
            groundMaterial.linesOnly = true;
            const ground = BABYLON.MeshBuilder.CreateGround(uniqueName("bitbybit-ground"),
                {
                    width: resolved.width,
                    height: resolved.height,
                    subdivisions: resolved.subdivisions,
                    updatable: false,

                },
                this.context.scene,
            );
            ground.isPickable = false;
            ground.material = groundMaterial;
            freeWithItsLastUser(groundMaterial, ground);
            return ground;
        } catch (e) {
            console.log("Error happened: ", e);
            return new BABYLON.Mesh("error-ground", this.context.scene);
        }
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
    moveWithLink(inputs: Inputs.Simulation.MoveWithLinkDto<BABYLON.TransformNode>): BABYLON.TransformNode {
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
     * Builds the most used drawing options for OCCT shapes, precision, face and edge colors and
     * two-sided rendering, with defaults for what is left out.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname occt shape simple
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsOcctShapeSimple({ precision: 0.01, drawFaces: true, faceColour: "#ff0000", drawEdges: true, edgeColour: "#ffffff", edgeWidth: 2, drawTwoSided: true, backFaceColour: "#0000ff", backFaceOpacity: 1 });
     * ```
     */
    optionsOcctShapeSimple(inputs: Inputs.Draw.DrawOcctShapeSimpleOptions): Inputs.Draw.DrawOcctShapeSimpleOptions {
        return resolveDto(Inputs.Draw.DrawOcctShapeSimpleOptions, inputs);
    }

    /**
     * Builds drawing options for OCCT shapes whose faces use a full engine material, as
     * `createPBRMaterial` makes one, plus the precision and edge style.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname occt shape with material
     * @example
     * ```typescript
     * const material = bitbybit.draw.createPBRMaterial({ name: "steel", baseColor: "#c0c0c0", metallic: 1, roughness: 0.4, alpha: 1, emissiveColor: "#000000", emissiveIntensity: 1, zOffset: 0, zOffsetUnits: 0, alphaMode: Bit.Inputs.Draw.alphaModeEnum.opaque, alphaCutoff: 0.5, doubleSided: false, wireframe: false, unlit: false });
     * const options = bitbybit.draw.optionsOcctShapeMaterial({ precision: 0.01, faceMaterial: material, drawEdges: true, edgeColour: "#ffffff", edgeWidth: 2 });
     * ```
     */
    optionsOcctShapeMaterial(inputs: Inputs.Draw.DrawOcctShapeMaterialOptions): Inputs.Draw.DrawOcctShapeMaterialOptions {
        return resolveDto(Inputs.Draw.DrawOcctShapeMaterialOptions, inputs);
    }

    /**
     * Builds drawing options for Manifold solids and cross-sections: face color or a full engine
     * material, the line style of cross-sections, normals and the two-sided rendering.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname manifold shape draw options
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsManifoldShapeMaterial({ faceOpacity: 1, faceColour: "#ff0000", faceMaterial: material, crossSectionColour: "#ff00ff", crossSectionWidth: 2, crossSectionOpacity: 1, computeNormals: false, drawTwoSided: true, backFaceColour: "#0000ff", backFaceOpacity: 1 });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: solid, options });
     * ```
     */
    optionsManifoldShapeMaterial(inputs: Inputs.Draw.DrawManifoldOrCrossSectionOptions): Inputs.Draw.DrawManifoldOrCrossSectionOptions {
        return resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, inputs);
    }

    /**
     * Builds drawing options for the meshes of a recipe, as `manifold.recipes.meshes` gives them:
     * the tag naming an element, when repeated meshes become instances, the batch size, and the
     * color and surface of roots without a color.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname recipe meshes draw options
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsRecipeMeshes({ elementKey: "globalId", instancing: true, minInstances: 2, maxBatchVertices: 1000000, defaultColour: "#cccccc", defaultOpacity: 1, metallic: 0, roughness: 0.8 });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: meshes, options });
     * ```
     */
    optionsRecipeMeshes(inputs: Inputs.Draw.DrawRecipeMeshesOptions): Inputs.Draw.DrawRecipeMeshesOptions {
        return resolveDto(Inputs.Draw.DrawRecipeMeshesOptions, inputs);
    }

    /**
     * Shows or hides elements of a recipe drawn from its meshes, such as one storey's walls, by the
     * values of their element tag, changing only their own triangles and instances.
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
    setRecipeElementsVisible(inputs: Inputs.Draw.RecipeElementsVisibilityDto<BABYLON.Mesh>): void {
        const resolved = resolveDto(Inputs.Draw.RecipeElementsVisibilityDto, inputs) as Resolved.Draw.RecipeElementsVisibilityDto<BABYLON.Mesh>;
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
    setRecipeElementsColour(inputs: Inputs.Draw.RecipeElementsColourDto<BABYLON.Mesh>): void {
        const resolved = resolveDto(Inputs.Draw.RecipeElementsColourDto, inputs) as Resolved.Draw.RecipeElementsColourDto<BABYLON.Mesh>;
        this.drawHelper.setRecipeElementsColour(resolved);
    }

    /**
     * Gives the element a pick hit in a recipe drawn from its meshes, as the value of its element
     * tag, from the mesh and the face or thin instance the scene's pick reports.
     * @param inputs - The drawn recipe, the mesh hit, and its triangle or instance
     * @returns The value of the element's tag, or undefined when the pick hit no element of it
     * @group recipe elements
     * @shortname recipe element of pick
     * @drawable false
     * @example
     * ```typescript
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: meshes });
     * const pick = scene.pick(scene.pointerX, scene.pointerY);
     * const globalId = bitbybit.draw.recipeElementOfPick({ drawn, mesh: pick.pickedMesh, triangle: pick.faceId, instance: pick.thinInstanceIndex });
     * ```
     */
    recipeElementOfPick(inputs: Inputs.Draw.RecipeElementPickDto<BABYLON.Mesh, BABYLON.AbstractMesh>): string | undefined {
        return this.drawHelper.recipeElementOfPick(inputs);
    }

    /**
     * Builds drawing options for transform nodes, which are drawn as a triad of colored axis lines
     * of a given length.
     * @param inputs - The options to start from
     * @returns The drawing options
     * @group options
     * @shortname babylon node
     * @example
     * ```typescript
     * const options = bitbybit.draw.optionsBabylonNode({ colorX: "#ff0000", colorY: "#00ff00", colorZ: "#0000ff", size: 2 });
     * const drawn = await bitbybit.draw.drawAnyAsync({ entity: node, options });
     * ```
     */
    optionsBabylonNode(inputs: Inputs.Draw.DrawNodeOptions): Inputs.Draw.DrawNodeOptions {
        return resolveDto(Inputs.Draw.DrawNodeOptions, inputs);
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
    createTexture(inputs: Inputs.Draw.GenericTextureDto): BABYLON.Texture {
        const resolved = resolveDto(Inputs.Draw.GenericTextureDto, inputs) as Resolved.Draw.GenericTextureDto;
        const samplingMode = this.getSamplingMode(resolved.samplingMode);
        const texture = new BABYLON.Texture(
            resolved.url,
            this.context.scene,
            false,
            resolved.invertY,
            samplingMode
        );

        texture.name = resolved.name;
        texture.uOffset = resolved.uOffset;
        texture.vOffset = resolved.vOffset;
        texture.uScale = resolved.uScale || 1;
        texture.vScale = resolved.vScale || 1;
        texture.wAng = resolved.wAng;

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
    createPBRMaterial(inputs: Inputs.Draw.GenericPBRMaterialDto): BABYLON.PBRMetallicRoughnessMaterial {
        const resolved = resolveDto(Inputs.Draw.GenericPBRMaterialDto, inputs) as Resolved.Draw.GenericPBRMaterialDto;
        const mat = new BABYLON.PBRMetallicRoughnessMaterial(resolved.name, this.context.scene);

        if (resolved.baseColor) {
            mat.baseColor = BABYLON.Color3.FromHexString(resolved.baseColor);
        }
        mat.metallic = resolved.metallic;
        mat.roughness = resolved.roughness;
        mat.alpha = resolved.alpha;

        if (resolved.emissiveColor) {
            const emissive = BABYLON.Color3.FromHexString(resolved.emissiveColor);
            mat.emissiveColor = emissive.scale(resolved.emissiveIntensity);
        }

        if (resolved.baseColorTexture) {
            mat.baseTexture = resolved.baseColorTexture as BABYLON.BaseTexture;
        }
        if (resolved.metallicRoughnessTexture) {
            mat.metallicRoughnessTexture = resolved.metallicRoughnessTexture as BABYLON.BaseTexture;
        }
        if (resolved.normalTexture) {
            mat.normalTexture = resolved.normalTexture as BABYLON.BaseTexture;
        }
        if (resolved.emissiveTexture) {
            mat.emissiveTexture = resolved.emissiveTexture as BABYLON.BaseTexture;
        }
        if (resolved.occlusionTexture) {
            mat.occlusionTexture = resolved.occlusionTexture as BABYLON.BaseTexture;
        }

        mat.alphaCutOff = resolved.alphaCutoff;

        switch (resolved.alphaMode) {
            case Inputs.Draw.alphaModeEnum.opaque:
                mat.transparencyMode = BABYLON.PBRMaterial.PBRMATERIAL_OPAQUE;
                break;
            case Inputs.Draw.alphaModeEnum.mask:
                mat.transparencyMode = BABYLON.PBRMaterial.PBRMATERIAL_ALPHATEST;
                break;
            case Inputs.Draw.alphaModeEnum.blend:
                mat.transparencyMode = BABYLON.PBRMaterial.PBRMATERIAL_ALPHABLEND;
                break;
        }

        mat.doubleSided = resolved.doubleSided;

        if (resolved.unlit) {
            mat.disableLighting = true;
        }

        return mat;
    }

    private getSamplingMode(mode: Inputs.Draw.samplingModeEnum): number {
        switch (mode) {
            case Inputs.Draw.samplingModeEnum.nearest:
                return BABYLON.Texture.NEAREST_SAMPLINGMODE;
            case Inputs.Draw.samplingModeEnum.bilinear:
                return BABYLON.Texture.BILINEAR_SAMPLINGMODE;
            case Inputs.Draw.samplingModeEnum.trilinear:
                return BABYLON.Texture.TRILINEAR_SAMPLINGMODE;
            default:
                return BABYLON.Texture.TRILINEAR_SAMPLINGMODE;
        }
    }

    private handleTags(inputs: StillDrawing): Inputs.Draw.DrawnTags {
        const options = inputs.options ? inputs.options : {
            updatable: false,
        };
        const earlier: unknown = inputs.babylonMesh;
        const result = this.tag.drawTags({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            tagsVariable: earlier as Inputs.Tag.TagDto[] | undefined,
            tags: inputs.entity as Inputs.Tag.TagDto[],
        });

        const drawnTags = result as Inputs.Draw.DrawnTags;
        const tagsMetadata = { type: Inputs.Draw.drawingTypes.tags, options };
        drawnTags.forEach(drawnTag => { drawnTag.metadata = tagsMetadata; });
        drawnTags.metadata = tagsMetadata;
        return drawnTags;
    }

    private handleTag(inputs: StillDrawing): Inputs.Draw.DrawnTag {
        let options = inputs.options ? inputs.options : {
            updatable: false,
        };
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const earlier: unknown = inputs.babylonMesh;
        const result = this.tag.drawTag({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            tagVariable: earlier as Inputs.Tag.TagDto | undefined,
            tag: inputs.entity as Inputs.Tag.TagDto,
        });
        const drawnTag = result as Inputs.Draw.DrawnTag;
        drawnTag.metadata = { type: Inputs.Draw.drawingTypes.tag, options };
        return drawnTag;
    }

    private handleVerbSurfaces(inputs: StillDrawing): BABYLON.Mesh {
        let options = inputs.options ? inputs.options : this.defaultBasicOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawSurfacesMultiColour({
            ...this.basicOptions(options),
            surfacesMesh: inputs.babylonMesh,
            surfaces: inputs.entity as Inputs.Base.VerbSurface[],
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.verbSurfaces, options, result);
        return result;
    }

    private handleVerbCurves(inputs: StillDrawing): BABYLON.GreasedLineMesh {
        let options = this.withDefaults(inputs.options, this.defaultPolylineOptions, this.context.drawDefaults?.lines);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawCurves({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            curvesMesh: inputs.babylonMesh as BABYLON.GreasedLineMesh,
            curves: inputs.entity as Inputs.Base.VerbCurve[],
        } as Inputs.Verb.DrawCurvesDto<BABYLON.GreasedLineMesh>);

        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.verbCurves, options, result);
        return result;
    }

    private handleNodes(inputs: StillDrawing): BABYLON.TransformNode[] {
        let options = inputs.options ? inputs.options : this.defaultNodeOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = inputs.entity as BABYLON.TransformNode[];
        const existing = new Map(result.map(node => [node, new Set(node.getChildMeshes())]));
        this.node.drawNodes({
            ...this.nodeOptions(options),
            nodes: result,
        });
        result.forEach(node => {
            const before = existing.get(node)!;
            const triad = node.getChildMeshes().filter(m => !before.has(m));
            this.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.nodes, options, node, triad);
        });
        return result;
    }

    private handlePoints(inputs: StillDrawing): BABYLON.Mesh {
        let options = inputs.options ? inputs.options : this.defaultBasicOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawPoints({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            pointsMesh: inputs.babylonMesh,
            points: inputs.entity as Inputs.Base.Point3[],
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.points, options, result);
        return result;
    }

    private handleLines(inputs: StillDrawing): BABYLON.GreasedLineMesh | undefined {
        let options = this.withDefaults(inputs.options, this.defaultPolylineOptions, this.context.drawDefaults?.lines);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawPolylinesWithColours({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            polylinesMesh: inputs.babylonMesh as BABYLON.GreasedLineMesh,
            polylines: (inputs.entity as (Inputs.Base.Line3 | Inputs.Base.Segment3)[]).map(line => ({ points: this.endsOfLine(line) })),
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.lines, options, result);
        return result;
    }

    private handleFrames(inputs: StillDrawing): BABYLON.GreasedLineMesh | undefined {
        let options = inputs.options ? inputs.options : this.defaultFrameOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const style = resolveDto(Inputs.Draw.DrawFrameOptions, options) as Resolved.Draw.DrawFrameOptions;
        const entity: unknown = inputs.entity;
        const frames: Inputs.Base.Frame[] = this.detectFrames(entity) ? entity : this.detectFrame(entity) ? [entity] : [];
        const type = Array.isArray(entity) ? Inputs.Draw.drawingTypes.frames : Inputs.Draw.drawingTypes.frame;
        const { polylines, colours } = this.frameMarkerLines(frames, style);
        if (polylines.length === 0) {
            if (style.updatable) {
                inputs.babylonMesh?.dispose();
            }
            return undefined;
        }
        const result = this.drawHelper.drawPolylinesWithColours({
            polylinesMesh: inputs.babylonMesh as BABYLON.GreasedLineMesh,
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

    private handleMechanismPose(inputs: StillDrawing): BABYLON.Mesh | undefined {
        let options = inputs.options ? inputs.options : this.defaultMechanismOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const style = resolveDto(Inputs.Draw.DrawMechanismOptions, options) as Resolved.Draw.DrawMechanismOptions;
        return this.drawHelper.drawMechanism({
            pose: this.mechanismPoseOf(inputs.entity), style, widths: MECHANISM_LINE_WIDTHS, earlier: inputs.babylonMesh,
            finish: drawn => { this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.mechanismPose, options, drawn); },
        });
    }

    private handleCollisionReport(inputs: StillDrawing): BABYLON.Mesh | undefined {
        let options = inputs.options ? inputs.options : this.defaultCollisionsOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const style = resolveDto(Inputs.Draw.DrawCollisionsOptions, options) as Resolved.Draw.DrawCollisionsOptions;
        return this.drawHelper.drawCollisions({
            report: this.collisionReportOf(inputs.entity), style, widths: MECHANISM_LINE_WIDTHS, earlier: inputs.babylonMesh,
            finish: drawn => { this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.collisionReport, { ...options, updatable: true }, drawn); },
        });
    }

    private handlePolylines(inputs: StillDrawing, type = Inputs.Draw.drawingTypes.polylines): BABYLON.GreasedLineMesh | undefined {
        let options = this.withDefaults(inputs.options, this.defaultPolylineOptions, this.context.drawDefaults?.lines);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawPolylinesWithColours({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            polylinesMesh: inputs.babylonMesh as BABYLON.GreasedLineMesh,
            polylines: inputs.entity as Inputs.Base.Polyline3[],
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(type, options, result);
        return result;
    }

    private handleVerbSurface(inputs: StillDrawing): BABYLON.Mesh {
        let options = inputs.options ? inputs.options : this.defaultBasicOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawSurface({
            ...this.basicOptions(options),
            surfaceMesh: inputs.babylonMesh,
            surface: inputs.entity,
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.verbSurface, options, result);
        return result;
    }

    private handleVerbCurve(inputs: StillDrawing): BABYLON.GreasedLineMesh {
        let options = this.withDefaults(inputs.options, this.defaultPolylineOptions, this.context.drawDefaults?.lines);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawCurve({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            curveMesh: inputs.babylonMesh as BABYLON.GreasedLineMesh,
            curve: inputs.entity,
        } as Inputs.Verb.DrawCurveDto<BABYLON.GreasedLineMesh>);
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.verbCurve, options, result);
        return result;
    }

    private handleNode(inputs: StillDrawing): BABYLON.TransformNode {
        let options = inputs.options ? inputs.options : this.defaultNodeOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = inputs.entity as BABYLON.TransformNode;
        const existing = new Set(result.getChildMeshes());
        this.node.drawNode({
            ...this.nodeOptions(options),
            node: result,
        });
        const triad = result.getChildMeshes().filter(m => !existing.has(m));
        this.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.node, options, result, triad);
        return result;
    }

    private handleJscadPath(inputs: StillDrawing): BABYLON.GreasedLineMesh {
        const points = this.pathToPolylinePoints(inputs.entity as Inputs.JSCAD.JSCADPath2);
        return this.handlePolyline({ ...inputs, entity: { points } }, Inputs.Draw.drawingTypes.jscadPath);
    }

    private handleJscadPaths(inputs: StillDrawing): BABYLON.GreasedLineMesh | undefined {
        const paths = inputs.entity as Inputs.JSCAD.JSCADPath2[];
        const polylines = paths.map(path => ({ points: this.pathToPolylinePoints(path) }));
        return this.handlePolylines({ ...inputs, entity: polylines }, Inputs.Draw.drawingTypes.jscadPaths);
    }

    private handlePolyline(inputs: StillDrawing, type = Inputs.Draw.drawingTypes.polyline): BABYLON.GreasedLineMesh {
        let options = this.withDefaults(inputs.options, this.defaultPolylineOptions, this.context.drawDefaults?.lines);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawPolylineClose({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            polylineMesh: inputs.babylonMesh as BABYLON.GreasedLineMesh,
            polyline: inputs.entity as Inputs.Base.Polyline3,
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(type, options, result);
        return result;
    }

    private handlePoint(inputs: StillDrawing): BABYLON.Mesh {
        let options = inputs.options ? inputs.options : this.defaultBasicOptions;
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawPoint({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            pointMesh: inputs.babylonMesh,
            point: inputs.entity as Inputs.Base.Point3,
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.point, options, result);
        return result;
    }

    private handleLine(inputs: StillDrawing): BABYLON.GreasedLineMesh | undefined {
        let options = this.withDefaults(inputs.options, this.defaultPolylineOptions, this.context.drawDefaults?.lines);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const result = this.drawHelper.drawPolylinesWithColours({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            polylinesMesh: inputs.babylonMesh as BABYLON.GreasedLineMesh,
            polylines: [{ points: this.endsOfLine(inputs.entity as Inputs.Base.Line3 | Inputs.Base.Segment3) }],
        });
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.line, options, result);
        return result;
    }

    private handleJscadMeshes(inputs: StillDrawing, meshes: (Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3)[]): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options, this.defaultPolylineOptions, this.context.drawDefaults?.jscad);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        return this.drawHelper.drawSolidOrPolygonMeshes({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            jscadMesh: inputs.babylonMesh,
            meshes,
        }).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.jscadMeshes, options, r);
            return r;
        });
    }

    private handleManifoldShape(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawManifoldOrCrossSectionOptions | undefined, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), this.context.drawDefaults?.manifold);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        return this.drawHelper.drawManifoldOrCrossSection({
            ...this.manifoldOptions(options),
            manifoldOrCrossSection: inputs.entity as Inputs.Manifold.ManifoldPointer,
        }).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.manifold, options, r);
            return r as BABYLON.Mesh;
        });
    }

    private handleManifoldShapes(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawManifoldOrCrossSectionOptions | undefined, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), this.context.drawDefaults?.manifold);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        return this.drawHelper.drawManifoldsOrCrossSections({
            ...this.manifoldOptions(options),
            manifoldsOrCrossSections: inputs.entity as Inputs.Manifold.ManifoldPointer[],
        }).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.manifold, options, r);
            return r;
        });
    }

    private handleManifoldMesh(inputs: StillDrawing): Promise<BABYLON.Mesh | undefined> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawManifoldOrCrossSectionOptions | undefined, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), this.context.drawDefaults?.manifold);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const drawn = this.drawHelper.drawManifoldMesh(inputs.entity as Inputs.Manifold.DecomposedManifoldMeshDto, this.manifoldOptions(options));
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.manifold, options, drawn);
        return Promise.resolve(drawn);
    }

    private handleManifoldMeshes(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawManifoldOrCrossSectionOptions | undefined, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), this.context.drawDefaults?.manifold);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const drawn = this.drawHelper.drawManifoldMeshes(inputs.entity as Inputs.Manifold.DecomposedManifoldMeshDto[], this.manifoldOptions(options));
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.manifold, options, drawn);
        return Promise.resolve(drawn);
    }

    private handleIndexedMesh(inputs: StillDrawing): Promise<BABYLON.Mesh | undefined> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawManifoldOrCrossSectionOptions | undefined, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), this.context.drawDefaults?.manifold);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const drawn = this.drawHelper.drawIndexedMesh(inputs.entity as Inputs.Base.IndexedMesh, this.manifoldOptions(options));
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.indexedMesh, options, drawn);
        return Promise.resolve(drawn);
    }

    private handleIndexedMeshes(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawManifoldOrCrossSectionOptions | undefined, new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), this.context.drawDefaults?.manifold);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        const drawn = this.drawHelper.drawIndexedMeshes(inputs.entity as Inputs.Base.IndexedMesh[], this.manifoldOptions(options));
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.indexedMesh, options, drawn);
        return Promise.resolve(drawn);
    }

    private handleRecipeMeshes(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const options = (inputs.options ?? inputs.babylonMesh?.metadata?.options ?? new Inputs.Draw.DrawRecipeMeshesOptions()) as Inputs.Draw.DrawRecipeMeshesOptions;
        const drawn = this.drawHelper.drawRecipeMeshes(inputs.entity as Inputs.Manifold.RecipeMeshesDto, options);
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.recipeMeshes, options, drawn);
        drawn.getChildMeshes().forEach((mesh) => { mesh.isPickable = true; });
        return Promise.resolve(drawn);
    }

    private handleOcctShape(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawOcctShapeOptions | undefined, new Inputs.Draw.DrawOcctShapeOptions(), this.context.drawDefaults?.occt);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        return this.drawHelper.drawShape({
            ...this.occtOptions(options),
            shape: inputs.entity as Inputs.OCCT.TopoDSShapePointer,
        }).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occt, options, r);
            return r;
        });
    }

    private handleOcctShapes(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options as Inputs.Draw.DrawOcctShapeOptions | undefined, new Inputs.Draw.DrawOcctShapeOptions(), this.context.drawDefaults?.occt);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        return this.drawHelper.drawShapes({
            ...this.occtOptions(options),
            shapes: inputs.entity as Inputs.OCCT.TopoDSShapePointer[],
        }).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occt, options, r);
            return r;
        });
    }

    private handleShapeWithAppearance(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const given = this.givenOcctOptions(inputs);
        if (isSheetDrawOptions(given) && this.detectSheetPart(inputs.entity)) {
            return this.handleSheetPart(inputs.entity, given);
        }
        const options = this.occtOptions(given);
        return this.drawHelper.drawShapeWithAppearance(inputs.entity as Inputs.Draw.ShapeWithAppearance, options).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occt, options, r);
            return r;
        });
    }

    private sheetOptionsOf(given: Inputs.Draw.DrawOptions): Resolved.Draw.DrawOcctShapeOptions & DrawSheetPieces {
        const shape = resolveDto(Inputs.Draw.DrawOcctShapeOptions, { ...this.context.drawDefaults?.occt, ...given }) as Resolved.Draw.DrawOcctShapeOptions;
        return sheetDrawOptionsOf(shape, given, Inputs.Draw);
    }

    private handleSheetPart(part: DrawableSheetPart, given: Inputs.Draw.DrawOptions): Promise<BABYLON.Mesh> {
        const options = this.sheetOptionsOf(given);
        return this.drawHelper.drawSheetPart(part, options).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occt, options, r);
            return r;
        });
    }

    private handleShapesWithAppearance(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const given = this.givenOcctOptions(inputs);
        const entities = asShapesWithAppearance(inputs.entity as (Inputs.OCCT.TopoDSShapePointer | Inputs.Draw.ShapeWithAppearance)[]);
        if (isSheetDrawOptions(given) && entities.some(entity => this.detectSheetPart(entity))) {
            const sheetOptions = this.sheetOptionsOf(given);
            return this.drawHelper.drawSheetParts(entities, sheetOptions).then(r => {
                this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occtShapes, sheetOptions, r);
                return r;
            });
        }
        const options = this.occtOptions(given);
        return this.drawHelper.drawShapesWithAppearance(entities, options).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occtShapes, options, r);
            return r;
        });
    }

    private handleDesignBuild(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const options = this.mergedOcctShapeOptions(inputs);
        return this.drawHelper.drawDesignBuild(inputs.entity as Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSection<Inputs.OCCT.TopoDSShapePointer>, options, inputs.babylonMesh).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occtShapes, options, r);
            return r;
        });
    }

    private async handleOcctDocument(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const given = this.givenOrDrawnOptions(inputs, new Inputs.Draw.DrawOcctDocumentOptions());
        const options = this.mergedOcctDocumentOptions(given);
        const document = inputs.entity as Inputs.OCCT.TDocStdDocumentPointer;
        const [mesh, annotations] = await Promise.all([
            this.drawHelper.documentMesh(document, options),
            options.drawAnnotations ? this.drawHelper.documentAnnotations(document, options) : undefined,
        ]);
        const drawing = annotations === undefined ? undefined : annotationsDrawingOf(annotationsInView(annotations, options.annotationsView), options.annotationsFilled);
        if (options.drawFaces) {
            checkDrawableMesh(mesh);
        }
        const sized = this.drawHelper.withEdgeWidthSized(options, [mesh]);
        const drawn = await this.drawHelper.handleDecomposedMesh(sized, mesh, sized);
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occtDocument, given, drawn);
        if (drawing !== undefined) {
            this.drawHelper.drawAnnotations(drawing, options).parent = drawn;
        }
        return drawn;
    }

    private handleDocumentAnnotations(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const given = this.givenOrDrawnOptions(inputs, new Inputs.Draw.DrawOcctDocumentOptions());
        const options = this.mergedOcctDocumentOptions(given);
        const drawn = this.drawHelper.drawDocumentAnnotations(inputs.entity as Models.OCCT.DocumentAnnotations, options);
        drawn.metadata = { shadows: false };
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occtAnnotations, given, drawn);
        return Promise.resolve(drawn);
    }

    private handleHatchedSection(inputs: StillDrawing): Promise<BABYLON.Mesh> {
        const given = this.givenOrDrawnOptions(inputs, new Inputs.Draw.DrawHatchedSectionOptions());
        const options = this.mergedHatchedSectionOptions(given);
        const drawn = this.drawHelper.drawHatchedSection(inputs.entity as Models.OCCT.HatchedSection<Inputs.OCCT.TopoDSShapePointer>, options);
        this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.occtHatchedSection, given, drawn);
        return Promise.resolve(drawn);
    }

    private handleJscadMesh(inputs: StillDrawing, mesh: Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3): Promise<BABYLON.Mesh> {
        let options = this.withDefaults(inputs.options, this.defaultBasicOptions, this.context.drawDefaults?.jscad);
        if (!inputs.options && inputs.babylonMesh && inputs.babylonMesh.metadata.options) {
            options = inputs.babylonMesh.metadata.options;
        }
        return this.drawHelper.drawSolidOrPolygonMesh({
            ...options as Inputs.Draw.DrawBasicGeometryOptions,
            jscadMesh: inputs.babylonMesh,
            mesh,
        }).then(r => {
            this.applyGlobalSettingsAndMetadataAndShadowCasting(Inputs.Draw.drawingTypes.jscadMesh, options, r);
            return r;
        });
    }

    private applyNodeSettingsAndMetadata(type: Inputs.Draw.drawingTypes, options: Inputs.Draw.DrawOptions, node: BABYLON.TransformNode, meshes: BABYLON.AbstractMesh[]): void {
        const typemeta = { type, options };
        const sgs = this.context.scene.metadata.shadowGenerators as BABYLON.ShadowGenerator[];

        meshes.forEach(m => { m.isPickable = false; });

        const shadowsEnabled = !(node.metadata && node.metadata.shadows === false);
        if (shadowsEnabled && sgs.length > 0) {
            meshes.forEach(m => {
                m.receiveShadows = true;
                sgs.forEach(sg => sg.addShadowCaster(m));
            });
        }

        node.metadata = node.metadata ? { ...node.metadata, ...typemeta } : typemeta;
    }

    private applyGlobalSettingsAndMetadataAndShadowCasting(type: Inputs.Draw.drawingTypes, options: Inputs.Draw.DrawOptions, result: BABYLON.Mesh | undefined): void {
        if (result) {
            const typemeta = { type, options };
            const sgs = this.context.scene.metadata.shadowGenerators as BABYLON.ShadowGenerator[];

            result.isPickable = false;
            result.getChildMeshes().forEach(m => { m.isPickable = false; });

            let shadowsEnabled = true;
            if (result.metadata && result.metadata.shadows === false) {
                shadowsEnabled = false;
            }
            if (shadowsEnabled) {
                if (sgs.length > 0) {
                    result.receiveShadows = true;
                    sgs.forEach(sg => sg.addShadowCaster(result));
                    result.getChildMeshes().forEach(m => {
                        m.receiveShadows = true;
                        sgs.forEach(sg => sg.addShadowCaster(m));
                    });
                }
            }
            result.metadata = result.metadata ? { ...result.metadata, ...typemeta } : typemeta;
        }
    }

}
