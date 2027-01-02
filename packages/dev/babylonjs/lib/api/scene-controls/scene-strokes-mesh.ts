import * as BABYLON from "@babylonjs/core";
import type { SceneStrokeBuffers, SceneStrokeLayer, SceneStrokeMesh } from "@bitbybit-dev/core";
import { BEHIND_OBJECTS, NUMBERS_PER_COLOR, NUMBERS_PER_POINT, STROKE_ORDER } from "./scene-controls.constants";
import type { ScenePaints } from "./scene-materials";
import type { SceneOwnMeshes } from "./scene-objects";

function materialsOf(layer: SceneStrokeLayer, paints: ScenePaints): BABYLON.StandardMaterial[] {
    const shown = paints.whole(paints.make(layer));
    if (layer !== "surface") {
        return [paints.inFront(shown)];
    }
    const hidden = paints.whole(paints.behind(paints.make("behind objects")));
    hidden.alpha = BEHIND_OBJECTS;
    return [shown, hidden];
}

export class SceneStrokesMesh implements SceneStrokeMesh {
    private geometry: BABYLON.Geometry | undefined;
    private positions: Float32Array | undefined;
    private colors: Float32Array | undefined;
    private indices: Uint32Array | undefined;
    private readonly meshes: BABYLON.Mesh[];

    constructor(layer: SceneStrokeLayer, private readonly own: SceneOwnMeshes, paints: ScenePaints) {
        this.meshes = materialsOf(layer, paints).map((material) => {
            const mesh = own.add(layer, STROKE_ORDER[layer]);
            mesh.material = material;
            mesh.useVertexColors = true;
            mesh.hasVertexAlpha = true;
            return mesh;
        });
    }

    show({ positions, colors, indices, vertexCount, indexCount }: SceneStrokeBuffers): void {
        this.meshes.forEach((mesh) => { mesh.isVisible = indexCount > 0; });
        if (indexCount === 0) {
            return;
        }
        if (positions !== this.positions || colors !== this.colors || indices !== this.indices) {
            this.take(positions, colors, indices);
        }
        this.send(BABYLON.VertexBuffer.PositionKind, positions, vertexCount * NUMBERS_PER_POINT);
        this.send(BABYLON.VertexBuffer.ColorKind, colors, vertexCount * NUMBERS_PER_COLOR);
        this.geometry?.updateIndices(indices, undefined, true);
        for (const { subMeshes: [part] } of this.meshes) {
            if (part) {
                part.verticesCount = vertexCount;
                part.indexCount = indexCount;
            }
        }
    }

    dispose(): void {
        for (const mesh of this.meshes) {
            mesh.material?.dispose();
            this.own.remove(mesh);
        }
        this.geometry?.dispose();
    }

    private send(kind: string, numbers: Float32Array, count: number): void {
        const room = this.geometry?.getVertexBuffer(kind)?.getBuffer();
        if (room) {
            this.own.scene.getEngine().updateDynamicVertexBuffer(room, numbers, 0, count * numbers.BYTES_PER_ELEMENT);
        }
    }

    private take(positions: Float32Array, colors: Float32Array, indices: Uint32Array): void {
        const before = this.geometry;
        const engine = this.own.scene.getEngine();
        const geometry = new BABYLON.Geometry(BABYLON.Geometry.RandomId(), this.own.scene);
        geometry.setVerticesBuffer(new BABYLON.VertexBuffer(engine, positions, BABYLON.VertexBuffer.PositionKind, true), positions.length / NUMBERS_PER_POINT);
        geometry.setVerticesBuffer(new BABYLON.VertexBuffer(engine, colors, BABYLON.VertexBuffer.ColorKind, true, false, NUMBERS_PER_COLOR));
        geometry.setIndices(indices, positions.length / NUMBERS_PER_POINT, true);
        this.meshes.forEach((mesh) => { geometry.applyToMesh(mesh); });
        before?.dispose();
        this.geometry = geometry;
        this.positions = positions;
        this.colors = colors;
        this.indices = indices;
    }
}
