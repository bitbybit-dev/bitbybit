import type { SceneControlsOptions, SceneValueChange, SceneValueInfos } from "@bitbybit-dev/core";
import type * as pc from "playcanvas";
import type { PlayCanvasOrbitCameraController } from "./playcanvas-scene-helper-inputs";

/**
 * Anything that turns a camera around a point and lets that point be set, as the `CameraControls`
 * script of PlayCanvas does.
 * @beta Fields may be added.
 */
export interface PlayCanvasOrbit {
    /** The point the camera turns around. Setting it takes over the camera's new place. */
    focusPoint: pc.Vec3;
}

/**
 * What `sceneControls.create` needs to put controls into a PlayCanvas scene: where the values live, the
 * camera, and how the controls look and behave.
 * @beta Settings may still change.
 */
export interface PlayCanvasSceneControlsOptions extends SceneControlsOptions {
    /** The entity with the camera the visitor looks through. */
    camera: pc.Entity;
    /** The element the camera's picture fills; the canvas of the application when left out. For a camera that is drawn in a part of the canvas, give an element that covers just that part. */
    canvas?: HTMLElement | undefined;
    /** What turns the camera, such as the `CameraControls` script or the orbit camera of this library. It needs to know when the camera flies to a part. */
    orbit?: PlayCanvasOrbit | Pick<PlayCanvasOrbitCameraController, "orbitCamera"> | null | undefined;
}

/**
 * What `sceneControls.createValues` makes a store of values from.
 * @beta Settings may still change.
 */
export interface PlayCanvasSceneValuesOptions {
    /** The values to start with, each with its limits, by name. */
    values: SceneValueInfos;
    /** Called after every change, whoever made it. Return a promise that settles once the model shows the value, and no newer value is sent before that; only the final one goes out after five seconds at the latest. */
    onChange?: ((change: SceneValueChange) => void | Promise<void>) | undefined;
}
