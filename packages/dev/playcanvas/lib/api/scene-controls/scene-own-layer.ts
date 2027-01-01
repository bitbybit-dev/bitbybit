import * as pc from "playcanvas";
import { OWN_NAME } from "./scene-controls.constants";

export class SceneOwnLayer {
    private readonly layer = new pc.Layer({ name: OWN_NAME, transparentSortMode: pc.SORTMODE_MANUAL });
    private composition: pc.LayerComposition | undefined;

    constructor(private readonly app: pc.AppBase, private readonly camera: pc.Entity) {
        this.follow();
    }

    follow(): void {
        const { layers } = this.app.scene;
        if (layers !== this.composition) {
            this.composition?.remove(this.layer);
            this.composition = layers;
            this.join(layers);
        }
        const { camera } = this.camera;
        if (camera && !camera.layers.includes(this.layer.id)) {
            this.setLayers(camera, [...camera.layers, this.layer.id]);
            if (camera.enabled && this.camera.enabled) {
                this.layer.addCamera(camera);
            }
        }
    }

    add(instance: pc.MeshInstance, order: number): pc.MeshInstance {
        instance.drawOrder = order;
        instance.cull = false;
        instance.pick = false;
        this.layer.addMeshInstances([instance], true);
        return instance;
    }

    remove(instance: pc.MeshInstance): void {
        this.layer.removeMeshInstances([instance], true);
        instance.destroy();
    }

    dispose(): void {
        const { camera } = this.camera;
        if (camera) {
            this.layer.removeCamera(camera);
            this.setLayers(camera, camera.layers.filter((id) => id !== this.layer.id));
        }
        this.composition?.remove(this.layer);
    }

    private setLayers(camera: pc.CameraComponent, layers: number[]): void {
        camera.camera.layers = layers;
        camera.fire("set:layers");
    }

    private join(layers: pc.LayerComposition): void {
        const last = layers.getLayerById(pc.LAYERID_IMMEDIATE);
        if (last) {
            layers.insertTransparent(this.layer, layers.getTransparentIndex(last));
        } else {
            layers.pushTransparent(this.layer);
        }
    }
}
