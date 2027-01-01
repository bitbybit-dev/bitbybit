import type { SceneNode } from "@bitbybit-dev/core";
import * as pc from "playcanvas";
import type { DrawnInstance } from "./scene-controls-types";
import { NUMBERS_PER_MATRIX, SOLID_FROM, WITH_FACES } from "./scene-controls.constants";
import { floatsIn } from "./scene-vertices";

export const isNode = (node: object): node is pc.GraphNode => node instanceof pc.GraphNode;

const componentsOf = ({ render, model }: pc.Entity): (pc.RenderComponent | pc.ModelComponent)[] =>
    [render, model].filter((component) => component !== undefined).filter(({ enabled }) => enabled);

const hasFaces = (instance: pc.MeshInstance): instance is DrawnInstance => instance.visible && WITH_FACES.includes(instance.mesh?.primitive[0]?.type ?? pc.PRIMITIVE_POINTS);

const shownBy = (entity: pc.Entity): DrawnInstance[] => componentsOf(entity).flatMap(({ meshInstances }) => (meshInstances ?? []).filter(hasFaces));

export function nodesSeenBy(layers: readonly number[], scene: pc.Entity): pc.GraphNode[] {
    const found = new Set<pc.GraphNode>();
    const visit = (node: pc.GraphNode): void => {
        if (!node.enabled) {
            return;
        }
        if (node instanceof pc.Entity && componentsOf(node).some((component) => component.layers.some((layer) => layers.includes(layer)))) {
            shownBy(node).forEach((instance) => { found.add(instance.node); });
        }
        node.children.forEach(visit);
    };
    visit(scene);
    return [...found];
}

export function instancesOf(node: pc.GraphNode): DrawnInstance[] {
    let holder: pc.GraphNode | null = node;
    while (holder && !(holder instanceof pc.Entity)) {
        holder = holder.parent;
    }
    return holder ? shownBy(holder).filter((instance) => instance.node === node) : [];
}

export const instancesAmong = (nodes: readonly SceneNode[]): DrawnInstance[] => nodes.filter(isNode).flatMap(instancesOf);

export function isSeeThrough({ material }: pc.MeshInstance): boolean {
    if (!material || !(material.redWrite || material.greenWrite || material.blueWrite)) {
        return true;
    }
    if (!(material instanceof pc.StandardMaterial)) {
        return false;
    }
    return material.shadowCatcher || material.refraction >= SOLID_FROM || (material.blendType !== pc.BLEND_NONE && material.opacity < SOLID_FROM);
}

const isFlat = (placement: pc.Mat4): boolean => {
    const { x, y, z } = placement.getScale();
    return x * y * z === 0;
};

export function eachPlacement({ node, instancingData, instancingCount }: pc.MeshInstance, visit: (placement: pc.Mat4) => void): void {
    const own = node.getWorldTransform();
    const buffer = instancingData?.vertexBuffer;
    if (!buffer) {
        if (!isFlat(own)) {
            visit(own);
        }
        return;
    }
    const numbers = floatsIn(buffer);
    const placement = new pc.Mat4();
    for (let index = 0; index < instancingCount; index++) {
        placement.data.set(numbers.subarray(index * NUMBERS_PER_MATRIX, (index + 1) * NUMBERS_PER_MATRIX));
        placement.mul2(own, placement);
        if (!isFlat(placement)) {
            visit(placement);
        }
    }
}

export function boxOf(instance: DrawnInstance): pc.BoundingBox | undefined {
    if (!instance.instancingData?.vertexBuffer) {
        return instance.aabb;
    }
    let all: pc.BoundingBox | undefined;
    const each = new pc.BoundingBox();
    eachPlacement(instance, (placement) => {
        each.setFromTransformedAabb(instance.mesh.aabb, placement);
        if (all) {
            all.add(each);
        } else {
            all = each.clone();
        }
    });
    return all;
}
