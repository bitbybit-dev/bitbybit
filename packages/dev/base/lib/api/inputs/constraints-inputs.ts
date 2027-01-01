/* eslint-disable @typescript-eslint/no-namespace */
import type { Base } from "./base-inputs";

/**
 * Flat sketches as plain data: points, lines, circles and arcs, and the constraints that say how they
 * lie to each other and how large they are.
 * Experimental: the shapes may still change.
 * @beta
 */
export namespace Constraints {
    /**
     * What a relation between parts of a sketch can say.
     * @beta
     */
    export enum sketchRelationTypeEnum {
        /**
         * Two points lie on each other.
         */
        coincident = "coincident",
        /**
         * A line, or the way from one point to another, runs along X.
         */
        horizontal = "horizontal",
        /**
         * A line, or the way from one point to another, runs along Y.
         */
        vertical = "vertical",
        /**
         * Two lines run the same way.
         */
        parallel = "parallel",
        /**
         * Two lines meet at a right angle, or a line meets a circle or an arc at one: it goes through the center.
         */
        perpendicular = "perpendicular",
        /**
         * Two lines lie on one straight line.
         */
        collinear = "collinear",
        /**
         * Two lines are equally long, or two circles or arcs have the same radius.
         */
        equal = "equal",
        /**
         * A point lies on a line, a circle or an arc, or where it would go on.
         */
        on = "on",
        /**
         * A line and a circle or arc, or two of those, touch without crossing.
         */
        tangent = "tangent",
        /**
         * Two circles or arcs share their center.
         */
        concentric = "concentric",
        /**
         * A point lies halfway along a line.
         */
        midpoint = "midpoint",
    }
    /**
     * What a dimension of a sketch can measure.
     * @beta
     */
    export enum sketchDimensionTypeEnum {
        /**
         * The shortest way between two parts: points, lines, circles and arcs. Two lines it keeps parallel. A
         * circle or an arc is measured at its edge, on the side it was drawn, inside another circle too; name its
         * center point to measure from there. An arc counts as the whole circle it is part of.
         */
        distance = "distance",
        /**
         * How far the second point lies from the first along X; below 0 to the left.
         */
        distanceX = "distanceX",
        /**
         * How far the second point lies from the first along Y; below 0 beneath it.
         */
        distanceY = "distanceY",
        /**
         * The length of a line, or of an arc along its bend.
         */
        length = "length",
        /**
         * The degrees from the first line to the second, counterclockwise, each from its start to its end; below 0
         * to the right. Of three points it is the angle at the second, from the first to the third. Only this number
         * says which way, not the drawing. Of one line it is the angle from X, and of an arc how far it goes round.
         */
        angle = "angle",
        /**
         * The radius of a circle or an arc.
         */
        radius = "radius",
        /**
         * The diameter of a circle or an arc. Of a point and a line, or of two lines, it is twice their distance:
         * the diameter of a part turned about the second.
         */
        diameter = "diameter",
    }
    /**
     * A point of a sketch.
     * @beta
     */
    export interface SketchPoint {
        /**
         * Its name, used by the lines, arcs and constraints that go by it.
         */
        id: string;
        /**
         * Where it lies, as X and Y in model units. Solving starts here and ends as near to it as it can.
         */
        at: Base.Point2;
    }
    /**
     * A straight line between two points of a sketch.
     * @beta
     */
    export interface SketchLine {
        /**
         * Its name, used by the constraints that go by it.
         */
        id: string;
        /**
         * The id of the point it starts at.
         */
        start: string;
        /**
         * The id of the point it ends at.
         */
        end: string;
    }
    /**
     * A full circle of a sketch.
     * @beta
     */
    export interface SketchCircle {
        /**
         * Its name, used by the constraints that go by it.
         */
        id: string;
        /**
         * The id of the point at its center.
         */
        center: string;
        /**
         * Its radius in model units, which solving may change unless a constraint holds it.
         */
        radius: number;
    }
    /**
     * An arc of a sketch, counterclockwise from its start to its end. In a solved sketch both ends are
     * equally far from its center.
     * @beta
     */
    export interface SketchArc {
        /**
         * Its name, used by the constraints that go by it.
         */
        id: string;
        /**
         * The id of the point at its center.
         */
        center: string;
        /**
         * The id of the point it starts at.
         */
        start: string;
        /**
         * The id of the point it ends at.
         */
        end: string;
        /**
         * Whether it runs clockwise instead.
         */
        clockwise?: boolean | undefined;
    }
    /**
     * A constraint that says how parts of a sketch lie to each other.
     * @beta
     */
    export interface SketchRelation {
        /**
         * A name for reports to call it by.
         */
        id?: string | undefined;
        /**
         * What it says.
         */
        type: `${sketchRelationTypeEnum}`;
        /**
         * The ids of the parts it is about: one line for `horizontal` and `vertical`, or else two parts.
         */
        of: string[];
        /**
         * Whether it has to hold, which it does when left out. With false it is kept in the list and changes nothing.
         */
        holds?: boolean | undefined;
    }
    /**
     * A constraint that gives a size.
     * @beta
     */
    export interface SketchDimension {
        /**
         * A name for reports to call it by.
         */
        id?: string | undefined;
        /**
         * What it measures.
         */
        type: `${sketchDimensionTypeEnum}`;
        /**
         * The ids of the parts it measures: one line, circle or arc, two parts, or three points for an `angle`.
         */
        of: string[];
        /**
         * The size in model units, or in degrees for an angle. Needed unless `holds` is false.
         */
        value?: number | undefined;
        /**
         * The ids of those circles and arcs in `of` whose far side a `distance` measures to, instead of the near
         * one: the overall length of a bar with round ends, say. Of two circles, one counts as inside the other
         * only when it lies wholly within it.
         */
        far?: string[] | undefined;
        /**
         * Whether the sketch has to have this size, which it does when left out. With false it only measures, and
         * the solution says how large it is in `measured`.
         */
        holds?: boolean | undefined;
    }
    /**
     * A constraint that holds a part where it is, or one point at a place given.
     * @beta
     */
    export interface SketchFixing {
        /**
         * A name for reports to call it by.
         */
        id?: string | undefined;
        /**
         * Always `fixed`.
         */
        type: "fixed";
        /**
         * The id of the point, line, circle or arc, as a list of one. A line keeps both ends, a circle its size too.
         */
        of: string[];
        /**
         * Where to hold a point, as X and Y in model units; where it lies when left out.
         */
        at?: Base.Point2 | undefined;
        /**
         * Whether it has to hold, which it does when left out. With false it is kept in the list and changes nothing.
         */
        holds?: boolean | undefined;
    }
    /**
     * A constraint that makes two parts mirror each other across a line, or lie opposite each other about a point.
     * @beta
     */
    export interface SketchSymmetry {
        /**
         * A name for reports to call it by.
         */
        id?: string | undefined;
        /**
         * Always `symmetric`.
         */
        type: "symmetric";
        /**
         * The ids of the two parts: points, lines, or circles and arcs. Lines and arcs keep their ends mirrored too.
         */
        of: string[];
        /**
         * The id of the line between them, or of the point halfway.
         */
        about: string;
        /**
         * Whether it has to hold, which it does when left out. With false it is kept in the list and changes nothing.
         */
        holds?: boolean | undefined;
    }
    /**
     * A constraint of a sketch: a relation, a size, a held point or a symmetry.
     * @beta
     */
    export type SketchConstraint = SketchRelation | SketchDimension | SketchFixing | SketchSymmetry;
    /**
     * A flat sketch: points, what is drawn between them, and the constraints on it.
     * @beta
     */
    export interface ConstrainedSketch {
        /**
         * The points everything else is drawn by.
         */
        points: SketchPoint[];
        /**
         * The straight lines.
         */
        lines?: SketchLine[] | undefined;
        /**
         * The full circles.
         */
        circles?: SketchCircle[] | undefined;
        /**
         * The arcs.
         */
        arcs?: SketchArc[] | undefined;
        /**
         * What has to hold. Their order only decides which of two that say the same is named as repeated: the
         * later.
         */
        constraints?: SketchConstraint[] | undefined;
    }
    /**
     * Something wrong with a sketch.
     * @beta
     */
    export interface SketchIssue {
        /**
         * Where in the sketch the problem is, such as `constraints[2].of`.
         */
        path: string;
        /**
         * What is wrong, in a sentence.
         */
        message: string;
    }
    /**
     * A constraint that says nothing new.
     * @beta
     */
    export interface RepeatedConstraint {
        /**
         * The constraint, by its id, or by its place such as `constraints[4]`.
         */
        constraint: string;
        /**
         * The constraints that already say it together.
         */
        by: string[];
    }
    /**
     * A constraint that does not hold after solving.
     * @beta
     */
    export interface MissedConstraint {
        /**
         * The constraint, by its id, or by its place such as `constraints[4]`.
         */
        constraint: string;
        /**
         * How far it is missed, in model units, or in degrees for an angle and for lines that should be parallel or
         * perpendicular. For places that should be the same, as in `coincident`, it is the distance between them.
         */
        by: number;
    }
    /**
     * What a size that only measures came to.
     * @beta
     */
    export interface MeasuredSize {
        /**
         * The size, by its id, or by its place such as `constraints[4]`.
         */
        constraint: string;
        /**
         * How large it is, in model units, or in degrees for an angle.
         */
        value: number;
    }
    /**
     * A solved sketch and what its constraints leave open.
     * @beta
     */
    export interface SketchSolution {
        /**
         * The sketch with its points and radii where the constraints want them.
         */
        sketch: ConstrainedSketch;
        /**
         * Whether every constraint holds, to about a billionth of the sketch's size. Otherwise the sketch
         * lies between what the constraints ask for.
         */
        solved: boolean;
        /**
         * In how many independent ways the sketch can still move or change; 0 when it is fully held.
         */
        free: number;
        /**
         * The ids of the points, lines, circles and arcs that can still move or change size.
         */
        loose: string[];
        /**
         * The constraints that could be left out without changing anything.
         */
        repeated: RepeatedConstraint[];
        /**
         * Sets of constraints that cannot hold together, near the sketch as it was drawn.
         */
        conflicts: string[][];
        /**
         * The constraints of those sets that do not hold, and by how much. Empty when only an arc gives way, its
         * ends then unequally far from its center; `message` names it.
         */
        missed: MissedConstraint[];
        /**
         * How large the sizes with `holds` false are in the solved sketch.
         */
        measured: MeasuredSize[];
        /**
         * The same in words.
         */
        message: string;
    }
    /**
     * The flat sketch that `constraints.sketch.solve` moves into place, and what someone is pulling in it.
     * @beta
     */
    export class SolveSketchDto {
        constructor(sketch?: ConstrainedSketch, pulled?: string[]) {
            if (sketch !== undefined) { this.sketch = sketch; }
            if (pulled !== undefined) { this.pulled = pulled; }
        }
        /**
         * The points, lines, circles, arcs and constraints.
         * @default undefined
         */
        sketch!: ConstrainedSketch;
        /**
         * The ids of points just moved to where the pointer is, and of circles just resized. Each stays so,
         * or as near as the constraints allow.
         * @default undefined
         * @optional true
         */
        pulled?: string[] | undefined;
    }
    /**
     * The flat sketch that `constraints.sketch.check` looks over for mistakes.
     * @beta
     */
    export class ConstrainedSketchDto {
        constructor(sketch?: ConstrainedSketch) {
            if (sketch !== undefined) { this.sketch = sketch; }
        }
        /**
         * The points, lines, circles, arcs and constraints.
         * @default undefined
         */
        sketch!: ConstrainedSketch;
    }
    /**
     * Which size `constraints.sketch.measure` reads from a flat sketch.
     * @beta
     */
    export class MeasureSketchDto {
        constructor(sketch?: ConstrainedSketch, type?: sketchDimensionTypeEnum, of?: string[], far?: string[]) {
            if (sketch !== undefined) { this.sketch = sketch; }
            if (type !== undefined) { this.type = type; }
            if (of !== undefined) { this.of = of; }
            if (far !== undefined) { this.far = far; }
        }
        /**
         * The points, lines, circles and arcs; as drawn, or as `constraints.sketch.solve` gives them back.
         * @default undefined
         */
        sketch!: ConstrainedSketch;
        /**
         * What to measure.
         * @default distance
         */
        type?: sketchDimensionTypeEnum | undefined = sketchDimensionTypeEnum.distance;
        /**
         * The ids of the parts to measure: one line, circle or arc, two parts, or three points for an `angle`.
         * @default undefined
         */
        of!: string[];
        /**
         * Ids of circles and arcs in `of` whose far side a `distance` measures to, not the near one. One of two
         * circles is inside only when wholly within the other.
         * @default undefined
         * @optional true
         */
        far?: string[] | undefined;
    }
    /**
     * A flat sketch and where it lies in space, for `constraints.sketch.toPolylines`.
     * @beta
     */
    export class SketchPolylinesDto {
        constructor(sketch?: ConstrainedSketch, frame?: Base.Frame, segments?: number) {
            if (sketch !== undefined) { this.sketch = sketch; }
            if (frame !== undefined) { this.frame = frame; }
            if (segments !== undefined) { this.segments = segments; }
        }
        /**
         * The points, lines, circles and arcs; as drawn, or as `constraints.sketch.solve` gives them back.
         * @default undefined
         */
        sketch!: ConstrainedSketch;
        /**
         * Where the sketch lies: its X along the frame's direction, its Y in the plane across the normal. Left
         * out, it lies on the ground, its Y along minus Z.
         * @default undefined
         * @optional true
         */
        frame?: Base.Frame | undefined;
        /**
         * How many straight pieces go round a full circle, at least 3; an arc takes its share.
         * @default 48
         * @minimum 3
         * @maximum Infinity
         * @step 1
         */
        segments?: number | undefined = 48;
    }
}
