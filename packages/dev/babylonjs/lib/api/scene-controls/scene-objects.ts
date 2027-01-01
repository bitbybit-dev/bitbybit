import * as BABYLON from "@babylonjs/core";
import type { SceneNode } from "@bitbybit-dev/core";
import { EVERY_LAYER, OWN_GROUP, SOLID_FROM } from "./scene-controls.constants";

const LINES = ["LinesMesh", "InstancedLinesMesh", "GreasedLineMesh", "GreasedLineRibbonMesh"];

export const isMesh = (node: object): node is BABYLON.AbstractMesh => node instanceof BABYLON.AbstractMesh;

export const meshesAmong = (nodes: readonly SceneNode[]): BABYLON.AbstractMesh[] => nodes.filter(isMesh);

export const geometryMeshOf = (mesh: BABYLON.AbstractMesh): BABYLON.Mesh | undefined => {
    if (mesh instanceof BABYLON.InstancedMesh) {
        return mesh.sourceMesh;
    }
    return mesh instanceof BABYLON.Mesh ? mesh : undefined;
};

export const isShown = (mesh: BABYLON.AbstractMesh, camera: BABYLON.Camera | null): boolean => mesh.isVisible && mesh.visibility > 0 && mesh.isEnabled()
    && mesh.getTotalVertices() > 0 && !LINES.includes(mesh.getClassName()) && (!camera || (mesh.layerMask & camera.layerMask) !== 0);

const letsLightThrough = (material: BABYLON.Material): boolean => {
    if (material instanceof BABYLON.MultiMaterial) {
        return material.subMaterials.every((each) => each !== null && letsLightThrough(each));
    }
    const refracts = material instanceof BABYLON.PBRMaterial && material.subSurface.isRefractionEnabled && material.subSurface.refractionIntensity >= SOLID_FROM;
    const shadowOnly = material instanceof BABYLON.BackgroundMaterial && material.shadowOnly;
    return refracts || shadowOnly || material.disableColorWrite || material.alpha < SOLID_FROM;
};

export const isSeeThrough = (mesh: BABYLON.AbstractMesh): boolean => mesh.visibility < SOLID_FROM || (mesh.material !== null && letsLightThrough(mesh.material));

const drawnByControls = new WeakSet<BABYLON.Node>();

export const isDrawnByControls = (node: BABYLON.Node): boolean => drawnByControls.has(node);

export class SceneOwnMeshes {
    private readonly meshes = new Set<BABYLON.Mesh>();
    private readonly glows = new WeakSet<BABYLON.EffectLayer>();
    private mask = EVERY_LAYER;

    constructor(readonly scene: BABYLON.Scene) {
        BABYLON.RenderingManager.MAX_RENDERINGGROUPS = Math.max(BABYLON.RenderingManager.MAX_RENDERINGGROUPS, OWN_GROUP + 1);
        scene.setRenderingAutoClearDepthStencil(OWN_GROUP, false);
    }

    add(name: string, order: number): BABYLON.Mesh {
        const mesh = new BABYLON.Mesh(`scene controls ${name}`, this.scene);
        mesh.doNotSerialize = true;
        mesh.isPickable = false;
        mesh.applyFog = false;
        mesh.receiveShadows = false;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.infiniteDistance = true;
        mesh.layerMask = this.mask;
        mesh.renderingGroupId = OWN_GROUP;
        mesh.alphaIndex = order;
        mesh.isVisible = false;
        mesh.freezeWorldMatrix(BABYLON.Matrix.Identity());
        this.meshes.add(mesh);
        drawnByControls.add(mesh);
        this.glowLayers().forEach((layer) => { layer.addExcludedMesh(mesh); });
        return mesh;
    }

    remove(mesh: BABYLON.Mesh): void {
        this.meshes.delete(mesh);
        this.glowLayers().forEach((layer) => { layer.removeExcludedMesh(mesh); });
        mesh.dispose(false, false);
    }

    showOn(layers: number): void {
        if (layers !== this.mask) {
            this.mask = layers;
            this.meshes.forEach((mesh) => { mesh.layerMask = layers; });
        }
    }

    keepFromGlowing(): void {
        for (const layer of this.glowLayers()) {
            if (!this.glows.has(layer)) {
                this.glows.add(layer);
                this.meshes.forEach((mesh) => { layer.addExcludedMesh(mesh); });
            }
        }
    }

    private glowLayers(): BABYLON.GlowLayer[] {
        const { effectLayers = [] } = this.scene as Partial<BABYLON.Scene>;
        return effectLayers.filter((layer) => layer instanceof BABYLON.GlowLayer);
    }
}
