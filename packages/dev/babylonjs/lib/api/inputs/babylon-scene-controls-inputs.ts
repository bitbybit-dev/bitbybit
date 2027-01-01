import type * as BABYLON from "@babylonjs/core";
import type { SceneControlsOptions, SceneValueChange, SceneValueInfos } from "@bitbybit-dev/core";

/**
 * What `sceneControls.create` needs to put controls into a BabylonJS scene: where the values live, and
 * how the controls look and behave.
 * @beta Settings may still change.
 */
export interface BabylonSceneControlsOptions extends SceneControlsOptions {
    /** The camera the visitor looks through; the active camera of the scene when left out. */
    camera?: BABYLON.Camera | undefined;
    /** The element the scene is drawn in; the canvas of the engine when left out. */
    canvas?: HTMLElement | undefined;
}

/**
 * What `sceneControls.createValues` makes a store of values from.
 * @beta Settings may still change.
 */
export interface BabylonSceneValuesOptions {
    /** The values to start with, each with its limits, by name. */
    values: SceneValueInfos;
    /** Called after every change, whoever made it. Return a promise that settles once the model shows the value, and no newer value is sent before that; only the final one goes out after five seconds at the latest. */
    onChange?: ((change: SceneValueChange) => void | Promise<void>) | undefined;
}
