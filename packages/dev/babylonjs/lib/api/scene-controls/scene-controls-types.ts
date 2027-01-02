import type * as BABYLON from "@babylonjs/core";

export interface ShellPiece {
    readonly source: BABYLON.AbstractMesh;
    readonly copy: BABYLON.Mesh;
}

export type FacePredicate = (p0: BABYLON.Vector3, p1: BABYLON.Vector3, p2: BABYLON.Vector3, ray: BABYLON.Ray) => boolean;

export interface FollowedMesh {
    readonly mesh: BABYLON.TransformNode;
    readonly offset: BABYLON.Vector3;
}
