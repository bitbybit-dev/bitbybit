import * as Inputs from "../../inputs";
import { uniqueName } from "../../unique-name";
import * as SERIALIZERS from "@babylonjs/serializers";
import * as BABYLON from "@babylonjs/core";
import type { Context } from "../../context";
import { Inputs as BaseInputs, MathBitByBit, resolveDto } from "@bitbybit-dev/base";
import { glbWithRootScale } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb";
import type * as Resolved from "../../resolved-inputs";
import { stlFileOf, stlMeshInSceneAxes } from "./io-stl";
import { isBackFace } from "../../back-faces";
import { isDrawnByControls } from "../../scene-controls/scene-objects";

const BABYLON_EXTENSION = ".babylon";

interface GltfMetadata {
    extras?: unknown;
}

interface NodeMetadata {
    gltf?: GltfMetadata;
}

function receiveShadowsWhereSupported(mesh: BABYLON.AbstractMesh): void {
    try {
        mesh.receiveShadows = true;
    } catch {
        return;
    }
}

/**
 * Loading models into the scene and exporting it: glTF, glb, STL and OBJ files come in from a File,
 * a URL or raw glb bytes as one container mesh with their children under it, and the whole scene or
 * chosen meshes go out as .babylon, glb or STL downloads.
 */
export class BabylonIO {

    private supportedFileFormats = [
        "glb", "gltf", "stl", "obj",
    ];
    private objectUrl!: string;

    private readonly math = new MathBitByBit();

    constructor(private readonly context: Context) { }

    /**
     * Loads a glTF, glb, STL or OBJ model from a File into the scene and gives back a container
     * mesh with the model's meshes as its children; any other extension throws an error.
     *
     * The loaded meshes cast and receive shadows and start hidden when `hidden` is true. Like drawn
     * meshes, they are not pickable until `bitbybit.babylon.mesh.setPickable` makes them so.
     * @param inputs - The model file and whether it starts hidden
     * @returns The container mesh holding the loaded model
     * @group load
     * @shortname asset
     * @drawable true
     * @example
     * ```typescript
     * const file = await bitbybit.asset.getFile({ fileName: "chair.glb" });
     * const model = await bitbybit.babylon.io.loadAssetIntoScene({ assetFile: file, hidden: false });
     * ```
     */
    async loadAssetIntoScene(inputs: Inputs.Asset.AssetFileDto): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.Asset.AssetFileDto, inputs) as Resolved.Asset.AssetFileDto;
        const type = resolved.assetFile.name.split(".").pop()!;

        if (this.supportedFileFormats.includes(type.toLocaleLowerCase())) {
            try {
                return await this.loadAsset("", "", resolved.assetFile, resolved.hidden);
            }
            catch (e) {
                throw new Error(String(e), { cause: e });
            }
        } else {
            throw Error(`Unsupported file format detected: ${type}`);
        }
    }

    /**
     * Loads a glTF, glb, STL or OBJ model from a File into the scene, as `loadAssetIntoScene` does,
     * without giving the mesh back.
     * @param inputs - The model file and whether it starts hidden
     * @group load
     * @shortname asset
     * @example
     * ```typescript
     * const file = await bitbybit.asset.getFile({ fileName: "chair.glb" });
     * await bitbybit.babylon.io.loadAssetIntoSceneNoReturn({ assetFile: file, hidden: false });
     * ```
     */
    async loadAssetIntoSceneNoReturn(inputs: Inputs.Asset.AssetFileDto): Promise<void> {
        const resolved = resolveDto(Inputs.Asset.AssetFileDto, inputs) as Resolved.Asset.AssetFileDto;
        await this.loadAssetIntoScene(resolved);
    }

    /**
     * Loads a glTF, glb, STL or OBJ model from a web address into the scene and gives back a
     * container mesh with the model's meshes as its children.
     *
     * `rootUrl` is the folder and `assetFile` the file in it, so textures beside the model resolve;
     * the server must allow cross-origin requests. The meshes are not pickable until
     * `bitbybit.babylon.mesh.setPickable` makes them so.
     * @param inputs - The folder URL, the file name and whether it starts hidden
     * @returns The container mesh holding the loaded model
     * @group load
     * @shortname asset from url
     * @drawable true
     * @example
     * ```typescript
     * const model = await bitbybit.babylon.io.loadAssetIntoSceneFromRootUrl({ rootUrl: "https://example.com/models/", assetFile: "chair.glb", hidden: false });
     * ```
     */
    async loadAssetIntoSceneFromRootUrl(inputs: Inputs.Asset.AssetFileByUrlDto): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.Asset.AssetFileByUrlDto, inputs) as Resolved.Asset.AssetFileByUrlDto;
        const type = resolved.assetFile.split(".").pop()!;

        if (this.supportedFileFormats.includes(type.toLocaleLowerCase())) {
            try {
                return await this.loadAsset("", resolved.rootUrl, resolved.assetFile, resolved.hidden);
            }
            catch (e) {
                throw new Error(String(e), { cause: e });
            }
        } else {
            throw Error(`Unsupported file format detected: ${type}`);
        }
    }
    /**
     * Loads a model from a web address into the scene, as `loadAssetIntoSceneFromRootUrl` does,
     * without giving the mesh back.
     * @param inputs - The folder URL, the file name and whether it starts hidden
     * @group load
     * @shortname asset from url
     * @example
     * ```typescript
     * await bitbybit.babylon.io.loadAssetIntoSceneFromRootUrlNoReturn({ rootUrl: "https://example.com/models/", assetFile: "chair.glb", hidden: false });
     * ```
     */
    async loadAssetIntoSceneFromRootUrlNoReturn(inputs: Inputs.Asset.AssetFileByUrlDto): Promise<void> {
        const resolved = resolveDto(Inputs.Asset.AssetFileByUrlDto, inputs) as Resolved.Asset.AssetFileByUrlDto;
        await this.loadAssetIntoSceneFromRootUrl(resolved);
    }
    /**
     * Loads a glb model held as bytes into the scene, such as the output of
     * `occt.io.convertStepToGltf`, and gives back a container mesh with the model's meshes as its
     * children.
     *
     * Like drawn meshes, the loaded ones are not pickable until `bitbybit.babylon.mesh.setPickable`
     * makes them so.
     * @param inputs - The glb bytes, a name for the model and whether it starts hidden
     * @returns The container mesh holding the loaded model
     * @group load
     * @shortname glb from array buffer
     * @drawable true
     * @example
     * ```typescript
     * const glb = await bitbybit.occt.io.convertStepToGltf({ stepData: file, meshPrecision: 0.005, meshAngle: 0.5, meshRelative: true, internalVerticesMode: true, controlSurfaceDeflection: false });
     * const model = await bitbybit.babylon.io.loadGlbFromArrayBuffer({ glbData: glb, fileName: "part.glb", hidden: false });
     * ```
     */
    async loadGlbFromArrayBuffer(inputs: Inputs.Asset.AssetGlbDataDto): Promise<BABYLON.Mesh> {
        const resolved = resolveDto(Inputs.Asset.AssetGlbDataDto, inputs) as Resolved.Asset.AssetGlbDataDto;
        const buffer = resolved.glbData.buffer.slice(resolved.glbData.byteOffset, resolved.glbData.byteOffset + resolved.glbData.byteLength) as ArrayBuffer;
        const blob = new Blob([buffer], { type: "model/gltf-binary" });
        const file = new File([blob], resolved.fileName, { type: "model/gltf-binary" });
        return await this.loadAsset("", "", file, resolved.hidden);
    }

    /**
     * Loads a glb model held as bytes into the scene, as `loadGlbFromArrayBuffer` does, without
     * giving the mesh back.
     * @param inputs - The glb bytes, a name for the model and whether it starts hidden
     * @group load
     * @shortname glb from array buffer no return
     * @drawable true
     * @example
     * ```typescript
     * await bitbybit.babylon.io.loadGlbFromArrayBufferNoReturn({ glbData: glb, fileName: "part.glb", hidden: false });
     * ```
     */
    async loadGlbFromArrayBufferNoReturn(inputs: Inputs.Asset.AssetGlbDataDto): Promise<void> {
        const resolved = resolveDto(Inputs.Asset.AssetGlbDataDto, inputs) as Resolved.Asset.AssetGlbDataDto;
        await this.loadGlbFromArrayBuffer(resolved);
    }

    /**
     * Downloads the whole scene as a `.babylon` file, the engine's own JSON format that its editors
     * and loaders read back; the extension is added when missing.
     * @param inputs - The file name
     * @group export
     * @shortname babylon scene
     * @example
     * ```typescript
     * bitbybit.babylon.io.exportBabylon({ fileName: "my-scene" });
     * ```
     */
    exportBabylon(inputs: Inputs.BabylonIO.ExportSceneDto): void {
        const resolved = resolveDto(Inputs.BabylonIO.ExportSceneDto, inputs) as Resolved.BabylonIO.ExportSceneDto;
        const metadata = this.context.scene.metadata;
        this.context.scene.metadata = undefined;
        if (this.objectUrl) {
            window.URL.revokeObjectURL(this.objectUrl);
        }

        let strScene: string;
        try {
            strScene = JSON.stringify(BABYLON.SceneSerializer.Serialize(this.context.scene));
        } finally {
            this.context.scene.metadata = metadata;
        }

        let filename = resolved.fileName;
        if (filename.length <= BABYLON_EXTENSION.length || !filename.toLowerCase().endsWith(BABYLON_EXTENSION)) {
            filename += BABYLON_EXTENSION;
        }

        const blob = new Blob([strScene], { type: "octet/stream" });

        this.objectUrl = (window.webkitURL || window.URL).createObjectURL(blob);

        const fileLink = document.createElement("a");
        fileLink.href = this.objectUrl;
        fileLink.target = "_self";
        fileLink.download = filename;
        fileLink.click();
        fileLink.remove();
    }

    /**
     * Downloads the whole scene as a glb file, the binary glTF that most 3D tools and web viewers
     * read; `discardSkyboxAndGrid` leaves out the skybox and ground this library adds. Given the
     * `unit` the scene is modelled in, the file is in metres, glTF's own unit. Back faces of
     * two-sided shapes are left out.
     * @param inputs - The file name, whether to leave out the skybox and ground, and the unit
     * @group export
     * @shortname gltf scene
     * @example
     * ```typescript
     * bitbybit.babylon.io.exportGLB({ fileName: "my-scene", discardSkyboxAndGrid: true });
     * ```
     */
    exportGLB(inputs: Inputs.BabylonIO.ExportSceneGlbDto): void {
        const resolved = resolveDto(Inputs.BabylonIO.ExportSceneGlbDto, inputs) as Resolved.BabylonIO.ExportSceneGlbDto;
        const options = this.glbExportOptions(resolved.discardSkyboxAndGrid === true, false);
        const scale = this.metresPer(resolved.unit);
        SERIALIZERS.GLTF2Export.GLBAsync(this.context.scene, resolved.fileName, options)
            .then(async (glb) => {
                if (scale !== 1) {
                    const name = this.glbFileNameOf(glb);
                    const file = glb.files[name];
                    if (file instanceof Blob) {
                        glb.files[name] = new Blob([this.scaled(new Uint8Array(await file.arrayBuffer()), scale)], { type: file.type });
                    }
                }
                glb.downloadFiles();
            })
            .catch((error: unknown) => console.error(`Failed to export the scene to ${resolved.fileName}:`, error));
    }

    /**
     * Writes the whole scene, or chosen nodes, as glb bytes without downloading anything, to save,
     * send on or load back with `loadGlbFromArrayBuffer`.
     *
     * Every ancestor of a chosen node is written too, so the geometry keeps its place, with the
     * meshes' materials as they are. With the scene's `unit`, the file is in metres. Back faces
     * are left out.
     * @param inputs - The nodes to write, whether to leave out the skybox and ground, whether to compress with Draco, and the unit
     * @returns The glb file as bytes
     * @group export
     * @shortname gltf scene bytes
     * @example
     * ```typescript
     * const glb = await bitbybit.babylon.io.exportGLBBytes({ nodes: [chair], discardSkyboxAndGrid: true, compressWithDraco: false });
     * const copy = await bitbybit.babylon.io.loadGlbFromArrayBuffer({ glbData: glb, fileName: "chair.glb", hidden: false });
     * ```
     */
    async exportGLBBytes(inputs: Inputs.BabylonIO.ExportSceneGlbBytesDto): Promise<Uint8Array> {
        const resolved = resolveDto(Inputs.BabylonIO.ExportSceneGlbBytesDto, inputs) as Resolved.BabylonIO.ExportSceneGlbBytesDto;
        const options = this.glbExportOptions(resolved.discardSkyboxAndGrid === true, resolved.compressWithDraco === true, resolved.nodes);
        const scale = this.metresPer(resolved.unit);
        const data = await SERIALIZERS.GLTF2Export.GLBAsync(this.context.scene, "scene", options);
        const file = data.files[this.glbFileNameOf(data)];
        if (!(file instanceof Blob)) {
            throw new Error("The glb export produced no file");
        }
        return this.scaled(new Uint8Array(await file.arrayBuffer()), scale);
    }

    private metresPer(unit: Inputs.Base.unitOfLengthEnum | undefined): number {
        return unit === undefined ? 1 : this.math.millimetresPerUnit({ unit }) / this.math.millimetresPerUnit({ unit: Inputs.Base.unitOfLengthEnum.metre });
    }

    private scaled(glb: Uint8Array<ArrayBuffer>, scale: number): Uint8Array<ArrayBuffer> {
        return scale === 1 ? glb : new Uint8Array(glbWithRootScale(glb, scale));
    }

    private glbFileNameOf(data: SERIALIZERS.GLTFData): string {
        return Object.keys(data.files).find((name) => name.toLowerCase().endsWith(".glb")) ?? "";
    }

    private glbExportOptions(discardSkyboxAndGrid: boolean, compressWithDraco: boolean, nodes?: BABYLON.Node[]): SERIALIZERS.IExportOptions {
        const options: SERIALIZERS.IExportOptions = {
            metadataSelector: (metadata: NodeMetadata | undefined) => metadata?.gltf?.extras,
            meshCompressionMethod: compressWithDraco ? "Draco" : "None",
        };
        const isSceneFurniture = (node: BABYLON.Node): boolean => node.name === "bitbybit-hdrSkyBox" || node.name.includes("bitbybit-ground");
        const included = nodes === undefined ? undefined : this.withAncestors(nodes);
        options.shouldExportNode = (node: BABYLON.Node) =>
            (included === undefined || included.has(node)) && !(discardSkyboxAndGrid && isSceneFurniture(node)) && !isBackFace(node) && !isDrawnByControls(node);
        return options;
    }

    private withAncestors(nodes: BABYLON.Node[]): Set<BABYLON.Node> {
        const included = new Set<BABYLON.Node>();
        for (const node of nodes) {
            let current: BABYLON.Node | null = node;
            while (current !== null && !included.has(current)) {
                included.add(current);
                current = current.parent;
            }
        }
        return included;
    }

    /**
     * Downloads a mesh and its visible child meshes as one STL file, the plain triangle format 3D
     * printers take; lines are left out, and so is the back face of a shape drawn two-sided, so
     * every wall is written once.
     * @param inputs - The mesh and the file name
     * @returns An empty object once the download has started
     * @group export
     * @shortname babylon mesh to stl
     * @example
     * ```typescript
     * await bitbybit.babylon.io.exportMeshToStl({ mesh, fileName: "part" });
     * ```
     */
    async exportMeshToStl(inputs: Inputs.BabylonIO.ExportMeshToStlDto): Promise<any> {
        const resolved = resolveDto(Inputs.BabylonIO.ExportMeshToStlDto, inputs) as Resolved.BabylonIO.ExportMeshToStlDto;
        const allChildren = resolved.mesh.getChildMeshes();
        let childrenMeshes: BABYLON.Mesh[] = [];
        if (allChildren && allChildren.length > 0) {
            childrenMeshes = allChildren.filter(s => !(s instanceof BABYLON.LinesMesh || s instanceof BABYLON.GreasedLineMesh)) as BABYLON.Mesh[];
        }
        let meshes: BABYLON.Mesh[] = [resolved.mesh, ...childrenMeshes];
        meshes = meshes.filter(m => m.isVisible);
        this.downloadStl(meshes, resolved.fileName);
        return Promise.resolve({});
    }

    /**
     * Downloads several meshes, with their child meshes, as one STL file; lines and the back faces
     * of shapes drawn two-sided are left out.
     * @param inputs - The meshes and the file name
     * @returns An empty object once the download has started
     * @group export
     * @shortname babylon meshes to stl
     * @example
     * ```typescript
     * await bitbybit.babylon.io.exportMeshesToStl({ meshes: [meshA, meshB], fileName: "parts" });
     * ```
     */
    async exportMeshesToStl(inputs: Inputs.BabylonIO.ExportMeshesToStlDto): Promise<any> {
        const resolved = resolveDto(Inputs.BabylonIO.ExportMeshesToStlDto, inputs) as Resolved.BabylonIO.ExportMeshesToStlDto;
        const meshes: BABYLON.Mesh[] = [];
        resolved.meshes.forEach((mesh) => {
            const allChildren = mesh.getChildMeshes();
            let childrenMeshes: BABYLON.Mesh[] = [];
            if (allChildren && allChildren.length > 0) {
                childrenMeshes = allChildren.filter(s => !(s instanceof BABYLON.LinesMesh || s instanceof BABYLON.GreasedLineMesh)) as BABYLON.Mesh[];
            }
            meshes.push(mesh);
            if (childrenMeshes.length > 0) {
                meshes.push(...childrenMeshes);
            }
        });

        this.downloadStl(meshes, resolved.fileName);
        return Promise.resolve({});
    }

    private downloadStl(meshes: BABYLON.Mesh[], fileName: string): void {
        const fronts = meshes.filter(mesh => !isBackFace(mesh));
        const coordinateSystem = this.context.settings.coordinateSystem;
        if (coordinateSystem === undefined) {
            SERIALIZERS.STLExport.CreateSTL(fronts, true, fileName, true, true, true);
            return;
        }
        const file = stlFileOf(fronts, this.context.scene.useRightHandedSystem, coordinateSystem);
        BABYLON.Tools.Download(new Blob([file], { type: "application/octet-stream" }), `${fileName}.stl`);
    }

    private async loadAsset(_meshNames: string, rootUrl: string, fileOrName: string | File, importHidden: boolean): Promise<BABYLON.Mesh> {
        const res = await BABYLON.SceneLoader.ImportMeshAsync("", rootUrl, fileOrName, this.context.scene);
        const name = typeof fileOrName === "string" ? fileOrName : fileOrName.name;
        if (name.toLowerCase().endsWith(".stl") && this.context.settings.coordinateSystem === BaseInputs.Base.coordinateSystemEnum.rightHanded) {
            res.meshes.forEach(stlMeshInSceneAxes);
        }
        const sgs = this.context.scene.metadata.shadowGenerators as BABYLON.ShadowGenerator[];
        const container = new BABYLON.Mesh(uniqueName("ImportedMeshContainer"), this.context.scene);
        [...res.meshes, ...res.transformNodes]
            .filter(node => node.parent === null)
            .forEach(node => { node.parent = container; });
        container.getChildMeshes().forEach(mesh => {
            mesh.isPickable = false;
            if (importHidden) {
                mesh.isVisible = false;
            }
            if (sgs.length > 0) {
                receiveShadowsWhereSupported(mesh);
                sgs.forEach(sg => sg.addShadowCaster(mesh, false));
            }
        });
        return container;
    }

}
