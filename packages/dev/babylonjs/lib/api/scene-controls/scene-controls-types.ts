import type * as BABYLON from "@babylonjs/core";

export interface ShellPiece {
    readonly source: BABYLON.AbstractMesh;
    readonly copy: BABYLON.Mesh;
}

export interface FollowedMesh {
    readonly mesh: BABYLON.TransformNode;
    readonly offset: BABYLON.Vector3;
}
