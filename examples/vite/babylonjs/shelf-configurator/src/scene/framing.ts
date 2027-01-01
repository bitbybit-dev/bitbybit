import { Vector3 } from "@babylonjs/core";
import type { ArcRotateCamera } from "@babylonjs/core";
import type { LightBox } from "../light/light-types";
import { LEFT, rightSide } from "../shelf/shelf-plan";
import type { ShelfParams } from "../shelf/shelf-types";
import type { Covered, Fit } from "./scene-types";

const WIDEST_VIEW = 560;
const ROOM_AROUND = { across: 1.34, up: 1.3 };
const LEAST_FIELD_OF_VIEW = 0.5;
const SETTLING_TIME = 0.28;
const FROM_WALLS = 16;

export class Framing {
    private readonly camera: ArcRotateCamera;
    private readonly covered: () => Covered;
    private readonly low: Vector3;
    private readonly high: Vector3;
    private fit: Fit | undefined;
    private goal: Fit | undefined;
    private params: ShelfParams | undefined;
    private shift = { right: 0, up: 0 };

    constructor(camera: ArcRotateCamera, { center, size }: LightBox, covered: () => Covered) {
        this.camera = camera;
        this.covered = covered;
        const reach = new Vector3(...size).scaleInPlace(0.5).subtractFromFloats(FROM_WALLS, FROM_WALLS, FROM_WALLS);
        this.low = new Vector3(...center).subtractInPlace(reach);
        this.high = new Vector3(...center).addInPlace(reach);
        const scene = camera.getScene();
        camera.onProjectionMatrixChangedObservable.add(() => {
            camera._projectionMatrix.addAtIndex(8, -this.shift.right).addAtIndex(9, this.shift.up);
        });
        scene.onBeforeRenderObservable.add(() => {
            this.follow(scene.getEngine().getDeltaTime() / 1000);
            this.stayInTheRoom();
        });
        scene.getEngine().onResizeObservable.add(() => { this.frame(); });
    }

    frame(params = this.params): void {
        if (!params) {
            return;
        }
        this.params = params;
        const before = this.fit;
        const fit = this.fitOf(params);
        this.fit = fit;
        if (!before) {
            this.camera.setTarget(fit.target);
            this.camera.radius = fit.radius;
            return;
        }
        const from = this.goal ?? { target: this.camera.target.clone(), radius: this.camera.radius };
        this.goal = { target: from.target.add(fit.target).subtract(before.target), radius: from.radius * fit.radius / before.radius };
    }

    private fitOf(params: ShelfParams): Fit {
        const engine = this.camera.getScene().getEngine();
        const [width, height] = [engine.getRenderWidth() * engine.getHardwareScalingLevel(), engine.getRenderHeight() * engine.getHardwareScalingLevel()];
        const { right, bottom } = this.covered();
        const wide = (rightSide(params) - LEFT) * ROOM_AROUND.across * height / Math.max(width - right, 1);
        const high = params.height * ROOM_AROUND.up * height / Math.max(height - bottom, 1);
        const seen = Math.max(wide, high);
        const fieldOfView = Math.max(2 * Math.atan(seen / 2 / (WIDEST_VIEW - params.depth)), LEAST_FIELD_OF_VIEW);
        const radius = seen / 2 / Math.tan(fieldOfView / 2) + params.depth;
        this.camera.fov = fieldOfView;
        this.shift = { right: right / width, up: bottom / height };
        this.camera.getProjectionMatrix(true);
        return { target: new Vector3((LEFT + rightSide(params)) / 2, params.height / 2 + 2, -params.depth / 2), radius };
    }

    private follow(seconds: number): void {
        const { camera, goal } = this;
        if (!goal) {
            return;
        }
        const share = 1 - Math.exp(-seconds / SETTLING_TIME * 2);
        camera.target.addInPlace(goal.target.subtract(camera.target).scaleInPlace(share));
        camera.radius += (goal.radius - camera.radius) * share;
        if (Math.abs(goal.radius - camera.radius) < 0.1 && Vector3.Distance(goal.target, camera.target) < 0.1) {
            this.goal = undefined;
        }
    }

    private stayInTheRoom(): void {
        const { camera, low, high } = this;
        const { target } = camera;
        target.minimizeInPlace(high).maximizeInPlace(low);
        camera.radius = Math.min(camera.radius, target.z - low.z);
        camera.beta = between(camera.beta, angleTo(high.y - target.y, camera.radius), angleTo(low.y - target.y, camera.radius));
        const along = camera.radius * Math.sin(camera.beta);
        camera.alpha = between(camera.alpha, -angleTo(low.x - target.x, along), -angleTo(high.x - target.x, along));
    }
}

const between = (value: number, least: number, most: number): number => Math.min(Math.max(value, least), most);

const angleTo = (offset: number, radius: number): number => Math.acos(between(offset / radius, -1, 1));
