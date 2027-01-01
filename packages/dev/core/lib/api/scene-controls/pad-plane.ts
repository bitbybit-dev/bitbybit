import { isTriple, unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add3, cross3, dot3, scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { ScenePadPlane } from "./scene-kinds-types";
import type { PadPlane } from "./pad-types";

export function padPlaneOf({ from, directions, scale = 1, facing }: ScenePadPlane): PadPlane | undefined {
    const [firstScale, secondScale] = typeof scale === "number" ? [scale, scale] : scale;
    const first = unitOf(scale3(directions[0], firstScale));
    const second = unitOf(scale3(directions[1], secondScale));
    const crossed = first && second && cross3(first, second);
    const normal = crossed && unitOf(crossed);
    if (!first || !second || !normal || !isTriple(from)) {
        return undefined;
    }
    const [firstUnits, secondUnits] = [Math.abs(firstScale), Math.abs(secondScale)];
    const area = dot3(crossed, normal);
    return {
        from, normal, ways: [first, second], facing: facing && unitOf(facing), unitsPerNumber: [firstUnits, secondUnits],
        pointAt: ([along, across]) => add3(from, add3(scale3(first, along * firstUnits), scale3(second, across * secondUnits))),
        numbersAt: (point) => {
            const away = subtract3(point, from);
            return [dot3(cross3(away, second), normal) / area / firstUnits, dot3(cross3(first, away), normal) / area / secondUnits];
        },
    };
}
