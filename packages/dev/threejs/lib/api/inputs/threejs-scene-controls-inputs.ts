import type { SceneControlsOptions, SceneValueChange, SceneValueInfos } from "@bitbybit-dev/core";
import type * as THREEJS from "three";
import type { OrbitCameraController } from "./threejs-camera-inputs";

/**
 * Anything that turns a camera around a point, as `OrbitControls` and `MapControls` of Three.js do.
 * @beta Fields may be added.
 */
export interface ThreeJSOrbit {
    /** The point the camera turns around. */
    readonly target: THREEJS.Vector3;
    /**
     * Takes over the camera's new place.
     * @returns Whatever the orbit gives back; it is not read
     */
    update(): unknown;
}

/**
 * What `sceneControls.create` needs to put controls into a Three.js scene: where the values live, the
 * camera and the canvas, and how the controls look and behave.
 * @beta Settings may still change.
 */
export interface ThreeJSSceneControlsOptions extends SceneControlsOptions {
    /** The camera the visitor looks through. */
    camera: THREEJS.PerspectiveCamera | THREEJS.OrthographicCamera;
    /** The element the camera's picture fills, usually `renderer.domElement`. For a camera that is drawn in a part of the canvas, give an element that covers just that part. */
    canvas: HTMLElement;
    /** What turns the camera, such as `OrbitControls` or the orbit camera of this library. It needs to know when the camera flies to a part. */
    orbit?: ThreeJSOrbit | OrbitCameraController | null | undefined;
}

/**
 * What `sceneControls.createValues` makes a store of values from.
 * @beta Settings may still change.
 */
export interface ThreeJSSceneValuesOptions {
    /** The values to start with, each with its limits, by name. */
    values: SceneValueInfos;
    /** Called after every change, whoever made it. Return a promise that settles once the model shows the value, and no newer value is sent before that; only the final one goes out after five seconds at the latest. */
    onChange?: ((change: SceneValueChange) => void | Promise<void>) | undefined;
}
