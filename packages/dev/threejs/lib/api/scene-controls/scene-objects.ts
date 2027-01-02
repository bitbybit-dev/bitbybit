import type { SceneNode } from "@bitbybit-dev/core";
import * as THREEJS from "three";
import type { Marked, MeasuredMesh } from "./scene-controls-types";
import { MEASURED_FOR, SOLID_FROM } from "./scene-controls.constants";

export const isMesh = (node: object): node is THREEJS.Mesh => (node as Marked<THREEJS.Mesh>).isMesh === true && !("isLineSegments2" in node);

export const isInstanced = (mesh: THREEJS.Mesh): mesh is THREEJS.InstancedMesh => (mesh as Marked<THREEJS.InstancedMesh>).isInstancedMesh === true;

export const isSkinned = (mesh: THREEJS.Mesh): mesh is THREEJS.SkinnedMesh => (mesh as Marked<THREEJS.SkinnedMesh>).isSkinnedMesh === true;

export const isBatched = (mesh: THREEJS.Mesh): mesh is THREEJS.BatchedMesh => (mesh as Marked<THREEJS.BatchedMesh>).isBatchedMesh === true;

export const meshesAmong = (nodes: readonly SceneNode[]): THREEJS.Mesh[] => nodes.filter(isMesh);

const letsLightThrough = (material: THREEJS.Material): boolean => {
    const { transmission = 0 } = material as Marked<THREEJS.MeshPhysicalMaterial>;
    const shadowOnly = (material as Marked<THREEJS.ShadowMaterial>).isShadowMaterial === true;
    return shadowOnly || !material.visible || !material.colorWrite || transmission >= SOLID_FROM || (material.transparent && material.opacity < SOLID_FROM);
};

export const isSeeThrough = ({ material }: THREEJS.Mesh): boolean => (Array.isArray(material) ? material.every(letsLightThrough) : letsLightThrough(material));

const measured = new WeakMap<THREEJS.Mesh, MeasuredMesh>();

function measureAnew(mesh: THREEJS.InstancedMesh | THREEJS.SkinnedMesh | THREEJS.BatchedMesh): THREEJS.Box3 {
    const theirs = mesh.boundingBox;
    mesh.boundingBox = null;
    mesh.computeBoundingBox();
    const { boundingBox } = mesh as Marked<THREEJS.InstancedMesh>;
    mesh.boundingBox = theirs;
    return boundingBox ?? new THREEJS.Box3();
}

function ownBoxOf(mesh: THREEJS.InstancedMesh | THREEJS.SkinnedMesh | THREEJS.BatchedMesh): THREEJS.Box3 {
    const now = performance.now();
    const shape = `${mesh.geometry.id}/${isInstanced(mesh) ? `${mesh.count}/${mesh.instanceMatrix.version}` : ""}`;
    const known = measured.get(mesh);
    if (known?.shape === shape && (isInstanced(mesh) || now - known.at < MEASURED_FOR)) {
        return known.box;
    }
    const box = measureAnew(mesh);
    measured.set(mesh, { box, shape, at: now });
    return box;
}

function plainBoxOf({ geometry }: THREEJS.Mesh): THREEJS.Box3 {
    if (!geometry.boundingBox) {
        geometry.computeBoundingBox();
    }
    return geometry.boundingBox ?? new THREEJS.Box3();
}

export function boxOf(mesh: THREEJS.Mesh): THREEJS.Box3 {
    const box = isInstanced(mesh) || isSkinned(mesh) || isBatched(mesh) ? ownBoxOf(mesh) : plainBoxOf(mesh);
    mesh.updateWorldMatrix(true, false);
    return box.clone().applyMatrix4(mesh.matrixWorld);
}

const roots = new WeakSet<THREEJS.Object3D>();

export const isDrawnByControls = (object: THREEJS.Object3D): boolean => roots.has(object);

export function newRoot(layers: THREEJS.Layers): THREEJS.Group {
    const root = markAsOurs(new THREEJS.Group(), layers);
    root.name = "scene controls";
    roots.add(root);
    return root;
}

export function joinPicture(root: THREEJS.Object3D, scene: THREEJS.Scene): void {
    if (root.parent !== scene) {
        root.parent = scene;
        scene.children.push(root);
    }
}

export function leavePicture(root: THREEJS.Object3D): void {
    const among = root.parent?.children;
    among?.splice(among.indexOf(root), 1);
    root.parent = null;
}

export function markAsOurs<T extends THREEJS.Object3D>(object: T, layers: THREEJS.Layers): T {
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
    object.frustumCulled = false;
    object.layers = layers;
    object.raycast = () => undefined;
    return object;
}

export function leaveOutOfBounds(geometry: THREEJS.BufferGeometry): THREEJS.BufferGeometry {
    geometry.boundingBox = new THREEJS.Box3();
    geometry.boundingSphere = new THREEJS.Sphere();
    return geometry;
}
