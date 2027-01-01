import type { SceneCameraPlace } from "@bitbybit-dev/core";
import * as pc from "playcanvas";
import type { Orbit } from "./scene-controls-types";

export function orbitTarget(orbit: Orbit): pc.Vec3 {
    return "orbitCamera" in orbit ? orbit.orbitCamera.pivotPoint : orbit.focusPoint;
}

export function moveCameraTo(camera: pc.Entity, orbit: Orbit | null | undefined, { eye, target }: SceneCameraPlace): void {
    const from = new pc.Vec3(...eye);
    const to = new pc.Vec3(...target);
    if (orbit && "orbitCamera" in orbit) {
        orbit.orbitCamera.resetAndLookAtPoint(from, to);
        return;
    }
    camera.setPosition(from);
    camera.lookAt(to);
    if (orbit) {
        orbit.focusPoint = to;
    }
}
