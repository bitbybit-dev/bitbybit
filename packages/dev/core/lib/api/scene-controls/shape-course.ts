import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add3, dot3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { facesNowhere, flatArea } from "./pad-area";
import { padPlaneOf } from "./pad-plane";
import type { PadScales } from "./pad-types";
import { AXES, NO_GRASP } from "./pad.constants";
import type { SceneShapeOptions, SceneShapePlace, SceneShapeRails } from "./scene-kinds-types";
import type { ShapeCourse } from "./shape-types";
import { SHAPE } from "./shape.constants";

const isRails = (place: SceneShapePlace): place is SceneShapeRails => "points" in place;

function railsCourse({ points, directions, scale = 1, facing }: SceneShapeRails): ShapeCourse | undefined {
    const ways = points.map((_, index) => unitOf(directions[directions.length === 1 ? 0 : index] ?? [0, 0, 0]));
    if (points.length === 0 || scale === 0 || !ways.every((way) => way !== undefined)) {
        return undefined;
    }
    const pointAt = (index: number, [number]: Base.Vector2): Base.Point3 => add3(points[index]!, scale3(ways[index]!, number * scale));
    return {
        count: points.length, axes: [0], facing: facing && unitOf(facing), pointAt,
        wayAt: (index) => scale3(ways[index]!, Math.sign(scale)),
        graspAt: (view, index, numbers) => ({ ...NO_GRASP, lifts: Math.abs(dot3(ways[index]!, view.towardsEye(pointAt(index, numbers)))) > SHAPE.pointingAtEye }),
        under: (view, x, y, index, start, { lifts }) => {
            const at = pointAt(index, start);
            if (lifts) {
                const towards = dot3(ways[index]!, view.towardsEye(at)) * scale;
                return [start[0] + (view.project(at).y - y) * view.unitsPerPixel(at) / (Math.abs(scale) * Math.sign(towards)), 0];
            }
            const steps = view.alongLine(x, y, at, scale3(ways[index]!, scale));
            return steps === undefined ? undefined : [start[0] + steps, 0];
        },
    };
}

export function shapeCourseOf(place: SceneShapePlace, scales: PadScales): ShapeCourse | undefined {
    if (isRails(place)) {
        return facesNowhere(place.facing) ? undefined : railsCourse(place);
    }
    const plane = padPlaneOf(place);
    if (!plane || facesNowhere(place.facing)) {
        return undefined;
    }
    const area = flatArea(plane, scales);
    return {
        count: Infinity, axes: AXES, facing: area.facing,
        pointAt: (_, numbers) => area.pointAt(numbers),
        wayAt: (_, axis) => plane.ways[axis],
        graspAt: (view, _, numbers) => ({ ...area.graspAt(view, numbers), lifts: false }),
        under: (view, x, y, _, start, grasp) => area.under(view, x, y, start, grasp)?.numbers,
    };
}

function railsMistake({ points, directions, scale, facing }: SceneShapeRails): string | undefined {
    if (points.length === 0) {
        return "A shape needs at least one point.";
    }
    if (directions.length !== 1 && directions.length !== points.length) {
        return `The points of a shape need one direction for all of them or one for each; ${String(directions.length)} given for ${String(points.length)}.`;
    }
    return railsCourse({ points, directions, scale, facing }) ? undefined : "The directions of a shape need a length, and its scale must not be 0.";
}

export function shapeMistake({ place, values }: SceneShapeOptions): string | undefined {
    if (typeof place === "function") {
        return undefined;
    }
    const axes = isRails(place) ? 1 : 2;
    if (values.length !== axes) {
        return `The points of a shape need ${axes === 1 ? "one list when they move along lines" : "two lists when they move over a flat area"}; ${String(values.length)} given.`;
    }
    if (facesNowhere(place.facing)) {
        return "The facing of a shape has no direction.";
    }
    if (isRails(place)) {
        return railsMistake(place);
    }
    return padPlaneOf(place) ? undefined : "The two directions of the area of a shape must run apart, and its scale must not be 0.";
}
