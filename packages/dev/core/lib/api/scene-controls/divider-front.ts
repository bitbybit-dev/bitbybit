import type { DividerFront } from "./divider-types";
import { padPlaneOf } from "./pad-plane";
import type { SceneFrontPlace } from "./scene-kinds-types";
import { isSize } from "./scene-number-info";

export function dividerFrontOf({ from, direction, across, length, width, facing }: SceneFrontPlace): DividerFront | undefined {
    const plane = padPlaneOf({ from, directions: [across, direction], facing });
    if (!plane || !isSize(length) || !isSize(width)) {
        return undefined;
    }
    return {
        normal: plane.normal, facing: plane.facing,
        pointAt: (side, along) => plane.pointAt([side * width, along * length]),
        sharesAt: (point) => {
            const [side, along] = plane.numbersAt(point);
            return [side / width, along / length];
        },
    };
}
