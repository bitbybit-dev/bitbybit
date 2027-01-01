import * as pc from "playcanvas";
import type { PlayCanvasOrbitCameraController } from "../../inputs/playcanvas-scene-helper-inputs";
import { newOrbitMouse, newOrbitTouch } from "./orbit-camera-input";
import { newOrbitCameraInstance } from "./orbit-camera-instance";
import type { OrbitCameraStart } from "./orbit-camera-types";

export function newOrbitCameraController(app: pc.AppBase, cameraEntity: pc.Entity, start: OrbitCameraStart): PlayCanvasOrbitCameraController {
    const { pivotPoint: [x, y, z], distance, pitch, yaw, focusEntity, frameOnStart } = start;
    const orbitCamera = newOrbitCameraInstance(cameraEntity, start);
    orbitCamera.pivotPoint = new pc.Vec3(x, y, z);
    orbitCamera.distance = distance;
    orbitCamera.pitch = pitch;
    orbitCamera.yaw = yaw;

    const mouseInput = newOrbitMouse(app.mouse, cameraEntity, orbitCamera, start);
    const touchInput = newOrbitTouch(app.touch, cameraEntity, orbitCamera, start);
    const update = (dt: number): void => { orbitCamera.update(dt); };
    app.on("update", update);

    if (focusEntity && frameOnStart) {
        orbitCamera.focus(focusEntity);
    }

    return {
        orbitCamera,
        cameraEntity,
        mouseInput,
        touchInput,
        update,
        destroy: (): void => {
            app.off("update", update);
            mouseInput?.destroy();
            touchInput?.destroy();
        },
    };
}
