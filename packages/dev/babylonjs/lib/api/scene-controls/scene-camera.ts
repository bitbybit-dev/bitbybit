import * as BABYLON from "@babylonjs/core";
import type { Base } from "@bitbybit-dev/base";
import { add3, dot3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneCameraPlace, SceneCameraPose } from "@bitbybit-dev/core";
import type { FollowedMesh } from "./scene-controls-types";
import { DEPTH_IN_PROJECTION, SAME_PLACE, SHIFT_IN_PROJECTION, SHIFT_ROUNDS, SPAN_IN_PROJECTION, VIEW_COLUMNS, VIEW_MOVE, VIEW_ROW } from "./scene-controls.constants";

const followed = new WeakMap<BABYLON.Camera, FollowedMesh>();

const numbersOf = ({ x, y, z }: BABYLON.Vector3): Base.Point3 => [x, y, z];

function axesOf(camera: BABYLON.Camera): [right: Base.Vector3, up: Base.Vector3, back: Base.Vector3] {
    const { m } = camera.getViewMatrix();
    return VIEW_COLUMNS.map((index) => [m[index]!, m[index + VIEW_ROW]!, m[index + 2 * VIEW_ROW]!]) as [Base.Vector3, Base.Vector3, Base.Vector3];
}

function targetOf(camera: BABYLON.Camera, eye: Base.Point3, forward: Base.Vector3): Base.Point3 {
    if (camera instanceof BABYLON.ArcRotateCamera) {
        const target = camera.getTarget();
        return numbersOf(camera.parent ? BABYLON.Vector3.TransformCoordinates(target, camera.parent.getWorldMatrix()) : target);
    }
    const toMiddle = -dot3(eye, forward);
    return add3(eye, scale3(forward, toMiddle > 0 ? toMiddle : 1));
}

export function poseOf(camera: BABYLON.Camera, element: HTMLElement): SceneCameraPose {
    const { clientWidth: width, clientHeight: height } = element;
    const { x: left, y: bottom, width: wide, height: high } = camera.viewport;
    const { m: view } = camera.getViewMatrix();
    const { m: projection } = camera.getProjectionMatrix();
    const [right, up, back] = axesOf(camera);
    const moved = add3(add3(scale3(right, view[VIEW_MOVE]!), scale3(up, view[VIEW_MOVE + 1]!)), scale3(back, view[VIEW_MOVE + 2]!));
    const eye = scale3(moved, -1);
    const forward = camera.getScene().useRightHandedSystem ? scale3(back, -1) : back;
    const parallel = camera.mode === BABYLON.Camera.ORTHOGRAPHIC_CAMERA;
    const [across, upwards] = parallel ? SHIFT_IN_PROJECTION.parallel : SHIFT_IN_PROJECTION.perspective;
    const depth = parallel ? 1 : projection[DEPTH_IN_PROJECTION]!;
    return {
        eye, right, up, forward, parallel, span: 2 / projection[SPAN_IN_PROJECTION]! / high, width, height,
        middle: [width * (left + wide / 2 * (1 + projection[across]! / depth)), height * (1 - bottom - high / 2 * (1 + projection[upwards]! / depth))],
        near: camera.minZ, target: targetOf(camera, eye, forward),
    };
}

function placeOrbit(camera: BABYLON.ArcRotateCamera, eye: Base.Point3, inParent: (point: Base.Point3) => BABYLON.Vector3): void {
    const { x, y } = camera.targetScreenOffset;
    camera.setPosition(inParent(eye));
    for (let round = 0; (x !== 0 || y !== 0) && round < SHIFT_ROUNDS; round++) {
        camera.getViewMatrix(true);
        const [right, up] = axesOf(camera);
        camera.setPosition(inParent(add3(eye, add3(scale3(right, x), scale3(up, y)))));
    }
}

function stopFollowing(camera: BABYLON.ArcRotateCamera): void {
    const mesh = camera.targetHost;
    if (mesh) {
        followed.set(camera, { mesh, offset: camera.getTarget().subtract(mesh.getAbsolutePosition()) });
    }
}

function followAgain(camera: BABYLON.ArcRotateCamera): void {
    const before = followed.get(camera);
    if (before && !before.mesh.isDisposed() && BABYLON.Vector3.Distance(before.mesh.getAbsolutePosition().add(before.offset), camera.getTarget()) < SAME_PLACE * camera.radius) {
        followed.delete(camera);
        camera.setTarget(before.mesh, before.offset.length() > SAME_PLACE * camera.radius);
    }
}

export function moveTo(camera: BABYLON.Camera, { eye, target }: SceneCameraPlace): void {
    const toParent = camera.parent ? BABYLON.Matrix.Invert(camera.parent.getWorldMatrix()) : BABYLON.Matrix.IdentityReadOnly;
    const inParent = (point: Base.Point3): BABYLON.Vector3 => BABYLON.Vector3.TransformCoordinates(BABYLON.Vector3.FromArray(point), toParent);
    if (camera instanceof BABYLON.ArcRotateCamera) {
        camera.inertialAlphaOffset = 0;
        camera.inertialBetaOffset = 0;
        camera.inertialRadiusOffset = 0;
        camera.inertialPanningX = 0;
        camera.inertialPanningY = 0;
        stopFollowing(camera);
        camera.setTarget(inParent(target));
        placeOrbit(camera, eye, inParent);
        followAgain(camera);
    } else {
        camera.position.copyFrom(inParent(eye));
        if (camera instanceof BABYLON.TargetCamera) {
            camera.setTarget(inParent(target));
        }
    }
    camera.getViewMatrix(true);
}
