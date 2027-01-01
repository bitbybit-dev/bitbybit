import * as Inputs from "../../inputs";
import type * as Resolved from "../../resolved-inputs";
import { resolveDto } from "../../kernel-calls";
import { GROUND_FRAME } from "../helpers/geometry/frame-axes";
import { checkedFrame, checkedWhole } from "../helpers/geometry/input-checks";
import { refuseWrongPulls, refuseWrongSize, refuseWrongSketch, sketchIssues } from "../helpers/sketch/check-sketch";
import { sizeIn } from "../helpers/sketch/measured-sizes";
import { sketchPolylines } from "../helpers/sketch/sketch-polylines";
import { solvedSketch } from "../helpers/sketch/solve-sketch";

const FEWEST_AROUND = 3;

/**
 * Flat sketches held by constraints, as plain data and with no CAD kernel needed: points, lines,
 * circles and arcs, moved to where their dimensions and relations want them.
 * Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class ConstraintsSketch {
    /**
     * Moves the points of a sketch and sizes its circles so that every constraint holds, staying as
     * near to the drawing as they allow.
     *
     * Constraints that conflict or repeat others are named. Of several answers it finds the one
     * that looks like the drawing.
     *
     * To drag a point, put it under the pointer, name it in `pulled` and solve again.
     * @param inputs - The sketch and its constraints, and what is being pulled
     * @returns The solved sketch, what is still free to move, and what repeats or conflicts
     * @group solve
     * @shortname solve sketch
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const { sketch, solved, free } = bitbybit.constraints.sketch.solve({
     *     sketch: {
     *         points: [{ id: "a", at: [0, 0] }, { id: "b", at: [9, 1] }, { id: "c", at: [8, 6] }],
     *         lines: [{ id: "base", start: "a", end: "b" }, { id: "side", start: "b", end: "c" }],
     *         constraints: [
     *             { type: "fixed", of: ["a"] },
     *             { type: "horizontal", of: ["base"] },
     *             { type: "perpendicular", of: ["base", "side"] },
     *             { type: "length", of: ["base"], value: 10 },
     *             { type: "length", of: ["side"], value: 5 },
     *         ],
     *     },
     * });
     * ```
     */
    solve(inputs: Inputs.Constraints.SolveSketchDto): Inputs.Constraints.SketchSolution {
        const { sketch, pulled } = resolveDto(Inputs.Constraints.SolveSketchDto, inputs);
        refuseWrongSketch(sketch);
        if (pulled !== undefined) {
            refuseWrongPulls(pulled, sketch);
        }
        return solvedSketch(sketch, { pulled });
    }

    /**
     * Lists what is wrong with a sketch: names used twice, constraints about parts it does not have,
     * lines without a length, properties that do not exist.
     *
     * Run it on a sketch from a file or written by hand; `solve` refuses one that has issues.
     * @param inputs - The sketch
     * @returns What is wrong, each a path such as `constraints[2].of` and a sentence; empty when nothing is
     * @group read
     * @shortname check sketch
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const issues = bitbybit.constraints.sketch.check({ sketch: JSON.parse(text) });
     * const usable = issues.length === 0;
     * ```
     */
    check(inputs: Inputs.Constraints.ConstrainedSketchDto): Inputs.Constraints.SketchIssue[] {
        return sketchIssues(resolveDto(Inputs.Constraints.ConstrainedSketchDto, inputs).sketch);
    }

    /**
     * Measures one size of a sketch the way a constraint of that type would hold it: how far two parts
     * are apart, how long a line or an arc is, an angle in degrees, a radius.
     *
     * Naming a circle or an arc measures to its edge, naming its center to the center. Edges that
     * overlap give a number below 0.
     * @param inputs - The sketch, the type of size and the parts it is about
     * @returns The size, in the unit the sketch is drawn in, or in degrees for an angle
     * @group read
     * @shortname measure sketch
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const wall = bitbybit.constraints.sketch.measure({
     *     sketch: {
     *         points: [{ id: "a", at: [0, 0] }, { id: "b", at: [40, 0] }, { id: "middle", at: [20, 12] }],
     *         lines: [{ id: "base", start: "a", end: "b" }],
     *         circles: [{ id: "hole", center: "middle", radius: 4 }],
     *     },
     *     type: Bit.Inputs.Constraints.sketchDimensionTypeEnum.distance,
     *     of: ["base", "hole"],
     * });
     * ```
     */
    measure(inputs: Inputs.Constraints.MeasureSketchDto): number {
        const { sketch, type, of, far } = resolveDto(Inputs.Constraints.MeasureSketchDto, inputs) as Resolved.Constraints.MeasureSketchDto;
        refuseWrongSketch(sketch);
        refuseWrongSize({ type, of, far }, sketch);
        return sizeIn(sketch, { type, of, far });
    }

    /**
     * Turns the lines, circles and arcs of a sketch into polylines in space, ready to draw.
     *
     * Each part gives one polyline: the lines first, then the circles, which are closed, then the arcs.
     * A point that nothing is drawn from gives none.
     * @param inputs - The sketch, the frame it lies in and how finely circles are divided
     * @returns The polylines, one per line, circle and arc
     * @group convert
     * @shortname sketch to polylines
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const { sketch } = bitbybit.constraints.sketch.solve({
     *     sketch: {
     *         points: [{ id: "middle", at: [1, 1] }],
     *         circles: [{ id: "hole", center: "middle", radius: 3 }],
     *         constraints: [{ type: "radius", of: ["hole"], value: 2.5 }],
     *     },
     * });
     * const outline = bitbybit.constraints.sketch.toPolylines({ sketch, segments: 64 });
     * ```
     */
    toPolylines(inputs: Inputs.Constraints.SketchPolylinesDto): Inputs.Base.Polyline3[] {
        const { sketch, frame = GROUND_FRAME, segments } = resolveDto(Inputs.Constraints.SketchPolylinesDto, inputs) as Resolved.Constraints.SketchPolylinesDto;
        refuseWrongSketch(sketch);
        return sketchPolylines(sketch, checkedFrame(frame, "frame"), checkedWhole(segments, "segments", FEWEST_AROUND));
    }
}
