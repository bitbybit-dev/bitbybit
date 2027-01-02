import * as BABYLON from "@babylonjs/core";
import type { SceneHighlight } from "@bitbybit-dev/core";
import { rimDirectionsOf, rimPositionsOf } from "@bitbybit-dev/core/lib/api/scene-controls/scene-rim";
import type { ShellPiece } from "./scene-controls-types";
import { HIGHLIGHT_ORDER, NUMBERS_PER_MATRIX, RIM_CHANGE, TOWARDS_CAMERA } from "./scene-controls.constants";
import type { ScenePaints } from "./scene-materials";
import type { SceneOwnMeshes } from "./scene-objects";
import { geometryMeshOf } from "./scene-objects";

const widestScaleOf = (matrix: BABYLON.Matrix): number => {
    const scaling = new BABYLON.Vector3();
    matrix.decompose(scaling);
    return Math.max(Number.MIN_VALUE, Math.abs(scaling.x), Math.abs(scaling.y), Math.abs(scaling.z));
};

const widestCopyOf = (shape: BABYLON.Mesh): number => (shape.thinInstanceCount > 0 ? Math.max(...shape.thinInstanceGetWorldMatrices().map(widestScaleOf)) : 1);

const morphOf = ({ morphTargetManager: morph }: BABYLON.AbstractMesh): string => (morph ? Array.from({ length: morph.numTargets }, (_, index) => morph.getTarget(index).influence.toFixed(2)).join("/") : "");

function giveShape(copy: BABYLON.Mesh, shape: BABYLON.Mesh, rimWidth: number): boolean {
    const positions = shape.getPositionData(false, true);
    const normals = shape.getNormalsData(false, true);
    if (!positions || (rimWidth > 0 && !normals)) {
        return false;
    }
    copy.setVerticesData(BABYLON.VertexBuffer.PositionKind, normals && rimWidth > 0 ? rimPositionsOf(positions, rimDirectionsOf(positions, normals), rimWidth) : positions);
    for (const kind of [BABYLON.VertexBuffer.MatricesIndicesKind, BABYLON.VertexBuffer.MatricesWeightsKind]) {
        const bones = shape.getVerticesData(kind);
        if (bones) {
            copy.setVerticesData(kind, bones);
        }
    }
    copy.setIndices(shape.getIndices() ?? []);
    return true;
}

function shareShape(copy: BABYLON.Mesh, shape: BABYLON.Mesh): boolean {
    shape.geometry?.applyToMesh(copy);
    copy.useVertexColors = false;
    copy.morphTargetManager = shape.morphTargetManager;
    return true;
}

function giveCopies(copy: BABYLON.Mesh, shape: BABYLON.Mesh): void {
    if (shape.thinInstanceCount > 0) {
        const matrices = new Float32Array(shape.thinInstanceCount * NUMBERS_PER_MATRIX);
        shape.thinInstanceGetWorldMatrices().forEach((matrix, index) => { matrix.copyToArray(matrices, index * NUMBERS_PER_MATRIX); });
        copy.thinInstanceSetBuffer("matrix", matrices, NUMBERS_PER_MATRIX, true);
    }
}

export class SceneHighlightShell {
    private readonly material: BABYLON.StandardMaterial;
    private pieces: ShellPiece[] = [];
    private made = "";
    private width = 0;

    constructor(readonly rim: boolean, private readonly own: SceneOwnMeshes, private readonly paints: ScenePaints) {
        this.material = paints.make("highlight");
        this.material.backFaceCulling = true;
        if (rim) {
            this.material.cullBackFaces = false;
        } else {
            this.material.zOffset = TOWARDS_CAMERA;
            this.material.zOffsetUnits = TOWARDS_CAMERA;
        }
    }

    show(meshes: readonly BABYLON.AbstractMesh[], { color, strength, width }: SceneHighlight): void {
        this.material.emissiveColor = this.paints.lit(color);
        this.material.alpha = Math.min(1, strength);
        const wanted = meshes.map((mesh) => `${mesh.uniqueId}/${geometryMeshOf(mesh)?.geometry?.uniqueId ?? ""}/${this.rim ? morphOf(geometryMeshOf(mesh) ?? mesh) : ""}`).join();
        if (wanted !== this.made || (this.rim && Math.abs(width - this.width) > RIM_CHANGE * this.width)) {
            this.made = wanted;
            this.width = width;
            this.build(meshes);
        }
        for (const { source, copy } of this.pieces) {
            copy.freezeWorldMatrix(source.computeWorldMatrix(true));
        }
    }

    dispose(): void {
        this.clear();
        this.material.dispose();
    }

    private build(meshes: readonly BABYLON.AbstractMesh[]): void {
        this.clear();
        for (const source of meshes) {
            const shape = geometryMeshOf(source);
            if (shape?.geometry) {
                const copy = this.own.add("highlight", HIGHLIGHT_ORDER);
                this.pieces.push({ source, copy });
                const width = this.rim ? this.width / widestScaleOf(source.computeWorldMatrix(true)) / widestCopyOf(shape) : 0;
                const filled = this.rim || shape.thinInstanceCount > 0 ? giveShape(copy, shape, width) : shareShape(copy, shape);
                giveCopies(copy, shape);
                copy.sideOrientation = source.material?.sideOrientation ?? shape.sideOrientation;
                copy.skeleton = source.skeleton;
                copy.numBoneInfluencers = source.numBoneInfluencers;
                copy.material = this.material;
                copy.isVisible = filled;
            }
        }
    }

    private clear(): void {
        this.pieces.forEach(({ copy }) => { this.own.remove(copy); });
        this.pieces = [];
    }
}
