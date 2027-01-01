import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { leanFrom, reachPast } from "../base/extrude-reach";
import type { Plane, Reach } from "../base/extrude-until-types";
import type { ExtrudeExtent, Farther } from "./extrude-extent-types";
import { ALONG_THE_SKETCH, HALF } from "./constants";
import { bodyOf } from "./helpers";
import { tripleOf, unitVector } from "./placement";
import { DesignProblem, pointer } from "./problems";
import type { DesignRun, SketchState } from "./state";
import { directionOf, numberOf } from "./values";

type Heading = 1 | -1;

function planeOf(sketch: SketchState): Plane {
    return { origin: sketch.frame.origin, normal: sketch.normal };
}

function leanOf(sketch: SketchState, along: Inputs.Base.Vector3, path: string, run: DesignRun): number {
    return leanFrom(run.och, planeOf(sketch), along, () => new DesignProblem(pointer(path, "direction"), ALONG_THE_SKETCH));
}

function reachOfCopies(body: string, sketch: SketchState, lean: number, farther: Farther, run: DesignRun): Reach {
    const { center, size } = run.occt.operations.boundingBoxOfShape({ shape: bodyOf(body, run).shape });
    const away = run.base.vector.length({ vector: tripleOf(run.base.vector.sub({ first: center, second: sketch.frame.origin })) });
    return { past: (run.base.vector.length({ vector: size }) + away + farther(center)) / Math.abs(lean), meets: true };
}

function alongOf(feature: Models.OCCT.DesignExtrudeFeature, sketch: SketchState, path: string, run: DesignRun): Inputs.Base.Vector3 {
    return feature.direction === undefined ? sketch.normal : tripleOf(unitVector(directionOf(feature.direction, run.parameters, pointer(path, "direction")), pointer(path, "direction"), run.base));
}

function headed(feature: Models.OCCT.DesignExtrudeFeature, along: Inputs.Base.Vector3, run: DesignRun): Inputs.Base.Vector3 {
    return feature.flip === true ? tripleOf(run.base.vector.neg({ vector: along })) : along;
}

export function headingOf(feature: Models.OCCT.DesignExtrudeFeature, sketch: SketchState, path: string, run: DesignRun): Inputs.Base.Vector3 {
    return headed(feature, alongOf(feature, sketch, path, run), run);
}

export function wayBack(feature: Models.OCCT.DesignExtrudeFeature): string {
    return feature.flip === true ? "leave flip out" : "set flip";
}

function secondOf(feature: Models.OCCT.DesignExtrudeFeature, path: string, run: DesignRun): number {
    if (feature.secondDistance === undefined) {
        return 0;
    }
    const second = numberOf(feature.secondDistance, run.parameters, pointer(path, "secondDistance"));
    if (second <= 0) {
        throw new DesignProblem(pointer(path, "secondDistance"), `the second distance is above 0, not ${second}: it goes the other way from the first by itself`);
    }
    return second;
}

function extentPastBody(feature: Models.OCCT.DesignExtrudeFeature, sketch: SketchState, path: string, run: DesignRun, farther?: Farther): ExtrudeExtent {
    const along = alongOf(feature, sketch, path, run);
    const lean = leanOf(sketch, along, path, run);
    const reach = (heading: Heading): Reach => farther === undefined
        ? reachPast(run.och, bodyOf(feature.body!, run).shape, planeOf(sketch), heading * lean)
        : reachOfCopies(feature.body!, sketch, lean, farther, run);
    if (feature.symmetric === true) {
        const before = reach(-1).past;
        return { along, before, length: before + reach(1).past };
    }
    const { past, meets } = reach(feature.flip === true ? -1 : 1);
    if (!meets) {
        throw new DesignProblem(pointer(path, "through"), `the whole body lies on the other side of the sketch: ${wayBack(feature)} to go that way`);
    }
    const before = secondOf(feature, path, run);
    return { along: headed(feature, along, run), before, length: before + past };
}

export function extrudeExtent(feature: Models.OCCT.DesignExtrudeFeature, sketch: SketchState, path: string, run: DesignRun, farther?: Farther): ExtrudeExtent {
    if (feature.through === true) {
        return extentPastBody(feature, sketch, path, run, farther);
    }
    const distance = numberOf(feature.distance!, run.parameters, pointer(path, "distance"));
    if (distance === 0) {
        throw new DesignProblem(pointer(path, "distance"), "the distance is 0");
    }
    const before = feature.symmetric === true ? HALF * distance : Math.sign(distance) * secondOf(feature, path, run);
    return { along: alongOf(feature, sketch, path, run), before, length: feature.symmetric === true ? distance : before + distance };
}
