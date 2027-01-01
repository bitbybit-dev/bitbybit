import type { SceneStrokeBuffers, SceneStrokeLayer, SceneStrokeMesh } from "@bitbybit-dev/core";
import * as pc from "playcanvas";
import { NUMBERS_PER_COLOR, NUMBERS_PER_POINT, OWN_NAME, STROKE_ORDER } from "./scene-controls.constants";
import type { SceneOwnLayer } from "./scene-own-layer";
import type { ScenePaints } from "./scene-paints";

export class SceneStrokesMesh implements SceneStrokeMesh {
    private readonly mesh: pc.Mesh;
    private readonly materials: pc.StandardMaterial[];
    private readonly instances: pc.MeshInstance[];
    private room = 0;

    constructor(kind: SceneStrokeLayer, device: pc.GraphicsDevice, private readonly layer: SceneOwnLayer, private readonly paints: ScenePaints) {
        this.mesh = new pc.Mesh(device);
        this.materials = kind === "surface" ? [this.paint(kind), paints.behind(this.paint(kind))] : [paints.inFront(this.paint(kind))];
        const node = new pc.GraphNode(`${OWN_NAME} ${kind}`);
        this.instances = this.materials.map((material) => {
            material.update();
            const instance = new pc.MeshInstance(this.mesh, material, node);
            instance.visible = false;
            return layer.add(instance, STROKE_ORDER[kind]);
        });
    }

    show({ positions, colors, indices, vertexCount, indexCount }: SceneStrokeBuffers): void {
        this.instances.forEach((instance) => { instance.visible = indexCount > 0; });
        if (indexCount === 0) {
            return;
        }
        const isLonger = positions.length + indices.length !== this.room;
        if (isLonger) {
            this.room = positions.length + indices.length;
            this.mesh.clear(true, true, positions.length / NUMBERS_PER_POINT, indices.length);
        }
        this.mesh.setPositions(positions, NUMBERS_PER_POINT, vertexCount);
        this.mesh.setColors(colors, NUMBERS_PER_COLOR, vertexCount);
        this.mesh.setIndices(indices, indexCount);
        this.mesh.update(pc.PRIMITIVE_TRIANGLES, false);
        if (isLonger) {
            this.instances.forEach((instance) => { instance.mesh = this.mesh; });
        }
    }

    dispose(): void {
        this.instances.forEach((instance) => { this.layer.remove(instance); });
        this.materials.forEach((material) => { this.paints.free(material); });
    }

    private paint(kind: SceneStrokeLayer): pc.StandardMaterial {
        const material = this.paints.bright(kind);
        material.emissiveVertexColor = true;
        material.opacityVertexColor = true;
        material.opacityVertexColorChannel = "a";
        return material;
    }
}
