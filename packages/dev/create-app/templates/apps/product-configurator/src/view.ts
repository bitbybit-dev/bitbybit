import { Vector3 } from "three";
import type { PlanterParams } from "./model";
import type { Orbit } from "./planter-types";

const DISTANCE_PER_SIZE = 2.4;
const NARROW_SCREEN = "(max-width: 640px)";

export function centreBeside(panel: HTMLElement, { camera }: Orbit): void {
    const { innerWidth: width, innerHeight: height } = window;
    const below = window.matchMedia(NARROW_SCREEN).matches;
    const { right, top } = panel.getBoundingClientRect();
    camera.setViewOffset(width, height, below ? 0 : -right / 2, below ? (height - top) / 2 : 0, width, height);
}

export function frame({ width, depth, height }: PlanterParams, { orbitCamera }: Orbit): void {
    const distance = Math.max(width, depth, height) * DISTANCE_PER_SIZE * Math.max(1, window.innerHeight / window.innerWidth);
    const target = new Vector3(0, height / 2, 0);
    orbitCamera.resetAndLookAtPoint(new Vector3(distance * 0.6, target.y + distance * 0.45, distance * 0.6), target);
}
