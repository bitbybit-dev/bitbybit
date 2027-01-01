import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { release } from "../base/release";
import { cleanedUpOnError } from "./problems";
import type { DesignRun, SketchState } from "./state";

type BuiltSketch = Models.OCCT.DesignBuiltSketch<TopoDS_Shape>;

function builtPointsOf({ points }: SketchState): Pick<BuiltSketch, "points"> {
    return points.length === 0 ? {} : { points: points.map(({ id, position }) => ({ id, position: [...position] })) };
}

export function builtSketches(document: Models.OCCT.DesignPartDocument, run: DesignRun): BuiltSketch[] {
    const built: BuiltSketch[] = [];
    return cleanedUpOnError(() => {
        document.features.forEach(feature => {
            const state = feature.type === "sketch" ? run.sketches.get(feature.id) : undefined;
            if (state !== undefined) {
                const face = run.occ.CountSubShapes(state.shape, run.occ.TopAbs_ShapeEnum.FACE, false) > 0;
                built.push({ id: feature.id, shape: state.shape.clone(), face, frame: state.frame, commands: state.commands.map(command => command ?? null), ...builtPointsOf(state) });
            }
        });
        return built;
    }, () => built.forEach(sketch => release(sketch.shape)));
}
