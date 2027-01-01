import * as pc from "playcanvas";
import type { Context } from "../../context";
import * as Inputs from "../../inputs";
import { resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../../resolved-inputs";
import type { PlayCanvasOrbitCameraController } from "../../inputs/playcanvas-scene-helper-inputs";
import { newOrbitCameraController } from "./orbit-camera-controller";
import { NEW_CAMERA } from "./orbit-camera.constants";

type OrbitCameraController = PlayCanvasOrbitCameraController;

/**
 * The orbiting camera for PlayCanvas: it looks at a pivot point from a distance and turns around it
 * with `yaw` around the vertical axis and `pitch` up or down, both in degrees. The controller it
 * gives back carries the camera entity and its input handlers; the methods here move the pivot,
 * frame an entity and reset the view.
 */
export class PlayCanvasOrbitCamera {

    constructor(
        private readonly context: Context,
    ) { }

    /**
     * Creates an orbit camera that circles `pivotPoint` at `distance`, placed by `yaw` and `pitch`
     * in degrees, with mouse and touch controls.
     *
     * The limits fence how far it can zoom and tilt, inertia smooths its motion, and with
     * `focusEntity` and `frameOnStart` it starts framed on that entity. The application must be
     * initialized first.
     * @param inputs - The pivot, distance, angles, limits, sensitivities, inertia and start options
     * @returns The orbit camera controller holding the camera entity and its input handlers
     * @group create
     * @shortname new orbit camera
     * @example
     * ```typescript
     * const orbit = bitbybit.playcanvas.camera.orbitCamera.create({ pivotPoint: [0, 0, 0], distance: 20, pitch: 30, yaw: 45, distanceMin: 0.1, distanceMax: 1000, pitchAngleMin: -90, pitchAngleMax: 90, orbitSensitivity: 0.3, distanceSensitivity: 0.5, inertiaFactor: 0.1, autoRender: true, frameOnStart: true });
     * ```
     */
    create(inputs: Inputs.PlayCanvasCamera.OrbitCameraDto): OrbitCameraController {
        const resolved = resolveDto(Inputs.PlayCanvasCamera.OrbitCameraDto, inputs) as Resolved.PlayCanvasCamera.OrbitCameraDto;
        const { app, scene } = this.context;
        if (!app) {
            throw new Error("App not initialized. Call init() first.");
        }
        const found = resolved.focusEntity ? scene.findOne((node: pc.GraphNode) => node instanceof pc.Entity && node.camera !== undefined && node.camera !== null) : null;
        const cameraEntity = found instanceof pc.Entity ? found : this.newCamera();
        return newOrbitCameraController(app, cameraEntity, {
            ...resolved,
            focusEntity: resolved.focusEntity ?? null,
            redraw: () => {
                if (!resolved.autoRender) {
                    app.renderNextFrame = true;
                }
            },
        });
    }

    /**
     * Moves the point an orbit camera looks at and circles around, keeping its distance and angles.
     * @param inputs - The orbit camera controller and the new pivot point
     * @group adjust
     * @shortname set pivot point
     * @example
     * ```typescript
     * bitbybit.playcanvas.camera.orbitCamera.setPivotPoint({ orbitCamera: orbit, pivotPoint: [0, 5, 0] });
     * ```
     */
    setPivotPoint(inputs: Inputs.PlayCanvasCamera.PivotPointDto): void {
        const resolved = resolveDto(Inputs.PlayCanvasCamera.PivotPointDto, inputs) as Resolved.PlayCanvasCamera.PivotPointDto;
        const pivotVec = new pc.Vec3(resolved.pivotPoint[0], resolved.pivotPoint[1], resolved.pivotPoint[2]);
        resolved.orbitCamera.orbitCamera.pivotPoint = pivotVec;
    }

    /**
     * Reads the point an orbit camera looks at and circles around.
     * @param inputs - The orbit camera controller
     * @returns The pivot point
     * @group get
     * @shortname get pivot point
     */
    getPivotPoint(inputs: Inputs.PlayCanvasCamera.PivotPointDto): Inputs.Base.Point3 {
        const resolved = resolveDto(Inputs.PlayCanvasCamera.PivotPointDto, inputs) as Resolved.PlayCanvasCamera.PivotPointDto;
        const pivot = resolved.orbitCamera.orbitCamera.pivotPoint;
        return [pivot.x, pivot.y, pivot.z];
    }

    /**
     * Turns an orbit camera toward an entity and backs off until the whole entity fits the view.
     * @param inputs - The orbit camera controller and the entity
     * @group adjust
     * @shortname focus on entity
     * @example
     * ```typescript
     * bitbybit.playcanvas.camera.orbitCamera.focusOnEntity({ orbitCamera: orbit, entity: drawn });
     * ```
     */
    focusOnEntity(inputs: Inputs.PlayCanvasCamera.FocusEntityDto): void {
        inputs.orbitCamera.orbitCamera.focus(inputs.entity);
    }

    /**
     * Puts an orbit camera at the given `yaw` and `pitch` in degrees and `distance` from its pivot,
     * discarding whatever the user has done with it.
     * @param inputs - The orbit camera controller, the two angles and the distance
     * @group adjust
     * @shortname reset camera
     * @example
     * ```typescript
     * bitbybit.playcanvas.camera.orbitCamera.resetCamera({ orbitCamera: orbit, yaw: 45, pitch: 30, distance: 20 });
     * ```
     */
    resetCamera(inputs: Inputs.PlayCanvasCamera.ResetCameraDto): void {
        const resolved = resolveDto(Inputs.PlayCanvasCamera.ResetCameraDto, inputs) as Resolved.PlayCanvasCamera.ResetCameraDto;
        resolved.orbitCamera.orbitCamera.reset(resolved.yaw, resolved.pitch, resolved.distance);
    }

    private newCamera(): pc.Entity {
        const camera = new pc.Entity("OrbitCamera");
        const { clear, near, far } = NEW_CAMERA;
        camera.addComponent("camera", { clearColor: new pc.Color(clear, clear, clear), farClip: far, nearClip: near });
        this.context.scene.addChild(camera);
        return camera;
    }
}
