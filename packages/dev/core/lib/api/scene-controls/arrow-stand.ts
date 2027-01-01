import type { Base } from "@bitbybit-dev/base";
import { isTriple, unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add3, cross3, dot3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { ArrowStand } from "./arrow-types";
import { ARROW } from "./arrow.constants";
import { facesNowhere } from "./pad-area";
import type { SceneArrowOptions, SceneArrowPlace } from "./scene-kinds-types";
import { isSize } from "./scene-number-info";

const SCENE_DIRECTIONS: readonly [Base.Vector3, Base.Vector3, Base.Vector3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export const isSameWay = (first: Base.Vector3, second: Base.Vector3): boolean => dot3(first, second) > ARROW.same;

export function arrowStandOf({ from, directions = SCENE_DIRECTIONS, scale = 1, towards = [], facing }: SceneArrowPlace): ArrowStand | undefined {
    const [first, second, third] = directions.map((direction) => unitOf(direction));
    const preferred = towards.map((way) => unitOf(way));
    if (!isTriple(from) || !isSize(scale) || scale < 0 || facesNowhere(facing) || !first || !second || !third || !preferred.every((way) => way !== undefined)) {
        return undefined;
    }
    const space = dot3(cross3(first, second), third);
    if (Math.abs(space) < ARROW.flat) {
        return undefined;
    }
    const measures = [cross3(second, third), cross3(third, first), cross3(first, second)].map((way) => scale3(way, 1 / space));
    const both = [...preferred, first, second, third].flatMap((way) => [way, scale3(way, -1)]);
    return {
        from, rest: preferred[0] ?? first, unitsPerNumber: scale, facing: facing && unitOf(facing),
        ways: both.filter((way, index) => both.findIndex((each) => isSameWay(each, way)) === index),
        vectorOf: ([along, across, up]) => add3(add3(scale3(first, along), scale3(second, across)), scale3(third, up)),
        numbersOf: (vector) => measures.map((measure) => dot3(vector, measure)) as Base.Vector3,
    };
}

export function arrowMistake({ place }: SceneArrowOptions): string | undefined {
    return typeof place === "function" || arrowStandOf(place) ? undefined
        : "An arrow needs a place to start from and three directions that run apart, every way it is drawn to needs a length, and its scale must be above 0.";
}
