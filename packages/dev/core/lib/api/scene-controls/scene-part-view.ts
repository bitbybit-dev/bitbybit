import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, between3, distance3, dot3, scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneCameraPlace } from "./scene-controls-types";
import type { SceneCameraPose } from "./scene-host-types";
import type { SceneView } from "./scene-view";
import { MIDDLE, PARTS } from "./scene-parts.constants";

export const middleOf = ({ min, max }: Base.BoundingBox): Base.Point3 => between3(min, max, MIDDLE);

const awayFrom = ({ min, max }: Base.BoundingBox, point: Base.Point3): number =>
    distance3(point, [clamped(point[0], min[0], max[0]), clamped(point[1], min[1], max[1]), clamped(point[2], min[2], max[2])]);

export function markSpotsOf(piece: Base.BoundingBox, meshes: readonly Base.BoundingBox[]): Base.Point3[] {
    const middle = middleOf(piece);
    const nearest = Math.min(...meshes.map((box) => awayFrom(box, middle)));
    if (meshes.length < 2 || nearest === 0) {
        return [middle];
    }
    const room = distance3(piece.min, piece.max) * PARTS.touching;
    return meshes.filter((box) => awayFrom(box, middle) <= nearest + room).map(middleOf);
}

const cornersOf = ({ min, max }: Base.BoundingBox): Base.Point3[] =>
    [min[0], max[0]].flatMap((x) => [min[1], max[1]].flatMap((y) => [min[2], max[2]].map((z): Base.Point3 => [x, y, z])));

export function placeThatFits(box: Base.BoundingBox, pose: SceneCameraPose, roomBelow: number = 0): SceneCameraPlace {
    const target = middleOf(box);
    const back = unitOf(subtract3(pose.eye, pose.target)) ?? scale3(pose.forward, -1);
    const [x, y] = pose.middle;
    const height = Math.max(pose.height * PARTS.leastHeight, pose.height - roomBelow);
    const unitsAtOne = pose.span / Math.max(1, pose.height);
    const slope = (pixels: number): number => Math.max(1, pixels) * unitsAtOne;
    const wide = slope(Math.min(x, pose.width - x));
    const high = slope(roomBelow > 0 ? height / 2 : Math.min(y, pose.height - y));
    const rise = roomBelow > 0 ? (y - height / 2) * unitsAtOne : 0;
    const fitting = Math.max(...cornersOf(box).map((corner) => {
        const away = subtract3(corner, target);
        const nearer = dot3(away, back);
        const aside = Math.abs(dot3(away, pose.right)) / wide;
        const above = Math.abs(dot3(away, pose.up) + rise * nearer) / high;
        return nearer + Math.max(PARTS.fitRoom * Math.max(aside, above), 2 * pose.near);
    }));
    const distance = pose.parallel ? distance3(pose.eye, pose.target) : fitting;
    const lowered = add3(target, scale3(pose.up, -rise * (pose.parallel ? 1 : distance)));
    return { target: lowered, eye: add3(lowered, scale3(back, distance)) };
}

export function cornerOf({ min, max }: Base.BoundingBox, view: SceneView): Base.Vector2 {
    const { width, height } = view.pose;
    const middle = view.project(middleOf({ min, max }));
    let right = middle.ahead ? middle.x + PARTS.crossOut : PARTS.edge;
    let top = middle.ahead ? middle.y - PARTS.crossOut : height - PARTS.edge;
    for (const { x, y, ahead } of cornersOf({ min, max }).map((corner) => view.project(corner))) {
        if (ahead) {
            right = Math.max(right, x);
            top = Math.min(top, y);
        }
    }
    return [Math.min(width - PARTS.edge, right), Math.max(PARTS.edge, top)];
}
