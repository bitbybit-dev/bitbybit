import * as pc from "playcanvas";
import type { OrbitTurn } from "./orbit-camera-turn-types";

const STRAIGHT = 1e-6;

export function turnBetween(eye: pc.Vec3, target: pc.Vec3, yawNow: number): OrbitTurn {
    const across = eye.x - target.x;
    const up = eye.y - target.y;
    const along = eye.z - target.z;
    const level = Math.hypot(across, along);
    const isStraight = level <= Math.abs(up) * STRAIGHT;
    return { yaw: isStraight ? yawNow : Math.atan2(across, along) * pc.math.RAD_TO_DEG, pitch: Math.atan2(up, level) * pc.math.RAD_TO_DEG };
}
