import * as BABYLON from "@babylonjs/core";
import type { Context } from "./context";
import { markAsBackFace } from "./back-faces";
import * as Inputs from "./inputs";
import { liveDrawingSceneOf } from "./live-drawing-scene";
import { DrawHelperCore, MaterialCache, MechanismDrawings, TextureCache, lookMaterialKeyOf, decalMaterialKeyOf, lookUnwrapsInputsOf, annotationsDrawingOf, coloredMeshOf, annotationsInView, checkDrawableMesh, checkedDrawableMeshes, isMeshOfFacesAndEdges, documentAnnotationsInputs, documentMeshInputs, hatchedSectionDrawingOf, checkKeptDesignMesh, defaultEdgeColor, DesignMeshCache, designOptionsKeyOf, analysisRangeKeyOf, edgeColorsOf, lookGroupsOf, lookGroupsOfColors, lookedMeshOf, lookedSolidOf, designDrawPlanOf, designMeshesOf, designMeshingTextOf, meshesByKeyOf, keptMeshKeyOf, isShapeReferences, isShapeWithAppearance, sheetLinesDrawOptionsOf, sheetLinesInputsOf, sheetLooksInputsOf, isDrawableSheetPart, lookedShapesOf, sheetPlainOptionsOf } from "@bitbybit-dev/core";
import { wearDecalImage, wearLookImages } from "./look-textures";
import type { AnnotationsDrawing, DocumentDrawing, DrawableSheetPart, DrawSheetPieces, FlatTriangles, HatchedSectionDrawing, LiveDrawingScene, DesignDrawPlan, KeptDesignMesh, DrawableShapeMesh } from "@bitbybit-dev/core";
import type { CollisionDrawing, FaceLook, MechanismDrawing, ImageDecal, LookGroup, LookSpan, PartPlacement, MeshData, MeshPart, GrowingMeshData } from "@bitbybit-dev/core";
import type { ArrowHeadOptions, ColorMapOptions, ColoredPlacedMeshData, DesignDrawnPart, FaceMaterialOption, PlacedMeshData, PlacedMeshLook, TessellatedSurface } from "@bitbybit-dev/core";
import { MATRIX_SIZE, TRIANGLE_CORNERS } from "@bitbybit-dev/core/lib/api/draw-numbers.constants";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import type { Vector } from "@bitbybit-dev/base";
import { resolveDto } from "@bitbybit-dev/base";
import type { JSCADWorkerManager, JSCADText } from "@bitbybit-dev/jscad-worker";
import type { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import type { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { AXIS_HEAD_HALF_WIDTH, AXIS_HEAD_START, BACK_FACE_DEPTH_OFFSET, DEFAULT_COLORS, BABYLONJS_MATERIAL_DEFAULTS, COORDINATES_PER_POINT, EDGE_WIDTH_REFERENCE_SIZE, INDEX_TEXT_RAISE, LINE_SIZE_OF_ONE_UNIT, MANY_POINTS, MATERIAL_DEFAULTS, POINT_SPHERE_SEGMENTS, RAISED_DEPTH_OFFSET, SAME_POINT_TOLERANCE, SEGMENTED_POLYLINE_LEAST_POINTS } from "./constants";
import type * as Resolved from "./resolved-inputs";
import { RecipeMeshesDrawer } from "./draw-recipe-meshes";
import { freeBuffersWithLine, freeOutgrownBuffers } from "./greased-line-buffers";
import { freeWithItsLastUser } from "./material-lifetime";
import { keepLineAPixelWide } from "./line-least-width";
import type { PointsLook } from "./draw-helper-types";
import { overOpacity, showOver, withColorsAsWritten } from "./link-looks";

const POSITION_SIZE = 3;
const SIXTEEN_BIT_VERTICES = 65536;
const ANALYSIS_COLOR_SIZE = 4;

interface NamedNode {
    name: string;
}

interface DesignPartDrawn {
    part: string;
    key: string;
    matrices: Float32Array;
    faces: BABYLON.Mesh | undefined;
    edges: BABYLON.GreasedLineMesh | undefined;
    isoCurves: BABYLON.GreasedLineMesh | undefined;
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

    private readonly materialCache = new MaterialCache<BABYLON.PBRMetallicRoughnessMaterial>({ free: material => material.dispose(), worn: () => this.wornMaterials() });

    private readonly lookTextures = new TextureCache<BABYLON.Texture>(texture => texture.dispose());

    private readonly designStates = new WeakMap<BABYLON.Mesh, DesignDrawState>();

    private readonly jscadBackFaces = new WeakMap<BABYLON.Mesh, BABYLON.Mesh>();

    private readonly pointsLooks = new WeakMap<BABYLON.Mesh, PointsLook>();

    private readonly modelledPlaces = new WeakMap<BABYLON.TransformNode, BABYLON.Matrix>();
    private readonly mechanisms = new MechanismDrawings<BABYLON.Mesh, BABYLON.Mesh>({
        newRoot: () => this.newHiddenRoot("mechanism"),
        childrenOf: root => root.getChildMeshes<BABYLON.Mesh>(true),
        drawLines: ({ polylines, colours, width, isOver }, updatable, earlier) => {
            const line = this.drawPolylinesWithColours({
                polylinesMesh: earlier as BABYLON.GreasedLineMesh | undefined, polylines, colours, size: width, opacity: overOpacity(isOver), updatable,
            })!;
            if (isOver) {
                showOver(line);
            }
            return line;
        },
        attach: (line, root) => { line.parent = root; },
        remove: node => { node.dispose(); },
        drawMesh: (mesh, options, isRaised) => this.drawIndexedMesh(mesh, withColorsAsWritten(options), isRaised ? RAISED_DEPTH_OFFSET : 0),
        place: (root, matrix) => {
            root.rotationQuaternion ??= new BABYLON.Quaternion();
            BABYLON.Matrix.FromArray(matrix).decompose(root.scaling, root.rotationQuaternion, root.position);
        },
        isGone: root => root.isDisposed(),
        askForFrame: () => { this.context.live.askForFrame(); },
    }, () => this.context.meshFiles);
    readonly liveScene: LiveDrawingScene<BABYLON.Mesh> = liveDrawingSceneOf(() => this.newHiddenRoot("live"));

    private readonly designMeshes = new DesignMeshCache<DrawableShapeMesh>();

    private readonly recipeDrawer = new RecipeMeshesDrawer({
        scene: () => this.context.scene,
        entityId: (type) => this.generateEntityId(type),
        material: (transparent, metallic, roughness) => this.recipeMaterial(transparent, metallic, roughness),
    });

    private readonly unlitMaterialCache = new MaterialCache<BABYLON.StandardMaterial>({ free: material => material.dispose(), worn: () => this.wornMaterials() });

    private entityIdCounter = 0;
    private readonly instanceId = `babylon-${Date.now()}`;

    constructor(
        private readonly context: Context,
        private readonly solidText: JSCADText,
        override readonly vector: Vector,
        private readonly jscadWorkerManager: JSCADWorkerManager,
        private readonly manifoldWorkerManager: ManifoldWorkerManager,
        private readonly occWorkerManager: OCCTWorkerManager) {
        super(vector);
    }

    /**
     * Check if DrawHelper has been disposed
     * @returns True if disposed, false otherwise
     */
    public isDisposed(): boolean {
        return this.materialCache.size === 0 && this.unlitMaterialCache.size === 0;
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

        this.entityIdCounter = 0;

        console.log("DrawHelper disposed successfully");
    }

    private generateEntityId(type: string, parentId?: string): string {
        const id = `${this.instanceId}-${type}-${++this.entityIdCounter}`;
        return parentId ? `${parentId}/${id}` : id;
    }

    private colourMetallic(): number {
        return this.context.drawDefaults?.metallic ?? BABYLONJS_MATERIAL_DEFAULTS.METALLIC;
    }

    private colourRoughness(builtIn: number): number {
        return this.context.drawDefaults?.roughness ?? builtIn;
    }

    protected override getMaterialKey(hex: string, alpha: number, zOffset: number, unlit = false): string {
        return `${super.getMaterialKey(hex, alpha, zOffset, unlit)}-${this.colourMetallic()}-${this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.OCCT)}`;
    }

    /**
     * `options` with `edgeWidth` scaled to the size of all `meshes` together, when `edgeWidthBySize`
     * asks for it, and that flag then off, so sizing them again changes nothing. Otherwise the options
     * come back as they are.
     * @param options - Drawing options that may ask for edges sized to what they draw
     * @param meshes - Every mesh the options will draw
     * @returns New options with the edge width for that size
     */
    withEdgeWidthSized<T extends Pick<Resolved.Draw.DrawOcctShapeOptions, "edgeWidth"> & Pick<Inputs.Draw.DrawOcctShapeOptions, "edgeWidthBySize">>(options: T, meshes: readonly DrawableShapeMesh[]): T {
        if (options.edgeWidthBySize !== true) {
            return options;
        }
        const size = this.drawnSize(meshes);
        return { ...options, edgeWidth: size > 0 ? options.edgeWidth * size / EDGE_WIDTH_REFERENCE_SIZE : options.edgeWidth, edgeWidthBySize: false };
    }

    private drawnSize(meshes: readonly DrawableShapeMesh[]): number {
        const lowest = new BABYLON.Vector3(Infinity, Infinity, Infinity);
        const highest = new BABYLON.Vector3(-Infinity, -Infinity, -Infinity);
        const take = (point: BABYLON.Vector3): void => {
            lowest.minimizeInPlace(point);
            highest.maximizeInPlace(point);
        };
        meshes.forEach(mesh => {
            mesh.faceList.forEach(face => {
                if (face.vertexCoord.length >= COORDINATES_PER_POINT) {
                    const { minimum, maximum } = BABYLON.extractMinAndMax(face.vertexCoord, 0, Math.floor(face.vertexCoord.length / COORDINATES_PER_POINT));
                    take(minimum);
                    take(maximum);
                }
            });
            mesh.edgeList.forEach(edge => edge.vertexCoord.forEach(point => {
                if (point !== undefined) {
                    lowest.minimizeInPlaceFromFloats(point[0], point[1], point[2]);
                    highest.maximizeInPlaceFromFloats(point[0], point[1], point[2]);
                }
            }));
        });
        return lowest.x === Infinity ? 0 : BABYLON.Vector3.Distance(lowest, highest);
    }

    private getOrCreateMaterial(
        hex: string,
        alpha: number,
        zOffset: number,
        createFn: () => BABYLON.PBRMetallicRoughnessMaterial,
        unlit = false
    ): BABYLON.PBRMetallicRoughnessMaterial {
        const key = this.getMaterialKey(hex, alpha, zOffset, unlit);
        return this.materialCache.getOrCreate(key, () => {
            const material = createFn();
            material.onDispose = () => this.materialCache.forget(key);
            return material;
        });
    }

    private getOrCreateUnlitMaterial(
        hex: string,
        alpha: number,
        createFn: () => BABYLON.StandardMaterial
    ): BABYLON.StandardMaterial {
        const key = this.getMaterialKey(hex, alpha, 0, true);
        return this.unlitMaterialCache.getOrCreate(key, () => {
            const material = createFn();
            material.onDispose = () => this.unlitMaterialCache.forget(key);
            return material;
        });
    }

    private wornMaterials(): Set<unknown> {
        return new Set(this.context.scene.meshes.flatMap(({ material }) => material instanceof BABYLON.MultiMaterial ? material.subMaterials : [material]));
    }

    private createBackFaceMesh(
        meshDataConverted: MeshData[],
        backFaceColour: string,
        backFaceOpacity: number,
        zOffset: number,
        useClockWiseSideOrientation = true,
        skipWindingReversal = false
    ): BABYLON.Mesh {
        const backMaterial = this.backFaceMaterial(backFaceColour, backFaceOpacity, zOffset, useClockWiseSideOrientation);

        const backFaceMeshData = skipWindingReversal
            ? this.mergeMeshParts(meshDataConverted, { flipNormals: true })
            : this.prepareBackFaceMeshData(meshDataConverted);

        const mesh = new BABYLON.Mesh(this.generateEntityId("backFaceSurface"), this.context.scene);
        const vertexData = new BABYLON.VertexData();
        vertexData.positions = backFaceMeshData.positions;
        vertexData.indices = backFaceMeshData.indices;
        vertexData.normals = backFaceMeshData.normals;
        if (backFaceMeshData.uvs) {
            vertexData.uvs = backFaceMeshData.uvs;
        }
        vertexData.applyToMesh(mesh, false);
        mesh.material = backMaterial;
        mesh.isPickable = false;
        markAsBackFace(mesh);

        return mesh;
    }

    private lookedBackFaceMesh(source: DrawableShapeMesh, looks: readonly LookGroup[], backFaceOpacity: number, zOffset: number): BABYLON.Mesh {
        const { positions, normals, indices, looks: drawn } = lookedMeshOf(source, looks, { flipNormals: true, reverseWinding: true });
        const mesh = new BABYLON.Mesh(this.generateEntityId("backFaceSurface"), this.context.scene);
        const vertexData = new BABYLON.VertexData();
        vertexData.positions = positions;
        vertexData.normals = normals;
        vertexData.indices = indices;
        vertexData.applyToMesh(mesh, false);
        this.wearLooks(mesh, drawn, drawn.map(look => this.backFaceMaterial(look.group.look.color, look.group.look.opacity * backFaceOpacity, zOffset)));
        mesh.isPickable = false;
        markAsBackFace(mesh);
        return mesh;
    }

    private wearLooks(mesh: BABYLON.Mesh, drawn: readonly Pick<LookSpan, "vertexStart" | "vertexCount" | "indexStart" | "indexCount">[], materials: readonly BABYLON.Material[]): void {
        if (materials.length === 1) {
            mesh.material = materials[0]!;
        } else if (materials.length > 1) {
            const multi = new BABYLON.MultiMaterial(this.generateEntityId("lookMaterials"), this.context.scene);
            multi.subMaterials = [...materials];
            mesh.material = multi;
            freeWithItsLastUser(multi, mesh);
            mesh.subMeshes = [];
            drawn.forEach((span, materialIndex) => new BABYLON.SubMesh(materialIndex, span.vertexStart, span.vertexCount, span.indexStart, span.indexCount, mesh));
        }
    }

    private backFaceMaterial(backFaceColour: string, backFaceOpacity: number, zOffset: number, useClockWiseSideOrientation = true): BABYLON.PBRMetallicRoughnessMaterial {
        const isRightHanded = this.context.scene.useRightHandedSystem === true;
        const materialKey = `${backFaceColour}-back${useClockWiseSideOrientation ? "" : "-jscad"}${isRightHanded ? "-scene-rh" : ""}`;
        return this.getOrCreateMaterial(materialKey, backFaceOpacity, zOffset + BACK_FACE_DEPTH_OFFSET, () => {
            const mat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("backFaceMaterial"), this.context.scene);
            mat.baseColor = BABYLON.Color3.FromHexString(backFaceColour);
            mat.metallic = this.colourMetallic();
            mat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.SURFACE);
            mat.alpha = backFaceOpacity;
            mat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            mat.backFaceCulling = true;
            mat.doubleSided = false;
            
            if (isRightHanded) {
                mat.sideOrientation = BABYLON.Material.CounterClockWiseSideOrientation;
            } else if (useClockWiseSideOrientation) {
                mat.sideOrientation = BABYLON.Material.ClockWiseSideOrientation;
            }
            
            mat.zOffset = zOffset + BACK_FACE_DEPTH_OFFSET;
            return mat;
        });
    }
    
    createOrUpdateSurfacesMesh(
        meshDataConverted: readonly MeshPart[],
        mesh: BABYLON.Mesh | undefined, updatable: boolean, material: BABYLON.PBRMetallicRoughnessMaterial, addToScene: boolean, hidden: boolean
    ): BABYLON.Mesh {
        const merged = this.mergeMeshParts(this.drawableMeshParts(meshDataConverted), { colorSize: 4, reverseWinding: true });
        if (mesh && updatable) {
            mesh.getChildMeshes(true).forEach(child => child.dispose());
            mesh.geometry?.releaseForMesh(mesh, true);
        } else {
            mesh = new BABYLON.Mesh(this.generateEntityId("surface"), addToScene ? this.context.scene : null);
        }
        const vd = new BABYLON.VertexData();
        vd.positions = merged.positions;
        vd.indices = merged.indices;
        vd.normals = merged.normals;
        if (merged.uvs) {
            vd.uvs = merged.uvs;
        }
        if (merged.colors) {
            vd.colors = merged.colors;
        }
        vd.applyToMesh(mesh, updatable);
        if (material) {
            mesh.material = material;
        }
        if (hidden) {
            mesh.isVisible = false;
        }
        mesh.isPickable = false;
        return mesh;
    }


    edgesRendering(mesh: BABYLON.LinesMesh, size: number, opacity: number, colours: string | string[]): void {
        mesh.enableEdgesRendering();
        mesh.edgesWidth = size;
        const colour = Array.isArray(colours) ? BABYLON.Color3.FromHexString(colours[0]!) : BABYLON.Color3.FromHexString(colours);
        const edgeColor = colour;
        mesh.color = edgeColor;
        mesh.edgesColor = new BABYLON.Color4(edgeColor.r, edgeColor.g, edgeColor.b, opacity);
    }

    drawLines(inputs: Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>): BABYLON.LinesMesh {
        const resolved = resolveDto(Inputs.Line.DrawLinesDto, inputs) as Resolved.Line.DrawLinesDto<BABYLON.LinesMesh>;
        const lines: BABYLON.Vector3[][] = [];
        const colors: BABYLON.Color4[][] = [];

        resolved.lines.forEach((line, index) => {
            lines.push([
                new BABYLON.Vector3(line.start[0], line.start[1], line.start[2]),
                new BABYLON.Vector3(line.end[0], line.end[1], line.end[2])]
            );
            let col;
            if (Array.isArray(resolved.colours) && resolved.colours.length === resolved.lines.length) {
                col = BABYLON.Color3.FromHexString(resolved.colours[index]!);
            } else if (Array.isArray(resolved.colours)) {
                col = BABYLON.Color3.FromHexString(resolved.colours[0]!);
            } else {
                col = BABYLON.Color3.FromHexString(resolved.colours);
            }
            colors.push([
                new BABYLON.Color4(col.r, col.g, col.b, resolved.opacity),
                new BABYLON.Color4(col.r, col.g, col.b, resolved.opacity)
            ]);
        });

        if (resolved.linesMesh && resolved.updatable) {
            if (resolved.linesMesh.getTotalVertices() / 2 === lines.length) {
                resolved.linesMesh = BABYLON.MeshBuilder.CreateLineSystem(resolved.linesMesh.name,
                    {
                        lines,
                        instance: resolved.linesMesh,
                        colors, useVertexAlpha: true,
                        updatable: resolved.updatable
                    }, null);
            } else {
                resolved.linesMesh.dispose();
                resolved.linesMesh = this.createLineSystemMesh(resolved.updatable, lines, colors);
            }
        } else {
            resolved.linesMesh = this.createLineSystemMesh(resolved.updatable, lines, colors);
        }

        this.edgesRendering(resolved.linesMesh, resolved.size, resolved.opacity, resolved.colours);
        return resolved.linesMesh;
    }

    drawPolylineClose(inputs: Inputs.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh> & ArrowHeadOptions): BABYLON.GreasedLineMesh {
        const resolved = resolveDto(Inputs.Polyline.DrawPolylineDto, inputs) as Resolved.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh> & ArrowHeadOptions;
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

    drawCurve(inputs: Inputs.Verb.DrawCurveDto<BABYLON.GreasedLineMesh>): BABYLON.GreasedLineMesh {
        const resolved = resolveDto(Inputs.Verb.DrawCurveDto, inputs) as Resolved.Verb.DrawCurveDto<BABYLON.GreasedLineMesh>;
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

    drawSurface(inputs: Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>): BABYLON.Mesh {
        const resolved = resolveDto(Inputs.Verb.DrawSurfaceDto, inputs) as Resolved.Verb.DrawSurfaceDto<BABYLON.Mesh>;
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

        const color = (Array.isArray(resolved.colours) ? resolved.colours[0] : resolved.colours) ?? "#444444";
        const pbr = this.getOrCreateMaterial(color, resolved.opacity, 0, () => {
            const mat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("surfaceMaterial"), this.context.scene);
            mat.baseColor = BABYLON.Color3.FromHexString(color);
            mat.metallic = this.colourMetallic();
            mat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.SURFACE);
            mat.alpha = resolved.opacity;
            mat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            mat.backFaceCulling = true;
            mat.doubleSided = false;
            return mat;
        });

        let backFaceMesh: BABYLON.Mesh | undefined;
        if (resolved.drawTwoSided !== false) {
            backFaceMesh = this.createBackFaceMesh(
                [meshDataConverted],
                resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                resolved.backFaceOpacity,
                0
            );
        }

        const surfaceMesh = this.createOrUpdateSurfacesMesh(
            [meshDataConverted],
            resolved.surfaceMesh,
            resolved.updatable,
            pbr,
            true,
            resolved.hidden,
        );

        if (backFaceMesh) {
            backFaceMesh.parent = surfaceMesh;
        }

        return surfaceMesh;
    }

    drawSurfaces(inputs: Inputs.Verb.DrawSurfacesDto<BABYLON.Mesh>): BABYLON.Mesh {
        const resolved = resolveDto(Inputs.Verb.DrawSurfacesDto, inputs) as Resolved.Verb.DrawSurfacesDto<BABYLON.Mesh>;
        const tessellatedSurfaces: TessellatedSurface[] = [];
        resolved.surfaces.forEach(srf => {
            tessellatedSurfaces.push(srf.tessellate());
        });

        const meshDataConverted: GrowingMeshData = {
            positions: [],
            indices: [],
            normals: [],
        };

        let countIndices = 0;
        tessellatedSurfaces.forEach(meshData => {
            meshData.faces.forEach((faceIndices: number[]) => {
                countIndices = this.parseFaces(faceIndices, meshData, meshDataConverted, countIndices);
            });
        });

        const color = (Array.isArray(resolved.colours) ? resolved.colours[0] : resolved.colours) ?? "#444444";
        const pbr = this.getOrCreateMaterial(color, resolved.opacity, 0, () => {
            const mat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("surfacesMaterial"), this.context.scene);
            mat.baseColor = BABYLON.Color3.FromHexString(color);
            mat.metallic = this.colourMetallic();
            mat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.SURFACE);
            mat.alpha = resolved.opacity;
            mat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            mat.backFaceCulling = true;
            mat.doubleSided = false;
            return mat;
        });

        let backFaceMesh: BABYLON.Mesh | undefined;
        if (resolved.drawTwoSided !== false) {
            backFaceMesh = this.createBackFaceMesh(
                [meshDataConverted],
                resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                resolved.backFaceOpacity,
                0
            );
        }

        const surfacesMesh = this.createOrUpdateSurfacesMesh(
            [meshDataConverted],
            resolved.surfacesMesh,
            resolved.updatable,
            pbr,
            true,
            resolved.hidden
        );

        if (backFaceMesh) {
            backFaceMesh.parent = surfacesMesh;
        }

        return surfacesMesh;
    }

    drawSurfacesMultiColour(inputs: Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh> & ColorMapOptions): BABYLON.Mesh {
        const strategy = inputs.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;
        const resolvedColours = this.resolveAllColors(inputs.colours, inputs.surfaces.length, strategy);

        if (inputs.surfacesMesh && inputs.updatable) {
            inputs.surfacesMesh.getChildren().forEach(srf => srf.dispose());
        } else {
            inputs.surfacesMesh = new BABYLON.Mesh(this.generateEntityId("colouredSurfaces"), this.context.scene);
        }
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

    drawCurves(inputs: Inputs.Verb.DrawCurvesDto<BABYLON.GreasedLineMesh>): BABYLON.GreasedLineMesh {
        const resolved = resolveDto(Inputs.Verb.DrawCurvesDto, inputs) as Resolved.Verb.DrawCurvesDto<BABYLON.GreasedLineMesh>;
        const points = resolved.curves.map(s => s.tessellate());
        return this.drawPolylines(
            resolved.curvesMesh,
            points,
            resolved.updatable,
            resolved.size,
            resolved.opacity,
            resolved.colours
        )!;
    }

    drawPolyline(mesh: BABYLON.GreasedLineMesh | undefined,
        pointsToDraw: number[][],
        updatable: boolean, size: number, opacity: number, colours: string | string[],
        arrowSize = 0, arrowAngle = 30): BABYLON.GreasedLineMesh {
        return this.drawPolylines(mesh, [pointsToDraw], updatable, size, opacity, colours, SAME_POINT_TOLERANCE, true,
            Inputs.Base.colorMapStrategyEnum.lastColorRemainder, arrowSize, arrowAngle)!;
    }

    drawPolylinesWithColours(inputs: Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh> & ColorMapOptions & ArrowHeadOptions): BABYLON.GreasedLineMesh | undefined {
        const resolved = resolveDto(Inputs.Polyline.DrawPolylinesDto, inputs) as Resolved.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh> & ColorMapOptions & ArrowHeadOptions;
        const strategy = resolved.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;
        const points = resolved.polylines.map(s => s.isClosed ? [...s.points, s.points[0]!] : s.points);
        const own = resolved.polylines.map(s => {
            if (!s.color) {
                return undefined;
            }
            return Array.isArray(s.color) ? BABYLON.Color3.FromArray(s.color).toHexString() : s.color;
        });
        const colours = own.some(c => c !== undefined)
            ? this.resolveAllColors(resolved.colours, resolved.polylines.length, strategy).map((shared, index) => own[index] ?? shared)
            : resolved.colours;

        return this.drawPolylines(
            resolved.polylinesMesh,
            points,
            resolved.updatable,
            resolved.size,
            resolved.opacity,
            colours,
            SAME_POINT_TOLERANCE,
            true,
            strategy,
            resolved.arrowSize,
            resolved.arrowAngle
        );
    }

    drawMechanism(drawing: MechanismDrawing<BABYLON.Mesh>): BABYLON.Mesh | undefined {
        return this.mechanisms.draw(drawing);
    }

    drawCollisions(drawing: CollisionDrawing<BABYLON.Mesh>): BABYLON.Mesh | undefined {
        return this.mechanisms.drawCollisions(drawing);
    }

    async mechanismShapesArrived(drawn: object | undefined): Promise<void> {
        await this.mechanisms.shapesArrived(drawn);
    }

    moveWithLink(body: BABYLON.TransformNode, link: Inputs.Base.TransformMatrix): void {
        const rotation = body.rotationQuaternion ?? body.rotation.toQuaternion();
        const modelled = this.modelledPlaces.get(body) ?? BABYLON.Matrix.Compose(body.scaling, rotation, body.position);
        this.modelledPlaces.set(body, modelled);
        body.rotationQuaternion = rotation;
        modelled.multiply(BABYLON.Matrix.FromArray(link)).decompose(body.scaling, rotation, body.position);
    }

    drawPolylines(
        mesh: BABYLON.GreasedLineMesh | undefined, polylinePoints: number[][][], updatable: boolean,
        size: number, opacity: number, colours: string | string[], tolerance = SAME_POINT_TOLERANCE, segmentize = false,
        colorMapStrategy: Inputs.Base.colorMapStrategyEnum = Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
        arrowSize = 0, arrowAngle = 30
    ): BABYLON.GreasedLineMesh | undefined {
        const linesForRender: number[][] = [];
        const arrowLinesForRender: number[][] = [];
        const drawnPolylines: number[] = [];
        const arrowPolylines: number[] = [];
        
        if (polylinePoints && polylinePoints.length > 0) {
            polylinePoints.forEach((polyline, at) => {
                const points = polyline.map(p => p.length === 2 ? [p[0]!, p[1]!, 0] : p);
                if (segmentize) {
                    const segmentedPoints = this.segmentizePolylinePoints(points, tolerance);
                    if (segmentedPoints.length >= 2) {
                        linesForRender.push(segmentedPoints.flat());
                        drawnPolylines.push(at);
                    }
                } else {
                    linesForRender.push(points.flat());
                    drawnPolylines.push(at);
                }
                
                if (arrowSize > 0 && points.length >= 2) {
                    const arrowLines = this.computeArrowHeadLines(points as Inputs.Base.Point3[], arrowSize, arrowAngle);
                    arrowLines.forEach(arrowLine => {
                        arrowLinesForRender.push(arrowLine.flat());
                        arrowPolylines.push(at);
                    });
                }
            });
            
            const allLinesForRender = [...linesForRender, ...arrowLinesForRender];
            
            const width = size / LINE_SIZE_OF_ONE_UNIT;
            
            const resolvedColors = this.resolveAllColors(colours, polylinePoints.length, colorMapStrategy);
            
            const coloredPolylines = [...drawnPolylines, ...arrowPolylines];
            const allColors = coloredPolylines.length === 0 ? resolvedColors : coloredPolylines.map(at => resolvedColors[at]!);
            const babylonColors = allColors.map(c => BABYLON.Color3.FromHexString(c));

            if (mesh && updatable) {
                if (this.canRestyleGreasedPolylines(mesh, allLinesForRender, babylonColors)) {
                    mesh.setPoints(allLinesForRender);
                    freeOutgrownBuffers(mesh);
                    this.restyleGreasedPolylines(mesh, allLinesForRender, width, babylonColors, opacity);
                    return mesh;
                }
                mesh.dispose();
            }
            mesh = this.createGreasedPolylines(updatable, allLinesForRender, width, babylonColors, opacity);
            mesh.metadata = { linesForRenderLengths: allLinesForRender.map(l => l.length) };
            return mesh;
        } else {
            return undefined;
        }
    }

    private canRestyleGreasedPolylines(mesh: BABYLON.GreasedLineMesh, lines: number[][], colors: BABYLON.Color3[]): boolean {
        const previous: number[] | undefined = mesh.metadata?.linesForRenderLengths;
        return previous !== undefined
            && previous.length === lines.length
            && previous.every((length, i) => length === lines[i]!.length)
            && mesh.greasedLineMaterial !== undefined
            && mesh.greasedLineMaterial.useColors === this.hasMultipleGreasedColors(lines, colors);
    }

    private restyleGreasedPolylines(mesh: BABYLON.GreasedLineMesh, lines: number[][], width: number, colors: BABYLON.Color3[], visibility: number): void {
        const material = mesh.greasedLineMaterial!;
        material.width = width;
        material.setColor(colors[0]!);
        const expanded = material.useColors ? this.expandedGreasedColors(lines, colors) : [];
        if (expanded.some((color, at) => !material.colors?.[at]?.equals(color))) {
            material.setColors(expanded, false);
        }
        mesh.material!.alpha = visibility;
        mesh.material!.transparencyMode = visibility < 1 ? BABYLON.Material.MATERIAL_ALPHABLEND : null;
    }

    private hasMultipleGreasedColors(lines: number[][], colors: BABYLON.Color3[]): boolean {
        return colors.length > 1 || (colors.length === 1 && lines.length > 1);
    }

    private expandedGreasedColors(lines: number[][], colors: BABYLON.Color3[]): BABYLON.Color3[] {
        const expandedColors: BABYLON.Color3[] = [];
        lines.forEach((line, lineIndex) => {
            const lineColor = colors[lineIndex] || colors[0]!;
            const numPoints = line.length / POSITION_SIZE;
            for (let i = 0; i < numPoints; i++) {
                expandedColors.push(lineColor);
            }
        });
        return expandedColors;
    }

    createGreasedPolylines(updatable: boolean, lines: number[][], width: number, colors: BABYLON.Color3[], visibility: number): BABYLON.GreasedLineMesh {
        const expandedColors = this.expandedGreasedColors(lines, colors);
        const hasMultipleColors = this.hasMultipleGreasedColors(lines, colors);
        
        const materialOptions: Parameters<typeof BABYLON.CreateGreasedLine>[2] = {
            width,
            materialType: BABYLON.GreasedLineMeshMaterialType.MATERIAL_TYPE_PBR,
            useColors: hasMultipleColors,
            colorMode: BABYLON.GreasedLineMeshColorMode.COLOR_MODE_SET,
            createAndAssignMaterial: true,
        };
        if (colors[0]) {
            materialOptions.color = colors[0];
        }
        if (hasMultipleColors) {
            materialOptions.colors = expandedColors;
        }
        const result = BABYLON.CreateGreasedLine(
            this.generateEntityId("lineSystem"),
            {
                points: lines,
                updatable,
            },
            materialOptions,
            this.context.scene
        );
        result.material!.alpha = visibility;
        if (visibility < 1) {
            result.material!.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
        }
        freeBuffersWithLine(result);
        keepLineAPixelWide(result.material!);
        freeWithItsLastUser(result.material!, result);
        return result as BABYLON.GreasedLineMesh;
    }

    private segmentizePolylinePoints(points: number[][], tolerance: number): number[][] {
        if (!points || points.length === 0) {
            return [];
        }

        const uniquePoints: number[][] = [];
        let prevPoint: number[] | null = null;

        for (const point of points) {
            if (prevPoint === null || !this.arePointsEqual(prevPoint, point, tolerance)) {
                uniquePoints.push(point);
                prevPoint = point;
            }
        }

        if (uniquePoints.length < 2) {
            return uniquePoints;
        }

        const isAlreadySegmented = this.isSegmentedPolyline(uniquePoints, tolerance);

        if (isAlreadySegmented) {
            return this.withOwnDirectionAtItsEnds(uniquePoints);
        }

        const segmentedPoints: number[][] = [];
        for (let i = 0; i < uniquePoints.length - 1; i++) {
            segmentedPoints.push(uniquePoints[i]!);
            segmentedPoints.push(uniquePoints[i + 1]!);
        }

        return this.withOwnDirectionAtItsEnds(segmentedPoints);
    }

    private withOwnDirectionAtItsEnds(points: number[][]): number[][] {
        const [first, last] = [points[0]!, points.at(-1)!];
        const isReadAsClosed = first.every((value, axis) => Math.fround(value) === Math.fround(last[axis]!));
        return isReadAsClosed ? [...points, last] : points;
    }

    private isSegmentedPolyline(points: number[][], tolerance: number): boolean {
        if (points.length < SEGMENTED_POLYLINE_LEAST_POINTS) {
            return false;
        }

        for (let i = 1; i < points.length - 1; i += 2) {
            if (!this.arePointsEqual(points[i]!, points[i + 1]!, tolerance)) {
                return false;
            }
        }
        return true;
    }

    private arePointsEqual(p1: number[], p2: number[], tolerance: number): boolean {
        if (p1.length !== p2.length) {
            return false;
        }
        for (let i = 0; i < p1.length; i++) {
            if (Math.abs(p1[i]! - p2[i]!) > tolerance) {
                return false;
            }
        }
        return true;
    }

    localAxes(size: number, scene: BABYLON.Scene, colorXHex: string, colorYHex: string, colorZHex: string): BABYLON.Mesh {
        const pilotLocalAxisX = BABYLON.MeshBuilder.CreateLines(this.generateEntityId("pilotLocalAxisX"), {
            points: [
                BABYLON.Vector3.Zero(), new BABYLON.Vector3(size, 0, 0), new BABYLON.Vector3(size * AXIS_HEAD_START, AXIS_HEAD_HALF_WIDTH * size, 0),
                new BABYLON.Vector3(size, 0, 0), new BABYLON.Vector3(size * AXIS_HEAD_START, -AXIS_HEAD_HALF_WIDTH * size, 0)
            ]
        }, scene);
        const colorX = BABYLON.Color3.FromHexString(colorXHex);
        pilotLocalAxisX.color = colorX;

        const pilotLocalAxisY = BABYLON.MeshBuilder.CreateLines(this.generateEntityId("pilotLocalAxisY"), {
            points: [
                BABYLON.Vector3.Zero(), new BABYLON.Vector3(0, size, 0), new BABYLON.Vector3(-AXIS_HEAD_HALF_WIDTH * size, size * AXIS_HEAD_START, 0),
                new BABYLON.Vector3(0, size, 0), new BABYLON.Vector3(AXIS_HEAD_HALF_WIDTH * size, size * AXIS_HEAD_START, 0)
            ]
        }, scene);
        const colorY = BABYLON.Color3.FromHexString(colorYHex);
        pilotLocalAxisY.color = colorY;

        const pilotLocalAxisZ = BABYLON.MeshBuilder.CreateLines(this.generateEntityId("pilotLocalAxisZ"), {
            points: [
                BABYLON.Vector3.Zero(), new BABYLON.Vector3(0, 0, size), new BABYLON.Vector3(0, -AXIS_HEAD_HALF_WIDTH * size, size * AXIS_HEAD_START),
                new BABYLON.Vector3(0, 0, size), new BABYLON.Vector3(0, AXIS_HEAD_HALF_WIDTH * size, size * AXIS_HEAD_START)
            ]
        }, scene);
        const colorZ = BABYLON.Color3.FromHexString(colorZHex);
        pilotLocalAxisZ.color = colorZ;

        const localOrigin = new BABYLON.Mesh(this.generateEntityId("localOrigin"), scene);
        localOrigin.isVisible = false;

        pilotLocalAxisX.parent = localOrigin;
        pilotLocalAxisY.parent = localOrigin;
        pilotLocalAxisZ.parent = localOrigin;

        return localOrigin;
    }

    drawPoint(inputs: Inputs.Point.DrawPointDto<BABYLON.Mesh>): BABYLON.Mesh {
        const resolved = resolveDto(Inputs.Point.DrawPointDto, inputs) as Resolved.Point.DrawPointDto<BABYLON.Mesh>;
        const vectorPoints = [resolved.point];

        const colorsHex: string[] = Array.isArray(resolved.colours) ? resolved.colours.slice() : [resolved.colours];
        const look: PointsLook = { colours: colorsHex, opacity: resolved.opacity, size: resolved.size };
        if (resolved.pointMesh && resolved.updatable && this.drawnInLook(resolved.pointMesh, look)) {
            this.updatePointsInstances(resolved.pointMesh, vectorPoints);
            return resolved.pointMesh;
        }
        if (resolved.pointMesh && resolved.updatable) {
            resolved.pointMesh.dispose();
        }
        resolved.pointMesh = this.createPointsInLook("pointMesh", vectorPoints, look, resolved.updatable);
        return resolved.pointMesh;
    }

    drawPoints(inputs: Inputs.Point.DrawPointsDto<BABYLON.Mesh> & ColorMapOptions): BABYLON.Mesh {
        const resolved = resolveDto(Inputs.Point.DrawPointsDto, inputs) as Resolved.Point.DrawPointsDto<BABYLON.Mesh> & ColorMapOptions;
        const vectorPoints = resolved.points;
        const strategy = resolved.colorMapStrategy || Inputs.Base.colorMapStrategyEnum.lastColorRemainder;
        
        const coloursHex = this.resolveAllColors(resolved.colours, vectorPoints.length, strategy);
        
        const look: PointsLook = { colours: coloursHex, opacity: resolved.opacity, size: resolved.size };
        if (resolved.pointsMesh && resolved.updatable && resolved.pointsMesh.metadata?.originalPointCount === vectorPoints.length
            && resolved.pointsMesh.metadata?.canUpdate && this.drawnInLook(resolved.pointsMesh, look)) {
            this.updatePointsInstances(resolved.pointsMesh, vectorPoints);
            return resolved.pointsMesh;
        }
        if (resolved.pointsMesh && resolved.updatable) {
            resolved.pointsMesh.dispose();
        }
        resolved.pointsMesh = this.createPointsInLook("pointsMesh", vectorPoints, look, resolved.updatable);
        return resolved.pointsMesh;
    }

    updatePointsInstances(mesh: BABYLON.Mesh, positions: Inputs.Base.Point3[]): void {
        const children = mesh.getChildMeshes<BABYLON.Mesh>();
        
        const positionMap = new Map<number, Inputs.Base.Point3>();
        positions.forEach((pos, index) => {
            positionMap.set(index, pos);
        });

        children.forEach((child: BABYLON.Mesh) => {
            const pointIndices = child.metadata?.pointIndices as number[];
            const matricesData = child.metadata?.matricesData as Float32Array;
            
            if (pointIndices && matricesData) {
                pointIndices.forEach((originalIndex, instanceIndex) => {
                    const newPos = positionMap.get(originalIndex);
                    if (newPos) {
                        const matrix = BABYLON.Matrix.Translation(newPos[0], newPos[1], newPos[2]);
                        matrix.copyToArray(matricesData, instanceIndex * MATRIX_SIZE);
                    }
                });
                
                child.thinInstanceSetBuffer("matrix", matricesData, MATRIX_SIZE, false);
            }
        });
    }

    private createPointsInLook(name: string, points: Inputs.Base.Point3[], look: PointsLook, updatable: boolean): BABYLON.Mesh {
        const drawn = this.createPointSpheresMesh(this.generateEntityId(name), points, look.colours, look.opacity, look.size, updatable);
        this.pointsLooks.set(drawn, look);
        return drawn;
    }

    private drawnInLook(points: BABYLON.Mesh, look: PointsLook): boolean {
        const drawnLook = this.pointsLooks.get(points);
        return drawnLook !== undefined && drawnLook.opacity === look.opacity && drawnLook.size === look.size
            && drawnLook.colours.length === look.colours.length && drawnLook.colours.every((colour, at) => colour === look.colours[at]);
    }

    private createPointSpheresMesh(
        meshName: string, positions: Inputs.Base.Point3[], colors: string[], opacity: number, size: number, updatable: boolean): BABYLON.Mesh {

        const positionsModel = positions.map((pos, index) => {
            return {
                position: pos,
                color: colors[index],
                index
            };
        });

        const colorSet = Array.from(new Set(colors));
        const materialSet = colorSet.map((colour) => {
            const mat = this.getOrCreateUnlitMaterial(colour, opacity, () => {
                const material = new BABYLON.StandardMaterial(this.generateEntityId("pointMaterial"), this.context.scene);
                material.disableLighting = true;
                material.emissiveColor = BABYLON.Color3.FromHexString(colour);
                material.alpha = opacity;
                return material;
            });
            const filteredPositions = positionsModel.filter(s => s.color === colour);
            return { hex: colour, material: mat, positions: filteredPositions };
        });

        const pointsMesh = new BABYLON.Mesh(meshName, this.context.scene);
        
        pointsMesh.metadata = {
            originalPointCount: positions.length,
            canUpdate: updatable
        };
        
        materialSet.forEach(ms => {
            const pointCount = ms.positions.length;
            if (pointCount === 0) {
                return;
            }
            
            const segments = pointCount > MANY_POINTS ? 1 : POINT_SPHERE_SEGMENTS;
            
            const sphereMesh = BABYLON.MeshBuilder.CreateSphere(
                this.generateEntityId(`pointSphere-${ms.hex}`), 
                { diameter: size, segments, updatable: false }, 
                this.context.scene
            );
            sphereMesh.material = ms.material;
            sphereMesh.parent = pointsMesh;
            
            const matricesData = new Float32Array(pointCount * MATRIX_SIZE);
            const pointIndices: number[] = [];
            
            ms.positions.forEach((pos, instanceIndex) => {
                const matrix = BABYLON.Matrix.Translation(pos.position[0], pos.position[1], pos.position[2]);
                matrix.copyToArray(matricesData, instanceIndex * MATRIX_SIZE);
                pointIndices.push(pos.index);
            });
            
            sphereMesh.thinInstanceSetBuffer("matrix", matricesData, MATRIX_SIZE, false);
            
            sphereMesh.metadata = { pointIndices, matricesData };
        });

        return pointsMesh;
    }

    async drawSolidOrPolygonMesh(inputs: Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.JSCAD.DrawSolidMeshDto, inputs) as Resolved.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>;
        const res: PlacedMeshData = await this.jscadWorkerManager.genericCallToWorkerPromise("shapeToMesh", { mesh: resolved.mesh });
        let meshToUpdate;
        if (resolved.jscadMesh && resolved.updatable) {
            meshToUpdate = resolved.jscadMesh;
        } else {
            meshToUpdate = new BABYLON.Mesh(this.generateEntityId("jscadMesh"), this.context.scene);
        }
        let colour;
        if (resolved.mesh.color && resolved.mesh.color.length > 0) {
            colour = BABYLON.Color3.FromArray(resolved.mesh.color).toHexString();
        } else {
            colour = Array.isArray(resolved.colours) ? resolved.colours[0]! : resolved.colours;
        }

        const s = this.makeMesh({ ...resolved, colour }, meshToUpdate, res);
        resolved.jscadMesh = s;
        return s;
    }

    private makeMesh(inputs: PlacedMeshLook, meshToUpdate: BABYLON.Mesh, res: PlacedMeshData): BABYLON.Mesh {
        const normals = this.createMesh(res.positions, res.indices, meshToUpdate, res.transforms, inputs.updatable);
        
        const zOffset = 0;
        const pbr = this.getOrCreateMaterial(inputs.colour, inputs.opacity, zOffset, () => {
            const mat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("jscadMaterial"), this.context.scene);
            mat.baseColor = BABYLON.Color3.FromHexString(inputs.colour);
            mat.metallic = this.colourMetallic();
            mat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.JSCAD);
            mat.alpha = inputs.opacity;
            mat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            mat.backFaceCulling = true;
            mat.zOffset = zOffset;
            return mat;
        });
        
        meshToUpdate.material = pbr;
        meshToUpdate.flipFaces(false);
        meshToUpdate.isPickable = false;
        if (inputs.hidden) {
            meshToUpdate.isVisible = false;
        }
        
        this.jscadBackFaces.get(meshToUpdate)?.dispose();
        this.jscadBackFaces.delete(meshToUpdate);
        if (inputs.drawTwoSided) {
            const isRightHanded = this.context.scene.useRightHandedSystem === true;
            
            const meshDataArray: MeshData[] = [{
                positions: res.positions,
                normals,
                indices: res.indices
            }];
            const usesClockWiseSideOrientation = false;
            const skipWindingReversal = !isRightHanded;
            const backFaceMesh = this.createBackFaceMesh(
                meshDataArray,
                inputs.backFaceColour,
                inputs.backFaceOpacity,
                zOffset,
                usesClockWiseSideOrientation,
                skipWindingReversal
            );
            backFaceMesh.parent = meshToUpdate;
            this.jscadBackFaces.set(meshToUpdate, backFaceMesh);
            
            if (inputs.hidden) {
                backFaceMesh.isVisible = false;
            }
        }
        
        return meshToUpdate;
    }

    async drawSolidOrPolygonMeshes(inputs: Inputs.JSCAD.DrawSolidMeshesDto<BABYLON.Mesh>): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.JSCAD.DrawSolidMeshesDto, inputs) as Resolved.JSCAD.DrawSolidMeshesDto<BABYLON.Mesh>;
        return this.jscadWorkerManager.genericCallToWorkerPromise<ColoredPlacedMeshData[]>("shapesToMeshes", resolved).then((res) => {

            let localOrigin: BABYLON.Mesh;
            if (resolved.jscadMesh && resolved.updatable) {
                localOrigin = resolved.jscadMesh;
                const children = localOrigin.getChildMeshes();
                children.forEach(mesh => { mesh.dispose(); localOrigin.removeChild(mesh); });
            } else {
                localOrigin = new BABYLON.Mesh(this.generateEntityId("localOrigin"), this.context.scene);
            }

            localOrigin.isVisible = false;

            const colourIsArrayAndMatches = Array.isArray(resolved.colours) && resolved.colours.length === res.length;
            const colorsAreArrays = Array.isArray(resolved.colours);

            res.map((r, index) => {
                const meshToUpdate = new BABYLON.Mesh(this.generateEntityId("jscadMesh"), this.context.scene);
                let colour;
                if (r.color) {
                    colour = BABYLON.Color3.FromArray(r.color).toHexString();
                } else if (colourIsArrayAndMatches) {
                    colour = resolved.colours[index]!;
                } else if (colorsAreArrays) {
                    colour = resolved.colours[0]!;
                } else {
                    colour = resolved.colours as string;
                }
                const m = this.makeMesh({ ...resolved, colour }, meshToUpdate, r);
                m.parent = localOrigin;
            });
            resolved.jscadMesh = localOrigin;
            return localOrigin;
        });
    }

    async drawPath(inputs: Inputs.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>): Promise<BABYLON.GreasedLineMesh> {
        const resolved = resolveDto(Inputs.JSCAD.DrawPathDto, inputs) as Resolved.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>;
        return new Promise(resolve => {

            const path = resolved.path as Inputs.JSCAD.JSCADPath2;

            const points: number[][] = path.points ?? [];
            const pointsToDraw = points.length > 0 && path.isClosed ? [...points, points[0]!] : points;

            let colour = resolved.colour;
            if (path.color) {
                colour = BABYLON.Color3.FromArray(path.color).toHexString();
            }

            resolve(this.drawPolyline(
                resolved.pathMesh,
                pointsToDraw,
                resolved.updatable,
                resolved.width,
                resolved.opacity,
                colour
            ));
        });
    }

    async drawManifoldsOrCrossSections(inputs: Inputs.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.Manifold.DrawManifoldsOrCrossSectionsDto, inputs) as Resolved.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>;
        const decomposeInputs = { manifoldsOrCrossSections: resolved.manifoldsOrCrossSections, minSharpAngle: this.manifoldSharpAngle(resolved) };
        const decomposedMesh: Inputs.Manifold.DecomposedManifoldMeshDto[] = await this.manifoldWorkerManager.genericCallToWorkerPromise("decomposeManifoldsOrCrossSections", decomposeInputs);
        return this.manifoldMeshContainer(decomposedMesh.map(dec => this.handleDecomposedManifold(dec, resolved)));
    }

    async drawManifoldOrCrossSection(inputs: Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>): Promise<BABYLON.Mesh | undefined> {
        const resolved = resolveDto(Inputs.Manifold.DrawManifoldOrCrossSectionDto, inputs) as Resolved.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>;
        const decomposeInputs = { manifoldOrCrossSection: resolved.manifoldOrCrossSection, minSharpAngle: this.manifoldSharpAngle(resolved) };
        const decomposedMesh: Inputs.Manifold.DecomposedManifoldMeshDto = await this.manifoldWorkerManager.genericCallToWorkerPromise("decomposeManifoldOrCrossSection", decomposeInputs);
        return this.handleDecomposedManifold(decomposedMesh, resolved);
    }

    drawManifoldMesh(mesh: Inputs.Manifold.DecomposedManifoldMeshDto, options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): BABYLON.Mesh | undefined {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        return this.handleDecomposedManifold(mesh, resolved);
    }

    drawManifoldMeshes(meshes: Inputs.Manifold.DecomposedManifoldMeshDto[], options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): BABYLON.Mesh {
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
     * @returns The mesh added to the scene, or undefined when the mesh has no triangles
     * @throws Error when the mesh cannot be drawn, naming what is wrong with it
     * @beta
     */
    drawIndexedMesh(mesh: Inputs.Base.IndexedMesh, options: Inputs.Draw.DrawManifoldOrCrossSectionOptions, depthOffset = 0): BABYLON.Mesh | undefined {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        return this.handleDecomposedManifold(this.indexedMeshVertexData(mesh), resolved, depthOffset);
    }

    /**
     * Draws indexed meshes, each as `drawIndexedMesh` draws one, after checking all of them, so a mesh
     * that cannot be drawn leaves nothing in the scene.
     * @param meshes - The indexed meshes
     * @param options - The face color or material, the shading and the back faces, shared by every mesh
     * @returns A mesh holding one mesh per indexed mesh with triangles, in order, added to the scene
     * @throws Error when a mesh cannot be drawn, naming it by its place in the list
     * @beta
     */
    drawIndexedMeshes(meshes: Inputs.Base.IndexedMesh[], options: Inputs.Draw.DrawManifoldOrCrossSectionOptions): BABYLON.Mesh {
        const resolved = resolveDto(Inputs.Draw.DrawManifoldOrCrossSectionOptions, options) as Resolved.Draw.DrawManifoldOrCrossSectionOptions;
        const adapted = meshes.map((mesh, at) => this.indexedMeshVertexData(mesh, `Indexed mesh ${at}`));
        return this.manifoldMeshContainer(adapted.map(mesh => this.handleDecomposedManifold(mesh, resolved)));
    }

    drawRecipeMeshes(meshes: Inputs.Manifold.RecipeMeshesDto, options: Inputs.Draw.DrawRecipeMeshesOptions): BABYLON.Mesh {
        const resolved = resolveDto(Inputs.Draw.DrawRecipeMeshesOptions, options) as Resolved.Draw.DrawRecipeMeshesOptions;
        return this.recipeDrawer.draw(meshes, resolved);
    }

    setRecipeElementsVisible(resolved: Resolved.Draw.RecipeElementsVisibilityDto<BABYLON.Mesh>): void {
        this.recipeDrawer.setVisible(resolved.drawn, resolved.keys, resolved.visible);
    }

    setRecipeElementsColour(resolved: Resolved.Draw.RecipeElementsColourDto<BABYLON.Mesh>): void {
        this.recipeDrawer.setColour(resolved.drawn, resolved.keys, resolved.colour, resolved.opacity);
    }

    recipeElementOfPick(inputs: Inputs.Draw.RecipeElementPickDto<BABYLON.Mesh, BABYLON.AbstractMesh>): string | undefined {
        return this.recipeDrawer.elementOfPick(inputs.drawn, inputs.mesh, inputs.triangle, inputs.instance);
    }

    private recipeMaterial(transparent: boolean, metallic: number, roughness: number): BABYLON.PBRMetallicRoughnessMaterial {
        return this.getOrCreateMaterial(`recipe:${transparent}:${metallic}:${roughness}`, 1, 0, () => {
            const material = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("recipeMaterial"), this.context.scene);
            material.baseColor = BABYLON.Color3.White();
            material.metallic = metallic;
            material.roughness = roughness;
            material.backFaceCulling = true;
            material.doubleSided = false;
            if (transparent) {
                material.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
            }
            return material;
        });
    }

    async drawShape(inputs: Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>;
        const safeWorkerOptions = this.getMeshingOptions(resolved);
        const decomposedMesh: DrawableShapeMesh = await this.occWorkerManager.genericCallToWorkerPromise("shapeToMeshBuffers", safeWorkerOptions);
        const sized = this.withEdgeWidthSized(this.withSurfaceAnalysisRange(resolved, [decomposedMesh]), [decomposedMesh]);
        return this.keepSurfaceAnalysisRange(await this.handleDecomposedMesh(sized, decomposedMesh, sized), sized);
    }

    async drawShapes(inputs: Inputs.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapesDto, inputs) as Resolved.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>;
        const safeWorkerOptions = this.getMeshingOptions(resolved);
        const meshes: DrawableShapeMesh[] = await this.occWorkerManager.genericCallToWorkerPromise("shapesToMeshBuffers", safeWorkerOptions);
        if (resolved.drawFaces) {
            meshes.forEach(checkDrawableMesh);
        }
        const pooled = this.withEdgeWidthSized(this.withSurfaceAnalysisRange(resolved, meshes), meshes);
        const meshesSolved = await Promise.all(meshes.map(async decomposedMesh => this.handleDecomposedMesh(pooled, decomposedMesh, pooled)));
        const shapesMeshContainer = new BABYLON.Mesh(this.generateEntityId("shapesMeshContainer"), this.context.scene);
        meshesSolved.forEach(mesh => {
            mesh.parent = shapesMeshContainer;
        });
        return this.keepSurfaceAnalysisRange(shapesMeshContainer, pooled);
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
     * Draws the annotations `occt.assembly.query.getDocumentAnnotations` read, or with
     * `annotationsView` only those that saved view shows.
     * @param annotations - The annotations and saved views of a document
     * @param options - The drawing options, of which the annotation settings are read
     * @returns A node holding the lines and the letters, added to the scene
     * @beta
     */
    drawDocumentAnnotations(annotations: Models.OCCT.DocumentAnnotations, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): BABYLON.Mesh {
        return this.drawAnnotations(annotationsDrawingOf(annotationsInView(annotations, options.annotationsView), options.annotationsFilled), options);
    }

    /**
     * Draws annotations as a PMI viewer shows them: their lines as greased lines `annotationWidth`
     * wide and their letters filled, both in `annotationColour`, unlit and seen from either side, and
     * hidden by the model in front of them like any geometry.
     * @param drawing - The lines and the filled letters, as `annotationsDrawingOf` gives them
     * @param options - The drawing options, of which the annotation settings are read
     * @returns A node holding the lines and the letters, added to the scene
     * @beta
     */
    drawAnnotations(drawing: AnnotationsDrawing, options: Resolved.Draw.DrawOcctShapeOptions & DocumentDrawing): BABYLON.Mesh {
        const container = new BABYLON.Mesh(this.generateEntityId("annotations"), this.context.scene);
        container.isVisible = false;
        const lines = this.drawPolylines(undefined, drawing.lines, false, options.annotationWidth, 1, options.annotationColour);
        if (lines) {
            lines.parent = container;
        }
        if (drawing.indices.length > 0) {
            this.flatFill("annotationLetters", drawing, options.annotationColour).parent = container;
        }
        return container;
    }

    /**
     * Draws a hatched section as a drawing shows a cut: the cut faces filled in `faceColour` with
     * `drawFaces`, their outlines in `edgeColour` and `edgeWidth` with `drawEdges`, and the hatch
     * lines, and any solid hatch, in `hatchColour`, the lines `hatchWidth` wide. Fills are unlit and
     * seen from either side, lifted a hair along the frame's normal so they show over the cut faces
     * of the shapes the section was cut from, and cast no shadow.
     * @param section - What `occt.operations.hatchedSectionByFrame` returns
     * @param options - The drawing options; `precision` is how closely curved cut edges are followed
     * @returns A node holding the fills and the lines, added to the scene
     * @beta
     */
    drawHatchedSection(section: Models.OCCT.HatchedSection<Inputs.OCCT.TopoDSShapePointer>, options: Resolved.Draw.DrawOcctShapeOptions & HatchedSectionDrawing): BABYLON.Mesh {
        const drawing = hatchedSectionDrawingOf(section, options.precision);
        const container = new BABYLON.Mesh(this.generateEntityId("hatchedSection"), this.context.scene);
        container.isVisible = false;
        container.metadata = { shadows: false };
        if (options.drawFaces && drawing.faces.indices.length > 0) {
            this.flatFill("sectionFaces", drawing.faces, options.faceColour).parent = container;
        }
        if (drawing.ink.indices.length > 0) {
            this.flatFill("sectionInk", drawing.ink, options.hatchColour).parent = container;
        }
        const lines = this.drawPolylines(undefined, drawing.lines, false, options.hatchWidth, 1, options.hatchColour);
        if (lines) {
            lines.parent = container;
        }
        const outlines = options.drawEdges ? this.drawPolylines(undefined, drawing.outlines, false, options.edgeWidth, options.edgeOpacity, options.edgeColour) : undefined;
        if (outlines) {
            outlines.parent = container;
        }
        return container;
    }

    private flatFill(name: string, triangles: FlatTriangles, colour: string): BABYLON.Mesh {
        const mesh = new BABYLON.Mesh(this.generateEntityId(name), this.context.scene);
        const vertexData = new BABYLON.VertexData();
        vertexData.positions = triangles.positions;
        vertexData.indices = triangles.indices;
        vertexData.applyToMesh(mesh, false);
        const material = new BABYLON.StandardMaterial(this.generateEntityId(`${name}Material`), this.context.scene);
        material.disableLighting = true;
        material.emissiveColor = BABYLON.Color3.FromHexString(colour);
        material.backFaceCulling = false;
        mesh.material = material;
        freeWithItsLastUser(material, mesh);
        return mesh;
    }

    /**
     * Draws a kernel shape in its appearance: one mesh whose faces take their looks, a sub-mesh and a
     * material each, its back faces when asked, and its edges once, each in its color.
     * @param entity - The shape with its appearance
     * @param options - The drawing options; the face color is the color of faces no look colors
     * @returns The mesh holding the shape, added to the scene
     */
    async drawShapeWithAppearance(entity: Inputs.Draw.ShapeWithAppearance, options: Inputs.Draw.DrawOcctShapeOptions): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        const [mesh] = await this.meshShapesForLooks([entity], resolved);
        const drawable = await this.decalTexts.withTextImages(entity);
        const sized = this.withEdgeWidthSized(this.withSurfaceAnalysisRange(resolved, [mesh!]), [mesh!]);
        return this.keepSurfaceAnalysisRange(this.lookedShapeMesh(mesh!, drawable.appearance, sized), sized);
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
    async drawSheetPart(part: DrawableSheetPart, options: Resolved.Draw.DrawOcctShapeOptions & DrawSheetPieces): Promise<BABYLON.Mesh> {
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
            drawnLines.parent = mesh;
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
    async drawSheetParts(entities: readonly Inputs.Draw.ShapeWithAppearance[], options: Resolved.Draw.DrawOcctShapeOptions & DrawSheetPieces): Promise<BABYLON.Mesh> {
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
            drawnLines.parent = drawn;
        }
        return drawn;
    }

    /**
     * Draws kernel shapes in their appearance, all meshed in one call to the worker, each as
     * `drawShapeWithAppearance` draws one.
     * @param entities - The shapes with their appearance
     * @param options - The drawing options; the face color is the color of faces no look colors
     * @returns A mesh holding one mesh per shape, in order, added to the scene
     */
    async drawShapesWithAppearance(entities: readonly Inputs.Draw.ShapeWithAppearance[], options: Inputs.Draw.DrawOcctShapeOptions): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        const meshes = await this.meshShapesForLooks(entities, resolved);
        const sized = this.withEdgeWidthSized(this.withSurfaceAnalysisRange(resolved, meshes), meshes);
        const drawable = await this.decalTexts.allWithTextImages(entities);
        const container = new BABYLON.Mesh(this.generateEntityId("shapesWithAppearanceContainer"), this.context.scene);
        drawable.forEach((entity, index) => {
            this.lookedShapeMesh(meshes[index]!, entity.appearance, sized).parent = container;
        });
        return this.keepSurfaceAnalysisRange(container, sized);
    }

    /**
     * Draws what `occt.design.build` or `occt.design.section` returns. Every part is meshed once, in one call to the worker,
     * into one mesh with a sub-mesh per look and one line for its edges, and every placement is a
     * thin instance of both. Given the mesh an earlier build drew, it redraws in place: when the same
     * parts sit at the same paths, it only moves them, and otherwise it keeps what it drew for every
     * part whose shape and appearance are unchanged under the same options, places it again, and
     * meshes and draws only the rest.
     * @param build - The build to draw
     * @param drawOptions - The drawing options; the face color is the color of faces no look colors
     * @param previous - The mesh an earlier build drew, to redraw in place
     * @returns The mesh holding the build: `previous` when given, else a new mesh added to the scene
     */
    async drawDesignBuild(build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSection<Inputs.OCCT.TopoDSShapePointer>, drawOptions: Inputs.Draw.DrawOcctShapeOptions, previous?: BABYLON.Mesh): Promise<BABYLON.Mesh> {
        const options = resolveDto(Inputs.Draw.DrawOcctShapeOptions, drawOptions) as Resolved.Draw.DrawOcctShapeOptions;
        const state = previous ? this.designStates.get(previous) : undefined;
        const meshing = this.meshingTextOf(options);
        const planOptions = { ...options, meshing };
        const plan = designDrawPlanOf<Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSectionPart<Inputs.OCCT.TopoDSShapePointer>>(await this.decalTexts.buildWithTextImages(build), planOptions, state);
        const looks = `${designOptionsKeyOf(options)}:${this.colourMetallic()}:${this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.OCCT)}`;
        if (previous && state && plan.posesOnly && state.looks === looks) {
            this.poseDesign(state, plan.placements);
            return previous;
        }
        const meshes = await designMeshesOf(plan, planOptions, state, meshing, this.designMeshes, parts => this.meshShapesForLooks(parts, options));
        const analysed = this.withSurfaceAnalysisRange(options, [...meshes.values()]);
        const analysisRange = analysisRangeKeyOf(analysed);
        const kept = new Map(state && state.looks === looks && state.precision === options.precision && state.meshing === meshing && state.analysisRange === analysisRange
            ? state.parts.filter(drawn => drawn.key === plan.partKeys.get(drawn.part)).map(drawn => [drawn.part, drawn])
            : []);
        const target = previous && state ? previous : this.newHiddenRoot("designBuild");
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

    private lookedShapeMesh(mesh: DrawableShapeMesh, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions): BABYLON.Mesh {
        const shapeMesh = new BABYLON.Mesh(this.generateEntityId("brepMeshWithAppearance"), this.context.scene);
        shapeMesh.isVisible = false;
        const zOffset = options.drawEdges || options.drawIsoCurves ? 2 : 0;
        if (options.drawFaces && mesh.faceList.length > 0) {
            this.partFaces(mesh, appearance, options, zOffset).parent = shapeMesh;
            if (options.drawTwoSided) {
                const meshData: MeshData[] = mesh.faceList.map(face => ({ positions: face.vertexCoord, normals: face.normalCoord, indices: face.triIndexes }));
                this.createBackFaceMesh(meshData, options.backFaceColour || DEFAULT_COLORS.BACK_FACE, options.backFaceOpacity, zOffset).parent = shapeMesh;
            }
        }
        if (options.drawEdges && mesh.edgeList.length > 0) {
            this.partEdges(mesh, appearance, options).parent = shapeMesh;
        }
        const isoCurves = this.partIsoCurves(mesh, options);
        if (isoCurves) {
            isoCurves.parent = shapeMesh;
        }
        return shapeMesh;
    }

    private partFaces(mesh: DrawableShapeMesh, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions, zOffset: number): BABYLON.Mesh {
        const analysisColors = this.surfaceAnalysisColors(mesh, options.faceColour, options.analysisMin, options.analysisMax, ANALYSIS_COLOR_SIZE);
        return analysisColors
            ? this.analysedMesh(mesh, analysisColors, options.faceOpacity, zOffset)
            : this.lookedMesh(mesh, lookGroupsOf(appearance, mesh.faceList.map(face => face.faceIndex), options.faceColour), options.faceOpacity, zOffset, options.shownIn, appearance?.decals);
    }

    private partIsoCurves(mesh: DrawableShapeMesh, options: Resolved.Draw.DrawOcctShapeOptions): BABYLON.GreasedLineMesh | undefined {
        const isoCurves = mesh.isoCurveList ?? [];
        if (!options.drawIsoCurves || isoCurves.length === 0) {
            return undefined;
        }
        const line = this.drawPolylines(undefined, isoCurves, false, options.edgeWidth, options.edgeOpacity, options.isoCurvesColour);
        if (line) {
            (line as NamedNode).name = this.generateEntityId("isoCurves");
        }
        return line;
    }

    private partEdges(mesh: DrawableShapeMesh, appearance: Inputs.Draw.ShapeWithAppearance["appearance"], options: Resolved.Draw.DrawOcctShapeOptions): BABYLON.GreasedLineMesh {
        const fallback = defaultEdgeColor(appearance?.color ?? options.faceColour, options.edgeColour, options.edgeContrast, options.wireColour, options.drawFaces && mesh.faceList.length > 0);
        const edgeIndexes = mesh.edgeList.map(edge => edge.edgeIndex);
        const colors = edgeColorsOf(appearance, edgeIndexes, fallback);
        const line = this.drawPolylines(undefined, mesh.edgeList.map(edge => edge.vertexCoord.filter(point => point !== undefined)), false, options.edgeWidth, options.edgeOpacity, colors)!;
        line.metadata = { ...line.metadata, edgeIndexes };
        return line;
    }

    private shownLeftHanded(shownIn: Inputs.Base.coordinateSystemEnum | undefined): boolean {
        return shownIn === undefined ? this.context.scene.useRightHandedSystem !== true : shownIn === Inputs.Base.coordinateSystemEnum.leftHanded;
    }

    private lookedMesh(source: DrawableShapeMesh, looks: readonly LookGroup[], faceOpacity: number, zOffset: number, shownIn: Inputs.Base.coordinateSystemEnum | undefined, decals: readonly Models.OCCT.DesignBuiltDecal[] = []): BABYLON.Mesh {
        const { positions, normals, indices, uvs, looks: drawn, decals: decalSpans = [], faceRanges } = lookedMeshOf(source, looks, { reverseWinding: true, leftHanded: this.shownLeftHanded(shownIn) }, decals);
        const mesh = new BABYLON.Mesh(this.generateEntityId("lookedSurface"), this.context.scene);
        const vertexData = new BABYLON.VertexData();
        vertexData.positions = positions;
        vertexData.normals = normals;
        vertexData.indices = indices;
        if (uvs) {
            vertexData.uvs = uvs;
        }
        vertexData.applyToMesh(mesh, false);
        const lookMaterials = drawn.map(look => this.lookMaterial(look.group.look, faceOpacity, zOffset));
        this.wearLooks(mesh, [...drawn, ...decalSpans], [...lookMaterials, ...decalSpans.map(span => this.decalMaterial(span.decal, faceOpacity, zOffset))]);
        mesh.isPickable = false;
        mesh.metadata = { faceRanges };
        return mesh;
    }

    private decalMaterial(decal: ImageDecal, faceOpacity: number, zOffset: number): BABYLON.PBRMetallicRoughnessMaterial {
        const opacity = (decal.opacity ?? 1) * faceOpacity;
        const decalZOffset = zOffset - 1;
        return this.getOrCreateMaterial(decalMaterialKeyOf(decal), opacity, decalZOffset, () => {
            const material = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("decalMaterial"), this.context.scene);
            material.baseColor = BABYLON.Color3.White();
            material.metallic = MATERIAL_DEFAULTS.METALNESS.DECAL;
            material.roughness = MATERIAL_DEFAULTS.ROUGHNESS.DECAL;
            material.alpha = opacity;
            material.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            material.transparencyMode = BABYLON.PBRMaterial.PBRMATERIAL_ALPHABLEND;
            material.backFaceCulling = true;
            material.doubleSided = false;
            material.zOffset = decalZOffset;
            wearDecalImage(material, decal, this.lookTextures, this.context.scene);
            return material;
        });
    }

    private analysedMesh(source: DrawableShapeMesh, colors: readonly number[][], faceOpacity: number, zOffset: number): BABYLON.Mesh {
        const { positions, normals, indices, colors: vertexColors, faceRanges } = coloredMeshOf(source, colors, { colorSize: ANALYSIS_COLOR_SIZE, reverseWinding: true });
        const mesh = new BABYLON.Mesh(this.generateEntityId("analysedSurface"), this.context.scene);
        const vertexData = new BABYLON.VertexData();
        vertexData.positions = positions;
        vertexData.normals = normals;
        vertexData.indices = indices;
        if (vertexColors) {
            vertexData.colors = vertexColors;
        }
        vertexData.applyToMesh(mesh, false);
        mesh.material = this.getOrCreateAnalysisMaterial(faceOpacity, zOffset);
        mesh.isPickable = false;
        mesh.metadata = { faceRanges };
        return mesh;
    }

    private lookMaterial(look: FaceLook, faceOpacity: number, zOffset: number): BABYLON.PBRMetallicRoughnessMaterial {
        const opacity = look.opacity * faceOpacity;
        const handedness = look.maps?.normal !== undefined && this.context.scene.useRightHandedSystem ? ":scene-rh" : "";
        return this.getOrCreateMaterial(`${lookMaterialKeyOf(look)}${handedness}`, opacity, zOffset, () => {
            const material = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("lookMaterial"), this.context.scene);
            material.baseColor = BABYLON.Color3.FromHexString(look.color);
            material.metallic = look.metallic ?? this.colourMetallic();
            material.roughness = look.roughness ?? this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.OCCT);
            if (look.emissive !== undefined) {
                material.emissiveColor = BABYLON.Color3.FromHexString(look.emissive).scale(look.emissiveStrength ?? 1);
            }
            material.alpha = opacity;
            material.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            material.backFaceCulling = true;
            material.doubleSided = false;
            material.zOffset = zOffset;
            wearLookImages(material, look, this.lookTextures, this.context.scene);
            return material;
        });
    }

    private newHiddenRoot(name: string): BABYLON.Mesh {
        const root = new BABYLON.Mesh(this.generateEntityId(name), this.context.scene);
        root.isVisible = false;
        return root;
    }

    private fillDesign(target: BABYLON.Mesh, plan: DesignDrawPlan<Inputs.Draw.ShapeWithAppearance & Pick<DesignDrawnPart, "shapeHash">>, meshes: ReadonlyMap<string, DrawableShapeMesh>, options: Resolved.Draw.DrawOcctShapeOptions, kept: ReadonlyMap<string, DesignPartDrawn>): DesignPartDrawn[] {
        const zOffset = options.drawEdges || options.drawIsoCurves ? 2 : 0;
        return plan.placed.map((id): DesignPartDrawn => {
            const part = plan.parts.get(id)!;
            const partPlacements = plan.placements.get(id)!;
            const matrices = new Float32Array(partPlacements.length * MATRIX_SIZE);
            partPlacements.forEach((placement, index) => matrices.set(placement.world, index * MATRIX_SIZE));
            const reused = kept.get(id);
            const mesh = reused ? undefined : meshes.get(id)!;
            const faces = reused ? reused.faces : mesh && options.drawFaces && mesh.faceList.length > 0
                ? this.partFaces(mesh, part.appearance, options, zOffset)
                : undefined;
            const edges = reused ? reused.edges : mesh && options.drawEdges && mesh.edgeList.length > 0 ? this.partEdges(mesh, part.appearance, options) : undefined;
            const isoCurves = reused ? reused.isoCurves : mesh ? this.partIsoCurves(mesh, options) : undefined;
            const paths = partPlacements.map(placement => placement.path);
            for (const drawn of [faces, edges, isoCurves]) {
                if (drawn) {
                    drawn.parent = target;
                    drawn.thinInstanceSetBuffer("matrix", matrices, MATRIX_SIZE, false);
                    drawn.thinInstanceRefreshBoundingInfo(false);
                    drawn.metadata = { ...drawn.metadata, part: id, paths };
                }
            }
            return { part: id, key: plan.partKeys.get(id)!, matrices, faces, edges, isoCurves };
        });
    }

    private poseDesign(state: DesignDrawState, placements: Map<string, PartPlacement[]>): void {
        for (const drawn of state.parts) {
            placements.get(drawn.part)!.forEach((placement, index) => drawn.matrices.set(placement.world, index * MATRIX_SIZE));
            for (const mesh of [drawn.faces, drawn.edges, drawn.isoCurves]) {
                if (mesh) {
                    mesh.thinInstanceSetBuffer("matrix", drawn.matrices, MATRIX_SIZE, false);
                    mesh.thinInstanceRefreshBoundingInfo(false);
                }
            }
        }
        state.placements = placements;
    }

    private clearDesign(parts: readonly DesignPartDrawn[]): void {
        for (const drawn of parts) {
            drawn.faces?.dispose();
            drawn.edges?.dispose();
            drawn.isoCurves?.dispose();
        }
    }

    async handleDecomposedMesh(inputs: Omit<Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, options: Partial<Inputs.Draw.DrawOcctShapeOptions>): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">;
        const resolvedOptions = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        if (resolved.drawFaces) {
            checkDrawableMesh(decomposedMesh);
        }
        const shapeMesh = new BABYLON.Mesh(this.generateEntityId("brepMesh"), this.context.scene);
        shapeMesh.isVisible = false;
        const dummy = undefined;
        const linesOnFaces = resolved.drawEdges || resolved.drawIsoCurves;

        const hex = Array.isArray(resolved.faceColour) ? resolved.faceColour[0] : resolved.faceColour;
        if (resolved.drawFaces && decomposedMesh && decomposedMesh.faceList && decomposedMesh.faceList.length) {

            let pbr: BABYLON.PBRMetallicRoughnessMaterial;
            const alpha = resolved.faceOpacity;
            const zOffset = linesOnFaces ? 2 : 0;
            const analysisColors = this.surfaceAnalysisColors(decomposedMesh, hex, resolved.analysisMin, resolved.analysisMax, ANALYSIS_COLOR_SIZE);

            if (analysisColors) {
                pbr = this.getOrCreateAnalysisMaterial(alpha, zOffset);
            } else if (resolvedOptions.faceMaterial) {
                pbr = resolvedOptions.faceMaterial;
            } else {
                pbr = this.getOrCreateMaterial(hex, alpha, zOffset, () => {
                    const pbmat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("brepMaterial"), this.context.scene);
                    pbmat.baseColor = BABYLON.Color3.FromHexString(hex);
                    pbmat.metallic = this.colourMetallic();
                    pbmat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.OCCT);
                    pbmat.alpha = alpha;
                    pbmat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
                    pbmat.backFaceCulling = true;
                    pbmat.doubleSided = false;
                    pbmat.zOffset = zOffset;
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
            const looks = !analysisColors && !resolvedOptions.faceMaterial && colorGroups && Object.keys(colorGroups).length > 0
                ? lookGroupsOfColors(colorGroups, decomposedMesh.faceList.map(face => face.faceIndex), hex)
                : undefined;

            let backFaceMesh: BABYLON.Mesh | undefined;
            if (resolved.drawTwoSided !== false) {
                backFaceMesh = looks === undefined
                    ? this.createBackFaceMesh(meshData, resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE, resolved.backFaceOpacity, zOffset)
                    : this.lookedBackFaceMesh(decomposedMesh, looks, resolved.backFaceOpacity, zOffset);
            }

            const mesh = looks === undefined
                ? this.createOrUpdateSurfacesMesh(meshData, dummy, false, pbr, true, false)
                : this.lookedMesh(decomposedMesh, looks, alpha, zOffset, resolvedOptions.shownIn);
            mesh.parent = shapeMesh;

            if (backFaceMesh) {
                backFaceMesh.parent = shapeMesh;
            }
        }
        if (resolved.drawEdges && decomposedMesh && decomposedMesh.edgeList && decomposedMesh.edgeList.length) {
            const evs: Inputs.Base.Point3[][] = [];
            decomposedMesh.edgeList.forEach(edge => {
                const ev = edge.vertexCoord.filter(s => s !== undefined);
                evs.push(ev);
            });
            const mesh = this.drawPolylines(
                dummy,
                evs,
                false,
                resolved.edgeWidth,
                resolved.edgeOpacity,
                defaultEdgeColor(hex, resolved.edgeColour, resolvedOptions.edgeContrast, resolvedOptions.wireColour, resolved.drawFaces && decomposedMesh.faceList.length > 0),
                SAME_POINT_TOLERANCE,
                false,
                Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
                resolvedOptions.edgeArrowSize,
                resolvedOptions.edgeArrowAngle
            )!;
            mesh.parent = shapeMesh;
        }

        if (resolved.drawIsoCurves && decomposedMesh && decomposedMesh.isoCurveList && decomposedMesh.isoCurveList.length) {
            const mesh = this.drawPolylines(dummy, decomposedMesh.isoCurveList, false, resolved.edgeWidth, resolved.edgeOpacity, resolved.isoCurvesColour)!;
            (mesh as NamedNode).name = this.generateEntityId("isoCurves");
            mesh.parent = shapeMesh;
        }

        if (resolved.drawVertices && decomposedMesh && decomposedMesh.pointsList && decomposedMesh.pointsList.length) {
            const mesh = this.drawPoints({
                pointsMesh: dummy,
                points: decomposedMesh.pointsList,
                opacity: 1,
                size: resolved.vertexSize,
                colours: resolved.vertexColour,
                updatable: false,
            });
            mesh.parent = shapeMesh;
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
                    return movedOnPosition;
                });
                return texts;
            });
            const textPolylines = await Promise.all(promises);
            const edgeMesh = this.drawPolylines(undefined, textPolylines.flat(), false, 2, 1, resolved.edgeIndexColour, SAME_POINT_TOLERANCE, true);
            if (edgeMesh) {
                edgeMesh.parent = shapeMesh;
                edgeMesh.material!.zOffset = -2;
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
                    return movedOnPosition;
                });
                return texts;
            });
            const textPolylines = await Promise.all(promises);

            const faceMesh = this.drawPolylines(undefined, textPolylines.flat(), false, 2, 1, resolved.faceIndexColour, SAME_POINT_TOLERANCE, true);
            if (faceMesh) {
                faceMesh.parent = shapeMesh;
                if (resolved.drawEdges) {
                    faceMesh.material!.zOffset = -2;
                }
            }
        }
        return shapeMesh;
    }

    async handleDecomposedMeshIndividually(inputs: Omit<Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, options: Partial<Inputs.Draw.DrawOcctShapeOptions>): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.OCCT.DrawShapeDto, inputs) as Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">;
        const resolvedOptions = resolveDto(Inputs.Draw.DrawOcctShapeOptions, options) as Resolved.Draw.DrawOcctShapeOptions;
        return Promise.resolve(this.facesAndEdgesApart(resolved, decomposedMesh, resolvedOptions));
    }

    private facesAndEdgesApart(resolved: Omit<Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>, "shape">, decomposedMesh: DrawableShapeMesh, resolvedOptions: Resolved.Draw.DrawOcctShapeOptions): BABYLON.Mesh {
        if (resolved.drawFaces) {
            checkDrawableMesh(decomposedMesh);
        }
        const shapeMesh = new BABYLON.Mesh(this.generateEntityId("brepMesh"), this.context.scene);
        shapeMesh.isVisible = false;
        const dummy = undefined;

        const hex = Array.isArray(resolved.faceColour) ? resolved.faceColour[0] : resolved.faceColour;
        if (resolved.drawFaces && decomposedMesh && decomposedMesh.faceList && decomposedMesh.faceList.length) {
            const alpha = resolved.faceOpacity;
            const zOffset = resolved.drawEdges || resolved.drawIsoCurves ? 2 : 0;
            const analysisColors = this.surfaceAnalysisColors(decomposedMesh, hex, resolved.analysisMin, resolved.analysisMax, ANALYSIS_COLOR_SIZE);

            const pbr = analysisColors ? this.getOrCreateAnalysisMaterial(alpha, zOffset) : resolvedOptions.faceMaterial ?? this.getOrCreateMaterial(hex, alpha, zOffset, () => {
                const pbmat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("brepMaterial"), this.context.scene);
                pbmat.baseColor = BABYLON.Color3.FromHexString(hex);
                pbmat.metallic = this.colourMetallic();
                pbmat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.OCCT);
                pbmat.alpha = alpha;
                pbmat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
                pbmat.backFaceCulling = true;
                pbmat.doubleSided = false;
                pbmat.zOffset = zOffset;
                return pbmat;
            });

            decomposedMesh.faceList.forEach((face, index) => {
                if (resolved.drawTwoSided !== false) {
                    const backFaceMesh = this.createBackFaceMesh(
                        [{
                            positions: face.vertexCoord,
                            normals: face.normalCoord,
                            indices: face.triIndexes,
                            uvs: face.uvs,
                        }],
                        resolved.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                        resolved.backFaceOpacity,
                        zOffset
                    );
                    backFaceMesh.name = `face ${face.faceIndex} backFace`;
                    backFaceMesh.parent = shapeMesh;
                }

                const faceMesh = this.createOrUpdateSurfacesMesh([{
                    positions: face.vertexCoord,
                    normals: face.normalCoord,
                    indices: face.triIndexes,
                    uvs: face.uvs,
                    colors: analysisColors?.[index],
                }], dummy, false, pbr, true, false);
                faceMesh.name = `face ${face.faceIndex}`;
                faceMesh.parent = shapeMesh;
            });
        }

        if (resolved.drawEdges && decomposedMesh && decomposedMesh.edgeList && decomposedMesh.edgeList.length) {
            const edgeColour = defaultEdgeColor(hex, resolved.edgeColour, resolvedOptions.edgeContrast, resolvedOptions.wireColour, resolved.drawFaces && decomposedMesh.faceList.length > 0);
            decomposedMesh.edgeList.forEach(edge => {
                const ev = edge.vertexCoord.filter(s => s !== undefined);
                const mesh = this.drawPolylines(
                    dummy,
                    [ev],
                    false,
                    resolved.edgeWidth,
                    resolved.edgeOpacity,
                    edgeColour,
                    SAME_POINT_TOLERANCE,
                    false,
                    Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
                    resolvedOptions.edgeArrowSize,
                    resolvedOptions.edgeArrowAngle
                );
                if (mesh) {
                    (mesh as NamedNode).name = `edge ${edge.edgeIndex}`;
                    mesh.parent = shapeMesh;
                }
            });
        }

        if (resolved.drawIsoCurves && decomposedMesh && decomposedMesh.isoCurveList && decomposedMesh.isoCurveList.length) {
            const mesh = this.drawPolylines(dummy, decomposedMesh.isoCurveList, false, resolved.edgeWidth, resolved.edgeOpacity, resolved.isoCurvesColour)!;
            (mesh as NamedNode).name = "iso curves";
            mesh.parent = shapeMesh;
        }

        if (resolved.drawVertices && decomposedMesh && decomposedMesh.pointsList && decomposedMesh.pointsList.length) {
            const mesh = this.drawPoints({
                pointsMesh: dummy,
                points: decomposedMesh.pointsList,
                opacity: 1,
                size: resolved.vertexSize,
                colours: resolved.vertexColour,
                updatable: false,
            });
            mesh.name = "vertices";
            mesh.parent = shapeMesh;
        }

        return shapeMesh;
    }

    private getOrCreateAnalysisMaterial(alpha: number, zOffset: number): BABYLON.PBRMetallicRoughnessMaterial {
        return this.getOrCreateMaterial("#ffffff-analysis", alpha, zOffset, () => {
            const pbmat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("brepAnalysisMaterial"), this.context.scene);
            pbmat.baseColor = BABYLON.Color3.FromHexString("#ffffff");
            pbmat.metallic = this.colourMetallic();
            pbmat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.OCCT);
            pbmat.alpha = alpha;
            pbmat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            pbmat.backFaceCulling = true;
            pbmat.doubleSided = false;
            pbmat.zOffset = zOffset;
            return pbmat;
        });
    }

    private manifoldMeshContainer(meshes: readonly (BABYLON.Mesh | undefined)[]): BABYLON.Mesh {
        const container = new BABYLON.Mesh(this.generateEntityId("manifoldMeshContainer"), this.context.scene);
        meshes.forEach(mesh => {
            if (mesh) {
                mesh.parent = container;
            }
        });
        return container;
    }

    private manifoldMaterial(options: Resolved.Draw.DrawManifoldOrCrossSectionOptions): BABYLON.PBRMetallicRoughnessMaterial {
        return this.getOrCreateMaterial(options.faceColour, options.faceOpacity, 0, () => {
            const mat = new BABYLON.PBRMetallicRoughnessMaterial(this.generateEntityId("manifoldMaterial"), this.context.scene);
            mat.baseColor = BABYLON.Color3.FromHexString(options.faceColour);
            mat.metallic = this.colourMetallic();
            mat.roughness = this.colourRoughness(BABYLONJS_MATERIAL_DEFAULTS.ROUGHNESS.MANIFOLD);
            mat.alpha = options.faceOpacity;
            mat.alphaMode = BABYLONJS_MATERIAL_DEFAULTS.ALPHA_MODE;
            mat.backFaceCulling = true;
            mat.doubleSided = false;
            return mat;
        });
    }

    private handleDecomposedManifold(
        decomposedManifold: Inputs.Manifold.DecomposedManifoldMeshDto | Inputs.Base.Vector2[][], options: Resolved.Draw.DrawManifoldOrCrossSectionOptions, depthOffset = 0): BABYLON.Mesh | undefined {
        if ((decomposedManifold as Inputs.Manifold.DecomposedManifoldMeshDto).vertProperties) {
            const decomposedMesh = decomposedManifold as Inputs.Manifold.DecomposedManifoldMeshDto;
            if (decomposedMesh.triVerts.length > 0) {
                const mesh = new BABYLON.Mesh(this.generateEntityId("manifoldMesh"), this.context.scene);

                const vertexData = new BABYLON.VertexData();

                const sharpAngle = this.manifoldSharpAngle(options);
                const attributes = this.manifoldMeshAttributes(decomposedMesh, sharpAngle);
                const { positions, normals, indices, uvs, looks } = options.faceMaterial === undefined
                    ? lookedSolidOf(attributes, decomposedMesh, { base: options.look, parts: options.partLooks ?? [] }, options.faceColour, this.shownLeftHanded(undefined), sharpAngle)
                    : { ...attributes, looks: [] };
                vertexData.indices = positions.length / POSITION_SIZE > SIXTEEN_BIT_VERTICES ? new Uint32Array(indices.length) : new Uint16Array(indices.length);

                for (let i = 0; i < indices.length; i += TRIANGLE_CORNERS) {
                    vertexData.indices[i] = indices[i + 2]!;
                    vertexData.indices[i + 1] = indices[i + 1]!;
                    vertexData.indices[i + 2] = indices[i]!;
                }

                vertexData.positions = positions;
                vertexData.normals = normals;
                if (uvs) {
                    vertexData.uvs = uvs;
                }
                vertexData.applyToMesh(mesh, false);

                if (options.faceMaterial !== undefined) {
                    mesh.material = options.faceMaterial;
                } else {
                    this.wearLooks(mesh, looks, looks.map(span => span.look === undefined ? this.manifoldMaterial(options) : this.lookMaterial(span.look, options.faceOpacity, depthOffset)));
                }

                if (options.drawTwoSided !== false) {
                    const meshDataArray: MeshData[] = [{ positions, indices, normals }];

                    const usesClockWiseSideOrientation = true;
                    const backFaceMesh = this.createBackFaceMesh(
                        meshDataArray,
                        options.backFaceColour || DEFAULT_COLORS.BACK_FACE,
                        options.backFaceOpacity,
                        0,
                        usesClockWiseSideOrientation
                    );
                    backFaceMesh.parent = mesh;
                }

                return mesh;
            } else {
                return undefined;
            }
        } else {
            if ((decomposedManifold as Inputs.Base.Vector2[][]).length > 0) {
                const mesh = new BABYLON.Mesh(this.generateEntityId("manifoldCrossSection"), this.context.scene);
                const decompsoedPolygons = decomposedManifold as Inputs.Base.Vector2[][];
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
                polylineMesh!.parent = mesh;
                return mesh;
            } else {
                return undefined;
            }
        }
    }

    private createLineSystemMesh(updatable: boolean, lines: BABYLON.Vector3[][], colors: BABYLON.Color4[][]): BABYLON.LinesMesh {
        return BABYLON.MeshBuilder.CreateLineSystem(this.generateEntityId("lines"),
            {
                lines,
                colors,
                useVertexAlpha: true,
                updatable
            }, this.context.scene);
    }


    private createMesh(
        positions: number[], indices: number[], jscadMesh: BABYLON.Mesh, transforms: number[], updatable: boolean
    ): number[] {
        const vertexData = new BABYLON.VertexData();
        const normals: number[] = [];
        vertexData.positions = positions;
        vertexData.indices = indices.slice();
        BABYLON.VertexData.ComputeNormals(positions, indices, normals, { useRightHandedSystem: true });
        vertexData.normals = normals;

        vertexData.applyToMesh(jscadMesh, updatable);
        jscadMesh.setPreTransformMatrix(BABYLON.Matrix.FromArray(transforms));
        return normals;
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

    private getSafeWorkerOptions<T extends FaceMaterialOption<BABYLON.Material>>(inputs: T): Omit<T, "faceMaterial"> {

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
}
