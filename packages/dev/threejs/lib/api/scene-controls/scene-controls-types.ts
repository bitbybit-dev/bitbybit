import type * as THREEJS from "three";
import type { ThreeJSSceneControlsOptions } from "../inputs/threejs-scene-controls-inputs";

export type Marked<T> = Partial<T>;

export type Orbit = NonNullable<ThreeJSSceneControlsOptions["orbit"]>;

export type RenderHook = THREEJS.Scene["onBeforeRender"];

export type RenderMoment = "onBeforeRender" | "onAfterRender";

export interface HookLink {
    before: RenderHook;
    own: PropertyDescriptor | undefined;
}

export interface SceneHeadset {
    readonly isPresenting: boolean;
    getCamera(): THREEJS.Camera;
}

export type SceneTone = Pick<THREEJS.WebGLRenderer, "toneMapping" | "toneMappingExposure">;

export interface SceneRenderer extends SceneTone, Pick<THREEJS.WebGLRenderer, "getClearAlpha" | "getClearColor"> {
    readonly xr: SceneHeadset;
}

export interface ShellPiece {
    readonly source: THREEJS.Mesh;
    readonly copy: THREEJS.Mesh;
    readonly own: boolean;
}

export interface MeasuredMesh {
    readonly box: THREEJS.Box3;
    readonly shape: string;
    readonly at: number;
}
