import type { Constraints } from "../../inputs";
import type { DesignExpressions, DesignSketchFeature } from "./document";

/**
 * How `designSolvedSketch` solves a sketch: for which `configuration` of the document, with which values
 * instead of the document's (`overrides`, by parameter name), and what someone is pulling. `pulled` gives the
 * place each part is pulled to, by the names constraints use: a point goes there, or as near as the
 * constraints allow, a circle until it passes through it, and everything else gives way.
 * @beta
 */
export interface DesignSketchChoice {
    configuration?: string | undefined;
    overrides?: Readonly<Record<string, number | string | boolean>> | undefined;
    pulled?: Readonly<Record<string, readonly [number, number]>> | undefined;
}

/**
 * A constraint of a sketch feature: what `constraints.sketch.solve` takes, with every number allowed to
 * be an expression. `of` and `about` name parts of the sketch: a line, an arc or a circle by its
 * command's id, its ends as `<id>.start` and `<id>.end`, the middle of a circle, an arc or a gear as
 * `<id>.centre`, where a rack starts as `<id>.start`, the points a Bezier curve is pulled toward as
 * `<id>.control`, or `<id>.control1` and `<id>.control2`, a point of `points` by its own id, and the
 * sketch's own `origin`, `xAxis` and `yAxis`. A corner that is rounded or beveled is where its two sides
 * would meet. A distance to a circle or an arc goes to its edge when its command is named, and to its
 * middle when `<id>.centre` is.
 * @beta
 */
export type DesignSketchConstraint = DesignExpressions<Constraints.SketchConstraint>;

/**
 * A sketch feature solved for one set of parameter values, as `design.solveSketch` gives it: the
 * `feature` with the plain numbers of its pens where its constraints want them, ready to be stored in
 * place of the one in the document, and what the solving found. Where the constraints cannot hold,
 * `solved` is false and the `feature` is as it was. `loose` names the parts that can still
 * move, `repeated`, `conflicts` and `missed` constraints by their `id`, or by their place such as
 * `constraints[2]`; `measured` has the size of each one that only measures. What the pen itself holds is named by its command and property, such as
 * `base.type` for an `hLine` that has to stay level and `base.length` for a length that is an expression.
 * @beta
 */
export interface DesignSolvedSketch extends Omit<Constraints.SketchSolution, "sketch"> {
    feature: DesignSketchFeature;
}
