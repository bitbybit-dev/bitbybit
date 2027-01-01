import * as pc from "playcanvas";
import type { PlayCanvasInputHandler, PlayCanvasOrbitCameraInstance } from "../../inputs/playcanvas-scene-helper-inputs";
import type { OrbitSensitivity, ScreenPlace } from "./orbit-camera-types";
import { PINCH_SHARE, WHEEL_SHARE } from "./orbit-camera.constants";

function newPan(entity: pc.Entity, orbitCamera: PlayCanvasOrbitCameraInstance): (from: ScreenPlace, to: ScreenPlace) => void {
    const start = new pc.Vec3();
    const end = new pc.Vec3();
    const moved = new pc.Vec3();
    return (from, to) => {
        const { camera } = entity;
        if (camera) {
            camera.screenToWorld(to.x, to.y, orbitCamera.distance, end);
            camera.screenToWorld(from.x, from.y, orbitCamera.distance, start);
            orbitCamera.pivotPoint.add(moved.sub2(start, end));
        }
    };
}

export function newOrbitMouse(mouse: pc.Mouse | null | undefined, entity: pc.Entity, orbitCamera: PlayCanvasOrbitCameraInstance, { orbitSensitivity, distanceSensitivity }: OrbitSensitivity): PlayCanvasInputHandler | null {
    if (!mouse) {
        return null;
    }
    const pan = newPan(entity, orbitCamera);
    const last = new pc.Vec2();
    let isLooking = false;
    let isPanning = false;

    const press = (button: number, isDown: boolean): void => {
        if (button === pc.MOUSEBUTTON_LEFT) {
            isLooking = isDown;
        } else if (button === pc.MOUSEBUTTON_MIDDLE || button === pc.MOUSEBUTTON_RIGHT) {
            isPanning = isDown;
        }
    };
    const down = ({ button }: pc.MouseEvent): void => { press(button, true); };
    const up = ({ button }: pc.MouseEvent): void => { press(button, false); };
    const move = (event: pc.MouseEvent): void => {
        if (isLooking) {
            orbitCamera.pitch += event.dy * orbitSensitivity;
            orbitCamera.yaw -= event.dx * orbitSensitivity;
        } else if (isPanning) {
            pan(last, event);
        }
        last.set(event.x, event.y);
    };
    const wheel = (event: pc.MouseEvent): void => {
        orbitCamera.distance += event.wheelDelta * distanceSensitivity * (orbitCamera.distance * WHEEL_SHARE);
        event.event.preventDefault();
    };
    const out = (): void => {
        isLooking = false;
        isPanning = false;
    };

    mouse.on(pc.EVENT_MOUSEDOWN, down);
    mouse.on(pc.EVENT_MOUSEUP, up);
    mouse.on(pc.EVENT_MOUSEMOVE, move);
    mouse.on(pc.EVENT_MOUSEWHEEL, wheel);
    window.addEventListener("mouseout", out, false);
    mouse.disableContextMenu();

    return {
        destroy: (): void => {
            mouse.off(pc.EVENT_MOUSEDOWN, down);
            mouse.off(pc.EVENT_MOUSEUP, up);
            mouse.off(pc.EVENT_MOUSEMOVE, move);
            mouse.off(pc.EVENT_MOUSEWHEEL, wheel);
            window.removeEventListener("mouseout", out);
        },
    };
}

export function newOrbitTouch(touch: pc.TouchDevice | null | undefined, entity: pc.Entity, orbitCamera: PlayCanvasOrbitCameraInstance, { orbitSensitivity, distanceSensitivity }: OrbitSensitivity): PlayCanvasInputHandler | null {
    if (!touch) {
        return null;
    }
    const pan = newPan(entity, orbitCamera);
    const last = new pc.Vec2();
    const lastMiddle = new pc.Vec2();
    const middle = new pc.Vec2();
    let lastApart = 0;

    const apart = (first: ScreenPlace, second: ScreenPlace): number => Math.hypot(first.x - second.x, first.y - second.y);
    const setMiddle = (place: pc.Vec2, first: ScreenPlace, second: ScreenPlace): void => { place.set((first.x + second.x) / 2, (first.y + second.y) / 2); };

    const change = ({ touches: [first, second, ...more] }: pc.TouchEvent): void => {
        if (first && !second) {
            last.set(first.x, first.y);
        } else if (first && second && more.length === 0) {
            lastApart = apart(first, second);
            setMiddle(lastMiddle, first, second);
        }
    };
    const move = ({ touches: [first, second, ...more] }: pc.TouchEvent): void => {
        if (first && !second) {
            orbitCamera.pitch += (first.y - last.y) * orbitSensitivity;
            orbitCamera.yaw -= (first.x - last.x) * orbitSensitivity;
            last.set(first.x, first.y);
        } else if (first && second && more.length === 0) {
            const now = apart(first, second);
            orbitCamera.distance += (now - lastApart) * distanceSensitivity * PINCH_SHARE * orbitCamera.distance;
            lastApart = now;
            setMiddle(middle, first, second);
            pan(lastMiddle, middle);
            lastMiddle.copy(middle);
        }
    };

    touch.on(pc.EVENT_TOUCHSTART, change);
    touch.on(pc.EVENT_TOUCHEND, change);
    touch.on(pc.EVENT_TOUCHCANCEL, change);
    touch.on(pc.EVENT_TOUCHMOVE, move);

    return {
        destroy: (): void => {
            touch.off(pc.EVENT_TOUCHSTART, change);
            touch.off(pc.EVENT_TOUCHEND, change);
            touch.off(pc.EVENT_TOUCHCANCEL, change);
            touch.off(pc.EVENT_TOUCHMOVE, move);
        },
    };
}
