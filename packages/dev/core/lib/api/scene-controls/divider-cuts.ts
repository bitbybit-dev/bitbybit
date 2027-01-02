import { clamped, roundedToStep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { DividerScale } from "./divider-types";
import { DIVIDER, ONE_BAY } from "./divider.constants";
import { onGrid } from "./scene-numbers";
import { isNumberList, scaleOf } from "./scene-number-info";
import type { SceneValueInfo } from "./scene-values-types";

export const isDivided = ({ value }: SceneValueInfo): boolean => isNumberList(value) || (typeof value === "number" && Number.isFinite(value));

export const evenCuts = (count: number): number[] => {
    const bays = Math.max(0, Math.round(count)) + 1;
    return Array.from({ length: bays - 1 }, (_, index) => (index + 1) / bays);
};

export const cutsOf = ({ value }: SceneValueInfo): number[] => (isNumberList(value) ? [...value].sort((first, second) => first - second) : evenCuts(Number(value)));

export function dividerScaleOf(info: SceneValueInfo): DividerScale {
    const scale = scaleOf(info);
    if (!isNumberList(info.value)) {
        return { ...ONE_BAY, least: scale.min, most: scale.max, stride: Math.max(1, Math.round(scale.step)) };
    }
    const wanted = Math.max(info.gap ?? scale.step, DIVIDER.slack);
    const gap = scale.step > 0 ? roundedToStep(Math.ceil(wanted / scale.step - DIVIDER.slack) * scale.step, scale.step, 0) : wanted;
    return { ...scale, gap, least: 0, stride: 1, most: info.most ?? Math.floor((scale.max - scale.min) / gap + DIVIDER.slack) - 1 };
}

export const edgesOf = (cuts: readonly number[], { min, max }: DividerScale): number[] => [min, ...cuts, max];

export function canSplit(cuts: readonly number[], bay: number, scale: DividerScale): boolean {
    const edges = edgesOf(cuts, scale);
    return cuts.length + scale.stride <= scale.most && edges[bay + 1]! - edges[bay]! >= 2 * scale.gap - DIVIDER.slack;
}

export const canLose = (cuts: readonly number[], { least, stride }: DividerScale): boolean => cuts.length - stride >= least;

export function placeInBay(cuts: readonly number[], bay: number, place: number, scale: DividerScale): number {
    const edges = edgesOf(cuts, scale);
    const least = edges[bay]! + scale.gap;
    const most = edges[bay + 1]! - scale.gap;
    const found = onGrid(clamped(place, least, most), scale);
    const onStep = [found, found - scale.step, found + scale.step].map((each) => roundedToStep(each, scale.step, scale.min));
    return onStep.find((each) => each >= least - DIVIDER.slack && each <= most + DIVIDER.slack) ?? clamped(found, least, most);
}

export const withCut = (cuts: readonly number[], place: number): number[] => [...cuts, place].sort((first, second) => first - second);

export const withoutCut = (cuts: readonly number[], index: number): number[] => cuts.filter((_, each) => each !== index);

export const movedCut = (cuts: readonly number[], index: number, place: number, scale: DividerScale): number[] =>
    cuts.map((cut, each) => (each === index ? placeInBay(withoutCut(cuts, index), index, place, scale) : cut));

export function isThrown(cuts: readonly number[], index: number, place: number, scale: DividerScale): boolean {
    if (!canLose(cuts, scale)) {
        return false;
    }
    const edges = edgesOf(withoutCut(cuts, index), scale);
    const room = scale.gap > DIVIDER.slack ? scale.gap : (scale.max - scale.min) / (cuts.length + 1);
    const inner = scale.gap > DIVIDER.slack ? scale.gap : 0;
    return place < edges[index]! + inner - room * DIVIDER.throwShare || place > edges[index + 1]! - inner + room * DIVIDER.throwShare;
}

export function resizedBay(cuts: readonly number[], bay: number, size: number, scale: DividerScale): number[] {
    const edges = edgesOf(cuts, scale);
    const isLast = bay === cuts.length;
    const cut = isLast ? bay - 1 : bay;
    return movedCut(cuts, cut, isLast ? scale.max - size : edges[bay]! + size, scale);
}

export function bayLimits(cuts: readonly number[], bay: number, scale: DividerScale): DividerScale {
    const edges = edgesOf(cuts, scale);
    const isLast = bay === cuts.length;
    const whole = isLast ? edges[bay + 1]! - edges[bay - 1]! : edges[bay + 2]! - edges[bay]!;
    return { ...scale, min: scale.gap, max: whole - scale.gap };
}
