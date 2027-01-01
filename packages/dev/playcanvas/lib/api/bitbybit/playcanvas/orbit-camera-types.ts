import type * as pc from "playcanvas";
import type { Base } from "../../inputs/base-inputs";

export interface OrbitSensitivity {
    readonly orbitSensitivity: number;
    readonly distanceSensitivity: number;
}

export interface OrbitCameraConfig {
    readonly autoRender: boolean;
    readonly distanceMax: number;
    readonly distanceMin: number;
    readonly pitchAngleMax: number;
    readonly pitchAngleMin: number;
    readonly inertiaFactor: number;
    readonly focusEntity: pc.Entity | null;
    readonly frameOnStart: boolean;
    readonly redraw?: (() => void) | undefined;
}

export interface OrbitCameraStart extends OrbitCameraConfig, OrbitSensitivity {
    readonly pivotPoint: Base.Point3;
    readonly distance: number;
    readonly pitch: number;
    readonly yaw: number;
}

export interface OrbitCameraState {
    readonly modelsAabb: pc.BoundingBox;
    readonly pivotPoint: pc.Vec3;
    readonly targetPivotPoint: pc.Vec3;
    yaw: number;
    pitch: number;
    distance: number;
    targetYaw: number;
    targetPitch: number;
    targetDistance: number;
}

export type ScreenPlace = Pick<pc.Vec2, "x" | "y">;
