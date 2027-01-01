import type { BitByBitBase } from "@bitbybit-dev/threejs";
import { MATERIALS, PRESETS } from "./catalog";
import { bottomSize, clampParams, taperInset, type PlanterParams } from "./model";
import type { ControlsStage, Corner, PlanterControls, PlanterValues, SizeKey, SizeMark } from "./planter-types";
import { paramsOf } from "./values";

export const PLANTER_NAME = "planter";

const GAP = 2.5;
const FLOOR = 0.2;

const marks = (key: SizeKey): SizeMark[] => Object.values(PRESETS).map(({ label, params }) => ({ value: params[key], note: label }));

function loop(width: number, depth: number, height: number): [Corner, Corner, Corner, Corner] {
    return [[-width / 2, height, -depth / 2], [width / 2, height, -depth / 2], [width / 2, height, depth / 2], [-width / 2, height, depth / 2]];
}

function outline(params: PlanterParams): Corner[][] {
    const base = bottomSize(params);
    const top = loop(params.width, params.depth, params.height);
    const bottom = loop(base.width, base.depth, FLOOR);
    return [[...top, top[0]], [...bottom, bottom[0]], [top[0], bottom[0]], [top[1], bottom[1]], [top[2], bottom[2]], [top[3], bottom[3]]];
}

function frontOf(params: PlanterParams): Corner {
    return [0, params.height / 2, params.depth / 2 - taperInset(params) / 2];
}

export function mountControls(bitbybit: BitByBitBase, values: PlanterValues, { drawn, ...view }: ControlsStage): PlanterControls {
    const controls = bitbybit.sceneControls.create({ values, ...view });
    const outlineOf = (key: SizeKey) => (value: number): Corner[][] => outline(clampParams({ ...paramsOf(values), [key]: value }));

    controls.add({
        kind: "rail", value: "width", marks: marks("width"), outline: outlineOf("width"),
        place: () => ({ from: [0, FLOOR, drawn().depth / 2 + GAP], direction: [1, 0, 0], ticks: [0, 0, 1], facing: [0, 1, 1], centered: true }),
    });
    controls.add({
        kind: "rail", value: "depth", marks: marks("depth"), outline: outlineOf("depth"),
        place: () => ({ from: [drawn().width / 2 + GAP, FLOOR, 0], direction: [0, 0, 1], ticks: [1, 0, 0], facing: [1, 1, 0], centered: true }),
    });
    controls.add({
        kind: "rail", value: "height", marks: marks("height"), outline: outlineOf("height"),
        place: () => ({ from: [-drawn().width / 2 - GAP, 0, drawn().depth / 2], direction: [0, 1, 0], ticks: [-1, 0, 0] }),
    });
    controls.add({ kind: "choice", value: "material" });
    controls.addPart({ id: "material", meshes: [PLANTER_NAME], title: "Material", note: () => MATERIALS[paramsOf(values).material].label, opens: ["material"], anchor: () => frontOf(drawn()) });
    return controls;
}
