import { linearToSrgb, srgbToLinear } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-space";
import { clamped, interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { SceneControlsHost } from "./scene-host-types";
import { DARK_BEHIND, LIGHT_BEHIND, LIGHT_FROM } from "./scene-light-mixing.constants";
import type { SceneRgb } from "./scene-style-types";

export function alphaInLight(alpha: number, lightness: number): number {
    if (alpha <= 0 || alpha >= 1) {
        return clamped(alpha, 0, 1);
    }
    const behind = lightness < LIGHT_FROM ? LIGHT_BEHIND : DARK_BEHIND;
    const from = srgbToLinear(behind);
    return (srgbToLinear(interpolated(behind, lightness, alpha)) - from) / (srgbToLinear(lightness) - from);
}

export class SceneLightMixing {
    private color: SceneRgb | undefined;
    private lightness = 0;

    constructor(private readonly space: SceneControlsHost["colorSpace"]) { }

    alphaOf(color: SceneRgb, alpha: number): number {
        if (color !== this.color) {
            const most = Math.max(...color);
            this.color = color;
            this.lightness = this.space === "linear" ? linearToSrgb(most) : most;
        }
        return alphaInLight(alpha, this.lightness);
    }
}
