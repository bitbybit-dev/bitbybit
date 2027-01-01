import { firstAlongRay } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-ray";
import type { Base } from "@bitbybit-dev/base";
import type { SceneRay } from "@bitbybit-dev/core";
import * as pc from "playcanvas";
import type { DrawnInstance } from "./scene-controls-types";
import { eachPlacement } from "./scene-objects";
import { shapeOf, trianglesOf } from "./scene-vertices";

const scaled = ({ x, y, z }: pc.Vec3, by: number): Base.Vector3 => [x * by, y * by, z * by];

const sideOf = (material: pc.Material | null): "front" | "back" | "both" => {
    if (material?.cull !== pc.CULLFACE_BACK && material?.cull !== pc.CULLFACE_FRONT) {
        return "both";
    }
    return (material.cull === pc.CULLFACE_BACK) === (material.frontFace === pc.FRONTFACE_CCW) ? "front" : "back";
};

function reachOfBox(box: pc.BoundingBox, ray: pc.Ray): number | undefined {
    const point = new pc.Vec3();
    return box.intersectsRay(ray, point) ? point.distance(ray.origin) : undefined;
}

const nearer = (reach: number | undefined, other: number | undefined): number | undefined => (reach === undefined || (other !== undefined && other < reach) ? other : reach);

function reachOfCopies(instance: DrawnInstance, ray: pc.Ray): number | undefined {
    const box = new pc.BoundingBox();
    let nearest: number | undefined;
    eachPlacement(instance, (placement) => {
        box.setFromTransformedAabb(instance.mesh.aabb, placement);
        nearest = nearer(nearest, reachOfBox(box, ray));
    });
    return nearest;
}

export function reachAlong(instance: DrawnInstance, { origin, direction }: SceneRay): number | undefined {
    const { mesh, material, skinInstance, instancingData } = instance;
    const start = new pc.Vec3(...origin);
    const way = new pc.Vec3(...direction);
    const positions = shapeOf(instance);
    const indices = trianglesOf(mesh);
    if (skinInstance || !positions || !indices) {
        return instancingData?.vertexBuffer ? reachOfCopies(instance, new pc.Ray(start, way)) : reachOfBox(instance.aabb, new pc.Ray(start, way));
    }
    const { values, stride, perUnit } = positions;
    const isMorphed = instance.morphInstance !== null;
    const first = positions.first + (mesh.primitive[0]?.baseVertex ?? 0) * stride;
    const side = sideOf(material);
    const back = new pc.Mat4();
    const ray = new pc.Ray();
    const place = new pc.Vec3();
    let nearest: number | undefined;
    eachPlacement(instance, (placement) => {
        back.copy(placement).invert();
        back.transformPoint(start, ray.origin);
        back.transformVector(way, ray.direction);
        if (isMorphed || mesh.aabb.intersectsRay(ray, place)) {
            nearest = nearer(nearest, firstAlongRay({ positions: values, indices, first, stride }, scaled(ray.origin, perUnit), scaled(ray.direction, perUnit), side)?.reach);
        }
    });
    return nearest;
}
