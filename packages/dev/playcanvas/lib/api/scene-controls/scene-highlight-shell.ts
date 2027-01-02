import type { SceneHighlight } from "@bitbybit-dev/core";
import { rimDirectionsOf, rimPositionsOf } from "@bitbybit-dev/core/lib/api/scene-controls/scene-rim";
import * as pc from "playcanvas";
import type { DrawnInstance, ShellPiece } from "./scene-controls-types";
import { BONES, CORNERS, HIGHLIGHT_ORDER, NUMBERS_PER_POINT, RIM_CHANGE, TOWARDS_CAMERA } from "./scene-controls.constants";
import { eachPlacement } from "./scene-objects";
import type { SceneOwnLayer } from "./scene-own-layer";
import type { ScenePaints } from "./scene-paints";
import { plainNumbers, trianglesOf, vertexNumbersOf } from "./scene-vertices";

function widestScaleOf(instance: DrawnInstance): number {
    let widest = 0;
    eachPlacement(instance, (placement) => {
        const { x, y, z } = placement.getScale();
        widest = Math.max(widest, x, y, z);
    });
    return widest || 1;
}

const turnedOver = (indices: Uint32Array): Uint32Array =>
    Uint32Array.from(indices, (_, at) => indices[at - at % CORNERS + CORNERS - 1 - at % CORNERS]!);

function rimMeshOf({ mesh, material, skinInstance }: DrawnInstance, width: number): pc.Mesh | undefined {
    const positions = vertexNumbersOf(mesh, pc.SEMANTIC_POSITION);
    const normals = vertexNumbersOf(mesh, pc.SEMANTIC_NORMAL);
    const indices = trianglesOf(mesh);
    if (!positions || !normals || !indices) {
        return undefined;
    }
    const count = mesh.vertexBuffer.numVertices;
    const points = plainNumbers(positions, count);
    const start = mesh.primitive[0]?.baseVertex ?? 0;
    const rim = new pc.Mesh(mesh.device);
    rim.setPositions(rimPositionsOf(points, rimDirectionsOf(points, plainNumbers(normals, count)), width), NUMBERS_PER_POINT);
    for (const semantic of skinInstance ? BONES : []) {
        const numbers = vertexNumbersOf(mesh, semantic);
        if (numbers) {
            const values = plainNumbers(numbers, count);
            rim.setVertexStream(semantic, semantic === pc.SEMANTIC_BLENDINDICES ? Uint16Array.from(values) : values, numbers.components, count, semantic === pc.SEMANTIC_BLENDINDICES ? pc.TYPE_UINT16 : pc.TYPE_FLOAT32);
        }
    }
    const facing = Uint32Array.from(indices, (index) => index + start);
    rim.setIndices(material?.frontFace === pc.FRONTFACE_CW ? turnedOver(facing) : facing);
    rim.update();
    rim.morph = mesh.morph;
    return rim;
}

function copyOf(source: DrawnInstance, mesh: pc.Mesh, material: pc.Material): pc.MeshInstance {
    const copy = new pc.MeshInstance(mesh, material, source.node);
    const { skinInstance } = source;
    copy.skinInstance = skinInstance;
    source.skinInstance = skinInstance;
    copy.morphInstance = source.morphInstance && mesh.morph ? new pc.MorphInstance(mesh.morph) : null;
    return copy;
}

function follow({ source, copy }: ShellPiece): void {
    const shared = source.instancingData?.vertexBuffer;
    if (shared) {
        if (copy.instancingData?.vertexBuffer !== shared) {
            copy.setInstancing(shared);
        }
        copy.instancingCount = source.instancingCount;
    }
    const { morphInstance } = source;
    morphInstance?.morph.targets.forEach((_, index) => {
        const weight = morphInstance.getWeight(index);
        if (weight !== copy.morphInstance?.getWeight(index)) {
            copy.morphInstance?.setWeight(index, weight);
        }
    });
}

export class SceneHighlightShell {
    private readonly material: pc.StandardMaterial;
    private pieces: ShellPiece[] = [];
    private made: pc.Mesh[] = [];
    private width = 0;

    constructor(readonly rim: boolean, private readonly layer: SceneOwnLayer, private readonly paints: ScenePaints) {
        this.material = paints.bright("highlight");
        if (rim) {
            this.material.cull = pc.CULLFACE_FRONT;
        } else {
            this.material.depthBias = TOWARDS_CAMERA;
            this.material.slopeDepthBias = TOWARDS_CAMERA;
        }
    }

    show(sources: readonly DrawnInstance[], { color, strength, width }: SceneHighlight): void {
        this.material.emissive.fromString(color);
        this.material.opacity = Math.min(1, strength);
        this.material.update();
        const isMade = sources.length === this.made.length && sources.every(({ mesh }, index) => mesh === this.made[index]);
        const isOther = this.pieces.some(({ source }) => !sources.includes(source));
        if (!isMade || isOther || (this.rim && Math.abs(width - this.width) > RIM_CHANGE * this.width)) {
            this.made = sources.map(({ mesh }) => mesh);
            this.width = width;
            this.build(sources);
        }
        this.pieces.forEach(follow);
    }

    dispose(): void {
        this.clear();
        this.paints.free(this.material);
    }

    private build(sources: readonly DrawnInstance[]): void {
        this.clear();
        this.pieces = sources.flatMap((source) => {
            const mesh = this.rim ? rimMeshOf(source, this.width / widestScaleOf(source)) : source.mesh;
            return mesh ? [{ source, copy: this.layer.add(copyOf(source, mesh, this.material), HIGHLIGHT_ORDER) }] : [];
        });
    }

    private clear(): void {
        for (const { copy } of this.pieces) {
            copy.skinInstance = null;
            this.layer.remove(copy);
        }
        this.pieces = [];
    }
}
