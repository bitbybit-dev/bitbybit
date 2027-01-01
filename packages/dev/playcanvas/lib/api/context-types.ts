import type { PlayCanvasSceneControlsOptions } from "./inputs/playcanvas-scene-controls-inputs";

/**
 * What the visitor looks through: the entity with the camera, the element its picture fills, and what
 * turns the camera.
 * @beta Fields may be added.
 */
export type SceneView = Pick<PlayCanvasSceneControlsOptions, "camera" | "canvas" | "orbit">;
