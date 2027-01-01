import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { closestAlongLines } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/lines";
import { add3, distance2, distanceToSegment3, dot3, scale3, subtract3, unit2Of } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneCameraPose, SceneRay } from "./scene-host-types";
import type { ScreenPoint } from "./scene-view-types";
import { HALF_WAY, LEAST_DEPTH } from "./scene-view.constants";

const STARTING_POSE: SceneCameraPose = {
    eye: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1], target: [0, 0, 0],
    parallel: false, span: 1, width: 1, height: 1, middle: [0, 0], near: 0,
};

export const pixelsBetween = (first: ScreenPoint, second: ScreenPoint): number => distance2([first.x, first.y], [second.x, second.y]);

export class SceneView {
    pose: SceneCameraPose = STARTING_POSE;

    depthOf(point: Base.Point3): number {
        return dot3(subtract3(point, this.pose.eye), this.pose.forward);
    }

    unitsPerPixel(point: Base.Point3): number {
        const { parallel, span, height } = this.pose;
        return (parallel ? span : Math.max(LEAST_DEPTH, this.depthOf(point)) * span) / Math.max(1, height);
    }

    project(point: Base.Point3): ScreenPoint {
        const { eye, right, up, middle, parallel } = this.pose;
        const away = subtract3(point, eye);
        const units = this.unitsPerPixel(point);
        return {
            x: middle[0] + dot3(away, right) / units,
            y: middle[1] - dot3(away, up) / units,
            ahead: parallel || this.depthOf(point) > 0,
        };
    }

    ray(x: number, y: number): SceneRay {
        const { eye, right, up, forward, height, middle, parallel, span } = this.pose;
        const units = span / Math.max(1, height);
        const aside = add3(scale3(right, (x - middle[0]) * units), scale3(up, (middle[1] - y) * units));
        return parallel
            ? { origin: add3(eye, aside), direction: forward }
            : { origin: eye, direction: unitOf(add3(forward, aside)) ?? forward };
    }

    at(x: number, y: number, depth: number): Base.Point3 {
        const { origin, direction } = this.ray(x, y);
        return add3(origin, scale3(direction, depth / dot3(direction, this.pose.forward)));
    }

    inFront(x: number, y: number): Base.Point3 {
        const { near, target } = this.pose;
        return this.at(x, y, Math.max(2 * near, this.depthOf(target) * HALF_WAY));
    }

    towardsEye(point: Base.Point3): Base.Vector3 {
        const { eye, forward, parallel } = this.pose;
        const back = scale3(forward, -1);
        return parallel ? back : unitOf(subtract3(eye, point)) ?? back;
    }

    wayOf(point: Base.Point3, direction: Base.Vector3): Base.Vector2 | undefined {
        const start = this.project(point);
        const end = this.project(add3(point, scale3(direction, this.unitsPerPixel(point))));
        return unit2Of([end.x - start.x, start.y - end.y]);
    }

    alongLine(x: number, y: number, origin: Base.Point3, direction: Base.Vector3): number | undefined {
        const ray = this.ray(x, y);
        const nearest = closestAlongLines(origin, direction, ray.origin, ray.direction);
        if (!nearest || this.pose.parallel || nearest[1] > 0) {
            return nearest?.[0];
        }
        const ahead = dot3(direction, this.pose.forward);
        return ahead === 0 ? undefined : ahead * Infinity;
    }

    onPlane(x: number, y: number, point: Base.Point3, normal: Base.Vector3): Base.Point3 | undefined {
        const { origin, direction } = this.ray(x, y);
        const distance = dot3(subtract3(point, origin), normal) / dot3(direction, normal);
        return (this.pose.parallel || distance > 0) && Number.isFinite(distance) ? add3(origin, scale3(direction, distance)) : undefined;
    }

    pixelsToLine(points: readonly Base.Point3[], x: number, y: number): number {
        const places = points.map((point) => this.project(point));
        return places.slice(1).reduce((nearest, next, index) => {
            const before = places[index]!;
            return before.ahead && next.ahead ? Math.min(nearest, distanceToSegment3([x, y, 0], [before.x, before.y, 0], [next.x, next.y, 0])) : nearest;
        }, Infinity);
    }

    offset(center: Base.Point3, x: number, y: number): Base.Point3 {
        const units = this.unitsPerPixel(center);
        return add3(center, add3(scale3(this.pose.right, x * units), scale3(this.pose.up, y * units)));
    }
}
