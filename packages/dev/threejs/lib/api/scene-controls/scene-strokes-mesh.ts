import type { SceneStrokeBuffers, SceneStrokeLayer, SceneStrokeMesh } from "@bitbybit-dev/core";
import * as THREEJS from "three";
import { BEHIND_OBJECTS, NUMBERS_PER_COLOR, NUMBERS_PER_POINT, STROKE_ORDER } from "./scene-controls.constants";
import { leaveOutOfBounds, markAsOurs } from "./scene-objects";

const strokeMaterial = (change: THREEJS.MeshBasicMaterialParameters): THREEJS.MeshBasicMaterial => new THREEJS.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREEJS.DoubleSide, toneMapped: false, fog: false, forceSinglePass: true, ...change,
});

function sendUsed(attribute: THREEJS.BufferAttribute, count: number): void {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count);
    attribute.needsUpdate = true;
}

export class SceneStrokesMesh implements SceneStrokeMesh {
    private geometry = new THREEJS.BufferGeometry();
    private positions = new THREEJS.BufferAttribute(new Float32Array(), NUMBERS_PER_POINT);
    private colors = new THREEJS.BufferAttribute(new Float32Array(), NUMBERS_PER_COLOR);
    private indices = new THREEJS.BufferAttribute(new Uint32Array(), 1);
    private readonly meshes: THREEJS.Mesh<THREEJS.BufferGeometry, THREEJS.MeshBasicMaterial>[];

    constructor(layer: SceneStrokeLayer, parent: THREEJS.Object3D, brightness: THREEJS.Color) {
        const materials = layer === "surface"
            ? [strokeMaterial({}), strokeMaterial({ depthFunc: THREEJS.GreaterDepth, opacity: BEHIND_OBJECTS })]
            : [strokeMaterial({ depthTest: false })];
        this.meshes = materials.map((material) => {
            material.color = brightness;
            const mesh = markAsOurs(new THREEJS.Mesh(this.geometry, material), parent.layers);
            mesh.renderOrder = STROKE_ORDER[layer];
            mesh.visible = false;
            return mesh;
        });
        parent.add(...this.meshes);
    }

    show({ positions, colors, indices, vertexCount, indexCount }: SceneStrokeBuffers): void {
        this.meshes.forEach((mesh) => { mesh.visible = indexCount > 0; });
        if (indexCount === 0) {
            return;
        }
        if (positions !== this.positions.array || colors !== this.colors.array || indices !== this.indices.array) {
            this.take(positions, colors, indices);
        }
        sendUsed(this.positions, vertexCount * NUMBERS_PER_POINT);
        sendUsed(this.colors, vertexCount * NUMBERS_PER_COLOR);
        sendUsed(this.indices, indexCount);
        this.geometry.setDrawRange(0, indexCount);
    }

    dispose(): void {
        this.geometry.dispose();
        for (const mesh of this.meshes) {
            mesh.material.dispose();
            mesh.removeFromParent();
        }
    }

    private take(positions: Float32Array, colors: Float32Array, indices: Uint32Array): void {
        this.geometry.dispose();
        this.positions = new THREEJS.BufferAttribute(positions, NUMBERS_PER_POINT).setUsage(THREEJS.DynamicDrawUsage);
        this.colors = new THREEJS.BufferAttribute(colors, NUMBERS_PER_COLOR).setUsage(THREEJS.DynamicDrawUsage);
        this.indices = new THREEJS.BufferAttribute(indices, 1).setUsage(THREEJS.DynamicDrawUsage);
        this.geometry = leaveOutOfBounds(new THREEJS.BufferGeometry());
        this.geometry.setAttribute("position", this.positions);
        this.geometry.setAttribute("color", this.colors);
        this.geometry.setIndex(this.indices);
        this.meshes.forEach((mesh) => { mesh.geometry = this.geometry; });
    }
}
