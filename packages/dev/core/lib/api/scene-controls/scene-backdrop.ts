import { hexChannels } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-forms";
import { srgbToLinear } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-space";
import { dot3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { LIGHT_FROM, LIGHTNESS_WEIGHTS, NUMBERS, PAGE_EVERY, SEE_THROUGH, SOLID_FROM } from "./scene-backdrop.constants";
import { CHANNEL_TOP } from "./scene-style.constants";

type Channels = readonly number[];

const isLightColor = ([red = 0, green = 0, blue = 0]: Channels): boolean => {
    const linear = (channel: number): number => srgbToLinear(channel / CHANNEL_TOP);
    return dot3([linear(red), linear(green), linear(blue)], LIGHTNESS_WEIGHTS) > LIGHT_FROM;
};

const parentOf = (node: Element): Element | null => {
    const root = node.getRootNode();
    return node.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
};

function paintedChannels(color: string, page: Document): Channels {
    const canvas = page.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) {
        return [0, 0, 0, 0];
    }
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;
    return [red, green, blue, alpha / CHANNEL_TOP];
}

export class SceneBackdrop {
    private color: string | undefined;
    private light = false;
    private pageLight = false;
    private pageAt = -Infinity;
    private readonly painted = new Map<string, Channels>();

    constructor(private readonly element: HTMLElement) { }

    isLight(color: string | undefined, time: number): boolean {
        if (color === SEE_THROUGH) {
            if (time >= this.pageAt + PAGE_EVERY) {
                this.pageAt = time;
                this.pageLight = this.readPage();
            }
            return this.pageLight;
        }
        if (color !== this.color) {
            this.color = color;
            const channels = color === undefined ? undefined : hexChannels(color);
            this.light = channels !== undefined && isLightColor(channels);
        }
        return this.light;
    }

    private readPage(): boolean {
        const { ownerDocument } = this.element;
        for (let node: Element | null = this.element; node; node = parentOf(node)) {
            const channels = this.channelsOf(ownerDocument.defaultView?.getComputedStyle(node).backgroundColor ?? "", ownerDocument);
            if ((channels[LIGHTNESS_WEIGHTS.length] ?? 1) >= SOLID_FROM) {
                return isLightColor(channels);
            }
        }
        return true;
    }

    private channelsOf(color: string, page: Document): Channels {
        if (color === "" || color === SEE_THROUGH) {
            return [0, 0, 0, 0];
        }
        if (color.startsWith("rgb")) {
            return (color.match(NUMBERS) ?? []).map(Number);
        }
        const channels = this.painted.get(color) ?? paintedChannels(color, page);
        this.painted.set(color, channels);
        return channels;
    }
}
