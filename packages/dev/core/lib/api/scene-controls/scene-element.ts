import type { Base } from "@bitbybit-dev/base";
import type { ElementFrame } from "./scene-element-types";

const ratioOf = (shown: number, own: number): number => (shown > 0 && own > 0 ? shown / own : 1);

function frameOf(element: HTMLElement): ElementFrame {
    const { left, top, width, height } = element.getBoundingClientRect();
    const across = ratioOf(width, element.offsetWidth);
    const down = ratioOf(height, element.offsetHeight);
    return { left: left + element.clientLeft * across, top: top + element.clientTop * down, across, down };
}

export function placeInElement(element: HTMLElement, [x, y]: Base.Vector2): Base.Vector2 {
    const { left, top, across, down } = frameOf(element);
    return [(x - left) / across, (y - top) / down];
}

export function placeOnPage(element: HTMLElement, [x, y]: Base.Vector2): Base.Vector2 {
    const { left, top, across, down } = frameOf(element);
    return [left + x * across, top + y * down];
}
