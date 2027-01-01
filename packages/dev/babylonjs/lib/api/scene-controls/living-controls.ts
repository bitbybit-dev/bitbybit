import type * as BABYLON from "@babylonjs/core";
import type { SceneControls, SceneControlsHost } from "@bitbybit-dev/core";

const living = new WeakMap<BABYLON.Scene, Map<SceneControlsHost, SceneControls>>();

function livingIn(scene: BABYLON.Scene): Map<SceneControlsHost, SceneControls> {
    const known = living.get(scene);
    if (known) {
        return known;
    }
    const all = new Map<SceneControlsHost, SceneControls>();
    living.set(scene, all);
    scene.onDisposeObservable.addOnce(() => { endControlsIn(scene); });
    return all;
}

export function keepUntilCleared(scene: BABYLON.Scene, host: SceneControlsHost, controls: SceneControls): void {
    livingIn(scene).set(host, controls);
}

export function forgetControls(scene: BABYLON.Scene, host: SceneControlsHost): void {
    living.get(scene)?.delete(host);
}

export function endControlsIn(scene: BABYLON.Scene): void {
    for (const controls of [...living.get(scene)?.values() ?? []]) {
        controls.dispose();
    }
}
