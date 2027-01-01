
import type { Context } from "./context";
import * as Inputs from "./inputs";
import { liveDrawingSceneOf } from "./live-drawing-scene";
import { DrawHelperCore, MaterialCache, MechanismDrawings, TextureCache, TextureTwins, lookMaterialKeyOf, decalMaterialKeyOf, lookUnwrapsInputsOf, decalMeshesOf, annotationsDrawingOf, coloredMeshOf, annotationsInView, checkDrawableMesh, checkedDrawableMeshes, isMeshOfFacesAndEdges, documentAnnotationsInputs, documentMeshInputs, hatchedSectionDrawingOf, checkKeptDesignMesh, defaultEdgeColor, DesignMeshCache, edgeColorsOf, edgeSegmentsOf, lookGroupsOf, lookGroupsOfColors, lookedMeshOf, lookedSolidOf, lookMeshesOf, designDrawPlanOf, designMeshesOf, designMeshingTextOf, meshesByKeyOf, keptMeshKeyOf, isShapeReferences, isShapeWithAppearance, sheetLinesDrawOptionsOf, sheetLinesInputsOf, sheetLooksInputsOf, isDrawableSheetPart, lookedShapesOf, sheetPlainOptionsOf } from "@bitbybit-dev/core";
import { repointLookSlots, wearDecalImage, wearLookImages } from "./look-textures";
import type { AnnotationsDrawing, DocumentDrawing, DrawableSheetPart, DrawSheetPieces, FlatTriangles, HatchedSectionDrawing, LiveDrawingScene, KeptDesignMesh, DrawableShapeMesh } from "@bitbybit-dev/core";
import type { CollisionDrawing, ColoredMesh, EdgeRange, EdgeSegments, FaceLook, FaceRange, ImageDecal, LookGroup, LookMesh, MechanismDrawing, PartPlacement, MeshData, MeshPart, GrowingMeshData } from "@bitbybit-dev/core";
import type { ArrowHeadOptions, ColorMapOptions, ColoredPlacedMeshData, FaceMaterialOption, PlacedMeshData, PlacedMeshLook, TessellatedSurface } from "@bitbybit-dev/core";
import { SEGMENT_SIZE } from "@bitbybit-dev/core/lib/api/draw-numbers.constants";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import type { JSCADText } from "@bitbybit-dev/jscad-worker";
import type { Vector } from "@bitbybit-dev/base";
import { messageOf, resolveDto } from "@bitbybit-dev/base";
import type { JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import type { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import type { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import * as THREEJS from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { DEFAULT_COLORS, INDEX_TEXT_RAISE, LINE_WIDTH_MIN_PX, LINE_WIDTH_PER_SIZE, LINE_WIDTH_PRECISION, MANY_POINTS, MATERIAL_DEFAULTS, POINT_SPHERE_SEGMENTS, RAISED_DEPTH_OFFSET } from "./constants";
import type * as Resolved from "./resolved-inputs";
import { batchedLineShader, matricesTexture, writeMatrices } from "./batched-lines";
import { RecipeMeshesDrawer } from "./draw-recipe-meshes";
import type { PointsLook } from "./draw-helper-types";
import { LinesOver } from "./lines-over";

const NORMAL_ITEM_SIZE = 3;
const POSITION_ITEM_SIZE = 3;
const COLOR_ITEM_SIZE = 3;
const UV_ITEM_SIZE = 2;
const BACK_FACE_DEPTH_OFFSET = 0.1;

interface DesignBatch {
    mesh: THREEJS.BatchedMesh;
    instances: DesignInstance[];
}

interface PartSlot {
    part: string;
    index: number;
}

interface DesignInstance extends PartSlot {
    id: number;
}

interface PartGeometry {
    part: string;
    indexStart: number;
    faceRanges: FaceRange[];
}

interface DesignEdges {
    line: LineSegments2;
    texture: THREEJS.DataTexture;
    order: PartSlot[];
}

interface DesignLines extends DesignEdges {
    segmentStarts: number[];
}

interface DesignDrawState {
    placements: Map<string, PartPlacement[]>;
    meshes: Map<string, DrawableShapeMesh>;
    signature: string;
    precision: number;
    meshing: string;
    batches: DesignBatch[];
    edges: DesignEdges | undefined;
    isoCurves: DesignEdges | undefined;
}

interface LookEntry {
    part: string;
    mesh: LookMesh;
}

interface LookSlot {
    look: FaceLook;
    entries: LookEntry[];
}

interface BatchEntry {
    part: string;
    mesh: Pick<ColoredMesh, "positions" | "normals" | "indices" | "colors" | "faceRanges"> & Pick<LookMesh, "uvs">;
}

interface DecalSlot {
    decal: ImageDecal;
    entries: BatchEntry[];
}

export class DrawHelper extends DrawHelperCore {

    private readonly materialCache = new MaterialCache<THREEJS.MeshPhysicalMaterial>({ free: material => material.dispose(), worn: () => this.wornMaterials() });

    private readonly lookTwins = new TextureTwins<THREEJS.Texture, THREEJS.MeshPhysicalMaterial>(repointLookSlots);
    private readonly lookTextures = new TextureCache<THREEJS.Texture>(texture => {
        this.lookTwins.forget(texture);
        texture.dispose();
    });

    private readonly unlitMaterialCache = new MaterialCache<THREEJS.MeshBasicMaterial>({ free: material => material.dispose(), worn: () => this.wornMaterials() });
    private readonly lineMaterialCache = new Map<string, LineMaterial>();

    private readonly designStates = new WeakMap<THREEJS.Group, DesignDrawState>();

    private readonly pointsLooks = new WeakMap<THREEJS.Group, PointsLook>();

    private readonly modelledPlaces = new WeakMap<THREEJS.Object3D, THREEJS.Matrix4>();
    private readonly linesOver = new LinesOver();

    private readonly mechanisms = new MechanismDrawings<THREEJS.Object3D, THREEJS.Group>({
        newRoot: () => this.newGroup("mechanism"),
        childrenOf: root => root.children,
        drawLines: ({ polylines, colours, width, isOver }, updatable, earlier) => {
            const lines = this.drawPolylinesWithColours({ polylinesMesh: earlier as THREEJS.Group | undefined, polylines, colours, size: width, opacity: 1, updatable });
            if (isOver) {
                this.linesOver.show(lines);
            }
            return lines;
        },
        attach: (line, root) => { root.add(line); },
        remove: node => { this.remove(node); },
        drawMesh: (mesh, options, isRaised) => this.drawIndexedMesh(mesh, options, isRaised ? RAISED_DEPTH_OFFSET : 0),
        place: (root, matrix) => { new THREEJS.Matrix4().fromArray(matrix).decompose(root.position, root.quaternion, root.scale); },
        isGone: () => false,
        askForFrame: () => { this.context.live.askForFrame(); },
    }, () => this.context.meshFiles);
    readonly liveScene: LiveDrawingScene<THREEJS.Group> = liveDrawingSceneOf(() => this.context.scene, () => this.newGroup("live"), drawn => { this.remove(drawn); });

    private readonly designMeshes = new DesignMeshCache<DrawableShapeMesh>();
    private readonly scratchMatrix = new THREEJS.Matrix4();

    private readonly recipeDrawer = new RecipeMeshesDrawer({
        scene: () => this.context.scene,
        entityId: (type) => this.generateEntityId(type),
        material: (transparent, opacity, vertexColors, metallic, roughness) => this.recipeMaterial(transparent, opacity, vertexColors, metallic, roughness),
    });

    private entityIdCounter = 0;
    private readonly instanceId = `three-${Date.now()}`;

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
        return this.materialCache.size === 0 && this.unlitMaterialCache.size === 0 && this.lineMaterialCache.size === 0;
    }

    /**
     * Cleanup method to dispose of cached materials and prevent memory leaks
     * Should be called when the DrawHelper instance is no longer needed
     */
    public dispose(): void {
        this.designMeshes.clear();
        this.materialCache.clear();
        this.unlitMaterialCache.clear();
        this.lookTextures.clear();

        this.lineMaterialCache.forEach((material, key) => {
            try {
                if (material.dispose) {
                    material.dispose();
                }
            } catch (error) {
                console.warn(`Error disposing line material ${key}:`, error);
            }
        });
        this.lineMaterialCache.clear();
        this.linesOver.dispose();

        this.entityIdCounter = 0;

        console.log("DrawHelper disposed successfully");
    }

    async drawManifoldsOrCrossSections(inputs: Inputs.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, THREEJS.MeshPhysicalMaterial>): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.Manifold.DrawManifoldsOrCrossSectionsDto, inputs) as Resolved.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, THREEJS.MeshPhysicalMaterial>;
        try {
            const decomposeInputs = { manifoldsOrCrossSections: resolved.manifoldsOrCrossSections, minSharpAngle: this.manifoldSharpAngle(resolved) };
            const decomposedMesh: Inputs.Manifold.DecomposedManifoldMeshDto[] = await this.manifoldWorkerManager.genericCallToWorkerPromise("decomposeManifoldsOrCrossSections", decomposeInputs);
            return this.manifoldMeshContainer(decomposedMesh.map(dec => this.handleDecomposedManifold(dec, resolved)));
        } catch (error) {
            console.error("Error drawing manifolds or cross sections:", error);
            throw new Error(`Failed to draw manifolds or cross sections: ${messageOf(error)}`, { cause: error });
        }
    }

    async drawManifoldOrCrossSection(inputs: Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, THREEJS.MeshPhysicalMaterial>): Promise<THREEJS.Group | undefined> {
        const resolved = resolveDto(Inputs.Manifold.DrawManifoldOrCrossSectionDto, inputs) as Resolved.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, THREEJS.MeshPhysicalMaterial>;
        try {
            if (!resolved.manifoldOrCrossSection) {
                throw new Error("Manifold or cross section parameter is required");
            }
            const decomposeInputs = { manifoldOrCrossSection: resolved.manifoldOrCrossSection, minSharpAngle: this.manifoldSharpAngle(resolved) };
            const decomposedMesh: Inputs.Manifold.DecomposedManifoldMeshDto = await this.manifoldWorkerManager.genericCallToWorkerPromise("decomposeManifoldOrCrossSection", decomposeInputs);
            return this.handleDecomposedManifold(decomposedMesh, resolved);
        } catch (error) {
            console.error("Error drawing manifold or cross section:", error);
            throw new Error(`Failed to draw manifold or cross section: ${messageOf(error)}`, { cause: error });
        }
    }

    drawManifoldMesh(mesh: Inputs.Manifold.DecomposedManifoldMeshDto, options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): THREEJS.Group | undefined {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        return this.handleDecomposedManifold(mesh, resolved);
    }

    drawManifoldMeshes(meshes: Inputs.Manifold.DecomposedManifoldMeshDto[], options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): THREEJS.Group {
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
     * @returns The group added to the scene, or undefined when the mesh has no triangles
     * @throws Error when the mesh cannot be drawn, naming what is wrong with it
     * @beta
     */
    drawIndexedMesh(mesh: Inputs.Base.IndexedMesh, options: Inputs.Draw.DrawManifoldOrCrossSectionOptions, depthOffset = 0): THREEJS.Group | undefined {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        return this.handleDecomposedManifold(this.indexedMeshVertexData(mesh), resolved, depthOffset);
    }

    /**
     * Draws indexed meshes, each as `drawIndexedMesh` draws one, after checking all of them, so a mesh
     * that cannot be drawn leaves nothing in the scene.
     * @param meshes - The indexed meshes
     * @param options - The face color or material, the shading and the back faces, shared by every mesh
     * @returns A group holding one group per indexed mesh with triangles, in order, added to the scene
     * @throws Error when a mesh cannot be drawn, naming it by its place in the list
     * @beta
     */
    drawIndexedMeshes(meshes: Inputs.Base.IndexedMesh[], options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): THREEJS.Group {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        const adapted = meshes.map((mesh, at) => this.indexedMeshVertexData(mesh, `Indexed mesh ${at}`));
        return this.manifoldMeshContainer(adapted.map(mesh => this.handleDecomposedManifold(mesh, resolved)));
    }

    drawRecipeMeshes(meshes: Inputs.Manifold.RecipeMeshesDto, options: Inputs.Draw.DrawRecipeMeshesOptions): THREEJS.Group {
        const resolved = resolveDto(Inputs.Draw.DrawRecipeMeshesOptions, options) as Resolved.Draw.DrawRecipeMeshesOptions;
        return this.recipeDrawer.draw(meshes, resolved);
    }

    setRecipeElementsVisible(resolved: Resolved.Draw.RecipeElementsVisibilityDto<THREEJS.Group>): void {
        this.recipeDrawer.setVisible(resolved.drawn, resolved.keys, resolved.visible);
    }

    setRecipeElementsColour(resolved: Resolved.Draw.RecipeElementsColourDto<THREEJS.Group>): void {
        this.recipeDrawer.setColour(resolved.drawn, resolved.keys, resolved.colour, resolved.opacity);
    }

    recipeElementOfPick(inputs: Inputs.Draw.RecipeElementPickDto<THREEJS.Group, THREEJS.Object3D>): string | undefined {
        return this.recipeDrawer.elementOfPick(inputs.drawn, inputs.mesh, inputs.triangle, inputs.instance);
    }

    private recipeMaterial(transparent: boolean, opacity: number, vertexColors: boolean, metallic: number, roughness: number): THREEJS.MeshPhysicalMaterial {
        return this.getOrCreateMaterial(`recipe:${transparent}:${vertexColors}:${metallic}:${roughness}`, opacity, 0, () => {
            const material = new THREEJS.MeshPhysicalMaterial();
            material.name = this.generateEntityId("recipeMaterial");
            material.color = new THREEJS.Color(1, 1, 1);
            material.vertexColors = vertexColors;
            material.metalness = metallic;
            material.roughness = roughness;
            material.transparent = transparent;
            material.opacity = opacity;
            material.depthWrite = !transparent;
            return material;
        });
    }

    async drawShape(inputs: Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>;
        try {
            if (!resolved.shape) {
                throw new Error("Shape parameter is required");
            }
            const safeWorkerOptions = this.getMeshingOptions(resolved);
            const decomposedMesh: DrawableShapeMesh = await this.occWorkerManager.genericCallToWorkerPromise("shapeToMeshBuffers", safeWorkerOptions);
            const analysed = this.withSurfaceAnalysisRange(resolved, [decomposedMesh]);
            return this.keepSurfaceAnalysisRange(await this.handleDecomposedMesh(analysed, decomposedMesh, analysed), analysed);
        } catch (error) {
            console.error("Error drawing OCCT shape:", error);
            throw new Error(`Failed to draw OCCT shape: ${messageOf(error)}`, { cause: error });
        }
    }

    async drawShapes(inputs: Inputs.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapesDto, inputs) as Resolved.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>;
        try {
            const safeWorkerOptions = this.getMeshingOptions(resolved);
            const meshes: DrawableShapeMesh[] = await this.occWorkerManager.genericCallToWorkerPromise("shapesToMeshBuffers", safeWorkerOptions);
            if (resolved.drawFaces) {
                meshes.forEach(checkDrawableMesh);
            }
            const pooled = this.withSurfaceAnalysisRange(resolved, meshes);
            const meshesSolved = await Promise.all(meshes.map(async decomposedMesh => this.handleDecomposedMesh(pooled, decomposedMesh, pooled)));
            const shapesMeshContainer = new THREEJS.Group();
            shapesMeshContainer.name = this.generateEntityId("shapesMeshContainer");
            this.context.scene.add(shapesMeshContainer);
            meshesSolved.forEach(mesh => {
                shapesMeshContainer.add(mesh);
            });
            return this.keepSurfaceAnalysisRange(shapesMeshContainer, pooled);
        } catch (error) {
            console.error("Error drawing OCCT shapes:", error);
            throw new Error(`Failed to draw OCCT shapes: ${messageOf(error)}`, { cause: error });
        }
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
     * `drawAnnotations` its annotations inside the same group. The annotations are read and laid out
     * before anything is drawn, so a view name no saved view bears leaves nothing in the scene.
     * @param document - The document the OCCT kernel holds
     * @param options - The drawing options
     * @returns The group holding the document, added to the scene
     * @beta
     */
    async drawDocument(document: Inputs.OCCT.TDocStdDocumentPointer, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): Promise<THREEJS.Group> {
        const [mesh, annotations] = await Promise.all([
            this.documentMesh(document, options),
            options.drawAnnotations ? this.documentAnnotations(document, options) : undefined,
        ]);
        const drawing = annotations === undefined ? undefined : annotationsDrawingOf(annotationsInView(annotations, options.annotationsView), options.annotationsFilled);
        const drawn = await this.handleDecomposedMesh(options, mesh, options);
        if (drawing !== undefined) {
            drawn.add(this.drawAnnotations(drawing, options));
        }
        return drawn;
    }

    /**
     * Draws the annotations `occt.assembly.query.getDocumentAnnotations` read, or with
     * `annotationsView` only those that saved view shows.
     * @param annotations - The annotations and saved views of a document
     * @param options - The drawing options, of which the annotation settings are read
     * @returns A group holding the lines and the letters, added to the scene
     * @beta
     */
    drawDocumentAnnotations(annotations: Models.OCCT.DocumentAnnotations, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): THREEJS.Group {
        return this.drawAnnotations(annotationsDrawingOf(annotationsInView(annotations, options.annotationsView), options.annotationsFilled), options);
    }

    /**
     * Draws annotations as a PMI viewer shows them: their lines `annotationWidth` wide and their
     * letters filled, both in `annotationColour`, unlit and seen from either side, and hidden by the
     * model in front of them like any geometry.
     * @param drawing - The lines and the filled letters, as `annotationsDrawingOf` gives them
     * @param options - The drawing options, of which the annotation settings are read
     * @returns A group holding the lines and the letters, added to the scene
     * @beta
     */
    drawAnnotations(drawing: AnnotationsDrawing, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): THREEJS.Group {
        const group = new THREEJS.Group();
        group.name = this.generateEntityId("annotations");
        this.context.scene.add(group);
        const lines = this.drawPolylines(undefined, drawing.lines, false, options.annotationWidth, 1, options.annotationColour);
        if (lines) {
            group.add(lines);
        }
        if (drawing.indices.length > 0) {
            group.add(this.flatFill("annotationLetters", drawing, options.annotationColour));
        }
        return group;
    }

    /**
     * Draws a hatched section as a drawing shows a cut: the cut faces filled in `faceColour` with
     * `drawFaces`, their outlines in `edgeColour` and `edgeWidth` with `drawEdges`, and the hatch
     * lines, and any solid hatch, in `hatchColour`, the lines `hatchWidth` wide as edges are. Fills
     * are unlit and seen from either side, lifted a hair along the frame's normal so they show over
     * the cut faces of the shapes the section was cut from, and cast no shadow.
     * @param section - What `occt.operations.hatchedSectionByFrame` returns
     * @param options - The drawing options; `precision` is how closely curved cut edges are followed
     * @returns A group holding the fills and the lines, added to the scene
     * @beta
     */
    drawHatchedSection(section: Models.OCCT.HatchedSection<Inputs.OCCT.TopoDSShapePointer>, options: Resolved.Draw.DrawOcctShapeOptions & HatchedSectionDrawing): THREEJS.Group {
        const drawing = hatchedSectionDrawingOf(section, options.precision);
        const group = new THREEJS.Group();
        group.name = this.generateEntityId("hatchedSection");
        this.context.scene.add(group);
        if (options.drawFaces && drawing.faces.indices.length > 0) {
            group.add(this.flatFill("sectionFaces", drawing.faces, options.faceColour));
        }
        if (drawing.ink.indices.length > 0) {
            group.add(this.flatFill("sectionInk", drawing.ink, options.hatchColour));
        }
        const lines = this.drawPolylines(undefined, drawing.lines, false, options.hatchWidth, 1, options.hatchColour);
        if (lines) {
            group.add(lines);
        }
        const outlines = options.drawEdges ? this.drawPolylines(undefined, drawing.outlines, false, options.edgeWidth, options.edgeOpacity, options.edgeColour) : undefined;
        if (outlines) {
            group.add(outlines);
        }
        group.traverse(child => { child.castShadow = false; });
        return group;
    }

    private flatFill(name: string, triangles: FlatTriangles, colour: string): THREEJS.Mesh {
        const geometry = new THREEJS.BufferGeometry();
        geometry.setAttribute("position", new THREEJS.Float32BufferAttribute(triangles.positions, POSITION_ITEM_SIZE));
        geometry.setIndex(triangles.indices);
        const material = new THREEJS.MeshBasicMaterial({ name: this.generateEntityId(`${name}Material`), color: new THREEJS.Color(colour), side: THREEJS.DoubleSide });
        const mesh = new THREEJS.Mesh(geometry, material);
        mesh.name = this.generateEntityId(name);
        return mesh;
    }

    /**
     * Draws a kernel shape in its appearance: one mesh whose faces take their looks, its back faces
     * when asked, and its edges once.
     * @param entity - The shape with its appearance
     * @param options - The drawing options; the face color is the color of faces no look colors
     * @returns The group holding the shape, added to the scene
     */
    async drawShapeWithAppearance(entity: Inputs.Draw.ShapeWithAppearance, options: Inputs.Draw.DrawOcctShapeOptions): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        const [mesh] = await this.meshShapesForLooks([entity], resolved);
        const drawable = await this.decalTexts.withTextImages(entity);
        const analysed = this.withSurfaceAnalysisRange(resolved, [mesh!]);
        return this.keepSurfaceAnalysisRange(this.lookedShapeGroup(mesh!, drawable.appearance, analysed), analysed);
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
    async drawSheetPart(part: DrawableSheetPart, options: Resolved.Draw.DrawOcctShapeOptions & DrawSheetPieces): Promise<THREEJS.Group> {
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
            mesh.add(drawnLines);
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
    async drawSheetParts(entities: readonly Inputs.Draw.ShapeWithAppearance[], options: Resolved.Draw.DrawOcctShapeOptions & DrawSheetPieces): Promise<THREEJS.Group> {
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
            drawn.add(drawnLines);
        }
        return drawn;
    }

    /**
     * Draws kernel shapes in their appearance, all meshed in one call to the worker, each as
     * `drawShapeWithAppearance` draws one.
     * @param entities - The shapes with their appearance
     * @param options - The drawing options; the face color is the color of faces no look colors
     * @returns A group holding one group per shape, in order, added to the scene
     */
    async drawShapesWithAppearance(entities: readonly Inputs.Draw.ShapeWithAppearance[], options: Inputs.Draw.DrawOcctShapeOptions): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        const meshes = await this.meshShapesForLooks(entities, resolved);
        const pooled = this.withSurfaceAnalysisRange(resolved, meshes);
        const drawable = await this.decalTexts.allWithTextImages(entities);
        const container = new THREEJS.Group();
        container.name = this.generateEntityId("shapesWithAppearanceContainer");
        drawable.forEach((entity, index) => {
            container.add(this.lookedShapeGroup(meshes[index]!, entity.appearance, pooled));
        });
        this.context.scene.add(container);
        return this.keepSurfaceAnalysisRange(container, pooled);
    }

    /**
     * Draws what `occt.design.build` or `occt.design.section` returns. Every part is meshed once, in one call to the worker;
     * every placement is a GPU instance, in one `BatchedMesh` per look; and every edge goes into one
     * batched line. Given the group an earlier build drew, it redraws in place: when the same parts
     * sit at the same paths, it only moves them, and otherwise it meshes only the parts it has not.
     * @param build - The build to draw
     * @param options - The drawing options; the face color is the color of faces no look colors
     * @param previous - The group an earlier build drew, to redraw in place
     * @returns The group holding the build: `previous` when given, else a new group added to the scene
     */
    async drawDesignBuild(build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSection<Inputs.OCCT.TopoDSShapePointer>, drawOptions: Inputs.Draw.DrawOcctShapeOptions, previous?: THREEJS.Group): Promise<THREEJS.Group> {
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
        const target = previous && state ? previous : this.newGroup("designBuild");
        if (state && target === previous) {
            this.clearDesign(target, state);
        }
        const analysed = this.withSurfaceAnalysisRange(options, [...meshes.values()]);
        const filled = { ...this.fillDesign(target, plan.parts, plan.placements, plan.placed, meshes, analysed, plan.signature), meshing };
        filled.meshes = meshesByKeyOf(plan, meshes);
        this.designStates.set(target, filled);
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

    private lookedShapeGroup(mesh: DrawableShapeMesh, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions): THREEJS.Group {
        const shapeGroup = new THREEJS.Group();
        shapeGroup.name = this.generateEntityId("brepMeshWithAppearance");
        this.context.scene.add(shapeGroup);
        const zOffset = options.drawEdges || options.drawIsoCurves ? 2 : 0;
        if (options.drawFaces && mesh.faceList.length > 0) {
            const analysisColors = this.surfaceAnalysisColors(mesh, options.faceColour, options.analysisMin, options.analysisMax, COLOR_ITEM_SIZE);
            shapeGroup.add(analysisColors
                ? this.analysedMesh(mesh, analysisColors, options.faceOpacity, zOffset)
                : this.lookedMesh(mesh, lookGroupsOf(appearance, mesh.faceList.map(face => face.faceIndex), options.faceColour), options.faceOpacity, zOffset, options.shownIn, appearance?.decals));
            if (options.drawTwoSided) {
                const meshData: MeshData[] = mesh.faceList.map(face => ({ positions: face.vertexCoord, normals: face.normalCoord, indices: face.triIndexes }));
                shapeGroup.add(this.createBackFaceMesh(meshData, options.backFaceColour || DEFAULT_COLORS.BACK_FACE, options.backFaceOpacity, zOffset));
            }
        }
        if (options.drawEdges && mesh.edgeList.length > 0) {
            const colors = edgeColorsOf(appearance, mesh.edgeList.map(edge => edge.edgeIndex), this.partEdgeColour(appearance, options, options.drawFaces && mesh.faceList.length > 0));
            const line = this.drawPolylines(undefined, mesh.edgeList.map(edge => edge.vertexCoord.filter(point => point !== undefined)), false, options.edgeWidth, options.edgeOpacity, colors);
            if (line) {
                shapeGroup.add(line);
            }
        }
        const isoCurves = mesh.isoCurveList ?? [];
        if (options.drawIsoCurves && isoCurves.length > 0) {
            const line = this.drawPolylines(undefined, isoCurves, false, options.edgeWidth, options.edgeOpacity, options.isoCurvesColour);
            if (line) {
                line.name = this.generateEntityId("isoCurves");
                shapeGroup.add(line);
            }
        }
        return shapeGroup;
    }

    private partEdgeColour(appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions, facesDrawn: boolean): string {
        return defaultEdgeColor(appearance?.color ?? options.faceColour, options.edgeColour, options.edgeContrast, options.wireColour, facesDrawn);
    }

    private lookedMesh(source: DrawableShapeMesh, looks: readonly LookGroup[], faceOpacity: number, zOffset: number, shownIn: Inputs.Base.coordinateSystemEnum | undefined, decals: readonly Models.OCCT.DesignBuiltDecal[] = []): THREEJS.Mesh {
        const { positions, normals, indices, uvs, looks: drawn, decals: decalSpans = [], faceRanges } = lookedMeshOf(source, looks, { leftHanded: shownIn === Inputs.Base.coordinateSystemEnum.leftHanded }, decals);
        const geometry = new THREEJS.BufferGeometry();
        [...drawn, ...decalSpans].forEach((span, materialIndex) => geometry.addGroup(span.indexStart, span.indexCount, materialIndex));
        geometry.setAttribute("position", new THREEJS.BufferAttribute(positions, POSITION_ITEM_SIZE));
        geometry.setAttribute("normal", new THREEJS.BufferAttribute(normals, NORMAL_ITEM_SIZE));
        if (uvs) {
            geometry.setAttribute("uv", new THREEJS.BufferAttribute(uvs, UV_ITEM_SIZE));
        }
        geometry.setIndex(new THREEJS.BufferAttribute(indices, 1));
        const materials = [...drawn.map(look => this.lookMaterial(look.group.look, faceOpacity, zOffset)), ...decalSpans.map(span => this.decalMaterial(span.decal, faceOpacity, zOffset))];
        const mesh = new THREEJS.Mesh(geometry, materials);
        mesh.name = this.generateEntityId("lookedSurface");
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { faceRanges };
        return mesh;
    }

    private analysedMesh(source: DrawableShapeMesh, colors: readonly number[][], faceOpacity: number, zOffset: number): THREEJS.Mesh {
        const { positions, normals, indices, colors: vertexColors, faceRanges } = coloredMeshOf(source, colors, { colorSize: COLOR_ITEM_SIZE });
        const geometry = new THREEJS.BufferGeometry();
        geometry.setAttribute("position", new THREEJS.BufferAttribute(positions, POSITION_ITEM_SIZE));
        geometry.setAttribute("normal", new THREEJS.BufferAttribute(normals, NORMAL_ITEM_SIZE));
        if (vertexColors) {
            geometry.setAttribute("color", new THREEJS.BufferAttribute(vertexColors, COLOR_ITEM_SIZE));
        }
        geometry.setIndex(new THREEJS.BufferAttribute(indices, 1));
        const mesh = new THREEJS.Mesh(geometry, this.getOrCreateAnalysisMaterial(faceOpacity, zOffset));
        mesh.name = this.generateEntityId("analysedSurface");
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { faceRanges };
        return mesh;
    }

    private lookedBackFaceMesh(source: DrawableShapeMesh, looks: readonly LookGroup[], zOffset: number): THREEJS.Group {
        const { positions, normals, indices, looks: drawn } = lookedMeshOf(source, looks, { flipNormals: true, reverseWinding: true });
        const geometry = new THREEJS.BufferGeometry();
        drawn.forEach((span, materialIndex) => geometry.addGroup(span.indexStart, span.indexCount, materialIndex));
        geometry.setAttribute("position", new THREEJS.BufferAttribute(positions, POSITION_ITEM_SIZE));
        geometry.setAttribute("normal", new THREEJS.BufferAttribute(normals, NORMAL_ITEM_SIZE));
        geometry.setIndex(new THREEJS.BufferAttribute(indices, 1));
        const group = new THREEJS.Group();
        group.name = this.generateEntityId("backFaceSurface");
        const mesh = new THREEJS.Mesh(geometry, drawn.map(look => this.lookBackFaceMaterial(look.group.look, zOffset)));
        mesh.name = this.generateEntityId("backFaceSurfaceChild");
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        return group;
    }

    private lookBackFaceMaterial(look: FaceLook, zOffset: number): THREEJS.MeshPhysicalMaterial {
        return this.getOrCreateMaterial(`look-back:${look.color}`, look.opacity, zOffset + BACK_FACE_DEPTH_OFFSET, () => {
            const material = new THREEJS.MeshPhysicalMaterial();
            material.name = this.generateEntityId("backFaceMaterial");
            material.color = new THREEJS.Color(look.color);
            material.metalness = MATERIAL_DEFAULTS.METALNESS.SURFACE;
            material.roughness = MATERIAL_DEFAULTS.ROUGHNESS.SURFACE;
            if (look.opacity < 1) {
                material.transparent = true;
                material.opacity = look.opacity;
                material.depthWrite = false;
            }
            material.polygonOffset = true;
            material.polygonOffsetFactor = zOffset + BACK_FACE_DEPTH_OFFSET;
            return material;
        });
    }

    private lookMaterial(look: FaceLook, faceOpacity: number, zOffset: number): THREEJS.MeshPhysicalMaterial {
        const opacity = look.opacity * faceOpacity;
        return this.getOrCreateMaterial(lookMaterialKeyOf(look), opacity, zOffset, () => {
            const material = new THREEJS.MeshPhysicalMaterial();
            material.name = this.generateEntityId("lookMaterial");
            material.color = new THREEJS.Color(look.color);
            material.metalness = look.metallic ?? MATERIAL_DEFAULTS.METALNESS.OCCT;
            material.roughness = look.roughness ?? MATERIAL_DEFAULTS.ROUGHNESS.OCCT;
            if (look.emissive !== undefined) {
                material.emissive = new THREEJS.Color(look.emissive);
                material.emissiveIntensity = look.emissiveStrength ?? 1;
            }
            if (opacity < 1) {
                material.transparent = true;
                material.opacity = opacity;
                material.depthWrite = false;
            }
            material.polygonOffset = true;
            material.polygonOffsetFactor = zOffset;
            wearLookImages(material, look, this.lookTextures, this.lookTwins, this.context.ktx2Loader);
            return material;
        });
    }

    private decalMaterial(decal: ImageDecal, faceOpacity: number, zOffset: number): THREEJS.MeshPhysicalMaterial {
        const opacity = (decal.opacity ?? 1) * faceOpacity;
        const decalZOffset = zOffset - 1;
        return this.getOrCreateMaterial(decalMaterialKeyOf(decal), opacity, decalZOffset, () => {
            const material = new THREEJS.MeshPhysicalMaterial();
            material.name = this.generateEntityId("decalMaterial");
            material.color = new THREEJS.Color(1, 1, 1);
            material.metalness = MATERIAL_DEFAULTS.METALNESS.DECAL;
            material.roughness = MATERIAL_DEFAULTS.ROUGHNESS.DECAL;
            material.transparent = true;
            material.opacity = opacity;
            material.depthWrite = false;
            material.polygonOffset = true;
            material.polygonOffsetFactor = decalZOffset;
            wearDecalImage(material, decal, this.lookTextures);
            return material;
        });
    }

    private newGroup(name: string): THREEJS.Group {
        const group = new THREEJS.Group();
        group.name = this.generateEntityId(name);
        this.context.scene.add(group);
        return group;
    }

    private fillDesign(target: THREEJS.Group, parts: ReadonlyMap<string, Inputs.Draw.ShapeWithAppearance>, placements: Map<string, PartPlacement[]>, placed: readonly string[], meshes: Map<string, DrawableShapeMesh>, options: Resolved.Draw.DrawOcctShapeOptions, signature: string): Omit<DesignDrawState, "meshing"> {
        const zOffset = options.drawEdges || options.drawIsoCurves ? 2 : 0;
        const batches: DesignBatch[] = [];
        if (options.drawFaces) {
            const slots = new Map<string, LookSlot>();
            const decalSlots = new Map<string, DecalSlot>();
            const analysed: BatchEntry[] = [];
            for (const id of placed) {
                const mesh = meshes.get(id)!;
                const analysisColors = this.surfaceAnalysisColors(mesh, options.faceColour, options.analysisMin, options.analysisMax, COLOR_ITEM_SIZE);
                const colored = analysisColors ? coloredMeshOf(mesh, analysisColors, { colorSize: COLOR_ITEM_SIZE }) : undefined;
                if (colored?.colors) {
                    if (colored.indices.length > 0) {
                        analysed.push({ part: id, mesh: colored });
                    }
                    continue;
                }
                const looks: LookGroup[] = lookGroupsOf(parts.get(id)!.appearance, mesh.faceList.map(face => face.faceIndex), options.faceColour);
                for (const lookMesh of lookMeshesOf(mesh, looks, { leftHanded: options.shownIn === Inputs.Base.coordinateSystemEnum.leftHanded })) {
                    if (lookMesh.indices.length === 0) {
                        continue;
                    }
                    const { look } = lookMesh.group;
                    const key = `${lookMaterialKeyOf(look)}|${look.opacity}`;
                    const slot = slots.get(key);
                    if (slot) {
                        slot.entries.push({ part: id, mesh: lookMesh });
                    } else {
                        slots.set(key, { look, entries: [{ part: id, mesh: lookMesh }] });
                    }
                }
                for (const decalMesh of decalMeshesOf(mesh, parts.get(id)!.appearance?.decals, options.shownIn === Inputs.Base.coordinateSystemEnum.leftHanded)) {
                    const key = `${decalMaterialKeyOf(decalMesh.decal)}|${decalMesh.decal.opacity ?? 1}`;
                    const slot = decalSlots.get(key);
                    if (slot) {
                        slot.entries.push({ part: id, mesh: decalMesh });
                    } else {
                        decalSlots.set(key, { decal: decalMesh.decal, entries: [{ part: id, mesh: decalMesh }] });
                    }
                }
            }
            const lookBatches = [...slots.values()].map(slot => this.designBatch(slot.entries, this.lookMaterial(slot.look, options.faceOpacity, zOffset), placements));
            const analysisBatches = analysed.length > 0 ? [this.designBatch(analysed, this.getOrCreateAnalysisMaterial(options.faceOpacity, zOffset), placements)] : [];
            const decalBatches = [...decalSlots.values()].map(slot => this.designBatch(slot.entries, this.decalMaterial(slot.decal, options.faceOpacity, zOffset), placements));
            for (const batch of [...lookBatches, ...analysisBatches, ...decalBatches]) {
                target.add(batch.mesh);
                batches.push(batch);
            }
        }
        const edges = options.drawEdges ? this.edgeBatch(placed, parts, meshes, placements, options) : undefined;
        if (edges) {
            target.add(edges.line);
        }
        const isoCurves = options.drawIsoCurves ? this.isoCurveBatch(placed, meshes, placements, options) : undefined;
        if (isoCurves) {
            target.add(isoCurves.line);
        }
        return { placements, meshes, signature, precision: options.precision, batches, edges, isoCurves };
    }

    private designBatch(entries: readonly BatchEntry[], material: THREEJS.MeshPhysicalMaterial, placements: ReadonlyMap<string, readonly PartPlacement[]>): DesignBatch {
        let instanceCount = 0;
        let vertexCount = 0;
        let indexCount = 0;
        for (const entry of entries) {
            instanceCount += placements.get(entry.part)!.length;
            vertexCount += entry.mesh.positions.length / POSITION_ITEM_SIZE;
            indexCount += entry.mesh.indices.length;
        }
        const mesh = new THREEJS.BatchedMesh(instanceCount, vertexCount, indexCount, material);
        mesh.name = this.generateEntityId("designBatch");
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const instances: DesignInstance[] = [];
        const instancePaths: string[] = [];
        const geometries: PartGeometry[] = [];
        for (const entry of entries) {
            const geometry = new THREEJS.BufferGeometry();
            geometry.setAttribute("position", new THREEJS.BufferAttribute(entry.mesh.positions, POSITION_ITEM_SIZE));
            geometry.setAttribute("normal", new THREEJS.BufferAttribute(entry.mesh.normals, NORMAL_ITEM_SIZE));
            if (entry.mesh.colors) {
                geometry.setAttribute("color", new THREEJS.BufferAttribute(entry.mesh.colors, COLOR_ITEM_SIZE));
            }
            if (entry.mesh.uvs) {
                geometry.setAttribute("uv", new THREEJS.BufferAttribute(entry.mesh.uvs, UV_ITEM_SIZE));
            }
            geometry.setIndex(new THREEJS.BufferAttribute(entry.mesh.indices, 1));
            const geometryId = mesh.addGeometry(geometry);
            geometry.dispose();
            geometries[geometryId] = { part: entry.part, indexStart: mesh.getGeometryRangeAt(geometryId).indexStart, faceRanges: entry.mesh.faceRanges };
            placements.get(entry.part)!.forEach((placement, index) => {
                const id = mesh.addInstance(geometryId);
                mesh.setMatrixAt(id, this.scratchMatrix.fromArray(placement.world));
                instances.push({ id, part: entry.part, index });
                instancePaths[id] = placement.path;
            });
        }
        mesh.userData = { instancePaths, geometries };
        return { mesh, instances };
    }

    private edgeBatch(placed: readonly string[], parts: ReadonlyMap<string, Inputs.Draw.ShapeWithAppearance>, meshes: ReadonlyMap<string, DrawableShapeMesh>, placements: ReadonlyMap<string, readonly PartPlacement[]>, options: Resolved.Draw.DrawOcctShapeOptions): DesignEdges | undefined {
        const segments = new Map(placed.map(id => [id, edgeSegmentsOf(meshes.get(id)!)]));
        const colors = new Map(placed.map(id => [id, this.segmentColors(segments.get(id)!, parts.get(id)!.appearance, options, options.drawFaces && meshes.get(id)!.faceList.length > 0)]));
        const lines = this.batchedLines(placed, segments, colors, placements, options, "designEdges");
        if (!lines) {
            return undefined;
        }
        const edgeRanges: Record<string, EdgeRange[]> = {};
        for (const id of placed) {
            edgeRanges[id] = segments.get(id)!.edgeRanges;
        }
        lines.line.userData = { ...lines.line.userData, segmentStarts: lines.segmentStarts, edgeRanges };
        return { line: lines.line, texture: lines.texture, order: lines.order };
    }

    private isoCurveBatch(placed: readonly string[], meshes: ReadonlyMap<string, DrawableShapeMesh>, placements: ReadonlyMap<string, readonly PartPlacement[]>, options: Resolved.Draw.DrawOcctShapeOptions): DesignEdges | undefined {
        const segments = new Map(placed.map(id => [id, edgeSegmentsOf({ edgeList: (meshes.get(id)!.isoCurveList ?? []).map((curve, edgeIndex) => ({ edgeIndex, vertexCoord: curve })) })]));
        const colors = new Map(placed.map(id => [id, this.oneColorChannels(segments.get(id)!.positions.length, options.isoCurvesColour)]));
        const lines = this.batchedLines(placed, segments, colors, placements, options, "designIsoCurves");
        return lines ? { line: lines.line, texture: lines.texture, order: lines.order } : undefined;
    }

    private oneColorChannels(length: number, hex: string): Float32Array {
        const color = new THREEJS.Color(hex);
        const channels = new Float32Array(length);
        for (let at = 0; at < length; at += COLOR_ITEM_SIZE) {
            channels.set([color.r, color.g, color.b], at);
        }
        return channels;
    }

    private batchedLines(placed: readonly string[], segments: ReadonlyMap<string, EdgeSegments>, colors: ReadonlyMap<string, Float32Array>, placements: ReadonlyMap<string, readonly PartPlacement[]>, options: Resolved.Draw.DrawOcctShapeOptions, name: string): DesignLines | undefined {
        const order: PartSlot[] = [];
        let total = 0;
        for (const id of placed) {
            const count = segments.get(id)!.positions.length / SEGMENT_SIZE;
            placements.get(id)!.forEach((_, index) => {
                order.push({ part: id, index });
                total += count;
            });
        }
        if (total === 0) {
            return undefined;
        }
        const positions = new Float32Array(total * SEGMENT_SIZE);
        const segmentColors = new Float32Array(total * SEGMENT_SIZE);
        const batchIds = new Float32Array(total);
        const segmentStarts: number[] = [];
        let offset = 0;
        order.forEach((slot, batch) => {
            const part = segments.get(slot.part)!;
            const count = part.positions.length / SEGMENT_SIZE;
            positions.set(part.positions, offset * SEGMENT_SIZE);
            segmentColors.set(colors.get(slot.part)!, offset * SEGMENT_SIZE);
            batchIds.fill(batch, offset, offset + count);
            segmentStarts.push(offset);
            offset += count;
        });
        const geometry = new LineSegmentsGeometry();
        geometry.setPositions(positions);
        geometry.setColors(segmentColors);
        geometry.setAttribute("instanceBatch", new THREEJS.InstancedBufferAttribute(batchIds, 1));
        const texture = matricesTexture(order.length);
        writeMatrices(texture, order.map(slot => placements.get(slot.part)![slot.index]!.world));
        const material = new LineMaterial({
            color: 0xffffff,
            vertexColors: true,
            linewidth: Math.max(LINE_WIDTH_MIN_PX, options.edgeWidth * LINE_WIDTH_PER_SIZE),
            transparent: options.edgeOpacity < 1,
            opacity: options.edgeOpacity,
        });
        material.uniforms["batchMatrices"] = { value: texture };
        material.onBeforeCompile = (shader) => {
            shader.vertexShader = batchedLineShader(shader.vertexShader);
        };
        material.customProgramCacheKey = () => "bitbybit-batched-line";
        const line = new LineSegments2(geometry, material);
        line.name = this.generateEntityId(name);
        line.frustumCulled = false;
        line.raycast = () => undefined;
        line.userData = {
            paths: order.map(slot => placements.get(slot.part)![slot.index]!.path),
            parts: order.map(slot => slot.part),
        };
        return { line, texture, order, segmentStarts };
    }

    private segmentColors(segments: EdgeSegments, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions, facesDrawn: boolean): Float32Array {
        const edgeColors = edgeColorsOf(appearance, segments.edgeRanges.map(range => range.edge), this.partEdgeColour(appearance, options, facesDrawn));
        const channels = new Float32Array(segments.positions.length);
        const color = new THREEJS.Color();
        segments.edgeRanges.forEach((range, index) => {
            color.set(edgeColors[index]!);
            for (let segment = range.start; segment < range.start + range.count; segment++) {
                channels.set([color.r, color.g, color.b, color.r, color.g, color.b], segment * SEGMENT_SIZE);
            }
        });
        return channels;
    }

    private poseDesign(state: DesignDrawState, placements: Map<string, PartPlacement[]>): void {
        for (const batch of state.batches) {
            for (const instance of batch.instances) {
                batch.mesh.setMatrixAt(instance.id, this.scratchMatrix.fromArray(placements.get(instance.part)![instance.index]!.world));
            }
        }
        for (const lines of [state.edges, state.isoCurves]) {
            if (lines) {
                writeMatrices(lines.texture, lines.order.map(slot => placements.get(slot.part)![slot.index]!.world));
            }
        }
        state.placements = placements;
    }

    private clearDesign(target: THREEJS.Group, state: DesignDrawState): void {
        for (const batch of state.batches) {
            target.remove(batch.mesh);
            batch.mesh.dispose();
        }
        for (const lines of [state.edges, state.isoCurves]) {
            if (lines) {
                target.remove(lines.line);
                lines.line.geometry.dispose();
                lines.line.material.dispose();
                lines.texture.dispose();
            }
        }
    }

    async drawSolidOrPolygonMesh(inputs: Inputs.JSCAD.DrawSolidMeshDto<THREEJS.Group>): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.JSCAD.DrawSolidMeshDto, inputs) as Resolved.JSCAD.DrawSolidMeshDto<THREEJS.Group>;
        try {
            const res: PlacedMeshData = await this.jscadWorkerManager.genericCallToWorkerPromise("shapeToMesh", { mesh: resolved.mesh });

            if (!res || !res.positions || !res.indices || !res.transforms) {
                console.warn("Corrupted worker response, returning empty mesh");
                const emptyMesh = new THREEJS.Group();
                emptyMesh.name = this.generateEntityId("jscadMesh");
                this.context.scene.add(emptyMesh);
                return emptyMesh;
            }

            let meshToUpdate;
            if (resolved.jscadMesh && resolved.updatable) {
                meshToUpdate = resolved.jscadMesh;
            } else {
                meshToUpdate = new THREEJS.Group();
                meshToUpdate.name = this.generateEntityId("jscadMesh");
                this.context.scene.add(meshToUpdate);
            }
            let colour: string | undefined;
            if (resolved.mesh.color && resolved.mesh.color.length > 0) {
                const c = resolved.mesh.color;
                colour = "#" + new THREEJS.Color(c[0], c[1], c[2]).getHexString();
            } else {
                colour = Array.isArray(resolved.colours) ? resolved.colours[0] : resolved.colours;
            }
            const s = this.makeMesh({ 
                updatable: resolved.updatable,
                opacity: resolved.opacity,
                hidden: resolved.hidden,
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

    async drawSolidOrPolygonMeshes(inputs: Inputs.JSCAD.DrawSolidMeshesDto<THREEJS.Group>): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.JSCAD.DrawSolidMeshesDto, inputs) as Resolved.JSCAD.DrawSolidMeshesDto<THREEJS.Group>;
        try {
            const res: ColoredPlacedMeshData[] = await this.jscadWorkerManager.genericCallToWorkerPromise("shapesToMeshes", { meshes: resolved.meshes });

            let localOrigin: THREEJS.Group;
            if (resolved.jscadMesh && resolved.updatable) {
                localOrigin = resolved.jscadMesh;
                this.clearFreeingGeometries(localOrigin);
            } else {
                localOrigin = new THREEJS.Group();
                localOrigin.name = this.generateEntityId("jscadMeshes");
            }

            const colourIsArrayAndMatches = Array.isArray(resolved.colours) && resolved.colours.length === res.length;
            const colorsAreArrays = Array.isArray(resolved.colours);

            res.map((r, index) => {
                const meshToUpdate = new THREEJS.Group();
                meshToUpdate.name = this.generateEntityId("jscadMesh", localOrigin.name);
                let colour;
                if (r.color) {
                    const c = r.color;
                    colour = "#" + new THREEJS.Color(c[0]!, c[1]!, c[2]!).getHexString();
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
                localOrigin.add(m);
            });
            this.context.scene.add(localOrigin);
            resolved.jscadMesh = localOrigin;
            return localOrigin;
        } catch (error) {
            console.error("Error drawing JSCAD solid or polygon meshes:", error);
            throw new Error(`Failed to draw JSCAD meshes: ${messageOf(error)}`, { cause: error });
        }
    }

    drawPolylinesWithColours(inputs: Inputs.Polyline.DrawPolylinesDto<THREEJS.Group> & ColorMapOptions & ArrowHeadOptions): THREEJS.Group<THREEJS.Object3DEventMap> {
        const resolved = resolveDto(Inputs.Polyline.DrawPolylinesDto, inputs) as Resolved.Polyline.DrawPolylinesDto<THREEJS.Group> & ColorMapOptions & ArrowHeadOptions;
        const strategy = resolved.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;
        const points = resolved.polylines.map(s => s.isClosed ? [...s.points, s.points[0]!] : s.points);
        const own = resolved.polylines.map(s => {
            if (!s.color) {
                return undefined;
            }
            return Array.isArray(s.color) ? "#" + new THREEJS.Color(s.color[0]!, s.color[1]!, s.color[2]!).getHexString() : s.color;
        });
        const colours = own.some(c => c !== undefined)
            ? this.resolveAllColors(resolved.colours, resolved.polylines.length, strategy).map((shared, index) => own[index] ?? shared)
            : resolved.colours;

        let lineSegments: LineSegments2 | undefined;
        if (resolved.polylinesMesh && resolved.updatable) {
            lineSegments = resolved.polylinesMesh.children[0] as LineSegments2;
        }
        const polylines = this.drawPolylines(
            lineSegments,
            points,
            resolved.updatable,
            resolved.size,
            resolved.opacity,
            colours,
            strategy,
            resolved.arrowSize,
            resolved.arrowAngle
        );
        if (resolved.polylinesMesh && resolved.updatable) {
            if (resolved.polylinesMesh.children[0]!.name !== polylines!.name) {
                resolved.polylinesMesh.children.forEach(child => {
                    if (child instanceof LineSegments2) {
                        child.geometry.dispose();
                    }
                });
                resolved.polylinesMesh.clear();
                resolved.polylinesMesh.add(polylines!);
            }
            return resolved.polylinesMesh;
        } else {
            const group = new THREEJS.Group();
            group.name = this.generateEntityId("polylines");
            group.add(polylines!);
            this.context.scene.add(group);
            return group;
        }
    }

    drawMechanism(drawing: MechanismDrawing<THREEJS.Group>): THREEJS.Group | undefined {
        return this.mechanisms.draw(drawing);
    }

    drawCollisions(drawing: CollisionDrawing<THREEJS.Group>): THREEJS.Group | undefined {
        return this.mechanisms.drawCollisions(drawing);
    }

    async mechanismShapesArrived(drawn: object | undefined): Promise<void> {
        await this.mechanisms.shapesArrived(drawn);
    }

    moveWithLink(body: THREEJS.Object3D, link: Inputs.Base.TransformMatrix): void {
        const modelled = this.modelledPlaces.get(body) ?? new THREEJS.Matrix4().compose(body.position, body.quaternion, body.scale);
        this.modelledPlaces.set(body, modelled);
        this.scratchMatrix.fromArray(link).multiply(modelled).decompose(body.position, body.quaternion, body.scale);
    }

    drawPoint(inputs: Inputs.Point.DrawPointDto<THREEJS.Group>): THREEJS.Group {
        const resolved = resolveDto(Inputs.Point.DrawPointDto, inputs) as Resolved.Point.DrawPointDto<THREEJS.Group>;
        const vectorPoints = [resolved.point];

        const colorsHex: string[] = Array.isArray(resolved.colours) ? resolved.colours.slice() : [resolved.colours];
        const look: PointsLook = { colours: colorsHex, opacity: resolved.opacity, size: resolved.size };
        if (resolved.pointMesh && resolved.updatable && this.drawnInLook(resolved.pointMesh, look)) {
            this.updatePointsInstances(resolved.pointMesh, vectorPoints);
            return resolved.pointMesh;
        }
        if (resolved.pointMesh && resolved.updatable) {
            this.remove(resolved.pointMesh);
        }
        resolved.pointMesh = this.createPointsInLook("pointMesh", vectorPoints, look, resolved.updatable);
        return resolved.pointMesh;
    }

    drawPolylineClose(inputs: Inputs.Polyline.DrawPolylineDto<THREEJS.Group> & ArrowHeadOptions): THREEJS.Group {
        const resolved = resolveDto(Inputs.Polyline.DrawPolylineDto, inputs) as Resolved.Polyline.DrawPolylineDto<THREEJS.Group> & ArrowHeadOptions;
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

    drawPolyline(mesh: THREEJS.Group | undefined,
        pointsToDraw: Inputs.Base.Point3[],
        updatable: boolean, size: number, opacity: number, colours: string | string[],
        arrowSize = 0, arrowAngle = 30): THREEJS.Group {
        let lineSegments: LineSegments2 | undefined;
        if (mesh && mesh.children.length > 0) {
            lineSegments = mesh.children[0] as LineSegments2;
        }
        const polylines = this.drawPolylines(lineSegments, [pointsToDraw], updatable, size, opacity, colours, 
            Inputs.Base.colorMapStrategyEnum.lastColorRemainder, arrowSize, arrowAngle);
        if (!mesh) {
            mesh = new THREEJS.Group();
            mesh.name = this.generateEntityId("polyline");
            mesh.add(polylines!);
            this.context.scene.add(mesh);
        } else if (polylines && polylines !== lineSegments) {
            mesh.children.forEach(child => {
                if (child instanceof LineSegments2) {
                    child.geometry.dispose();
                }
            });
            mesh.clear();
            mesh.add(polylines);
        }
        return mesh;
    }

    drawCurve(inputs: Inputs.Verb.DrawCurveDto<THREEJS.Group>): THREEJS.Group {
        const resolved = resolveDto(Inputs.Verb.DrawCurveDto, inputs) as Resolved.Verb.DrawCurveDto<THREEJS.Group>;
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

    drawPoints(inputs: Inputs.Point.DrawPointsDto<THREEJS.Group> & ColorMapOptions): THREEJS.Group {
        const resolved = resolveDto(Inputs.Point.DrawPointsDto, inputs) as Resolved.Point.DrawPointsDto<THREEJS.Group> & ColorMapOptions;
        const vectorPoints = resolved.points;
        const strategy = resolved.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;

        const coloursHex = this.resolveAllColors(resolved.colours, vectorPoints.length, strategy);

        const look: PointsLook = { colours: coloursHex, opacity: resolved.opacity, size: resolved.size };
        if (resolved.pointsMesh && resolved.updatable
            && this.drawnPointCount(resolved.pointsMesh) === vectorPoints.length && this.drawnInLook(resolved.pointsMesh, look)) {
            this.updatePointsInstances(resolved.pointsMesh, vectorPoints);
            return resolved.pointsMesh;
        }
        if (resolved.pointsMesh && resolved.updatable) {
            this.remove(resolved.pointsMesh);
        }
        resolved.pointsMesh = this.createPointsInLook("pointsMesh", vectorPoints, look, resolved.updatable);
        return resolved.pointsMesh;
    }

    private drawnPointCount(points: THREEJS.Group): number {
        return points.children.reduce((sum, child) => sum + (child instanceof THREEJS.InstancedMesh ? child.count : 1), 0);
    }

    private createPointsInLook(name: string, points: Inputs.Base.Point3[], look: PointsLook, updatable: boolean): THREEJS.Group {
        const drawn = this.createPointSpheresMesh(this.generateEntityId(name), points, look.colours, look.opacity, look.size, updatable);
        this.pointsLooks.set(drawn, look);
        return drawn;
    }

    private drawnInLook(points: THREEJS.Group, look: PointsLook): boolean {
        const drawnLook = this.pointsLooks.get(points);
        return drawnLook !== undefined && drawnLook.opacity === look.opacity && drawnLook.size === look.size
            && drawnLook.colours.length === look.colours.length && drawnLook.colours.every((colour, at) => colour === look.colours[at]);
    }

    updatePointsInstances(group: THREEJS.Group, positions: Inputs.Base.Point3[]): void {
        const children = group.children as THREEJS.InstancedMesh[];

        const positionMap = new Map<number, THREEJS.Vector3>();
        positions.forEach((pos, index) => {
            positionMap.set(index, new THREEJS.Vector3(pos[0], pos[1], pos[2]));
        });

        children.forEach((instancedMesh: THREEJS.InstancedMesh) => {
            const indices = instancedMesh.userData["pointIndices"] as number[];
            if (indices) {
                const matrix = new THREEJS.Matrix4();
                indices.forEach((originalIndex, instanceIndex) => {
                    const newPos = positionMap.get(originalIndex);
                    if (newPos) {
                        matrix.setPosition(newPos);
                        instancedMesh.setMatrixAt(instanceIndex, matrix);
                    }
                });
                instancedMesh.instanceMatrix.needsUpdate = true;
            }
        });
    }

    drawCurves(inputs: Inputs.Verb.DrawCurvesDto<THREEJS.Group>): THREEJS.Group {
        const resolved = resolveDto(Inputs.Verb.DrawCurvesDto, inputs) as Resolved.Verb.DrawCurvesDto<THREEJS.Group>;
        const points = resolved.curves.map(s => ({ points: s.tessellate() }));
        return this.drawPolylinesWithColours({ polylines: points, polylinesMesh: resolved.curvesMesh, ...resolved });
    }

    drawSurfacesMultiColour(inputs: Inputs.Verb.DrawSurfacesColoursDto<THREEJS.Group> & ColorMapOptions): THREEJS.Group {
        if (inputs.surfacesMesh && inputs.updatable) {
            this.clearFreeingGeometries(inputs.surfacesMesh);
        } else {
            inputs.surfacesMesh = new THREEJS.Group();
            inputs.surfacesMesh.name = this.generateEntityId("colouredSurfaces");
            this.context.scene.add(inputs.surfacesMesh);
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
            inputs.surfacesMesh!.add(srf);
        });

        return inputs.surfacesMesh;
    }

    createOrUpdateSurfacesMesh(
        meshDataConverted: readonly MeshPart[],
        group: THREEJS.Group | undefined, updatable: boolean, material: THREEJS.MeshPhysicalMaterial, addToScene: boolean, hidden: boolean
    ): THREEJS.Group {
        const merged = this.mergeMeshParts(this.drawableMeshParts(meshDataConverted), { colorSize: 3 });
        const geometry = new THREEJS.BufferGeometry();
        geometry.setAttribute("position", new THREEJS.BufferAttribute(merged.positions, POSITION_ITEM_SIZE));
        geometry.setAttribute("normal", new THREEJS.BufferAttribute(merged.normals, NORMAL_ITEM_SIZE));
        if (merged.uvs) {
            geometry.setAttribute("uv", new THREEJS.BufferAttribute(merged.uvs, 2));
            geometry.setAttribute("uv2", new THREEJS.BufferAttribute(merged.uvs, 2));
        }
        if (merged.colors) {
            geometry.setAttribute("color", new THREEJS.BufferAttribute(merged.colors, COLOR_ITEM_SIZE));
        }
        geometry.setIndex(new THREEJS.BufferAttribute(merged.indices, 1));

        if (group && updatable) {
            this.clearFreeingGeometries(group);
        } else {
            group = new THREEJS.Group();
            group.name = this.generateEntityId("surface");
            if (addToScene) {
                this.context.scene.add(group);
            }
        }
        const mesh = material ? new THREEJS.Mesh(geometry, material) : new THREEJS.Mesh(geometry);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        if (hidden) {
            group.visible = false;
        }
        return group;
    }

    drawSurface(inputs: Inputs.Verb.DrawSurfaceDto<THREEJS.Group>): THREEJS.Group {
        const resolved = resolveDto(Inputs.Verb.DrawSurfaceDto, inputs) as Resolved.Verb.DrawSurfaceDto<THREEJS.Group>;
        const meshData = resolved.surface.tessellate();

        const meshDataConverted: GrowingMeshData = {
            positions: [],
            indices: [],
            normals: [],
        };

        let countIndices = 0;
        meshData.faces.forEach((faceIndices: number[]) => {
            countIndices = this.parseFaces(faceIndices, meshData, meshDataConverted, countIndices);
        });

        const hex = Array.isArray(resolved.colours) ? resolved.colours[0]! : resolved.colours;
        const pbr = this.getOrCreateMaterial(hex, resolved.opacity, 0, () => {
            const mat = new THREEJS.MeshPhysicalMaterial();
            mat.name = this.generateEntityId("surfaceMaterial");
            mat.color = new THREEJS.Color(hex);
            mat.metalness = MATERIAL_DEFAULTS.METALNESS.SURFACE;
            mat.roughness = MATERIAL_DEFAULTS.ROUGHNESS.SURFACE;
            mat.opacity = resolved.opacity;
            if (resolved.opacity < 1) {
                mat.transparent = true;
            }
            return mat;
        });

        const surfaceGroup = this.createOrUpdateSurfacesMesh(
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
            surfaceGroup.add(backFaceMesh);
        }

        return surfaceGroup;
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

    private makeMesh(inputs: PlacedMeshLook, meshToUpdate: THREEJS.Group, res: PlacedMeshData): THREEJS.Group {
        const pbr = this.getOrCreateMaterial(inputs.colour, inputs.opacity, 0, () => {
            const mat = new THREEJS.MeshPhysicalMaterial();
            mat.name = this.generateEntityId("jscadMaterial");
            mat.color = new THREEJS.Color(inputs.colour);
            mat.metalness = MATERIAL_DEFAULTS.METALNESS.JSCAD;
            mat.roughness = MATERIAL_DEFAULTS.ROUGHNESS.JSCAD;
            mat.alphaTest = inputs.opacity;
            mat.polygonOffsetFactor = 0;
            return mat;
        });

        this.createMesh(res.positions, res.indices, res.normals, meshToUpdate, res.transforms, inputs.updatable, pbr);

        if (inputs.drawTwoSided !== false) {
            const meshData: MeshData[] = [{
                positions: res.positions,
                indices: res.indices,
                normals: res.normals
            }];

            const backFaceMesh = this.createBackFaceMesh(
                meshData,
                inputs.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                inputs.backFaceOpacity,
                0
            );
            meshToUpdate.add(backFaceMesh);
        }

        if (inputs.hidden) {
            meshToUpdate.visible = false;
        }
        return meshToUpdate;
    }

    private createMesh(
        positions: number[], indices: number[], _normals: number[], jscadMesh: THREEJS.Group, transforms: number[], _updatable: boolean, material: THREEJS.MeshPhysicalMaterial
    ): void {
        if (!positions || !indices || !transforms) {
            console.warn("Corrupted worker response, creating empty mesh");
            return;
        }
        const geometry = new THREEJS.BufferGeometry();
        geometry.setAttribute("position", new THREEJS.BufferAttribute(Float32Array.from(positions), POSITION_ITEM_SIZE));
        geometry.setIndex(new THREEJS.BufferAttribute(Uint32Array.from(indices), 1));
        geometry.computeVertexNormals();
        const matrix4 = new THREEJS.Matrix4();
        matrix4.fromArray(transforms);
        this.clearFreeingGeometries(jscadMesh);
        const mesh = new THREEJS.Mesh(geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        jscadMesh.add(mesh);
        matrix4.decompose(jscadMesh.position, jscadMesh.quaternion, jscadMesh.scale);
    }

    private clearFreeingGeometries(group: THREEJS.Object3D): void {
        this.freeGeometries(group);
        group.clear();
    }

    private freeGeometries(drawn: THREEJS.Object3D): void {
        drawn.traverse(node => {
            if (node instanceof THREEJS.Mesh) {
                node.geometry.dispose();
            }
            if (node instanceof THREEJS.InstancedMesh) {
                node.dispose();
            }
        });
    }

    private remove(drawn: THREEJS.Object3D): void {
        this.freeGeometries(drawn);
        drawn.removeFromParent();
    }

    async handleDecomposedMesh(inputs: Omit<Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, options: Partial<Inputs.Draw.DrawOcctShapeOptions>): Promise<THREEJS.Group<THREEJS.Object3DEventMap>> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">;
        const resolvedOptions = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        if (resolved.drawFaces) {
            checkDrawableMesh(decomposedMesh);
        }
        const shapeGroup = new THREEJS.Group();
        shapeGroup.name = this.generateEntityId("brepMesh");
        this.context.scene.add(shapeGroup);
        const dummy = undefined;
        const linesOnFaces = resolved.drawEdges || resolved.drawIsoCurves;

        const hex = Array.isArray(resolved.faceColour) ? resolved.faceColour[0] : resolved.faceColour;
        if (resolved.drawFaces && decomposedMesh && decomposedMesh.faceList && decomposedMesh.faceList.length) {

            let pbr: THREEJS.MeshPhysicalMaterial;
            const alpha = resolved.faceOpacity;
            const zOffset = linesOnFaces ? 2 : 0;
            const analysisColors = this.surfaceAnalysisColors(decomposedMesh, hex, resolved.analysisMin, resolved.analysisMax, COLOR_ITEM_SIZE);

            if (analysisColors) {
                pbr = this.getOrCreateAnalysisMaterial(alpha, zOffset);
            } else if (resolved.faceMaterial) {
                pbr = resolved.faceMaterial;
            } else {
                pbr = this.getOrCreateMaterial(hex, alpha, zOffset, () => {
                    const pbmat = new THREEJS.MeshPhysicalMaterial();
                    pbmat.name = this.generateEntityId("brepMaterial");
                    pbmat.color = new THREEJS.Color(hex);
                    pbmat.metalness = MATERIAL_DEFAULTS.METALNESS.OCCT;
                    pbmat.roughness = MATERIAL_DEFAULTS.ROUGHNESS.OCCT;
                    pbmat.alphaTest = alpha;
                    pbmat.polygonOffset = true;
                    pbmat.polygonOffsetFactor = zOffset;
                    return pbmat;
                });
            }

            const meshData: MeshData[] = decomposedMesh.faceList.map((face, index) => {
                return {
                    positions: face.vertexCoord,
                    normals: face.normalCoord,
                    indices: face.triIndexes,
                    uvs: face.uvs,
                    colors: analysisColors?.[index],
                };
            });

            const colorGroups = decomposedMesh.colorGroups;
            const looks = !analysisColors && !resolved.faceMaterial && colorGroups && Object.keys(colorGroups).length > 0
                ? lookGroupsOfColors(colorGroups, decomposedMesh.faceList.map(face => face.faceIndex), hex)
                : undefined;
            shapeGroup.add(looks === undefined ? this.createOrUpdateSurfacesMesh(meshData, dummy, false, pbr, true, false) : this.lookedMesh(decomposedMesh, looks, alpha, zOffset, resolvedOptions.shownIn));

            if (resolved.drawTwoSided !== false) {
                shapeGroup.add(looks === undefined
                    ? this.createBackFaceMesh(meshData, resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE, resolved.backFaceOpacity, zOffset)
                    : this.lookedBackFaceMesh(decomposedMesh, looks, zOffset));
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
            shapeGroup.add(line!);
        }

        if (resolved.drawIsoCurves && decomposedMesh && decomposedMesh.isoCurveList && decomposedMesh.isoCurveList.length) {
            const line = this.drawPolylines(undefined, decomposedMesh.isoCurveList, false, resolved.edgeWidth, resolved.edgeOpacity, resolved.isoCurvesColour)!;
            line.name = this.generateEntityId("isoCurves");
            shapeGroup.add(line);
        }

        if (resolved.drawVertices && decomposedMesh && decomposedMesh.pointsList && decomposedMesh.pointsList.length) {
            const mesh = this.drawPoints({
                points: decomposedMesh.pointsList,
                opacity: 1,
                size: resolved.vertexSize,
                colours: resolved.vertexColour,
                updatable: false,
            });
            shapeGroup.add(mesh);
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
            const edgeMesh = this.drawPolylines(undefined, textPolylines.flat(), false, 2, 1, resolved.edgeIndexColour);
            if (edgeMesh) {
                shapeGroup.add(edgeMesh);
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

            const faceMesh = this.drawPolylines(undefined, textPolylines.flat(), false, 2, 1, resolved.faceIndexColour);
            if (faceMesh) {
                shapeGroup.add(faceMesh);
            }
        }
        return shapeGroup;
    }

    async handleDecomposedMeshIndividually(inputs: Omit<Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, options: Partial<Inputs.Draw.DrawOcctShapeOptions>): Promise<THREEJS.Group> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">;
        const resolvedOptions = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        return Promise.resolve(this.facesAndEdgesApart(resolved, decomposedMesh, resolvedOptions));
    }

    private facesAndEdgesApart(resolved: Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, resolvedOptions: Resolved.Draw.DrawOcctShapeOptions): THREEJS.Group {
        if (resolved.drawFaces) {
            checkDrawableMesh(decomposedMesh);
        }
        const shapeGroup = new THREEJS.Group();
        shapeGroup.name = this.generateEntityId("brepMesh");
        this.context.scene.add(shapeGroup);
        const dummy = undefined;

        const hex = Array.isArray(resolved.faceColour) ? resolved.faceColour[0] : resolved.faceColour;
        if (resolved.drawFaces && decomposedMesh && decomposedMesh.faceList && decomposedMesh.faceList.length) {
            const alpha = resolved.faceOpacity;
            const zOffset = resolved.drawEdges || resolved.drawIsoCurves ? 2 : 0;
            const analysisColors = this.surfaceAnalysisColors(decomposedMesh, hex, resolved.analysisMin, resolved.analysisMax, COLOR_ITEM_SIZE);

            let pbr: THREEJS.MeshPhysicalMaterial;
            if (analysisColors) {
                pbr = this.getOrCreateAnalysisMaterial(alpha, zOffset);
            } else if (resolved.faceMaterial) {
                pbr = resolved.faceMaterial;
            } else {
                pbr = this.getOrCreateMaterial(hex, alpha, zOffset, () => {
                    const pbmat = new THREEJS.MeshPhysicalMaterial();
                    pbmat.name = this.generateEntityId("brepMaterial");
                    pbmat.color = new THREEJS.Color(hex);
                    pbmat.metalness = MATERIAL_DEFAULTS.METALNESS.OCCT;
                    pbmat.roughness = MATERIAL_DEFAULTS.ROUGHNESS.OCCT;
                    pbmat.alphaTest = alpha;
                    pbmat.polygonOffset = true;
                    pbmat.polygonOffsetFactor = zOffset;
                    return pbmat;
                });
            }

            decomposedMesh.faceList.forEach((face, index) => {
                const meshData: MeshData[] = [{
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
                    shapeGroup.add(backFaceMesh);
                }

                const faceMesh = this.createOrUpdateSurfacesMesh(meshData, dummy, false, pbr, true, false);
                faceMesh.name = `face ${face.faceIndex}`;
                shapeGroup.add(faceMesh);
            });
        }

        if (resolved.drawEdges && decomposedMesh && decomposedMesh.edgeList && decomposedMesh.edgeList.length) {
            const edgeColour = defaultEdgeColor(hex, resolved.edgeColour, resolvedOptions.edgeContrast, resolvedOptions.wireColour, resolved.drawFaces && decomposedMesh.faceList.length > 0);
            decomposedMesh.edgeList.forEach(edge => {
                const ev = edge.vertexCoord.filter(s => s !== undefined);
                const mesh = this.drawPolylines(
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
                if (mesh) {
                    mesh.name = `edge ${edge.edgeIndex}`;
                    shapeGroup.add(mesh);
                }
            });
        }

        if (resolved.drawIsoCurves && decomposedMesh && decomposedMesh.isoCurveList && decomposedMesh.isoCurveList.length) {
            const line = this.drawPolylines(undefined, decomposedMesh.isoCurveList, false, resolved.edgeWidth, resolved.edgeOpacity, resolved.isoCurvesColour)!;
            line.name = "iso curves";
            shapeGroup.add(line);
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
            shapeGroup.add(mesh);
        }

        return shapeGroup;
    }

    private drawPolylines(lineSegments: LineSegments2 | undefined, polylinesPoints: Inputs.Base.Vector3[][], updatable: boolean,
        size: number, _opacity: number, colours: string | string[], colorMapStrategy: Inputs.Base.colorMapStrategyEnum = Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
        arrowSize = 0, arrowAngle = 30): LineSegments2 | undefined {
        if (polylinesPoints && polylinesPoints.length > 0) {
            const lineVertices: THREEJS.Vector3[] = [];
            const polylineSegmentCounts: number[] = [];
            const allColors: string[] = [];

            polylinesPoints.forEach((pts, polylineIndex) => {
                const polylineColor = this.resolveColorForEntity(colours, polylineIndex, polylinesPoints.length, colorMapStrategy);
                let segmentCount = 0;
                for (let i = 0; i < pts.length - 1; i++) {
                    const c = pts[i]!;
                    const n = pts[i + 1]!;

                    lineVertices.push(new THREEJS.Vector3(
                        c[0],
                        c[1],
                        c[2]
                    ));
                    lineVertices.push(new THREEJS.Vector3(
                        n[0],
                        n[1],
                        n[2]
                    ));
                    segmentCount++;
                }
                polylineSegmentCounts.push(segmentCount);
                allColors.push(polylineColor);

                if (arrowSize > 0 && pts.length >= 2) {
                    const arrowLines = this.computeArrowHeadLines(pts, arrowSize, arrowAngle);
                    arrowLines.forEach(arrowLine => {
                        lineVertices.push(new THREEJS.Vector3(arrowLine[0]![0], arrowLine[0]![1], arrowLine[0]![2]));
                        lineVertices.push(new THREEJS.Vector3(arrowLine[1]![0], arrowLine[1]![1], arrowLine[1]![2]));
                        polylineSegmentCounts.push(1);
                        allColors.push(polylineColor);
                    });
                }
            });
            let lines: LineSegments2;

            if (lineSegments && updatable) {
                if (lineSegments?.userData?.["linesForRenderLengths"] === polylinesPoints.map(l => l.length).toString()) {
                    lineSegments.geometry.setPositions(DrawHelper.flattenVertices(lineVertices));
                    lineSegments.geometry.setColors(this.computePolylineColorsWithExplicit(polylineSegmentCounts, allColors));
                    lineSegments.material = this.getOrCreateLineMaterial(size);
                    return lineSegments;
                } else {
                    lines = this.createLineGeometry(lineVertices, colours, size, polylineSegmentCounts, colorMapStrategy, allColors);
                    lines.userData = { linesForRenderLengths: polylinesPoints.map(l => l.length).toString() };
                    return lines;
                }
            } else {
                lines = this.createLineGeometry(lineVertices, colours, size, polylineSegmentCounts, colorMapStrategy, allColors);
                lines.userData = { linesForRenderLengths: polylinesPoints.map(l => l.length).toString() };
                return lines;
            }
        } else {
            return undefined;
        }
    }

    private computePolylineColors(
        colours: string | string[], 
        polylineSegmentCounts: number[], 
        colorMapStrategy: Inputs.Base.colorMapStrategyEnum
    ): number[] {
        const lineColors: number[] = [];
        const totalPolylines = polylineSegmentCounts.length;

        polylineSegmentCounts.forEach((segmentCount, polylineIndex) => {
            const colorHex = this.resolveColorForEntity(colours, polylineIndex, totalPolylines, colorMapStrategy);
            const color = new THREEJS.Color(colorHex);

            for (let i = 0; i < segmentCount * 2; i++) {
                lineColors.push(color.r, color.g, color.b);
            }
        });

        return lineColors;
    }

    private computePolylineColorsWithExplicit(
        polylineSegmentCounts: number[],
        explicitColors: string[]
    ): number[] {
        const lineColors: number[] = [];

        polylineSegmentCounts.forEach((segmentCount, index) => {
            const colorHex = explicitColors[index] || explicitColors[0] || "#ff0000";
            const color = new THREEJS.Color(colorHex);

            for (let i = 0; i < segmentCount * 2; i++) {
                lineColors.push(color.r, color.g, color.b);
            }
        });

        return lineColors;
    }

    private createLineGeometry(
        lineVertices: THREEJS.Vector3[], 
        colours: string | string[], 
        size: number, 
        polylineSegmentCounts: number[] = [], 
        colorMapStrategy: Inputs.Base.colorMapStrategyEnum = Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
        explicitColors?: string[]
    ): LineSegments2 {
        let lineColors: number[];
        if (explicitColors && explicitColors.length > 0) {
            lineColors = this.computePolylineColorsWithExplicit(polylineSegmentCounts, explicitColors);
        } else if (polylineSegmentCounts.length > 0) {
            lineColors = this.computePolylineColors(colours, polylineSegmentCounts, colorMapStrategy);
        } else {
            const color = Array.isArray(colours) ? new THREEJS.Color(colours[0]) : new THREEJS.Color(colours);
            lineColors = [];
            for (let i = 0; i < lineVertices.length; i++) {
                lineColors.push(color.r, color.g, color.b);
            }
        }

        const geometry = new LineSegmentsGeometry();
        geometry.setPositions(DrawHelper.flattenVertices(lineVertices));
        geometry.setColors(lineColors);

        const line = new LineSegments2(geometry, this.getOrCreateLineMaterial(size));
        line.name = this.generateEntityId("lines");
        return line;
    }

    private static flattenVertices(lineVertices: THREEJS.Vector3[]): number[] {
        const positions: number[] = [];
        lineVertices.forEach((v) => positions.push(v.x, v.y, v.z));
        return positions;
    }

    private getOrCreateLineMaterial(size: number): LineMaterial {
        const width = Math.max(LINE_WIDTH_MIN_PX, size * LINE_WIDTH_PER_SIZE);
        const key = `line-${width.toFixed(LINE_WIDTH_PRECISION)}`;

        const cached = this.lineMaterialCache.get(key);
        if (cached) {
            return cached;
        }

        const material = new LineMaterial({
            color: 0xffffff,
            linewidth: width,
            vertexColors: true,
        });
        this.lineMaterialCache.set(key, material);
        return material;
    }

    private manifoldMeshContainer(meshes: readonly (THREEJS.Group | undefined)[]): THREEJS.Group {
        const container = new THREEJS.Group();
        container.name = this.generateEntityId("manifoldMeshContainer");
        meshes.forEach(mesh => {
            if (mesh) {
                container.add(mesh);
            }
        });
        this.context.scene.add(container);
        return container;
    }

    private manifoldMaterial(options: Resolved.Draw.DrawManifoldOrCrossSectionOptions): THREEJS.MeshPhysicalMaterial {
        return this.getOrCreateMaterial(options.faceColour, options.faceOpacity, 0, () => {
            const mat = new THREEJS.MeshPhysicalMaterial();
            mat.name = this.generateEntityId("manifoldMaterial");
            mat.color = new THREEJS.Color(options.faceColour);
            mat.metalness = MATERIAL_DEFAULTS.METALNESS.MANIFOLD;
            mat.roughness = MATERIAL_DEFAULTS.ROUGHNESS.MANIFOLD;
            mat.opacity = options.faceOpacity;
            mat.alphaTest = 1;
            return mat;
        });
    }

    private handleDecomposedManifold(
        decomposedManifold: Inputs.Manifold.DecomposedManifoldMeshDto | Inputs.Base.Vector2[][],
        options: Resolved.Draw.DrawManifoldOrCrossSectionOptions, depthOffset = 0): THREEJS.Group | undefined {
        if ((decomposedManifold as Inputs.Manifold.DecomposedManifoldMeshDto).vertProperties) {
            const decomposedMesh = decomposedManifold as Inputs.Manifold.DecomposedManifoldMeshDto;
            if (decomposedMesh.triVerts.length !== 0) {
                const geometry = new THREEJS.BufferGeometry();
                const sharpAngle = this.manifoldSharpAngle(options);
                const attributes = this.manifoldMeshAttributes(decomposedMesh, sharpAngle);
                const { positions, normals, indices, uvs, looks } = options.faceMaterial === undefined
                    ? lookedSolidOf(attributes, decomposedMesh, { base: options.look, parts: options.partLooks ?? [] }, options.faceColour, false, sharpAngle)
                    : { ...attributes, looks: [] };
                geometry.setAttribute("position", new THREEJS.BufferAttribute(positions, POSITION_ITEM_SIZE));
                geometry.setAttribute("normal", new THREEJS.BufferAttribute(normals, NORMAL_ITEM_SIZE));
                if (uvs) {
                    geometry.setAttribute("uv", new THREEJS.BufferAttribute(uvs, UV_ITEM_SIZE));
                }
                geometry.setIndex(new THREEJS.BufferAttribute(indices, 1));

                const group = new THREEJS.Group();
                group.name = this.generateEntityId("manifoldMesh");

                const materials = options.faceMaterial !== undefined
                    ? [options.faceMaterial as THREEJS.MeshPhysicalMaterial]
                    : looks.map(span => span.look === undefined ? this.manifoldMaterial(options) : this.lookMaterial(span.look, options.faceOpacity, depthOffset));
                if (materials.length > 1) {
                    looks.forEach((span, materialIndex) => geometry.addGroup(span.indexStart, span.indexCount, materialIndex));
                }
                const material = materials.length === 1 ? materials[0]! : materials;

                const mesh = new THREEJS.Mesh(geometry, material);
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                group.add(mesh);

                if (options.drawTwoSided !== false) {
                    const meshData: MeshData[] = [{ positions, indices, normals }];

                    const backFaceMesh = this.createBackFaceMesh(
                        meshData,
                        options.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                        options.backFaceOpacity,
                        0
                    );
                    group.add(backFaceMesh);
                }

                this.context.scene.add(group);
                return group;
            } else {
                return undefined;
            }
        } else {
            const decompsoedPolygons = decomposedManifold as Inputs.Base.Vector2[][];
            if (decompsoedPolygons.length > 0) {

                const group = new THREEJS.Group();
                group.name = this.generateEntityId("manifoldCrossSection");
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
                group.add(polylineMesh);
                this.context.scene.add(group);
                return group;
            }
            else {
                return undefined;
            }
        }

    }

    private getSafeWorkerOptions<T extends FaceMaterialOption<THREEJS.Material>>(inputs: T): Omit<T, "faceMaterial"> {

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

    private getOrCreateAnalysisMaterial(alpha: number, zOffset: number): THREEJS.MeshPhysicalMaterial {
        return this.getOrCreateMaterial("#ffffff-analysis", alpha, zOffset, () => {
            const pbmat = new THREEJS.MeshPhysicalMaterial();
            pbmat.name = this.generateEntityId("brepAnalysisMaterial");
            pbmat.color = new THREEJS.Color("#ffffff");
            pbmat.vertexColors = true;
            pbmat.metalness = MATERIAL_DEFAULTS.METALNESS.OCCT;
            pbmat.roughness = MATERIAL_DEFAULTS.ROUGHNESS.OCCT;
            pbmat.alphaTest = alpha;
            pbmat.polygonOffset = true;
            pbmat.polygonOffsetFactor = zOffset;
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
        createFn: () => THREEJS.MeshPhysicalMaterial,
        unlit = false
    ): THREEJS.MeshPhysicalMaterial {
        const key = this.getMaterialKey(hex, alpha, zOffset, unlit);
        return this.materialCache.getOrCreate(key, createFn);
    }

    private getOrCreateUnlitMaterial(
        hex: string,
        alpha: number,
        createFn: () => THREEJS.MeshBasicMaterial
    ): THREEJS.MeshBasicMaterial {
        return this.unlitMaterialCache.getOrCreate(this.getMaterialKey(hex, alpha, 0, true), createFn);
    }

    private wornMaterials(): Set<unknown> {
        const worn = new Set<unknown>();
        this.context.scene.traverse(object => {
            if (object instanceof THREEJS.Mesh) {
                [object.material].flat().forEach(material => worn.add(material));
            }
        });
        return worn;
    }

    private createBackFaceMesh(
        meshDataConverted: MeshData[],
        backFaceColour: string,
        backFaceOpacity: number,
        zOffset: number
    ): THREEJS.Group {
        const backMaterial = this.getOrCreateMaterial(backFaceColour + "-back", backFaceOpacity, zOffset + BACK_FACE_DEPTH_OFFSET, () => {
            const mat = new THREEJS.MeshPhysicalMaterial();
            mat.name = this.generateEntityId("backFaceMaterial");
            mat.color = new THREEJS.Color(backFaceColour);
            mat.metalness = MATERIAL_DEFAULTS.METALNESS.SURFACE;
            mat.roughness = MATERIAL_DEFAULTS.ROUGHNESS.SURFACE;
            mat.opacity = backFaceOpacity;
            mat.transparent = backFaceOpacity < 1;
            mat.polygonOffset = true;
            mat.polygonOffsetFactor = zOffset + BACK_FACE_DEPTH_OFFSET;
            return mat;
        });

        const backFaceMeshData = this.prepareBackFaceMeshData(meshDataConverted);

        const geometry = new THREEJS.BufferGeometry();
        geometry.setAttribute("position", new THREEJS.BufferAttribute(backFaceMeshData.positions, POSITION_ITEM_SIZE));
        geometry.setAttribute("normal", new THREEJS.BufferAttribute(backFaceMeshData.normals, NORMAL_ITEM_SIZE));
        if (backFaceMeshData.uvs) {
            geometry.setAttribute("uv", new THREEJS.BufferAttribute(backFaceMeshData.uvs, 2));
        }
        geometry.setIndex(new THREEJS.BufferAttribute(backFaceMeshData.indices, 1));

        const group = new THREEJS.Group();
        group.name = this.generateEntityId("backFaceSurface");
        const mesh = new THREEJS.Mesh(geometry, backMaterial);
        mesh.name = this.generateEntityId("backFaceSurfaceChild");
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);

        return group;
    }

    private createPointSpheresMesh(
        meshName: string, positions: Inputs.Base.Point3[], colors: string[], opacity: number, size: number, _updatable: boolean): THREEJS.Group {
        const positionsModel = positions.map((pos, posIndex) => {
            return {
                position: pos,
                color: colors[posIndex],
                posIndex
            };
        });

        const colorSet = Array.from(new Set(colors));
        const materialSet = colorSet.map((colour) => {
            const mat = this.getOrCreateUnlitMaterial(colour, opacity, () => {
                const material = new THREEJS.MeshBasicMaterial({ name: this.generateEntityId("pointMaterial") });
                material.opacity = opacity;
                material.transparent = opacity < 1;
                material.color = new THREEJS.Color(colour);
                return material;
            });
            const filteredPositions = positionsModel.filter(s => s.color === colour);

            return { hex: colour, material: mat, positions: filteredPositions };
        });

        const pointsGroup = new THREEJS.Group();
        pointsGroup.name = meshName;
        this.context.scene.add(pointsGroup);

        materialSet.forEach(ms => {
            const pointCount = ms.positions.length;
            if (pointCount === 0) {
                return;
            }

            const segments = pointCount > MANY_POINTS ? 1 : POINT_SPHERE_SEGMENTS;
            const geom = new THREEJS.SphereGeometry(size / 2, segments, segments);

            const instancedMesh = new THREEJS.InstancedMesh(geom, ms.material, pointCount);
            instancedMesh.name = this.generateEntityId(`points-${ms.hex}`);

            const pointIndices: number[] = [];
            const matrix = new THREEJS.Matrix4();

            ms.positions.forEach((pos, instanceIndex) => {
                matrix.setPosition(pos.position[0], pos.position[1], pos.position[2]);
                instancedMesh.setMatrixAt(instanceIndex, matrix);
                pointIndices.push(pos.posIndex);
            });

            instancedMesh.instanceMatrix.needsUpdate = true;
            instancedMesh.userData = { pointIndices };
            pointsGroup.add(instancedMesh);
        });

        return pointsGroup;
    }

}
