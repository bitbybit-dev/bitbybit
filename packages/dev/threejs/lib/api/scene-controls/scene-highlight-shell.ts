import type { SceneHighlight } from "@bitbybit-dev/core";
import { rimDirectionsOf, rimPositionsOf } from "@bitbybit-dev/core/lib/api/scene-controls/scene-rim";
import * as THREEJS from "three";
import type { ShellPiece } from "./scene-controls-types";
import { HIGHLIGHT_ORDER, MORPH_DIGITS, NUMBERS_PER_POINT, RIM_CHANGE, TOWARDS_CAMERA } from "./scene-controls.constants";
import { isBatched, isInstanced, isSkinned, markAsOurs } from "./scene-objects";

const plainNumbers = (attribute: THREEJS.BufferAttribute | THREEJS.InterleavedBufferAttribute): Float32Array => {
    const numbers = new Float32Array(attribute.count * NUMBERS_PER_POINT);
    for (let index = 0; index < attribute.count; index++) {
        numbers.set([attribute.getX(index), attribute.getY(index), attribute.getZ(index)], index * NUMBERS_PER_POINT);
    }
    return numbers;
};

function morphedPoints(mesh: THREEJS.Mesh, count: number): Float32Array {
    const numbers = new Float32Array(count * NUMBERS_PER_POINT);
    const point = new THREEJS.Vector3();
    for (let index = 0; index < count; index++) {
        THREEJS.Mesh.prototype.getVertexPosition.call(mesh, index, point).toArray(numbers, index * NUMBERS_PER_POINT);
    }
    return numbers;
}

const morphOf = ({ morphTargetInfluences = [] }: THREEJS.Mesh): string => morphTargetInfluences.map((influence) => influence.toFixed(MORPH_DIGITS)).join("/");

function widestScaleOf(mesh: THREEJS.Mesh): number {
    const own = mesh.matrixWorld.getMaxScaleOnAxis();
    if (!isInstanced(mesh)) {
        return Math.max(Number.MIN_VALUE, own);
    }
    const matrix = new THREEJS.Matrix4();
    let widest = 0;
    for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix);
        widest = Math.max(widest, matrix.getMaxScaleOnAxis());
    }
    return Math.max(Number.MIN_VALUE, own * (widest || 1));
}

function rimGeometryOf(mesh: THREEJS.Mesh, width: number): THREEJS.BufferGeometry | undefined {
    const { geometry } = mesh;
    const { position, normal, skinIndex, skinWeight } = geometry.attributes;
    if (!position || !normal) {
        return undefined;
    }
    const points = morphedPoints(mesh, position.count);
    const rim = new THREEJS.BufferGeometry();
    rim.setAttribute("position", new THREEJS.BufferAttribute(rimPositionsOf(points, rimDirectionsOf(points, plainNumbers(normal)), width), NUMBERS_PER_POINT));
    rim.setIndex(geometry.index?.clone() ?? null);
    if (skinIndex && skinWeight) {
        rim.setAttribute("skinIndex", skinIndex.clone());
        rim.setAttribute("skinWeight", skinWeight.clone());
    }
    rim.setDrawRange(geometry.drawRange.start, geometry.drawRange.count);
    return rim;
}

function copyOf(mesh: THREEJS.Mesh, geometry: THREEJS.BufferGeometry, material: THREEJS.Material): THREEJS.Mesh {
    if (isSkinned(mesh)) {
        const copy = new THREEJS.SkinnedMesh(geometry, material);
        copy.bindMode = mesh.bindMode;
        copy.skeleton = mesh.skeleton;
        copy.bindMatrix.copy(mesh.bindMatrix);
        copy.bindMatrixInverse.copy(mesh.bindMatrixInverse);
        return copy;
    }
    if (isInstanced(mesh)) {
        const copy = new THREEJS.InstancedMesh(geometry, material, 0);
        copy.instanceMatrix = new THREEJS.InstancedBufferAttribute(mesh.instanceMatrix.array, mesh.instanceMatrix.itemSize);
        return copy;
    }
    return new THREEJS.Mesh(geometry, material);
}

const isOutgrown = ({ source, copy }: ShellPiece): boolean => isInstanced(source) && isInstanced(copy) && source.instanceMatrix.array !== copy.instanceMatrix.array;

export class SceneHighlightShell {
    private readonly material: THREEJS.MeshBasicMaterial;
    private pieces: ShellPiece[] = [];
    private made = "";
    private width = 0;

    constructor(readonly rim: boolean, private readonly parent: THREEJS.Object3D, private readonly brightness: THREEJS.Color) {
        this.material = new THREEJS.MeshBasicMaterial({
            transparent: true, depthWrite: false, toneMapped: false, fog: false, forceSinglePass: true,
            ...(rim ? { side: THREEJS.BackSide } : { polygonOffset: true, polygonOffsetFactor: TOWARDS_CAMERA, polygonOffsetUnits: TOWARDS_CAMERA }),
        });
    }

    show(meshes: readonly THREEJS.Mesh[], { color, strength, width }: SceneHighlight): void {
        this.material.color.set(color).multiply(this.brightness);
        this.material.opacity = Math.min(1, strength);
        const sources = meshes.filter((mesh) => !isBatched(mesh));
        const wanted = sources.map((mesh) => `${mesh.id}/${mesh.geometry.id}/${this.rim ? morphOf(mesh) : ""}`).join();
        if (wanted !== this.made || this.pieces.some(isOutgrown) || (this.rim && Math.abs(width - this.width) > RIM_CHANGE * this.width)) {
            this.made = wanted;
            this.width = width;
            this.build(sources);
        }
        for (const { source, copy } of this.pieces) {
            source.updateWorldMatrix(true, false);
            copy.matrixWorld.copy(source.matrixWorld);
            if (isInstanced(copy) && isInstanced(source)) {
                copy.count = source.count;
                copy.instanceMatrix.version = source.instanceMatrix.version;
            }
            if (source.morphTargetInfluences && !this.rim) {
                copy.morphTargetInfluences = source.morphTargetInfluences;
            }
        }
    }

    dispose(): void {
        this.clear();
        this.material.dispose();
    }

    private build(sources: readonly THREEJS.Mesh[]): void {
        this.clear();
        this.pieces = sources.flatMap((source) => {
            source.updateWorldMatrix(true, false);
            const geometry = this.rim ? rimGeometryOf(source, this.width / widestScaleOf(source)) : source.geometry;
            if (!geometry) {
                return [];
            }
            const copy = markAsOurs(copyOf(source, geometry, this.material), this.parent.layers);
            copy.renderOrder = HIGHLIGHT_ORDER;
            this.parent.add(copy);
            return [{ source, copy, own: this.rim }];
        });
    }

    private clear(): void {
        for (const { copy, own } of this.pieces) {
            copy.removeFromParent();
            if (isInstanced(copy)) {
                copy.dispose();
            }
            if (own) {
                copy.geometry.dispose();
            }
        }
        this.pieces = [];
    }
}
