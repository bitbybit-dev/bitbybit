import * as pc from "playcanvas";

const drawnLast = (): number => -Number.MAX_VALUE;

export const showLinesOver = (lines: pc.Entity): void => {
    lines.children.flatMap(child => (child as pc.Entity).render?.meshInstances ?? []).forEach(instance => {
        const { material } = instance;
        instance.calculateSortDistance = drawnLast;
        if (material?.depthTest) {
            material.depthTest = false;
            material.depthWrite = false;
            material.blendType = pc.BLEND_NORMAL;
            material.update();
        }
    });
};
