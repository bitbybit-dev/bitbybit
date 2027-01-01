import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add2, between2, dot3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { padPlaneOf } from "./pad-plane";
import { padSurfaceOf } from "./pad-surface";
import type { PadArea, PadPlane, PadScales } from "./pad-types";
import { NO_GRASP, PAD, SURFACE } from "./pad.constants";
import type { ScenePadOptions, ScenePadPlace } from "./scene-kinds-types";

export const isWithin = (numbers: Base.Vector2, scales: PadScales): boolean => scales.every(({ min, max }, axis) => numbers[axis]! >= min && numbers[axis]! <= max);

export const facesNowhere = (facing: Base.Vector3 | undefined): boolean => facing !== undefined && unitOf(facing) === undefined;

export function flatArea(plane: PadPlane, scales: PadScales): PadArea {
    const { ways, normal, unitsPerNumber, facing } = plane;
    const pointAt = (numbers: Base.Vector2): Base.Point3 => plane.pointAt(numbers);
    return {
        bent: false, closed: [false, false], facing, pointAt,
        waysAt: () => ways,
        unitsAt: () => unitsPerNumber,
        graspAt: (view, numbers) => {
            const toEye = view.towardsEye(pointAt(numbers));
            const [first, second] = ways.map((way) => Math.abs(dot3(way, toEye))) as [number, number];
            const isEdgeOn = Math.abs(dot3(normal, toEye)) < PAD.edgeOn;
            return { ...NO_GRASP, slide: isEdgeOn ? (first < second ? 0 : 1) : undefined };
        },
        under: (view, x, y, now, { slide }) => {
            if (slide === undefined) {
                const point = view.onPlane(x, y, plane.from, normal);
                const numbers = point && plane.numbersAt(point);
                return numbers && { numbers, inside: isWithin(numbers, scales) };
            }
            const steps = view.alongLine(x, y, pointAt(now), scale3(ways[slide], unitsPerNumber[slide]));
            return steps === undefined ? undefined : { numbers: add2(now, slide === 0 ? [steps, 0] : [0, steps]), inside: false };
        },
    };
}

export function padAreaOf(place: ScenePadPlace, scales: PadScales): PadArea | undefined {
    if (facesNowhere(place.facing)) {
        return undefined;
    }
    if ("at" in place) {
        return padSurfaceOf(place, scales);
    }
    const plane = padPlaneOf(place);
    return plane && flatArea(plane, scales);
}

export function padMistake({ place }: ScenePadOptions): string | undefined {
    if (typeof place === "function") {
        return undefined;
    }
    if (facesNowhere(place.facing)) {
        return "The facing of a pad has no direction.";
    }
    return "at" in place || padPlaneOf(place) ? undefined : "A pad needs a place to start from and two directions that run apart, and its scale must not be 0.";
}

export function padLine(area: PadArea, from: Base.Vector2, to: Base.Vector2, pieces: number = SURFACE.pieces): Base.Point3[] {
    const count = area.bent ? pieces : 1;
    return Array.from({ length: count + 1 }, (_, index) => area.pointAt(between2(from, to, index / count)));
}
