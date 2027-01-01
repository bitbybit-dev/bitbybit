
import type { Context } from "./context";
import * as Inputs from "./inputs";
import { liveDrawingSceneOf } from "./live-drawing-scene";
import { DrawHelperCore, MaterialCache, MechanismDrawings, TextureCache, TextureTwins, decalMeshesOf, lookMaterialKeyOf, decalMaterialKeyOf, lookUnwrapsInputsOf, annotationsDrawingOf, coloredMeshOf, annotationsInView, checkDrawableMesh, checkedDrawableMeshes, isMeshOfFacesAndEdges, documentAnnotationsInputs, documentMeshInputs, hatchedSectionDrawingOf, checkKeptDesignMesh, defaultEdgeColor, DesignMeshCache, designOptionsKeyOf, analysisRangeKeyOf, edgeColorsOf, lookGroupsOf, solidLookMeshesOf, lookGroupsOfColors, lookMeshesOf, designDrawPlanOf, designMeshesOf, designMeshingTextOf, meshesByKeyOf, keptMeshKeyOf, isShapeReferences, isShapeWithAppearance, sheetLinesDrawOptionsOf, sheetLinesInputsOf, sheetLooksInputsOf, isDrawableSheetPart, lookedShapesOf, sheetPlainOptionsOf } from "@bitbybit-dev/core";
import { releaseDecalImage, releaseLookImages, repointLookSlots, wearDecalImage, wearLookImages } from "./look-textures";
import type { AnnotationsDrawing, DocumentDrawing, DrawableSheetPart, DrawSheetPieces, FlatTriangles, HatchedSectionDrawing, LiveDrawingScene, DesignDrawPlan, KeptDesignMesh, DrawableShapeMesh } from "@bitbybit-dev/core";
import type { CollisionDrawing, DecalMesh, FaceLook, FaceRange, ImageDecal, LookImage, LookMesh, MechanismDrawing, MeshPart, PartPlacement } from "@bitbybit-dev/core";
import type { ArrowHeadOptions, ColorMapOptions, ColoredPlacedMeshData, DesignDrawnPart, FaceMaterialOption, GrowingMeshData, PlacedMeshData, PlacedMeshLook, TessellatedSurface } from "@bitbybit-dev/core";
import { CHANNEL_MAX, MATRIX_SIZE } from "@bitbybit-dev/core/lib/api/draw-numbers.constants";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import type { JSCADText } from "@bitbybit-dev/jscad-worker";
import type { Vector } from "@bitbybit-dev/base";
import { messageOf, resolveDto } from "@bitbybit-dev/base";
import type { JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import type { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import type { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import * as pc from "playcanvas";
import { DEFAULT_COLORS, INDEX_TEXT_RAISE, INDEX_TEXT_SIZE, MANY_POINTS, MANY_POINTS_SPHERE_BANDS, MATERIAL_DEFAULTS, POINT_SPHERE_BANDS, RAISED_DEPTH_OFFSET } from "./constants";
import type * as Resolved from "./resolved-inputs";
import type { InstancedPointsEntity, PointInDrawing, PointsLook, SegmentedLinePositions } from "./draw-helper-types";
import { RecipeMeshesDrawer } from "./draw-recipe-meshes";
import { showLinesOver } from "./lines-over";

function float32ViewOf(locked: ArrayBuffer | ArrayBufferView): Float32Array {
    if (ArrayBuffer.isView(locked)) {
        return new Float32Array(locked.buffer, locked.byteOffset, locked.byteLength / Float32Array.BYTES_PER_ELEMENT);
    }
    return new Float32Array(locked);
}

const MIRRORED_AXIS_END = 3;
const ANALYSIS_COLOR_SIZE = 4;
const BACK_FACE_DEPTH_OFFSET = 0.1;
const BACK_FACE_METALNESS = 0.4;
const BACK_FACE_GLOSS = 0.2;

type PolylineEntity = Inputs.Draw.PolylineEntity;

type LookedEntity = pc.Entity & { faceRanges?: FaceRange[][] };

interface DesignPartLabel {
    part: string;
    paths: string[];
}

type DesignPartEntity = pc.Entity & { designPart?: DesignPartLabel };

interface DesignPartDrawn {
    part: string;
    key: string;
    matrices: Float32Array;
    buffer: pc.VertexBuffer;
    entity: DesignPartEntity;
    faces: pc.Entity | undefined;
    edges: pc.Entity | undefined;
    isoCurves: pc.Entity | undefined;
}

interface DesignDrawState {
    placements: Map<string, PartPlacement[]>;
    meshes: Map<string, DrawableShapeMesh>;
    signature: string;
    looks: string;
    precision: number;
    meshing: string;
    analysisRange: string;
    parts: DesignPartDrawn[];
}

export class DrawHelper extends DrawHelperCore {

    private readonly materialCache = new MaterialCache<pc.StandardMaterial>({
        free: material => {
            material.destroy();
            this.releaseImagesOf(material);
        },
        worn: () => this.wornMaterials(),
    });

    private readonly lookTwins = new TextureTwins<pc.Texture, pc.StandardMaterial>(repointLookSlots);
    private readonly lookTextures = new TextureCache<pc.Texture>(texture => {
        this.lookTwins.forget(texture);
        texture.destroy();
    });

    private readonly lookImages = new Map<pc.StandardMaterial, LookImage[]>();
    private readonly decalImages = new Map<pc.StandardMaterial, Models.OCCT.DesignBuiltImage>();

    private readonly designStates = new WeakMap<pc.Entity, DesignDrawState>();

    private readonly designBuffers = new WeakMap<pc.Entity, pc.VertexBuffer>();

    private readonly pointsLooks = new WeakMap<pc.Entity, PointsLook>();

    private readonly modelledPlaces = new WeakMap<pc.Entity, pc.Mat4>();
    private readonly destroyed = new WeakSet<pc.Entity>();
    private readonly mechanisms = new MechanismDrawings<pc.GraphNode, pc.Entity>({
        newRoot: () => {
            const root = this.newRoot("mechanism");
            root.once("destroy", () => this.destroyed.add(root));
            return root;
        },
        childrenOf: root => root.children,
        drawLines: ({ polylines, colours, width, isOver }, updatable, earlier) => {
            const lines = this.drawPolylinesWithColours({ polylinesMesh: earlier as pc.Entity | undefined, polylines, colours, size: width, opacity: 1, updatable });
            if (isOver) {
                showLinesOver(lines);
            }
            return lines;
        },
        attach: (line, root) => { line.reparent(root); },
        remove: node => { node.destroy(); },
        drawMesh: (mesh, options, isRaised) => this.drawIndexedMesh(mesh, options, isRaised ? RAISED_DEPTH_OFFSET : 0),
        place: (root, matrix) => { this.standAt(root, new pc.Mat4().set([...matrix])); },
        isGone: root => this.destroyed.has(root),
        askForFrame: () => { this.context.live.askForFrame(); },
    }, () => this.context.meshFiles);
    readonly liveScene: LiveDrawingScene<pc.Entity> = liveDrawingSceneOf(() => this.newRoot("live"));

    private readonly recipeDrawer = new RecipeMeshesDrawer({
        scene: () => this.context.scene,
        device: () => this.context.app.graphicsDevice,
        entityId: (type) => this.generateEntityId(type),
        material: (transparent, metallic, roughness) => this.recipeMaterial(transparent, metallic, roughness),
    });

    private readonly designMeshes = new DesignMeshCache<DrawableShapeMesh>();
    
    private entityIdCounter = 0;
    private readonly instanceId = `pc-${Date.now()}`;

    constructor(
        private readonly context: Context,
        private readonly solidText: JSCADText,
        public override readonly vector: Vector,
        private readonly jscadWorkerManager: JSCADWorkerManager,
        private readonly manifoldWorkerManager: ManifoldWorkerManager,
        private readonly occWorkerManager: OCCTWorkerManager
    ) {
        super(vector);
    }


    /**
     * Check if DrawHelper has been disposed
     * @returns True if disposed, false otherwise
     */
    public isDisposed(): boolean {
        return this.materialCache.size === 0;
    }

    async drawManifoldsOrCrossSections(inputs: Inputs.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, pc.StandardMaterial>): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.Manifold.DrawManifoldsOrCrossSectionsDto, inputs) as Resolved.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, pc.StandardMaterial>;
        try {
            const decomposeInputs = { manifoldsOrCrossSections: resolved.manifoldsOrCrossSections, minSharpAngle: this.manifoldSharpAngle(resolved) };
            const decomposedMesh: Inputs.Manifold.DecomposedManifoldMeshDto[] = await this.manifoldWorkerManager.genericCallToWorkerPromise("decomposeManifoldsOrCrossSections", decomposeInputs);
            return this.manifoldMeshContainer(decomposedMesh.map(dec => this.handleDecomposedManifold(dec, resolved)));
        } catch (error) {
            console.error("Error drawing manifolds or cross sections:", error);
            throw new Error(`Failed to draw manifolds or cross sections: ${messageOf(error)}`, { cause: error });
        }
    }

    async drawManifoldOrCrossSection(inputs: Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, pc.StandardMaterial>): Promise<pc.Entity | undefined> {
        const resolved = resolveDto(Inputs.Manifold.DrawManifoldOrCrossSectionDto, inputs) as Resolved.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, pc.StandardMaterial>;
        try {
            const decomposeInputs = { manifoldOrCrossSection: resolved.manifoldOrCrossSection, minSharpAngle: this.manifoldSharpAngle(resolved) };
            const decomposedMesh: Inputs.Manifold.DecomposedManifoldMeshDto = await this.manifoldWorkerManager.genericCallToWorkerPromise("decomposeManifoldOrCrossSection", decomposeInputs);
            return this.handleDecomposedManifold(decomposedMesh, resolved);
        } catch (error) {
            console.error("Error drawing manifold or cross section:", error);
            throw new Error(`Failed to draw manifold or cross section: ${messageOf(error)}`, { cause: error });
        }
    }

    drawManifoldMesh(mesh: Inputs.Manifold.DecomposedManifoldMeshDto, options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): pc.Entity | undefined {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        return this.handleDecomposedManifold(mesh, resolved);
    }

    drawManifoldMeshes(meshes: Inputs.Manifold.DecomposedManifoldMeshDto[], options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): pc.Entity {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        return this.manifoldMeshContainer(meshes.map(mesh => this.handleDecomposedManifold(mesh, resolved)));
    }

    /**
     * Draws an indexed mesh as a Manifold mesh is drawn: shaded by its normals when it has them, and
     * otherwise smoothly across edges flatter than the options' sharp angle, with its back faces when
     * asked. The mesh is checked first and left as it is.
     * @param mesh - The positions, triangle indices and optional normals
     * @param options - The face color or material, the shading and the back faces
     * @param depthOffset - How far its faces count as lying behind where they are, to the renderer; less than 0 lays them over faces at the same place
     * @returns The entity added to the scene, or undefined when the mesh has no triangles
     * @throws Error when the mesh cannot be drawn, naming what is wrong with it
     * @beta
     */
    drawIndexedMesh(mesh: Inputs.Base.IndexedMesh, options: Inputs.Draw.DrawManifoldOrCrossSectionOptions, depthOffset = 0): pc.Entity | undefined {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        return this.handleDecomposedManifold(this.indexedMeshVertexData(mesh), resolved, depthOffset);
    }

    /**
     * Draws indexed meshes, each as `drawIndexedMesh` draws one, after checking all of them, so a mesh
     * that cannot be drawn leaves nothing in the scene.
     * @param meshes - The indexed meshes
     * @param options - The face color or material, the shading and the back faces, shared by every mesh
     * @returns An entity holding one entity per indexed mesh with triangles, in order, added to the scene
     * @throws Error when a mesh cannot be drawn, naming it by its place in the list
     * @beta
     */
    drawIndexedMeshes(meshes: Inputs.Base.IndexedMesh[], options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): pc.Entity {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        const adapted = meshes.map((mesh, at) => this.indexedMeshVertexData(mesh, `Indexed mesh ${at}`));
        return this.manifoldMeshContainer(adapted.map(mesh => this.handleDecomposedManifold(mesh, resolved)));
    }

    drawRecipeMeshes(meshes: Inputs.Manifold.RecipeMeshesDto, options: Inputs.Draw.DrawRecipeMeshesOptions): pc.Entity {
        const resolved = resolveDto(Inputs.Draw.DrawRecipeMeshesOptions, options) as Resolved.Draw.DrawRecipeMeshesOptions;
        return this.recipeDrawer.draw(meshes, resolved);
    }

    setRecipeElementsVisible(resolved: Resolved.Draw.RecipeElementsVisibilityDto<pc.Entity>): void {
        this.recipeDrawer.setVisible(resolved.drawn, resolved.keys, resolved.visible);
    }

    setRecipeElementsColour(resolved: Resolved.Draw.RecipeElementsColourDto<pc.Entity>): void {
        this.recipeDrawer.setColour(resolved.drawn, resolved.keys, resolved.colour, resolved.opacity);
    }

    recipeElementOfPick(inputs: Inputs.Draw.RecipeElementPickDto<pc.Entity, pc.MeshInstance>): string | undefined {
        return this.recipeDrawer.elementOfPick(inputs.drawn, inputs.mesh, inputs.triangle);
    }

    private recipeMaterial(transparent: boolean, metallic: number, roughness: number): pc.StandardMaterial {
        return this.getOrCreateMaterial(`recipe:${transparent}:${metallic}:${roughness}`, 1, 0, () => {
            const material = new pc.StandardMaterial();
            material.name = this.generateEntityId("recipeMaterial");
            material.diffuse = new pc.Color(1, 1, 1);
            material.diffuseVertexColor = true;
            material.useMetalness = true;
            material.metalness = metallic;
            material.gloss = 1 - roughness;
            if (transparent) {
                material.blendType = pc.BLEND_NORMAL;
                material.opacityVertexColor = true;
                material.opacityVertexColorChannel = "a";
                material.depthWrite = false;
            }
            material.update();
            return material;
        });
    }

    async drawShape(inputs: Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>;
        try {
            const safeWorkerOptions = this.getMeshingOptions(resolved);
            const decomposedMesh: DrawableShapeMesh = await this.occWorkerManager.genericCallToWorkerPromise("shapeToMeshBuffers", safeWorkerOptions);
            const analysed = this.withSurfaceAnalysisRange(resolved, [decomposedMesh]);
            return this.keepSurfaceAnalysisRange(await this.handleDecomposedMesh(analysed, decomposedMesh, analysed), analysed);
        } catch (error) {
            console.error("Error drawing OCCT shape:", error);
            throw new Error(`Failed to draw OCCT shape: ${messageOf(error)}`, { cause: error });
        }
    }

    async drawShapes(inputs: Inputs.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapesDto, inputs) as Resolved.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>;
        try {
            const safeWorkerOptions = this.getMeshingOptions(resolved);
            const meshes: DrawableShapeMesh[] = await this.occWorkerManager.genericCallToWorkerPromise("shapesToMeshBuffers", safeWorkerOptions);
            if (resolved.drawFaces) {
                meshes.forEach(checkDrawableMesh);
            }
            const pooled = this.withSurfaceAnalysisRange(resolved, meshes);
            const meshesSolved = await Promise.all(meshes.map(async decomposedMesh => this.handleDecomposedMesh(pooled, decomposedMesh, pooled)));
            const containerId = this.generateEntityId("shapesMeshContainer");
            const shapesMeshContainer = new pc.Entity(containerId);
            this.context.scene.addChild(shapesMeshContainer);
            meshesSolved.forEach(mesh => {
                shapesMeshContainer.addChild(mesh);
            });
            return this.keepSurfaceAnalysisRange(shapesMeshContainer, pooled);
        } catch (error) {
            console.error("Error drawing OCCT shapes:", error);
            throw new Error(`Failed to draw OCCT shapes: ${messageOf(error)}`, { cause: error });
        }
    }

    async drawSolidOrPolygonMesh(inputs: Inputs.JSCAD.DrawSolidMeshDto<pc.Entity>): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.JSCAD.DrawSolidMeshDto, inputs) as Resolved.JSCAD.DrawSolidMeshDto<pc.Entity>;
        try {
            const res: PlacedMeshData = await this.jscadWorkerManager.genericCallToWorkerPromise("shapeToMesh", { mesh: resolved.mesh });
            
            let meshToUpdate: pc.Entity;
            if (resolved.jscadMesh && resolved.updatable) {
                meshToUpdate = resolved.jscadMesh;
            } else {
                meshToUpdate = new pc.Entity(this.generateEntityId("jscadMesh"));
                this.context.scene.addChild(meshToUpdate);
            }
            
            let colour: string | undefined;
            if (resolved.mesh.color && resolved.mesh.color.length > 0) {
                const c = resolved.mesh.color;
                colour = this.normalizeColor(c, DEFAULT_COLORS.DEFAULT);
            } else {
                colour = Array.isArray(resolved.colours) ? resolved.colours[0] : resolved.colours;
            }
            
            const s = this.makeMesh({ 
                ...resolved, 
                colour: colour!,
                drawTwoSided: resolved.drawTwoSided,
                backFaceColour: resolved.backFaceColour,
                backFaceOpacity: resolved.backFaceOpacity
            }, meshToUpdate, res);
            resolved.jscadMesh = s;
            return s;
        } catch (error) {
            console.error("Error drawing JSCAD solid or polygon mesh:", error);
            throw new Error(`Failed to draw JSCAD mesh: ${messageOf(error)}`, { cause: error });
        }
    }

    async drawSolidOrPolygonMeshes(inputs: Inputs.JSCAD.DrawSolidMeshesDto<pc.Entity>): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.JSCAD.DrawSolidMeshesDto, inputs) as Resolved.JSCAD.DrawSolidMeshesDto<pc.Entity>;
        try {
            const res: ColoredPlacedMeshData[] = await this.jscadWorkerManager.genericCallToWorkerPromise("shapesToMeshes", { meshes: resolved.meshes });

            let localOrigin: pc.Entity;
            if (resolved.jscadMesh && resolved.updatable) {
                localOrigin = resolved.jscadMesh;
                this.clearEntity(localOrigin);
            } else {
                localOrigin = new pc.Entity(this.generateEntityId("jscadMeshes"));
            }

            const colourIsArrayAndMatches = Array.isArray(resolved.colours) && resolved.colours.length === res.length;
            const colorsAreArrays = Array.isArray(resolved.colours);

            res.forEach((r, index) => {
                const meshToUpdate = new pc.Entity(this.generateEntityId("jscadMesh", localOrigin.name));
                let colour;
                if (r.color) {
                    colour = this.normalizeColor(r.color, DEFAULT_COLORS.DEFAULT);
                } else if (colourIsArrayAndMatches) {
                    colour = resolved.colours[index];
                } else if (colorsAreArrays) {
                    colour = resolved.colours[0];
                } else {
                    colour = resolved.colours;
                }
                const m = this.makeMesh({ 
                    ...resolved, 
                    colour: colour as string,
                    drawTwoSided: resolved.drawTwoSided,
                    backFaceColour: resolved.backFaceColour,
                    backFaceOpacity: resolved.backFaceOpacity
                }, meshToUpdate, r);
                localOrigin.addChild(m);
            });
            
            this.context.scene.addChild(localOrigin);
            resolved.jscadMesh = localOrigin;
            return localOrigin;
        } catch (error) {
            console.error("Error drawing JSCAD solid or polygon meshes:", error);
            throw new Error(`Failed to draw JSCAD meshes: ${messageOf(error)}`, { cause: error });
        }
    }

    /**
     * Draw multiple polylines with individual colors
     * @param inputs - Polyline drawing inputs
     * @returns Entity containing all polylines
     */
    drawPolylinesWithColours(inputs: Inputs.Polyline.DrawPolylinesDto<pc.Entity> & ColorMapOptions & ArrowHeadOptions): pc.Entity {
        const resolved = resolveDto(Inputs.Polyline.DrawPolylinesDto, inputs) as Resolved.Polyline.DrawPolylinesDto<pc.Entity> & ColorMapOptions & ArrowHeadOptions;
        const strategy = resolved.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;
        
        const processedPoints = this.processPolylinePoints(resolved.polylines as Inputs.Base.Polyline3[]);

        const own = resolved.polylines.map(polyline => {
            const color = polyline.color;
            if (!color) {
                return undefined;
            }
            return Array.isArray(color) ? this.normalizedColorToHex(color[0]!, color[1]!, color[2]!) : color;
        });
        const colours = own.some(c => c !== undefined)
            ? this.resolveAllColors(resolved.colours, resolved.polylines.length, strategy).map((shared, index) => own[index] ?? shared)
            : resolved.colours;

        const existingMesh = (resolved.updatable && resolved.polylinesMesh) 
            ? resolved.polylinesMesh.children[0] as pc.Entity
            : undefined;
        
        const polylineEntity = this.drawPolylines(
            existingMesh,
            processedPoints,
            resolved.updatable,
            resolved.size,
            resolved.opacity,
            colours,
            strategy,
            resolved.arrowSize,
            resolved.arrowAngle
        );
        
        return this.wrapPolylineInGroup(polylineEntity!, resolved.polylinesMesh, resolved.updatable);
    }

    drawMechanism(drawing: MechanismDrawing<pc.Entity>): pc.Entity | undefined {
        return this.mechanisms.draw(drawing);
    }

    drawCollisions(drawing: CollisionDrawing<pc.Entity>): pc.Entity | undefined {
        return this.mechanisms.drawCollisions(drawing);
    }

    async mechanismShapesArrived(drawn: object | undefined): Promise<void> {
        await this.mechanisms.shapesArrived(drawn);
    }

    moveWithLink(body: pc.Entity, link: Inputs.Base.TransformMatrix): void {
        const modelled = this.modelledPlaces.get(body) ?? body.getLocalTransform().clone();
        this.modelledPlaces.set(body, modelled);
        this.standAt(body, new pc.Mat4().set([...link]).mul(modelled));
    }

    drawPoint(inputs: Inputs.Point.DrawPointDto<pc.Entity>): pc.Entity {
        const resolved = resolveDto(Inputs.Point.DrawPointDto, inputs) as Resolved.Point.DrawPointDto<pc.Entity>;
        const vectorPoints = [resolved.point];

        const colorsHex: string[] = Array.isArray(resolved.colours) ? resolved.colours.slice() : [resolved.colours];
        const look: PointsLook = { colours: colorsHex, opacity: resolved.opacity, size: resolved.size };
        if (resolved.pointMesh && resolved.updatable && this.drawnInLook(resolved.pointMesh, look)) {
            this.updatePointsInstances(resolved.pointMesh, vectorPoints);
            return resolved.pointMesh;
        }
        if (resolved.pointMesh && resolved.updatable) {
            resolved.pointMesh.destroy();
        }
        resolved.pointMesh = this.createPointsInLook("pointMesh", vectorPoints, look);
        return resolved.pointMesh;
    }

    drawPolylineClose(inputs: Inputs.Polyline.DrawPolylineDto<pc.Entity> & ArrowHeadOptions): pc.Entity {
        const resolved = resolveDto(Inputs.Polyline.DrawPolylineDto, inputs) as Resolved.Polyline.DrawPolylineDto<pc.Entity> & ArrowHeadOptions;
        const points = resolved.polyline.isClosed
            ? [...resolved.polyline.points, resolved.polyline.points[0]!]
            : resolved.polyline.points;
        return this.drawPolyline(
            resolved.polylineMesh,
            points,
            resolved.updatable,
            resolved.size,
            resolved.opacity,
            resolved.colours,
            resolved.arrowSize,
            resolved.arrowAngle
        );
    }

    drawPolyline(mesh: pc.Entity | undefined,
        pointsToDraw: Inputs.Base.Point3[],
        updatable: boolean, size: number, opacity: number, colours: string | string[],
        arrowSize = 0, arrowAngle = 30): pc.Entity {
        const existingLine = updatable && mesh ? mesh.children[0] as pc.Entity | undefined : undefined;
        const polyline = this.drawPolylines(existingLine, [pointsToDraw], updatable, size, opacity, colours,
            Inputs.Base.colorMapStrategyEnum.lastColorRemainder, arrowSize, arrowAngle);
        return this.wrapPolylineInGroup(polyline!, mesh, updatable);
    }

    drawCurve(inputs: Inputs.Verb.DrawCurveDto<pc.Entity>): pc.Entity {
        const resolved = resolveDto(Inputs.Verb.DrawCurveDto, inputs) as Resolved.Verb.DrawCurveDto<pc.Entity>;
        const points = resolved.curve.tessellate();
        return this.drawPolyline(
            resolved.curveMesh,
            points,
            resolved.updatable,
            resolved.size,
            resolved.opacity,
            resolved.colours
        );
    }

    drawPoints(inputs: Inputs.Point.DrawPointsDto<pc.Entity> & ColorMapOptions): pc.Entity {
        const resolved = resolveDto(Inputs.Point.DrawPointsDto, inputs) as Resolved.Point.DrawPointsDto<pc.Entity> & ColorMapOptions;
        const vectorPoints = resolved.points;
        const strategy = resolved.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;
        
        const coloursHex = this.resolveAllColors(resolved.colours, vectorPoints.length, strategy);
        
        const look: PointsLook = { colours: coloursHex, opacity: resolved.opacity, size: resolved.size };
        if (resolved.pointsMesh && resolved.updatable
            && this.instancedPointCount(resolved.pointsMesh) === vectorPoints.length && this.drawnInLook(resolved.pointsMesh, look)) {
            this.updatePointsInstances(resolved.pointsMesh, vectorPoints);
            return resolved.pointsMesh;
        }
        if (resolved.pointsMesh && resolved.updatable) {
            resolved.pointsMesh.destroy();
        }
        resolved.pointsMesh = this.createPointsInLook("pointsMesh", vectorPoints, look);
        return resolved.pointsMesh;
    }

    updatePointsInstances(group: pc.Entity, positions: Inputs.Base.Point3[]): void {
        const children = group.children;
        
        const positionMap = new Map<number, Inputs.Base.Point3>();
        positions.forEach((pos, index) => {
            positionMap.set(index, pos);
        });

        (children as pc.Entity[]).forEach((child: pc.Entity) => {
            if (child.tags?.has("instancedPoints")) {
                const extendedChild = child as InstancedPointsEntity;
                const instanceBuffer = extendedChild.instanceBuffer;
                const pointIndices = extendedChild.pointIndices;
                
                if (instanceBuffer && pointIndices) {
                    const instanceData = instanceBuffer.lock();
                    if (instanceData) {
                        const floatView = float32ViewOf(instanceData);
                        const tempMat = new pc.Mat4();
                        
                        pointIndices.forEach((originalIndex, instanceIndex) => {
                            const newPos = positionMap.get(originalIndex);
                            if (newPos) {
                                tempMat.setTranslate(newPos[0], newPos[1], newPos[2]);
                                floatView.set(tempMat.data, instanceIndex * MATRIX_SIZE);
                            }
                        });
                        
                        instanceBuffer.unlock();
                    }
                }
            }
            else if (child.tags?.has("singlePoint")) {
                const idx = parseInt(child.name.split("-").pop() || "0");
                if (positions[idx]) {
                    child.setLocalPosition(positions[idx][0], positions[idx][1], positions[idx][2]);
                }
            }
        });
    }

    drawCurves(inputs: Inputs.Verb.DrawCurvesDto<pc.Entity>): pc.Entity {
        const resolved = resolveDto(Inputs.Verb.DrawCurvesDto, inputs) as Resolved.Verb.DrawCurvesDto<pc.Entity>;
        const points = resolved.curves.map(s => ({ points: s.tessellate() }));
        return this.drawPolylinesWithColours({ polylines: points, polylinesMesh: resolved.curvesMesh, ...resolved });
    }

    drawSurfacesMultiColour(inputs: Inputs.Verb.DrawSurfacesColoursDto<pc.Entity> & ColorMapOptions): pc.Entity {
        if (inputs.surfacesMesh && inputs.updatable) {
            this.clearEntity(inputs.surfacesMesh);
        } else {
            inputs.surfacesMesh = new pc.Entity(this.generateEntityId("colouredSurfaces"));
            this.context.scene.addChild(inputs.surfacesMesh);
        }

        const strategy = inputs.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;
        const resolvedColours = this.resolveAllColors(inputs.colours, inputs.surfaces.length, strategy);

        inputs.surfaces.forEach((surface, index) => {
            const srf = this.drawSurface({
                surface,
                colours: resolvedColours[index]!,
                updatable: inputs.updatable,
                opacity: inputs.opacity,
                hidden: inputs.hidden,
                drawTwoSided: inputs.drawTwoSided,
                backFaceColour: inputs.backFaceColour,
                backFaceOpacity: inputs.backFaceOpacity,
            });
            inputs.surfacesMesh!.addChild(srf);
        });

        return inputs.surfacesMesh;
    }

    createOrUpdateSurfacesMesh(
        meshDataConverted: readonly MeshPart[],
        group: pc.Entity | undefined, updatable: boolean, material: pc.StandardMaterial, addToScene: boolean, hidden: boolean
    ): pc.Entity {
        const merged = this.mergeMeshParts(this.drawableMeshParts(meshDataConverted), { colorSize: 4 });
        const mesh = new pc.Mesh(this.context.app.graphicsDevice);
        mesh.setPositions(merged.positions);
        mesh.setNormals(merged.normals);
        mesh.setIndices(merged.indices);
        if (merged.uvs) {
            mesh.setUvs(0, merged.uvs);
        }
        if (merged.colors) {
            mesh.setColors(merged.colors);
        }
        mesh.update(pc.PRIMITIVE_TRIANGLES);

        if (group && updatable) {
            this.clearEntity(group);
        } else {
            group = new pc.Entity(this.generateEntityId("surface"));
            if (addToScene) {
                this.context.scene.addChild(group);
            }
        }
        const entity = new pc.Entity(this.generateEntityId("surfaceChild"));
        entity.addComponent("render", {
            meshInstances: [new pc.MeshInstance(mesh, material)]
        });
        group.addChild(entity);
        if (hidden) {
            group.enabled = false;
        }
        return group;
    }

    private createBackFaceMesh(
        meshDataConverted: readonly MeshPart[],
        backFaceColour: string,
        backFaceOpacity: number,
        zOffset: number
    ): pc.Entity {
        const backMaterial = this.getOrCreateMaterial(backFaceColour + "-back", backFaceOpacity, zOffset + BACK_FACE_DEPTH_OFFSET, () => {
            const mat = new pc.StandardMaterial();
            mat.name = this.generateEntityId("backFaceMaterial");
            mat.diffuse = this.hexToColor(backFaceColour);
            mat.metalness = 0.4;
            mat.gloss = 0.2;
            mat.opacity = backFaceOpacity;
            if (backFaceOpacity < 1) {
                mat.blendType = pc.BLEND_NORMAL;
            }
            mat.depthBias = zOffset + BACK_FACE_DEPTH_OFFSET;
            mat.slopeDepthBias = zOffset + BACK_FACE_DEPTH_OFFSET;
            mat.update();
            return mat;
        });

        const backFaceData = this.prepareBackFaceMeshData(meshDataConverted);

        const mesh = new pc.Mesh(this.context.app.graphicsDevice);
        mesh.setPositions(backFaceData.positions);
        mesh.setNormals(backFaceData.normals);
        mesh.setIndices(backFaceData.indices);
        if (backFaceData.uvs) {
            mesh.setUvs(0, backFaceData.uvs);
        }
        mesh.update(pc.PRIMITIVE_TRIANGLES);

        const group = new pc.Entity(this.generateEntityId("backFaceSurface"));
        const meshInstance = new pc.MeshInstance(mesh, backMaterial);
        const entity = new pc.Entity(this.generateEntityId("backFaceSurfaceChild"));
        entity.addComponent("render", {
            meshInstances: [meshInstance]
        });
        group.addChild(entity);

        return group;
    }

    drawSurface(inputs: Inputs.Verb.DrawSurfaceDto<pc.Entity>): pc.Entity {
        const resolved = resolveDto(Inputs.Verb.DrawSurfaceDto, inputs) as Resolved.Verb.DrawSurfaceDto<pc.Entity>;
        const meshData = resolved.surface.tessellate();

        const meshDataConverted = {
            positions: [],
            indices: [],
            normals: [],
        };

        let countIndices = 0;
        meshData.faces.forEach((faceIndices: number[]) => {
            countIndices = this.parseFaces(faceIndices, meshData, meshDataConverted, countIndices);
        });

        const color = Array.isArray(resolved.colours) ? resolved.colours[0]! : resolved.colours;
        const pbr = this.getOrCreateMaterial(color, resolved.opacity, 0, () => {
            const material = new pc.StandardMaterial();
            material.name = this.generateEntityId("pbrSurface");
            material.diffuse = this.hexToColor(color);
            material.metalness = 0.5;
            material.gloss = 0.3;
            material.opacity = resolved.opacity;
            if (resolved.opacity < 1) {
                material.blendType = pc.BLEND_NORMAL;
            }
            material.update();
            return material;
        });

        const surfaceEntity = this.createOrUpdateSurfacesMesh(
            [meshDataConverted],
            resolved.surfaceMesh,
            resolved.updatable,
            pbr,
            true,
            resolved.hidden,
        );

        if (resolved.drawTwoSided !== false) {
            const backFaceMesh = this.createBackFaceMesh(
                [meshDataConverted],
                resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                resolved.backFaceOpacity,
                0
            );
            surfaceEntity.addChild(backFaceMesh);
        }

        return surfaceEntity;
    }

    private parseFaces(
        faceIndices: number[],
        meshData: Pick<TessellatedSurface, "points" | "normals">,
        meshDataConverted: GrowingMeshData,
        countIndices: number): number {
        faceIndices.forEach((x) => {
            const vn = meshData.normals[x]!;
            meshDataConverted.normals.push(vn[0]!, vn[1]!, vn[2]!);
            const pt = meshData.points[x]!;
            meshDataConverted.positions.push(pt[0]!, pt[1]!, pt[2]!);
            meshDataConverted.indices.push(countIndices);
            countIndices++;
        });
        return countIndices;
    }

    private makeMesh(inputs: PlacedMeshLook, meshToUpdate: pc.Entity, res: PlacedMeshData): pc.Entity {
        const pbr = this.getOrCreateMaterial(inputs.colour, inputs.opacity, 0, () => {
            const material = new pc.StandardMaterial();
            material.name = this.generateEntityId("jscadMaterial");
            material.diffuse = this.hexToColor(inputs.colour);
            material.metalness = 0.4;
            material.gloss = 0.4;
            material.opacity = inputs.opacity;
            if (inputs.opacity < 1) {
                material.blendType = pc.BLEND_NORMAL;
            }
            material.update();
            return material;
        });

        this.createMesh(res.positions, res.indices, res.normals, meshToUpdate, res.transforms, inputs.updatable, pbr);

        if (inputs.drawTwoSided !== false) {
            const backFaceMesh = this.createBackFaceMesh(
                [{ positions: res.positions, indices: res.indices, normals: res.normals }],
                inputs.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                inputs.backFaceOpacity,
                0
            );
            meshToUpdate.addChild(backFaceMesh);
        }

        if (inputs.hidden) {
            meshToUpdate.enabled = false;
        }
        return meshToUpdate;
    }

    private createMesh(
        positions: number[], indices: number[], normals: number[], jscadMesh: pc.Entity, transforms: number[], _updatable: boolean, material: pc.StandardMaterial
    ): void {
        const mesh = new pc.Mesh(this.context.app.graphicsDevice);
        mesh.setPositions(positions);
        mesh.setIndices(indices);
        
        if (!normals || normals.length === 0) {
            const computedNormals = this.computeNormals(positions, indices);
            mesh.setNormals(computedNormals);
        } else {
            mesh.setNormals(normals);
        }
        
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        
        const meshInstance = new pc.MeshInstance(mesh, material);
        this.clearEntity(jscadMesh);
        
        const entity = new pc.Entity(this.generateEntityId("jscadMeshChild"));
        entity.addComponent("render", {
            meshInstances: [meshInstance]
        });
        jscadMesh.addChild(entity);
        
        if (transforms && transforms.length === MATRIX_SIZE) {
            this.standAt(jscadMesh, new pc.Mat4().set(transforms));
        }
    }

    private standAt(entity: pc.Entity, place: pc.Mat4): void {
        const numbers = [...place.data];
        const mirrored = this.mirrors(numbers);
        const turned = mirrored ? new pc.Mat4().set(numbers.map((value, at) => at < MIRRORED_AXIS_END ? -value : value)) : place;
        const scale = place.getScale();
        entity.setLocalPosition(place.getTranslation());
        entity.setLocalRotation(new pc.Quat().setFromMat4(turned));
        entity.setLocalScale(mirrored ? -scale.x : scale.x, scale.y, scale.z);
    }

    /**
     * Meshes an assembly document in the worker as one mesh carrying the document's colors, turned
     * turned by `upAxis`, from the file's Z-up into Y-up by default, or with `keep` in the
     * document's own axes, where `assembly.query.getShapeFromLabel` puts its shapes.
     * @param document - The document the OCCT kernel holds
     * @param options - The drawing options, whose meshing settings mesh the document
     * @returns The mesh of every part the document places
     * @beta
     */
    async documentMesh(document: Inputs.OCCT.TDocStdDocumentPointer, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): Promise<DrawableShapeMesh> {
        return this.occWorkerManager.genericCallToWorkerPromise<DrawableShapeMesh>("docToMesh", documentMeshInputs(document, options));
    }

    /**
     * Reads the annotations of an assembly document in the worker, as
     * `occt.assembly.query.getDocumentAnnotations` does, at the drawing's precision and turned by
     * `upAxis` as `documentMesh` turns the parts.
     * @param document - The document the OCCT kernel holds
     * @param options - The drawing options, whose precision and `upAxis` are read
     * @returns The annotations and the saved views
     * @beta
     */
    documentAnnotations(document: Inputs.OCCT.TDocStdDocumentPointer, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): Promise<Models.OCCT.DocumentAnnotations> {
        return this.occWorkerManager.genericCallToWorkerPromise<Models.OCCT.DocumentAnnotations>("assembly.query.getDocumentAnnotations", documentAnnotationsInputs(document, options));
    }

    /**
     * Draws an assembly document, turned by `upAxis`, its parts in
     * the document's colors, and with
     * `drawAnnotations` its annotations inside the same entity. The annotations are read and laid out
     * before anything is drawn, so a view name no saved view bears leaves nothing in the scene.
     * @param document - The document the OCCT kernel holds
     * @param options - The drawing options
     * @returns The entity holding the document, added to the scene
     * @beta
     */
    async drawDocument(document: Inputs.OCCT.TDocStdDocumentPointer, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): Promise<pc.Entity> {
        const [mesh, annotations] = await Promise.all([
            this.documentMesh(document, options),
            options.drawAnnotations ? this.documentAnnotations(document, options) : undefined,
        ]);
        const drawing = annotations === undefined ? undefined : annotationsDrawingOf(annotationsInView(annotations, options.annotationsView), options.annotationsFilled);
        const drawn = await this.handleDecomposedMesh(options, mesh, options);
        if (drawing !== undefined) {
            this.drawAnnotations(drawing, options).reparent(drawn);
        }
        return drawn;
    }

    /**
     * Draws the annotations `occt.assembly.query.getDocumentAnnotations` read, or with
     * `annotationsView` only those that saved view shows.
     * @param annotations - The annotations and saved views of a document
     * @param options - The drawing options, of which the annotation settings are read
     * @returns An entity holding the lines and the letters, added to the scene
     * @beta
     */
    drawDocumentAnnotations(annotations: Models.OCCT.DocumentAnnotations, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): pc.Entity {
        return this.drawAnnotations(annotationsDrawingOf(annotationsInView(annotations, options.annotationsView), options.annotationsFilled), options);
    }

    /**
     * Draws annotations as a PMI viewer shows them: their lines one pixel wide, as this renderer
     * draws every line, and their letters filled, both in `annotationColour`, unlit and seen from
     * either side, and hidden by the model in front of them like any geometry.
     * @param drawing - The lines and the filled letters, as `annotationsDrawingOf` gives them
     * @param options - The drawing options, of which the annotation settings are read
     * @returns An entity holding the lines and the letters, added to the scene
     * @beta
     */
    drawAnnotations(drawing: AnnotationsDrawing, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): pc.Entity {
        const group = new pc.Entity(this.generateEntityId("annotations"));
        this.context.scene.addChild(group);
        const lines = this.drawPolylines(undefined, drawing.lines, false, options.annotationWidth, 1, options.annotationColour);
        if (lines) {
            group.addChild(lines);
        }
        if (drawing.indices.length > 0) {
            group.addChild(this.flatFill("annotationLetters", drawing, options.annotationColour));
        }
        return group;
    }

    /**
     * Draws a hatched section as a drawing shows a cut: the cut faces filled in `faceColour` with
     * `drawFaces`, their outlines in `edgeColour` with `drawEdges`, and the hatch lines, and any
     * solid hatch, in `hatchColour`. Lines are one pixel wide, as this renderer draws every line, so
     * `hatchWidth` and `edgeWidth` change nothing here. Fills are unlit and seen from either side,
     * lifted a hair along the frame's normal so they show over the cut faces of the shapes the
     * section was cut from, and nothing casts a shadow.
     * @param section - What `occt.operations.hatchedSectionByFrame` returns
     * @param options - The drawing options; `precision` is how closely curved cut edges are followed
     * @returns An entity holding the fills and the lines, added to the scene
     * @beta
     */
    drawHatchedSection(section: Models.OCCT.HatchedSection<Inputs.OCCT.TopoDSShapePointer>, options: Resolved.Draw.DrawOcctShapeOptions & HatchedSectionDrawing): pc.Entity {
        const drawing = hatchedSectionDrawingOf(section, options.precision);
        const group = new pc.Entity(this.generateEntityId("hatchedSection"));
        this.context.scene.addChild(group);
        if (options.drawFaces && drawing.faces.indices.length > 0) {
            group.addChild(this.flatFill("sectionFaces", drawing.faces, options.faceColour));
        }
        if (drawing.ink.indices.length > 0) {
            group.addChild(this.flatFill("sectionInk", drawing.ink, options.hatchColour));
        }
        const lines = this.drawPolylines(undefined, drawing.lines, false, options.hatchWidth, 1, options.hatchColour);
        if (lines) {
            group.addChild(lines);
        }
        const outlines = options.drawEdges ? this.drawPolylines(undefined, drawing.outlines, false, options.edgeWidth, options.edgeOpacity, options.edgeColour) : undefined;
        if (outlines) {
            group.addChild(outlines);
        }
        return group;
    }

    private flatFill(name: string, triangles: FlatTriangles, colour: string): pc.Entity {
        const mesh = new pc.Mesh(this.context.app.graphicsDevice);
        mesh.setPositions(triangles.positions);
        mesh.setIndices(triangles.indices);
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        const material = new pc.StandardMaterial();
        material.name = this.generateEntityId(`${name}Material`);
        material.diffuse = new pc.Color(0, 0, 0);
        material.emissive = this.hexToColor(colour);
        material.useLighting = false;
        material.cull = pc.CULLFACE_NONE;
        material.update();
        const filled = new pc.Entity(this.generateEntityId(name));
        filled.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material)], castShadows: false });
        return filled;
    }

    /**
     * Draws a kernel shape in its appearance: one entity whose faces take their looks, a mesh
     * instance and a material each, its back faces when asked, and its edges once, each in its color.
     * @param entity - The shape with its appearance
     * @param options - The drawing options; the face color is the color of faces no look colors
     * @returns The entity holding the shape, added to the scene
     */
    async drawShapeWithAppearance(entity: Inputs.Draw.ShapeWithAppearance, options: Inputs.Draw.DrawOcctShapeOptions): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        const [mesh] = await this.meshShapesForLooks([entity], resolved);
        const drawable = await this.decalTexts.withTextImages(entity);
        const analysed = this.withSurfaceAnalysisRange(resolved, [mesh!]);
        const shapeGroup = this.lookedShapeEntity(mesh!, drawable.appearance, analysed);
        this.context.scene.addChild(shapeGroup);
        return this.keepSurfaceAnalysisRange(shapeGroup, analysed);
    }

    /**
     * Draws a sheet metal part in its looks: the worker gives it the appearance its sheet options ask
     * for, through `occt.fabrication.sheetMetal.colorByKind`, and its bend lines when asked, through
     * `occt.fabrication.sheetMetal.bendLines`; the part is drawn with that appearance, its bend lines a child of
     * what draws it.
     * @param part - The sheet metal part
     * @param options - The shape options with the sheet's settings over them
     * @returns What draws the part, added to the scene
     */
    async drawSheetPart(part: DrawableSheetPart, options: Resolved.Draw.DrawOcctShapeOptions & DrawSheetPieces): Promise<pc.Entity> {
        const [looked, lines] = await Promise.all([
            this.occWorkerManager.genericCallToWorkerPromise("fabrication.sheetMetal.colorByKind", sheetLooksInputsOf(part, options)),
            options.drawBendLines ? this.occWorkerManager.genericCallToWorkerPromise("fabrication.sheetMetal.bendLines", sheetLinesInputsOf(part, options)) : Promise.resolve([]),
        ]);
        if (!isShapeWithAppearance(looked) || !isShapeReferences(lines)) {
            throw new Error("Coloring a sheet metal part by kind did not return a shape with its appearance, or its bend lines a list.");
        }
        const mesh = await this.drawShapeWithAppearance(looked, options);
        if (lines.length > 0) {
            const drawnLines = await this.drawShapes({ ...sheetLinesDrawOptionsOf(options), shapes: lines });
            drawnLines.reparent(mesh);
        }
        return mesh;
    }

    /**
     * Draws a list of shapes drawn with sheet options, sheet metal parts among them: the worker gives
     * every part its looks and, when asked, its bend lines, all at once; every shape is then drawn
     * with its appearance in one meshing, a shape that is not a part in the region color with the
     * sheet's edges, and the bend lines as one child of what draws them all.
     * @param entities - The shapes, sheet metal parts among them
     * @param options - The shape options with the sheet's settings over them
     * @returns What draws them all, one child per shape in order, added to the scene
     */
    async drawSheetParts(entities: readonly Inputs.Draw.ShapeWithAppearance[], options: Resolved.Draw.DrawOcctShapeOptions & DrawSheetPieces): Promise<pc.Entity> {
        const [looked, lines] = await Promise.all([
            Promise.all(entities.map(entity => isDrawableSheetPart(entity) ? this.occWorkerManager.genericCallToWorkerPromise("fabrication.sheetMetal.colorByKind", sheetLooksInputsOf(entity, options)) : Promise.resolve(entity))),
            Promise.all(entities.map(entity => options.drawBendLines && isDrawableSheetPart(entity) ? this.occWorkerManager.genericCallToWorkerPromise("fabrication.sheetMetal.bendLines", sheetLinesInputsOf(entity, options)) : Promise.resolve([]))),
        ]);
        const shapes = lookedShapesOf(entities, looked);
        const allLines = lines.flat();
        if (!isShapeReferences(allLines)) {
            throw new Error("Drawing the bend lines of sheet metal parts did not return a list of lines for each part.");
        }
        const drawn = await this.drawShapesWithAppearance(shapes, sheetPlainOptionsOf(options));
        if (allLines.length > 0) {
            const drawnLines = await this.drawShapes({ ...sheetLinesDrawOptionsOf(options), shapes: allLines });
            drawnLines.reparent(drawn);
        }
        return drawn;
    }

    /**
     * Draws kernel shapes in their appearance, all meshed in one call to the worker, each as
     * `drawShapeWithAppearance` draws one.
     * @param entities - The shapes with their appearance
     * @param options - The drawing options; the face color is the color of faces no look colors
     * @returns An entity holding one entity per shape, in order, added to the scene
     */
    async drawShapesWithAppearance(entities: readonly Inputs.Draw.ShapeWithAppearance[], options: Inputs.Draw.DrawOcctShapeOptions): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        const meshes = await this.meshShapesForLooks(entities, resolved);
        const pooled = this.withSurfaceAnalysisRange(resolved, meshes);
        const container = new pc.Entity(this.generateEntityId("shapesWithAppearanceContainer"));
        const drawable = await this.decalTexts.allWithTextImages(entities);
        drawable.forEach((entity, index) => {
            container.addChild(this.lookedShapeEntity(meshes[index]!, entity.appearance, pooled));
        });
        this.context.scene.addChild(container);
        return this.keepSurfaceAnalysisRange(container, pooled);
    }

    /**
     * Draws what `occt.design.build` or `occt.design.section` returns. Every part is meshed once, in one call to the worker,
     * into one entity with a mesh instance per look and one for its edges, and every placement is a
     * hardware instance of each, from one buffer of matrices per part. Given the entity an earlier
     * build drew, it redraws in place: when the same parts sit at the same paths, it only moves
     * them, and otherwise it keeps what it drew for every part whose shape and appearance are
     * unchanged under the same options, places it again, and meshes and draws only the rest.
     * @param build - The build to draw
     * @param drawOptions - The drawing options; the face color is the color of faces no look colors
     * @param previous - The entity an earlier build drew, to redraw in place
     * @returns The entity holding the build: `previous` when given, else a new entity added to the scene
     */
    async drawDesignBuild(build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSection<Inputs.OCCT.TopoDSShapePointer>, drawOptions: Inputs.Draw.DrawOcctShapeOptions, previous?: pc.Entity): Promise<pc.Entity> {
        const options = resolveDto(Inputs.Draw.DrawOcctShapeOptions, drawOptions) as Resolved.Draw.DrawOcctShapeOptions;
        const state = previous ? this.designStates.get(previous) : undefined;
        const meshing = this.meshingTextOf(options);
        const planOptions = { ...options, meshing };
        const plan = designDrawPlanOf<Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSectionPart<Inputs.OCCT.TopoDSShapePointer>>(await this.decalTexts.buildWithTextImages(build), planOptions, state);
        if (previous && state && plan.posesOnly) {
            this.poseDesign(state, plan.placements);
            return previous;
        }
        const meshes = await designMeshesOf(plan, planOptions, state, meshing, this.designMeshes, parts => this.meshShapesForLooks(parts, options));
        const looks = designOptionsKeyOf(options);
        const analysed = this.withSurfaceAnalysisRange(options, [...meshes.values()]);
        const analysisRange = analysisRangeKeyOf(analysed);
        const kept = new Map(state && state.looks === looks && state.precision === options.precision && state.meshing === meshing && state.analysisRange === analysisRange
            ? state.parts.filter(drawn => drawn.key === plan.partKeys.get(drawn.part)).map(drawn => [drawn.part, drawn])
            : []);
        const target = previous && state ? previous : this.newRoot("designBuild");
        if (state && target === previous) {
            this.clearDesign(state.parts.filter(drawn => kept.get(drawn.part) !== drawn));
        }
        const drawnParts = this.fillDesign(target, plan, meshes, analysed, kept);
        this.designStates.set(target, { placements: plan.placements, meshes: meshesByKeyOf(plan, meshes), signature: plan.signature, looks, precision: options.precision, meshing, analysisRange, parts: drawnParts });
        return this.keepSurfaceAnalysisRange(target, analysed);
    }


    /**
     * The meshes this drawer keeps for design parts with the given shape hashes, as it meshed them for
     * these drawing options, so a caller can store them and hand them back with `keepDesignMeshes`.
     * They are the drawer's own meshes, not copies, and their numbers are views into buffers the
     * worker handed over, so store them where a structured clone keeps them, such as IndexedDB or a
     * message posted without a transfer list. Never transfer their buffers to another thread, which
     * empties them here too, and never store them as JSON, which turns their typed arrays into plain
     * records: `keepDesignMeshes` refuses both rather than drawing nothing.
     * @param shapeHashes - The parts' shape hashes, as a design build gives them
     * @param drawOptions - The options the parts were drawn with
     * @returns The meshes it keeps, each with its part's shape hash; a part it has not meshed for these options is left out
     */
    keptDesignMeshes(shapeHashes: readonly string[], drawOptions: Inputs.Draw.DrawOcctShapeOptions): KeptDesignMesh<DrawableShapeMesh>[] {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, drawOptions) as Resolved.Draw.DrawOcctShapeOptions;
        const meshing = this.meshingTextOf(resolved);
        return shapeHashes.flatMap(shapeHash => {
            const mesh = this.designMeshes.get(keptMeshKeyOf(shapeHash, meshing));
            return mesh === undefined ? [] : [{ shapeHash, mesh }];
        });
    }

    /**
     * Keeps meshes a caller stored for design parts, so the parts with these shape hashes are drawn with
     * these options without being meshed again. A mesh that is not one of faces and edges is passed over.
     * @param meshes - The meshes, each with its part's shape hash
     * @param drawOptions - The options the meshes were made for
     * @throws Error when a mesh of faces and edges can no longer be drawn: its buffers were transferred
     * to another thread, or it was stored as JSON; then none of the meshes is kept
     */
    keepDesignMeshes(meshes: readonly KeptDesignMesh<unknown>[], drawOptions: Inputs.Draw.DrawOcctShapeOptions): void {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, drawOptions) as Resolved.Draw.DrawOcctShapeOptions;
        const meshing = this.meshingTextOf(resolved);
        const keepable = meshes.filter((kept): kept is KeptDesignMesh<DrawableShapeMesh> => isMeshOfFacesAndEdges(kept.mesh));
        keepable.forEach(checkKeptDesignMesh);
        keepable.forEach(({ shapeHash, mesh }) => this.designMeshes.set(keptMeshKeyOf(shapeHash, meshing), mesh));
    }

    private meshingForLooks(options: Resolved.Draw.DrawOcctShapeOptions): Omit<Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, "faceMaterial"> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, options) as Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">;
        return this.getMeshingOptions(resolved);
    }

    private meshingTextOf(options: Resolved.Draw.DrawOcctShapeOptions): string {
        return designMeshingTextOf(options);
    }

    private async meshShapesForLooks(entities: readonly Inputs.Draw.ShapeWithAppearance[], options: Resolved.Draw.DrawOcctShapeOptions): Promise<DrawableShapeMesh[]> {
        const meshing = this.meshingForLooks(options);
        const meshes: unknown = await this.occWorkerManager.genericCallToWorkerPromise("shapesToMeshBuffers", { ...meshing, shapes: entities.map(entity => entity.shape), ...lookUnwrapsInputsOf(entities.map(entity => entity.appearance)) });
        return checkedDrawableMeshes(meshes, entities.length);
    }

    private lookedShapeEntity(mesh: DrawableShapeMesh, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions): pc.Entity {
        const shapeGroup = new pc.Entity(this.generateEntityId("brepMeshWithAppearance"));
        const zOffset = options.drawEdges || options.drawIsoCurves ? 2 : 0;
        if (options.drawFaces && mesh.faceList.length > 0) {
            shapeGroup.addChild(this.partFaces(mesh, appearance, options, zOffset));
            if (options.drawTwoSided) {
                const meshData = mesh.faceList.map(face => ({ positions: face.vertexCoord, normals: face.normalCoord, indices: face.triIndexes }));
                shapeGroup.addChild(this.createBackFaceMesh(meshData, options.backFaceColour || DEFAULT_COLORS.BACK_FACE, options.backFaceOpacity, zOffset));
            }
        }
        if (options.drawEdges && mesh.edgeList.length > 0) {
            const line = this.partEdges(mesh, appearance, options);
            if (line) {
                shapeGroup.addChild(line);
            }
        }
        const isoCurves = this.partIsoCurves(mesh, options);
        if (isoCurves) {
            shapeGroup.addChild(isoCurves);
        }
        return shapeGroup;
    }

    private partFaces(mesh: DrawableShapeMesh, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions, zOffset: number): pc.Entity {
        const analysisColors = this.surfaceAnalysisColors(mesh, options.faceColour, options.analysisMin, options.analysisMax, ANALYSIS_COLOR_SIZE);
        const leftHanded = options.shownIn === Inputs.Base.coordinateSystemEnum.leftHanded;
        return analysisColors
            ? this.analysedEntity(mesh, analysisColors, options.faceOpacity, zOffset)
            : this.lookedEntity(lookMeshesOf(mesh, lookGroupsOf(appearance, mesh.faceList.map(face => face.faceIndex), options.faceColour), { leftHanded }), options.faceOpacity, zOffset, decalMeshesOf(mesh, appearance?.decals, leftHanded));
    }

    private partIsoCurves(mesh: DrawableShapeMesh, options: Resolved.Draw.DrawOcctShapeOptions): pc.Entity | undefined {
        const isoCurves = mesh.isoCurveList ?? [];
        if (!options.drawIsoCurves || isoCurves.length === 0) {
            return undefined;
        }
        const line = this.drawPolylines(undefined, isoCurves, false, options.edgeWidth, options.edgeOpacity, options.isoCurvesColour);
        if (line) {
            line.name = this.generateEntityId("isoCurves");
        }
        return line;
    }

    private partEdges(mesh: DrawableShapeMesh, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions): pc.Entity | undefined {
        const fallback = defaultEdgeColor(appearance?.color ?? options.faceColour, options.edgeColour, options.edgeContrast, options.wireColour, options.drawFaces && mesh.faceList.length > 0);
        const colors = edgeColorsOf(appearance, mesh.edgeList.map(edge => edge.edgeIndex), fallback);
        return this.drawPolylines(undefined, mesh.edgeList.map(edge => edge.vertexCoord.filter(point => point !== undefined)), false, options.edgeWidth, options.edgeOpacity, colors);
    }

    private lookedEntity(lookMeshes: readonly LookMesh[], faceOpacity: number, zOffset: number, decals: readonly DecalMesh[] = []): pc.Entity {
        const drawn = lookMeshes.filter(look => look.indices.length > 0);
        const entity: LookedEntity = new pc.Entity(this.generateEntityId("lookedSurface"));
        entity.addComponent("render", {
            meshInstances: [
                ...drawn.map(look => new pc.MeshInstance(this.surfaceMesh(look), this.lookMaterial(look.group.look, faceOpacity, zOffset))),
                ...decals.map(decal => new pc.MeshInstance(this.surfaceMesh(decal), this.decalMaterial(decal.decal, faceOpacity, zOffset))),
            ],
        });
        entity.faceRanges = [...drawn.map(look => look.faceRanges), ...decals.map(decal => decal.faceRanges)];
        return entity;
    }

    private surfaceMesh(source: Pick<LookMesh, "positions" | "normals" | "indices" | "uvs">): pc.Mesh {
        const mesh = new pc.Mesh(this.context.app.graphicsDevice);
        mesh.setPositions(source.positions);
        mesh.setNormals(source.normals);
        if (source.uvs) {
            mesh.setUvs(0, source.uvs);
        }
        mesh.setIndices(source.indices);
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        return mesh;
    }

    private analysedEntity(source: DrawableShapeMesh, colors: readonly number[][], faceOpacity: number, zOffset: number): pc.Entity {
        const { positions, normals, indices, colors: vertexColors, faceRanges } = coloredMeshOf(source, colors, { colorSize: ANALYSIS_COLOR_SIZE });
        const mesh = new pc.Mesh(this.context.app.graphicsDevice);
        mesh.setPositions(positions);
        mesh.setNormals(normals);
        mesh.setIndices(indices);
        if (vertexColors) {
            mesh.setColors(vertexColors);
        }
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        const entity: LookedEntity = new pc.Entity(this.generateEntityId("analysedSurface"));
        entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, this.getOrCreateAnalysisMaterial(faceOpacity, zOffset))] });
        entity.faceRanges = [faceRanges];
        return entity;
    }

    private lookedBackFaceEntity(lookMeshes: readonly LookMesh[], backFaceOpacity: number, zOffset: number): pc.Entity {
        const group = new pc.Entity(this.generateEntityId("backFaceSurface"));
        const entity = new pc.Entity(this.generateEntityId("backFaceSurfaceChild"));
        entity.addComponent("render", {
            meshInstances: lookMeshes.filter(look => look.indices.length > 0).map(look => {
                const mesh = new pc.Mesh(this.context.app.graphicsDevice);
                mesh.setPositions(look.positions);
                mesh.setNormals(look.normals);
                mesh.setIndices(look.indices);
                mesh.update(pc.PRIMITIVE_TRIANGLES);
                return new pc.MeshInstance(mesh, this.lookBackFaceMaterial(look.group.look, backFaceOpacity, zOffset));
            }),
        });
        group.addChild(entity);
        return group;
    }

    private lookBackFaceMaterial(look: FaceLook, backFaceOpacity: number, zOffset: number): pc.StandardMaterial {
        const opacity = look.opacity * backFaceOpacity;
        return this.getOrCreateMaterial(`look-back:${look.color}`, opacity, zOffset + BACK_FACE_DEPTH_OFFSET, () => {
            const material = new pc.StandardMaterial();
            material.name = this.generateEntityId("backFaceMaterial");
            material.diffuse = this.hexToColor(look.color);
            material.metalness = BACK_FACE_METALNESS;
            material.gloss = BACK_FACE_GLOSS;
            material.opacity = opacity;
            if (opacity < 1) {
                material.blendType = pc.BLEND_NORMAL;
                material.depthWrite = false;
            }
            material.depthBias = zOffset + BACK_FACE_DEPTH_OFFSET;
            material.slopeDepthBias = zOffset + BACK_FACE_DEPTH_OFFSET;
            material.update();
            return material;
        });
    }

    private lookMaterial(look: FaceLook, faceOpacity: number, zOffset: number): pc.StandardMaterial {
        const opacity = look.opacity * faceOpacity;
        return this.getOrCreateMaterial(lookMaterialKeyOf(look), opacity, zOffset, () => {
            const material = new pc.StandardMaterial();
            material.diffuse = this.hexToColor(look.color);
            if (look.emissive !== undefined) {
                material.emissive = this.hexToColor(look.emissive);
                material.emissiveIntensity = look.emissiveStrength ?? 1;
            }
            material.metalness = look.metallic ?? MATERIAL_DEFAULTS.METALNESS.OCCT;
            material.useMetalness = look.metallic !== undefined;
            material.gloss = look.roughness === undefined ? MATERIAL_DEFAULTS.GLOSS.OCCT : 1 - look.roughness;
            material.opacity = opacity;
            if (opacity < 1) {
                material.blendType = pc.BLEND_NORMAL;
                material.depthWrite = false;
            }
            material.depthBias = zOffset;
            material.slopeDepthBias = zOffset;
            const images = wearLookImages(material, look, this.lookTextures, this.context.app.graphicsDevice, this.lookTwins, this.context.readsKtx2 ? this.context.app.assets : undefined);
            if (images.length > 0) {
                this.lookImages.set(material, images);
            }
            material.update();
            return material;
        });
    }

    private decalMaterial(decal: ImageDecal, faceOpacity: number, zOffset: number): pc.StandardMaterial {
        const opacity = (decal.opacity ?? 1) * faceOpacity;
        const decalZOffset = zOffset - 1;
        return this.getOrCreateMaterial(decalMaterialKeyOf(decal), opacity, decalZOffset, () => {
            const material = new pc.StandardMaterial();
            material.name = this.generateEntityId("decalMaterial");
            material.diffuse = new pc.Color(1, 1, 1);
            material.metalness = MATERIAL_DEFAULTS.METALNESS.DECAL;
            material.useMetalness = true;
            material.gloss = MATERIAL_DEFAULTS.GLOSS.DECAL;
            material.opacity = opacity;
            material.blendType = pc.BLEND_NORMAL;
            material.depthWrite = false;
            material.depthBias = decalZOffset;
            material.slopeDepthBias = decalZOffset;
            wearDecalImage(material, decal, this.lookTextures, this.context.app.graphicsDevice);
            this.decalImages.set(material, decal.image);
            material.update();
            return material;
        });
    }

    private newRoot(name: string): pc.Entity {
        const root = new pc.Entity(this.generateEntityId(name));
        this.context.scene.addChild(root);
        return root;
    }

    private fillDesign(target: pc.Entity, plan: DesignDrawPlan<Inputs.Draw.ShapeWithAppearance & Pick<DesignDrawnPart, "shapeHash">>, meshes: ReadonlyMap<string, DrawableShapeMesh>, options: Resolved.Draw.DrawOcctShapeOptions, kept: ReadonlyMap<string, DesignPartDrawn>): DesignPartDrawn[] {
        const zOffset = options.drawEdges || options.drawIsoCurves ? 2 : 0;
        const device = this.context.app.graphicsDevice;
        return plan.placed.map((id): DesignPartDrawn => {
            const part = plan.parts.get(id)!;
            const partPlacements = plan.placements.get(id)!;
            const matrices = new Float32Array(partPlacements.length * MATRIX_SIZE);
            partPlacements.forEach((placement, index) => matrices.set(placement.world, index * MATRIX_SIZE));
            const reused = kept.get(id);
            const sameCount = reused !== undefined && reused.matrices.length === matrices.length;
            if (reused && !sameCount) {
                reused.buffer.destroy();
            }
            const buffer = reused && sameCount ? reused.buffer : new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device), partPlacements.length, { usage: pc.BUFFER_DYNAMIC });
            this.writeInstances(buffer, matrices);
            const entity: DesignPartEntity = reused ? reused.entity : this.newDesignPart();
            this.designBuffers.set(entity, buffer);
            entity.designPart = { part: id, paths: partPlacements.map(placement => placement.path) };
            const mesh = reused ? undefined : meshes.get(id)!;
            const faces = reused ? reused.faces : mesh && options.drawFaces && mesh.faceList.length > 0
                ? this.partFaces(mesh, part.appearance, options, zOffset)
                : undefined;
            const edges = reused ? reused.edges : mesh && options.drawEdges && mesh.edgeList.length > 0 ? this.partEdges(mesh, part.appearance, options) : undefined;
            const isoCurves = reused ? reused.isoCurves : mesh ? this.partIsoCurves(mesh, options) : undefined;
            for (const drawn of [faces, edges, isoCurves]) {
                if (drawn) {
                    if (!reused) {
                        entity.addChild(drawn);
                    }
                    for (const meshInstance of drawn.render?.meshInstances ?? []) {
                        meshInstance.setInstancing(buffer);
                        meshInstance.instancingCount = partPlacements.length;
                    }
                }
            }
            if (!reused) {
                target.addChild(entity);
            }
            return { part: id, key: plan.partKeys.get(id)!, matrices, buffer, entity, faces, edges, isoCurves };
        });
    }

    private newDesignPart(): DesignPartEntity {
        const entity = new pc.Entity(this.generateEntityId("designPart"));
        entity.once("destroy", () => this.designBuffers.get(entity)?.destroy());
        return entity;
    }

    private writeInstances(buffer: pc.VertexBuffer, matrices: Float32Array): void {
        const locked = buffer.lock();
        if (locked) {
            float32ViewOf(locked).set(matrices);
            buffer.unlock();
        }
    }

    private poseDesign(state: DesignDrawState, placements: Map<string, PartPlacement[]>): void {
        for (const drawn of state.parts) {
            placements.get(drawn.part)!.forEach((placement, index) => drawn.matrices.set(placement.world, index * MATRIX_SIZE));
            this.writeInstances(drawn.buffer, drawn.matrices);
        }
        state.placements = placements;
    }

    private clearDesign(parts: readonly DesignPartDrawn[]): void {
        for (const drawn of parts) {
            const lineMaterials = [drawn.edges, drawn.isoCurves].flatMap(line => line?.render?.meshInstances ?? []).map(meshInstance => meshInstance.material);
            drawn.entity.destroy();
            lineMaterials.forEach(material => material?.destroy());
        }
    }

    async handleDecomposedMesh(inputs: Omit<Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, options: Partial<Inputs.Draw.DrawOcctShapeOptions>): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">;
        const resolvedOptions = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        if (resolved.drawFaces) {
            checkDrawableMesh(decomposedMesh);
        }
        const shapeGroup = new pc.Entity(this.generateEntityId("brepMesh"));
        this.context.scene.addChild(shapeGroup);
        const linesOnFaces = resolved.drawEdges || resolved.drawIsoCurves;

        const hex = Array.isArray(resolved.faceColour) ? resolved.faceColour[0] : resolved.faceColour;
        if (resolved.drawFaces && decomposedMesh && decomposedMesh.faceList && decomposedMesh.faceList.length) {

            let pbr: pc.StandardMaterial;
            const alpha = resolved.faceOpacity;
            const zOffset = linesOnFaces ? 2 : 0;
            const slopeOffset = linesOnFaces ? 2 : 0;
            const analysisColors = this.surfaceAnalysisColors(decomposedMesh, hex, resolved.analysisMin, resolved.analysisMax, ANALYSIS_COLOR_SIZE);

            if (analysisColors) {
                pbr = this.getOrCreateAnalysisMaterial(alpha, zOffset);
            } else if (resolvedOptions.faceMaterial) {
                pbr = resolvedOptions.faceMaterial;
            } else {
                pbr = this.getOrCreateMaterial(hex, alpha, zOffset, () => {
                    const pbmat = new pc.StandardMaterial();
                    pbmat.diffuse = this.hexToColor(hex);
                    pbmat.metalness = 0.4;
                    pbmat.gloss = 0.2;
                    pbmat.opacity = alpha;
                    pbmat.depthBias = zOffset;
                    pbmat.slopeDepthBias = slopeOffset;
                    pbmat.update();
                    return pbmat;
                });
            }

            const meshData = decomposedMesh.faceList.map((face, index) => {
                return {
                    positions: face.vertexCoord,
                    normals: face.normalCoord,
                    indices: face.triIndexes,
                    uvs: face.uvs,
                    colors: analysisColors?.[index],
                };
            });

            const colorGroups = decomposedMesh.colorGroups;
            const looks = !analysisColors && !resolvedOptions.faceMaterial && colorGroups && Object.keys(colorGroups).length > 0
                ? lookGroupsOfColors(colorGroups, decomposedMesh.faceList.map(face => face.faceIndex), hex)
                : undefined;
            shapeGroup.addChild(looks === undefined
                ? this.createOrUpdateSurfacesMesh(meshData, undefined, false, pbr, false, false)
                : this.lookedEntity(lookMeshesOf(decomposedMesh, looks, { leftHanded: resolvedOptions.shownIn === Inputs.Base.coordinateSystemEnum.leftHanded }), alpha, zOffset));

            if (resolved.drawTwoSided !== false) {
                shapeGroup.addChild(looks === undefined
                    ? this.createBackFaceMesh(meshData, resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE, resolved.backFaceOpacity, zOffset)
                    : this.lookedBackFaceEntity(lookMeshesOf(decomposedMesh, looks, { flipNormals: true, reverseWinding: true }), resolved.backFaceOpacity, zOffset));
            }
        }
        if (resolved.drawEdges && decomposedMesh && decomposedMesh.edgeList && decomposedMesh.edgeList.length) {

            const polylineEdgePoints: Inputs.Base.Point3[][] = [];
            decomposedMesh.edgeList.forEach(edge => {
                const ev = edge.vertexCoord.filter(s => s !== undefined);
                polylineEdgePoints.push(ev);
            });
            const line = this.drawPolylines(
                undefined, 
                polylineEdgePoints, 
                false, 
                resolved.edgeWidth, 
                resolved.edgeOpacity, 
                defaultEdgeColor(hex, resolved.edgeColour, resolvedOptions.edgeContrast, resolvedOptions.wireColour, resolved.drawFaces && decomposedMesh.faceList.length > 0),
                Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
                resolvedOptions.edgeArrowSize,
                resolvedOptions.edgeArrowAngle
            );
            shapeGroup.addChild(line!);
        }

        if (resolved.drawIsoCurves && decomposedMesh && decomposedMesh.isoCurveList && decomposedMesh.isoCurveList.length) {
            const line = this.drawPolylines(undefined, decomposedMesh.isoCurveList, false, resolved.edgeWidth, resolved.edgeOpacity, resolved.isoCurvesColour)!;
            line.name = this.generateEntityId("isoCurves");
            shapeGroup.addChild(line);
        }

        if (resolved.drawVertices && decomposedMesh && decomposedMesh.pointsList && decomposedMesh.pointsList.length) {
            const mesh = this.drawPoints({
                points: decomposedMesh.pointsList,
                opacity: 1,
                size: resolved.vertexSize,
                colours: resolved.vertexColour,
                updatable: false,
            });
            shapeGroup.addChild(mesh);
        }

        if (resolved.drawEdgeIndexes) {
            const promises = decomposedMesh.edgeList.map(async (edge) => {
                let edgeMiddle = edge.middlePoint;
                if (edgeMiddle === undefined) {
                    edgeMiddle = this.computeEdgeMiddlePos(edge);
                }
                const tdto = new Inputs.JSCAD.TextDto();
                tdto.text = `${edge.edgeIndex}`;
                tdto.height = resolved.edgeIndexHeight;
                tdto.lineSpacing = 1.5;
                const t = await this.solidText.createVectorText(tdto);
                const texts = t.map(s => {
                    const res = s.map(c => {
                        return [
                            c[0],
                            c[1] + INDEX_TEXT_RAISE,
                            0
                        ] as Inputs.Base.Vector3;
                    });
                    const movedOnPosition = res.map(r => this.vector.add({ first: r, second: edgeMiddle }));
                    return movedOnPosition as Inputs.Base.Vector3[];
                });

                return texts;
            });
            const textPolylines = await Promise.all(promises);
            const edgeMesh = this.drawPolylines(undefined, textPolylines.flat(), false, INDEX_TEXT_SIZE, 1, resolved.edgeIndexColour);
            if (edgeMesh) {
                shapeGroup.addChild(edgeMesh);
            }
        }
        if (resolved.drawFaceIndexes) {
            const labelled = decomposedMesh.faceList.flatMap(face => {
                const faceMiddle = this.faceLabelPositionOf(face);
                return faceMiddle === undefined ? [] : [{ face, faceMiddle }];
            });
            const promises = labelled.map(async ({ face, faceMiddle }) => {
                const tdto = new Inputs.JSCAD.TextDto();
                tdto.text = `${face.faceIndex}`;
                tdto.height = resolved.faceIndexHeight;
                tdto.lineSpacing = 1.5;
                const t = await this.solidText.createVectorText(tdto);
                const texts = t.map(s => {
                    const res = s.map(c => {
                        return [
                            c[0],
                            c[1] + INDEX_TEXT_RAISE,
                            0
                        ] as Inputs.Base.Point3;
                    });
                    const movedOnPosition = res.map(r => this.vector.add({ first: r, second: faceMiddle }));
                    return movedOnPosition as Inputs.Base.Point3[];
                });
                return texts;
            });
            const textPolylines = await Promise.all(promises);

            const faceMesh = this.drawPolylines(undefined, textPolylines.flat(), false, INDEX_TEXT_SIZE, 1, resolved.faceIndexColour);
            if (faceMesh) {
                shapeGroup.addChild(faceMesh);
            }
        }
        return shapeGroup;
    }

    async handleDecomposedMeshIndividually(inputs: Omit<Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, options: Partial<Inputs.Draw.DrawOcctShapeOptions>): Promise<pc.Entity> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">;
        const resolvedOptions = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        return Promise.resolve(this.facesAndEdgesApart(resolved, decomposedMesh, resolvedOptions));
    }

    private facesAndEdgesApart(resolved: Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, resolvedOptions: Resolved.Draw.DrawOcctShapeOptions): pc.Entity {
        if (resolved.drawFaces) {
            checkDrawableMesh(decomposedMesh);
        }
        const shapeGroup = new pc.Entity(this.generateEntityId("brepMesh"));
        this.context.scene.addChild(shapeGroup);

        const hex = Array.isArray(resolved.faceColour) ? resolved.faceColour[0] : resolved.faceColour;
        if (resolved.drawFaces && decomposedMesh && decomposedMesh.faceList && decomposedMesh.faceList.length) {
            const alpha = resolved.faceOpacity;
            const zOffset = resolved.drawEdges || resolved.drawIsoCurves ? 2 : 0;
            const slopeOffset = zOffset;
            const analysisColors = this.surfaceAnalysisColors(decomposedMesh, hex, resolved.analysisMin, resolved.analysisMax, ANALYSIS_COLOR_SIZE);

            let pbr: pc.StandardMaterial;
            if (analysisColors) {
                pbr = this.getOrCreateAnalysisMaterial(alpha, zOffset);
            } else if (resolvedOptions.faceMaterial) {
                pbr = resolvedOptions.faceMaterial;
            } else {
                pbr = this.getOrCreateMaterial(hex, alpha, zOffset, () => {
                    const pbmat = new pc.StandardMaterial();
                    pbmat.diffuse = this.hexToColor(hex);
                    pbmat.metalness = 0.4;
                    pbmat.gloss = 0.2;
                    pbmat.opacity = alpha;
                    pbmat.depthBias = zOffset;
                    pbmat.slopeDepthBias = slopeOffset;
                    pbmat.update();
                    return pbmat;
                });
            }

            decomposedMesh.faceList.forEach((face, index) => {
                const meshData = [{
                    positions: face.vertexCoord,
                    normals: face.normalCoord,
                    indices: face.triIndexes,
                    uvs: face.uvs,
                    colors: analysisColors?.[index],
                }];

                if (resolved.drawTwoSided !== false) {
                    const backFaceMesh = this.createBackFaceMesh(
                        meshData,
                        resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                        resolved.backFaceOpacity,
                        zOffset
                    );
                    backFaceMesh.name = `face ${face.faceIndex} backFace`;
                    shapeGroup.addChild(backFaceMesh);
                }

                const faceMesh = this.createOrUpdateSurfacesMesh(meshData, undefined, false, pbr, false, false);
                faceMesh.name = `face ${face.faceIndex}`;
                shapeGroup.addChild(faceMesh);
            });
        }

        if (resolved.drawEdges && decomposedMesh && decomposedMesh.edgeList && decomposedMesh.edgeList.length) {
            const edgeColour = defaultEdgeColor(hex, resolved.edgeColour, resolvedOptions.edgeContrast, resolvedOptions.wireColour, resolved.drawFaces && decomposedMesh.faceList.length > 0);
            decomposedMesh.edgeList.forEach(edge => {
                const ev = edge.vertexCoord.filter(s => s !== undefined);
                const line = this.drawPolylines(
                    undefined,
                    [ev],
                    false,
                    resolved.edgeWidth,
                    resolved.edgeOpacity,
                    edgeColour,
                    Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
                    resolvedOptions.edgeArrowSize,
                    resolvedOptions.edgeArrowAngle
                );
                if (line) {
                    line.name = `edge ${edge.edgeIndex}`;
                    shapeGroup.addChild(line);
                }
            });
        }

        if (resolved.drawIsoCurves && decomposedMesh && decomposedMesh.isoCurveList && decomposedMesh.isoCurveList.length) {
            const line = this.drawPolylines(undefined, decomposedMesh.isoCurveList, false, resolved.edgeWidth, resolved.edgeOpacity, resolved.isoCurvesColour)!;
            line.name = "iso curves";
            shapeGroup.addChild(line);
        }

        if (resolved.drawVertices && decomposedMesh && decomposedMesh.pointsList && decomposedMesh.pointsList.length) {
            const mesh = this.drawPoints({
                points: decomposedMesh.pointsList,
                opacity: 1,
                size: resolved.vertexSize,
                colours: resolved.vertexColour,
                updatable: false,
            });
            mesh.name = "vertices";
            shapeGroup.addChild(mesh);
        }

        return shapeGroup;
    }

    private canUpdatePolylineEntity(
        entity: pc.Entity | undefined, 
        polylinePoints: Inputs.Base.Vector3[][],
        updatable: boolean
    ): entity is PolylineEntity {
        if (!entity || !updatable) {
            return false;
        }
        
        const polylineEntity = entity as PolylineEntity;
        const newSignature = super.computePolylineSignature(polylinePoints);
        const oldSignature = polylineEntity.bitbybitMeta?.linesForRenderLengths;
        
        return oldSignature === newSignature;
    }

    private updatePolylineEntityPositions(
        entity: pc.Entity, 
        linePositions: number[],
        vertexColors: number[]
    ): boolean {
        const renderComponent = entity.render;
        if (!renderComponent?.meshInstances?.[0]?.mesh) {
            console.warn("Cannot update polyline: missing render component or mesh");
            return false;
        }
        
        try {
            const mesh = renderComponent.meshInstances[0].mesh;
            mesh.setPositions(linePositions);
            mesh.setColors32(vertexColors);
            mesh.update(pc.PRIMITIVE_LINES);
            return true;
        } catch (error) {
            console.error("Error updating polyline positions:", error);
            return false;
        }
    }

    private computeLinePositionsWithSegmentCounts(polylinesPoints: Inputs.Base.Vector3[][]): SegmentedLinePositions {
        const linePositions: number[] = [];
        const segmentCounts: number[] = [];
        
        for (const points of polylinesPoints) {
            let segmentCount = 0;
            for (let i = 0; i < points.length - 1; i++) {
                const current = points[i]!;
                const next = points[i + 1]!;
                
                linePositions.push(current[0], current[1], current[2]);
                linePositions.push(next[0], next[1], next[2]);
                segmentCount++;
            }
            segmentCounts.push(segmentCount);
        }
        
        return { positions: linePositions, segmentCounts };
    }

    private createPolylineEntityWithExplicitColors(
        linePositions: number[],
        _size: number,
        polylinePoints: Inputs.Base.Vector3[][],
        segmentCounts: number[],
        explicitColors: string[]
    ): PolylineEntity {
        const entity = this.createLineEntityWithExplicitColors(linePositions, segmentCounts, explicitColors) as PolylineEntity;
        entity.bitbybitMeta = {
            linesForRenderLengths: this.computePolylineSignature(polylinePoints)
        };
        return entity;
    }

    private computePolylineColorsWithExplicit(
        segmentCounts: number[],
        explicitColors: string[]
    ): number[] {
        const lineColors: number[] = [];
        
        segmentCounts.forEach((segmentCount, index) => {
            const colorHex = explicitColors[index] || explicitColors[0] || "#ff0000";
            const color = this.hexToColor(colorHex);
            
            for (let i = 0; i < segmentCount * 2; i++) {
                lineColors.push(
                    Math.round(color.r * CHANNEL_MAX),
                    Math.round(color.g * CHANNEL_MAX),
                    Math.round(color.b * CHANNEL_MAX),
                    CHANNEL_MAX
                );
            }
        });
        
        return lineColors;
    }

    private createLineEntityWithExplicitColors(
        linePositions: number[],
        segmentCounts: number[],
        explicitColors: string[]
    ): pc.Entity {
        const mesh = new pc.Mesh(this.context.app.graphicsDevice);
        mesh.setPositions(linePositions);
        
        const vertexColors = this.computePolylineColorsWithExplicit(segmentCounts, explicitColors);
        mesh.setColors32(vertexColors);
        
        mesh.update(pc.PRIMITIVE_LINES);

        const mat = new pc.StandardMaterial();
        mat.diffuseVertexColor = true;
        mat.emissiveVertexColor = true;
        Object.assign(mat, { vertexColorGamma: true });
        mat.diffuse = new pc.Color(1, 1, 1);
        mat.emissive = new pc.Color(1, 1, 1);
        mat.useLighting = false;
        mat.update();

        const meshInstance = new pc.MeshInstance(mesh, mat);
        const lineEntity = new pc.Entity(this.generateEntityId("lines"));
        lineEntity.addComponent("render", {
            meshInstances: [meshInstance],
            castShadows: false
        });
        return lineEntity;
    }

    private drawPolylines(
        existingEntity: pc.Entity | undefined, 
        polylinesPoints: Inputs.Base.Vector3[][], 
        updatable: boolean,
        size: number, 
        _opacity: number, 
        colours: string | string[],
        colorMapStrategy: Inputs.Base.colorMapStrategyEnum = Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
        arrowSize = 0,
        arrowAngle = 30
    ): pc.Entity | undefined {
        if (!polylinesPoints || polylinesPoints.length === 0) {
            return undefined;
        }
        
        const arrowLinePoints: Inputs.Base.Vector3[][] = [];
        const arrowLineColors: string[] = [];
        
        if (arrowSize > 0) {
            polylinesPoints.forEach((pts, polylineIndex) => {
                if (pts.length >= 2) {
                    const arrowLines = this.computeArrowHeadLines(pts, arrowSize, arrowAngle);
                    const polylineColor = this.resolveColorForEntity(colours, polylineIndex, polylinesPoints.length, colorMapStrategy);
                    arrowLines.forEach(arrowLine => {
                        arrowLinePoints.push(arrowLine);
                        arrowLineColors.push(polylineColor);
                    });
                }
            });
        }
        
        const allPolylinePoints = [...polylinesPoints, ...arrowLinePoints];
        
        const { positions: linePositions, segmentCounts } = this.computeLinePositionsWithSegmentCounts(allPolylinePoints);
        
        const resolvedPolylineColors = this.resolveAllColors(colours, polylinesPoints.length, colorMapStrategy);
        const allExplicitColors = [...resolvedPolylineColors, ...arrowLineColors];
        
        if (this.canUpdatePolylineEntity(existingEntity, polylinesPoints, updatable)) {
            if (this.updatePolylineEntityPositions(existingEntity, linePositions, this.computePolylineColorsWithExplicit(segmentCounts, allExplicitColors))) {
                return existingEntity;
            }
            console.warn("Polyline update failed, creating new entity");
        }
        
        return this.createPolylineEntityWithExplicitColors(
            linePositions, 
            size, 
            allPolylinePoints,
            segmentCounts,
            allExplicitColors
        );
    }

    private manifoldMeshContainer(meshes: readonly (pc.Entity | undefined)[]): pc.Entity {
        const container = new pc.Entity(this.generateEntityId("manifoldMeshContainer"));
        meshes.forEach(mesh => {
            if (mesh) {
                container.addChild(mesh);
            }
        });
        this.context.scene.addChild(container);
        return container;
    }

    private manifoldMaterial(options: Resolved.Draw.DrawManifoldOrCrossSectionOptions): pc.StandardMaterial {
        return this.getOrCreateMaterial(options.faceColour, options.faceOpacity, 0, () => {
            const mat = new pc.StandardMaterial();
            mat.name = this.generateEntityId("pbrManifold");
            mat.diffuse = this.hexToColor(options.faceColour);
            mat.metalness = 0.5;
            mat.gloss = 0.3;
            mat.opacity = options.faceOpacity;
            mat.update();
            return mat;
        });
    }

    private handleDecomposedManifold(
        decomposedManifold: Inputs.Manifold.DecomposedManifoldMeshDto | Inputs.Base.Vector2[][],
        options: Resolved.Draw.DrawManifoldOrCrossSectionOptions, depthOffset = 0): pc.Entity | undefined {
        if ((decomposedManifold as Inputs.Manifold.DecomposedManifoldMeshDto).vertProperties) {
            const decomposedMesh = decomposedManifold as Inputs.Manifold.DecomposedManifoldMeshDto;
            if (decomposedMesh.triVerts.length !== 0) {
                const sharpAngle = this.manifoldSharpAngle(options);
                const attributes = this.manifoldMeshAttributes(decomposedMesh, sharpAngle);
                const parts = options.faceMaterial === undefined
                    ? solidLookMeshesOf(attributes, decomposedMesh, { base: options.look, parts: options.partLooks ?? [] }, options.faceColour, false, sharpAngle)
                    : [{ ...attributes, look: undefined }];

                const group = new pc.Entity(this.generateEntityId("manifoldMesh"));

                const meshInstances = parts.map(part => {
                    const material = options.faceMaterial ?? (part.look === undefined ? this.manifoldMaterial(options) : this.lookMaterial(part.look, options.faceOpacity, depthOffset));
                    return new pc.MeshInstance(this.surfaceMesh(part), material);
                });
                const childEntity = new pc.Entity(this.generateEntityId("manifoldMeshChild"));
                childEntity.addComponent("render", {
                    meshInstances
                });
                group.addChild(childEntity);

                if (options.drawTwoSided !== false) {
                    const backFaceMesh = this.createBackFaceMesh(
                        parts.map(({ positions, indices, normals }) => ({ positions, indices, normals })),
                        options.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                        options.backFaceOpacity,
                        0
                    );
                    group.addChild(backFaceMesh);
                }
                
                this.context.scene.addChild(group);
                return group;
            } else {
                return undefined;
            }
        } else {
            const decompsoedPolygons = decomposedManifold as Inputs.Base.Vector2[][];
            if (decompsoedPolygons.length > 0) {

                const group = new pc.Entity(this.generateEntityId("manifoldCrossSection"));
                const polylines = decompsoedPolygons.map(polygon => ({
                    points: polygon.map(p => [p[0], p[1], 0] as Inputs.Base.Point3),
                    isClosed: true
                }));
                const polylineMesh = this.drawPolylinesWithColours({
                    polylinesMesh: undefined,
                    polylines,
                    updatable: false,
                    size: options.crossSectionWidth,
                    opacity: options.crossSectionOpacity,
                    colours: options.crossSectionColour
                });
                group.addChild(polylineMesh);
                this.context.scene.addChild(group);
                return group;
            }
            else {
                return undefined;
            }
        }
    }

    private createPointsInLook(name: string, points: Inputs.Base.Point3[], look: PointsLook): pc.Entity {
        const drawn = this.createPointSpheresMesh(this.generateEntityId(name), points, look.colours, look.opacity, look.size);
        this.pointsLooks.set(drawn, look);
        return drawn;
    }

    private drawnInLook(group: pc.Entity, look: PointsLook): boolean {
        const drawnLook = this.pointsLooks.get(group);
        return drawnLook !== undefined && drawnLook.opacity === look.opacity && drawnLook.size === look.size
            && drawnLook.colours.length === look.colours.length && drawnLook.colours.every((colour, at) => colour === look.colours[at]);
    }

    private instancedPointCount(group: pc.Entity): number {
        return (group.children as InstancedPointsEntity[]).reduce((count, child) => count + (child.pointIndices?.length ?? 0), 0);
    }

    private clearEntity(entity: pc.Entity): void {
        while (entity.children.length > 0) {
            const child = entity.children[0]!;
            child.destroy();
        }
    }

    private hexToColor(hex: string): pc.Color {
        const rgb = this.hexToRgb(hex);
        if (rgb) {
            return new pc.Color(rgb.r, rgb.g, rgb.b);
        }
        return new pc.Color(1, 0, 0);
    }

    private getSafeWorkerOptions<T extends FaceMaterialOption<pc.StandardMaterial>>(inputs: T): Omit<T, "faceMaterial"> {
         
        const { faceMaterial, ...safeOptions } = inputs;
        return safeOptions;
    }

    private getMeshingOptions<T extends Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">>(inputs: T): Omit<T, "faceMaterial"> {
        return {
            ...this.getSafeWorkerOptions(inputs),
            isoCurvesU: inputs.drawIsoCurves ? inputs.isoCurvesU : 0,
            isoCurvesV: inputs.drawIsoCurves ? inputs.isoCurvesV : 0,
            surfaceAnalysis: inputs.drawFaces ? inputs.surfaceAnalysis : Inputs.OCCT.surfaceAnalysisEnum.none,
        };
    }

    private getOrCreateAnalysisMaterial(alpha: number, zOffset: number): pc.StandardMaterial {
        return this.getOrCreateMaterial("#ffffff-analysis", alpha, zOffset, () => {
            const pbmat = new pc.StandardMaterial();
            pbmat.diffuse = new pc.Color(1, 1, 1);
            pbmat.diffuseVertexColor = true;
            pbmat.metalness = 0.4;
            pbmat.gloss = 0.2;
            pbmat.opacity = alpha;
            pbmat.depthBias = zOffset;
            pbmat.slopeDepthBias = zOffset;
            pbmat.update();
            return pbmat;
        });
    }

    private generateEntityId(type: string, parentId?: string): string {
        const id = `${this.instanceId}-${type}-${++this.entityIdCounter}`;
        return parentId ? `${parentId}/${id}` : id;
    }

    private getOrCreateMaterial(
        hex: string,
        alpha: number,
        zOffset: number,
        createFn: () => pc.StandardMaterial,
        unlit = false
    ): pc.StandardMaterial {
        const key = super.getMaterialKey(hex, alpha, zOffset, unlit);
        return this.materialCache.getOrCreate(key, createFn);
    }

    private wornMaterials(): Set<unknown> {
        const renders = this.context.scene.findComponents("render");
        return new Set(renders.flatMap(render => render.meshInstances.map(meshInstance => meshInstance.material)));
    }

    /**
     * Cleanup method to dispose of cached materials and prevent memory leaks
     * Should be called when the DrawHelper instance is no longer needed
     */
    public dispose(): void {
        this.designMeshes.clear();
        this.materialCache.clear();
        this.lookTextures.clear();

        this.entityIdCounter = 0;

        console.log("DrawHelper disposed successfully");
    }

    private releaseImagesOf(material: pc.StandardMaterial): void {
        this.lookTwins.takeOff(material);
        releaseLookImages(this.lookImages.get(material) ?? [], this.lookTextures);
        this.lookImages.delete(material);
        const decalImage = this.decalImages.get(material);
        if (decalImage !== undefined) {
            releaseDecalImage(decalImage, this.lookTextures);
            this.decalImages.delete(material);
        }
    }

    private wrapPolylineInGroup(
        polylineEntity: pc.Entity, 
        existingGroup?: pc.Entity,
        updatable?: boolean
    ): pc.Entity {
        if (existingGroup && updatable) {
            const previous = existingGroup.children[0];
            if (previous?.name === polylineEntity.name) {
                return existingGroup;
            }
            previous?.destroy();
            existingGroup.addChild(polylineEntity);
            return existingGroup;
        }
        
        const groupId = this.generateEntityId("polylinesGroup");
        const group = new pc.Entity(groupId);
        group.addChild(polylineEntity);
        this.context.scene.addChild(group);
        
        return group;
    }

    private createPointSpheresMesh(
        meshName: string, positions: Inputs.Base.Point3[], colors: string[], opacity: number, size: number): pc.Entity {
        const positionsModel = positions.map((pos, index) => {
            return {
                position: pos,
                color: colors[index],
                index
            };
        });

        const colorSet = Array.from(new Set(colors));
        const materialSet = colorSet.map((colour) => {
            const mat = this.getOrCreateMaterial(colour, opacity, 0, () => {
                const material = new pc.StandardMaterial();
                material.name = this.generateEntityId("mat");
                material.opacity = opacity;
                if (opacity < 1) {
                    material.blendType = pc.BLEND_NORMAL;
                }
                material.emissive = this.hexToColor(colour);
                material.diffuse = this.hexToColor(colour);
                material.useLighting = false;
                material.update();
                return material;
            }, true);
            const positionsFiltered = positionsModel.filter(s => s.color === colour);

            return { hex: colour, material: mat, positions: positionsFiltered };
        });

        const pointsGroup = new pc.Entity(meshName);
        this.context.scene.addChild(pointsGroup);
        
        materialSet.forEach(ms => {
            const pointCount = ms.positions.length;
            if (pointCount === 0) {
                return;
            }
            
            const segments = pointCount > MANY_POINTS ? MANY_POINTS_SPHERE_BANDS : POINT_SPHERE_BANDS;
            
            const instancedEntity = this.createInstancedSphereMesh(
                this.generateEntityId(`points-${ms.hex}`, meshName),
                ms.positions.map(p => ({ position: p.position, index: p.index })),
                size / 2,
                segments,
                ms.material
            );
            
            instancedEntity.tags?.add("instancedPoints");
            pointsGroup.addChild(instancedEntity);
        });

        return pointsGroup;
    }

    private createInstancedSphereMesh(
        name: string,
        positions: PointInDrawing[],
        radius: number,
        segments: number,
        material: pc.StandardMaterial
    ): pc.Entity {
        const graphicsDevice = this.context.app?.graphicsDevice;
        
        if (!graphicsDevice) {
            return this.createFallbackPointsMesh(name, positions.map(p => p.position), radius, material);
        }

        const instanceCount = positions.length;
        
        const sphereMesh = pc.Mesh.fromGeometry(graphicsDevice, new pc.SphereGeometry({
            radius: radius,
            latitudeBands: segments,
            longitudeBands: segments
        }));
        
        const instanceFormat = pc.VertexFormat.getDefaultInstancingFormat(graphicsDevice);
        const instanceBuffer = new pc.VertexBuffer(
            graphicsDevice,
            instanceFormat,
            instanceCount,
            {
                usage: pc.BUFFER_STATIC
            }
        );
        
        const instanceData = new Float32Array(instanceCount * MATRIX_SIZE);
        const tempMat = new pc.Mat4();
        
        positions.forEach((pos, i) => {
            tempMat.setTranslate(pos.position[0], pos.position[1], pos.position[2]);
            instanceData.set(tempMat.data, i * MATRIX_SIZE);
        });
        
        const lockedData = instanceBuffer.lock();
        if (lockedData) {
            float32ViewOf(lockedData).set(instanceData);
            instanceBuffer.unlock();
        }
        
        const meshInstance = new pc.MeshInstance(sphereMesh, material);
        meshInstance.setInstancing(instanceBuffer);
        meshInstance.instancingCount = instanceCount;
        
        meshInstance.castShadow = false;
        meshInstance.receiveShadow = false;
        
        const entity: InstancedPointsEntity = new pc.Entity(name);
        entity.addComponent("render", {
            meshInstances: [meshInstance],
            castShadows: false,
            receiveShadows: false
        });
        entity.once("destroy", () => instanceBuffer.destroy());
        
        entity.tags?.add("instancedPoints");
        entity.instanceBuffer = instanceBuffer;
        entity.pointIndices = positions.map(p => p.index);
        
        return entity;
    }

    private createFallbackPointsMesh(
        name: string,
        positions: Inputs.Base.Point3[],
        size: number,
        material: pc.StandardMaterial
    ): pc.Entity {
        const group = new pc.Entity(name);
        
        positions.forEach((pos, index) => {
            const sphereEntity = new pc.Entity(this.generateEntityId(`point-${index}`, name));
            sphereEntity.addComponent("render", {
                type: "sphere",
                material: material,
                castShadows: false,
                receiveShadows: false
            });
            sphereEntity.setLocalScale(size * 2, size * 2, size * 2);
            sphereEntity.setLocalPosition(pos[0], pos[1], pos[2]);
            sphereEntity.tags?.add("singlePoint");
            group.addChild(sphereEntity);
        });
        
        return group;
    }

}
