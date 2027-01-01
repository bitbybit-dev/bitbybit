import type { SceneCameraPlace } from "@bitbybit-dev/core";
import * as THREEJS from "three";
import type { Orbit } from "./scene-controls-types";

function standAt(camera: THREEJS.Camera, eye: SceneCameraPlace["eye"]): void {
    camera.position.set(...eye);
    camera.parent?.updateWorldMatrix(true, false);
    camera.parent?.worldToLocal(camera.position);
}

export function orbitTarget(orbit: Orbit): THREEJS.Vector3 {
    return "orbitCamera" in orbit ? orbit.orbitCamera.pivotPoint : orbit.target;
}

export function moveOrbit(orbit: Orbit, camera: THREEJS.Camera, { eye, target }: SceneCameraPlace): void {
    if ("orbitCamera" in orbit) {
        orbit.orbitCamera.resetAndLookAtPoint(new THREEJS.Vector3(...eye), new THREEJS.Vector3(...target));
    } else {
        standAt(camera, eye);
        orbit.target.set(...target);
        orbit.update();
    }
}

export function moveAlone(camera: THREEJS.Camera, { eye, target }: SceneCameraPlace): void {
    standAt(camera, eye);
    camera.lookAt(...target);
}
