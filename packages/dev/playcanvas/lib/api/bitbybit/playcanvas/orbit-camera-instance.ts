import * as pc from "playcanvas";
import type { PlayCanvasOrbitCameraInstance } from "../../inputs/playcanvas-scene-helper-inputs";
import { turnBetween } from "./orbit-camera-turn";
import type { OrbitCameraConfig, OrbitCameraState } from "./orbit-camera-types";
import { FULL_TURN_DEGREES, HALF_TURN_DEGREES } from "./orbit-camera.constants";

function boxAround(node: pc.GraphNode, box: pc.BoundingBox, found: number = 0): number {
    const shown = node instanceof pc.Entity ? node.model?.meshInstances?.filter(({ visible }) => visible) ?? [] : [];
    shown.forEach(({ aabb }, index) => {
        if (found + index === 0) {
            box.copy(aabb);
        } else {
            box.add(aabb);
        }
    });
    return node.children.reduce((count, child) => boxAround(child, box, count), found + shown.length);
}

export function newOrbitCameraInstance(entity: pc.Entity, config: OrbitCameraConfig): PlayCanvasOrbitCameraInstance {
    const state: OrbitCameraState = {
        modelsAabb: new pc.BoundingBox(), pivotPoint: new pc.Vec3(), targetPivotPoint: new pc.Vec3(),
        yaw: 0, pitch: 0, distance: 0, targetYaw: 0, targetPitch: 0, targetDistance: 0,
    };
    const distanceBetween = new pc.Vec3();

    const updatePosition = (): void => {
        const turn = new pc.Quat().mul2(new pc.Quat().setFromEulerAngles(0, state.yaw, 0), new pc.Quat().setFromEulerAngles(-state.pitch, 0, 0));
        const offset = new pc.Vec3(0, 0, state.distance);
        turn.transformVector(offset, offset);
        entity.setPosition(state.pivotPoint.x + offset.x, state.pivotPoint.y + offset.y, state.pivotPoint.z + offset.z);
        entity.setRotation(turn);
    };

    const removeInertia = (): void => {
        state.yaw = state.targetYaw;
        state.pitch = state.targetPitch;
        state.distance = state.targetDistance;
        state.pivotPoint.copy(state.targetPivotPoint);
    };

    return {
        autoRender: config.autoRender,
        distanceMax: config.distanceMax,
        distanceMin: config.distanceMin,
        pitchAngleMax: config.pitchAngleMax,
        pitchAngleMin: config.pitchAngleMin,
        inertiaFactor: config.inertiaFactor,
        focusEntity: config.focusEntity,
        frameOnStart: config.frameOnStart,

        get distance(): number {
            return state.targetDistance;
        },
        set distance(value: number) {
            state.targetDistance = Math.max(config.distanceMin, Math.min(config.distanceMax, value));
        },

        get pitch(): number {
            return state.targetPitch;
        },
        set pitch(value: number) {
            state.targetPitch = Math.max(config.pitchAngleMin, Math.min(config.pitchAngleMax, value));
        },

        get yaw(): number {
            return state.targetYaw;
        },
        set yaw(value: number) {
            state.targetYaw = value;
            const left = (state.targetYaw - state.yaw) % FULL_TURN_DEGREES;
            if (left > HALF_TURN_DEGREES) {
                state.yaw += FULL_TURN_DEGREES;
            } else if (left < -HALF_TURN_DEGREES) {
                state.yaw -= FULL_TURN_DEGREES;
            }
        },

        get pivotPoint(): pc.Vec3 {
            return state.targetPivotPoint;
        },
        set pivotPoint(value: pc.Vec3) {
            state.targetPivotPoint.copy(value);
        },

        focus(focusEntity: pc.Entity): void {
            boxAround(focusEntity, state.modelsAabb);
            const { x, y, z } = state.modelsAabb.halfExtents;
            const { camera } = entity;
            const size = Math.max(x, y, z);
            this.distance = 2 * (camera ? size / Math.tan(camera.fov * camera.aspectRatio * pc.math.DEG_TO_RAD / 2) : size);
            removeInertia();
            state.pivotPoint.copy(state.modelsAabb.center);
        },

        resetAndLookAtPoint(resetPoint: pc.Vec3, lookAtPoint: pc.Vec3): void {
            distanceBetween.sub2(lookAtPoint, resetPoint);
            this.distance = distanceBetween.length();
            this.pivotPoint.copy(lookAtPoint);
            const { yaw, pitch } = turnBetween(resetPoint, lookAtPoint, state.yaw);
            this.yaw = yaw;
            this.pitch = pitch;
            removeInertia();
            updatePosition();
            config.redraw?.();
        },

        resetAndLookAtEntity(resetPoint: pc.Vec3, target: pc.Entity): void {
            boxAround(target, state.modelsAabb);
            this.resetAndLookAtPoint(resetPoint, state.modelsAabb.center);
        },

        reset(yaw: number, pitch: number, distance: number): void {
            this.pitch = pitch;
            this.yaw = yaw;
            this.distance = distance;
            removeInertia();
            updatePosition();
        },

        update(dt: number): void {
            const share = config.inertiaFactor === 0 ? 1 : Math.min(dt / config.inertiaFactor, 1);
            state.distance = pc.math.lerp(state.distance, state.targetDistance, share);
            state.yaw = pc.math.lerp(state.yaw, state.targetYaw, share);
            state.pitch = pc.math.lerp(state.pitch, state.targetPitch, share);
            state.pivotPoint.lerp(state.pivotPoint, state.targetPivotPoint, share);
            updatePosition();
        },
    };
}
