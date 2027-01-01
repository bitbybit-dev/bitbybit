import type { Group } from "three";
import type { BitByBitBase, Inputs } from "@bitbybit-dev/threejs";
import type { LIMITS, PlanterModel, PlanterParams } from "./model";

export type NumericKey = keyof typeof LIMITS;

export type SizeKey = "width" | "depth" | "height";

export type PlanterValues = ReturnType<BitByBitBase["sceneControls"]["createValues"]>;

export type PlanterValueInfos = Inputs.ThreeJSSceneValuesOptions["values"];

export type PlanterControls = ReturnType<BitByBitBase["sceneControls"]["create"]>;

export type Orbit = NonNullable<Inputs.InitThreeJSResult["orbitCamera"]>;

export type Corner = [x: number, y: number, z: number];

export interface NumericField {
    key: NumericKey;
    label: string;
    unit?: string;
}

export interface SizeMark {
    value: number;
    note: string;
}

export interface ControlsStage extends Pick<Inputs.ThreeJSSceneControlsOptions, "camera" | "canvas" | "orbit"> {
    drawn: () => PlanterParams;
}

export interface DrawnPlanter {
    params: PlanterParams;
    model: PlanterModel;
    group: Group;
}
