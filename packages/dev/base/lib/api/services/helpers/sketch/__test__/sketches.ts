import type * as Inputs from "../../../../inputs";
import { gap, heading } from "./measured";

type Sketch = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;
type Point = Inputs.Base.Point2;

export const seeded = (seed: number): (() => number) => {
    let state = seed * 7919 + 17;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
};

export const jittered = (sketch: Sketch, off: number, seed: number): Sketch => {
    const next = seeded(seed);
    return { ...sketch, points: sketch.points.map(({ id, at }) => ({ id, at: [at[0] + off * (2 * next() - 1), at[1] + off * (2 * next() - 1)] })) };
};

export const drawnRandomly = (count: number, off: number, seed: number): Sketch => {
    const next = seeded(seed);
    const upTo = (most: number): number => Math.floor(next() * most);
    const points = Array.from({ length: count }, (_, at) => ({ id: `p${at}`, at: [next() * 100, next() * 100] as Point }));
    const lines = points.slice(1).map(({ id }, at) => ({ id: `l${at + 1}`, start: `p${upTo(at + 1)}`, end: id }));
    const placeOf = (id: string): Point => points.find(point => point.id === id)!.at;
    const lineOf = (id: string): readonly [Point, Point] => {
        const { start, end } = lines.find(line => line.id === id)!;
        return [placeOf(start), placeOf(end)];
    };
    const sized = (type: Inputs.Constraints.SketchDimension["type"], of: string[]): Constraint => {
        const [first, second] = of as [string, string];
        const value = type === "length" ? gap(...lineOf(first)) : type === "angle" ? heading(lineOf(second)) - heading(lineOf(first))
            : type === "distance" ? gap(placeOf(first), placeOf(second)) : placeOf(second)[type === "distanceX" ? 0 : 1] - placeOf(first)[type === "distanceX" ? 0 : 1];
        return { type, of, value };
    };
    const constraints = points.slice(1).flatMap(({ id }, at) => {
        const own = at + 1;
        const earlier = `p${upTo(own)}`;
        const kind = upTo(6);
        const main = kind <= 1 ? sized("length", [`l${own}`]) : kind === 2 && own > 1 ? sized("angle", [`l${1 + upTo(own - 1)}`, `l${own}`]) : kind === 3 ? sized("distanceX", [earlier, id]) : kind === 4 ? sized("distanceY", [earlier, id]) : sized("distance", [earlier, id]);
        const other = `p${upTo(own)}`;
        return next() < 0.7 && other !== earlier ? [main, sized("distance", [other, id])] : [main];
    });
    const drawn = jittered({ points, lines, constraints: [{ type: "fixed", of: ["p0"], at: points[0]!.at }, ...constraints] }, off, seed + 1);
    return { ...drawn, points: drawn.points.map(point => (point.id === "p0" ? points[0]! : point)) };
};

const isLine = (sketch: Sketch, id: string): boolean => sketch.lines?.some(line => line.id === id) === true;

const movedBy = (sketch: Sketch, move: (at: Point) => Point, reword: (constraint: Constraint) => Constraint): Sketch => ({
    ...sketch,
    points: sketch.points.map(({ id, at }) => ({ id, at: move(at) })),
    ...sketch.constraints && { constraints: sketch.constraints.map(constraint => reword(constraint.type === "fixed" && constraint.at ? { ...constraint, at: move(constraint.at) } : constraint)) },
});

export const seenInMirror = (sketch: Sketch): Sketch => ({
    ...movedBy(sketch, ([x, y]) => [-x, y], constraint => {
        if (constraint.type === "distanceX" || constraint.type === "angle" && constraint.of.length > 1) {
            return { ...constraint, value: -constraint.value! };
        }
        return constraint.type === "angle" && isLine(sketch, constraint.of[0]!) ? { ...constraint, value: 180 - constraint.value! } : constraint;
    }),
    ...sketch.arcs && { arcs: sketch.arcs.map(arc => ({ ...arc, clockwise: arc.clockwise !== true })) },
});

export const quarterTurned = (sketch: Sketch): Sketch => movedBy(sketch, ([x, y]) => [-y, x], constraint => {
    switch (constraint.type) {
        case "horizontal": return { ...constraint, type: "vertical" };
        case "vertical": return { ...constraint, type: "horizontal" };
        case "distanceX": return { ...constraint, type: "distanceY" };
        case "distanceY": return { ...constraint, type: "distanceX", value: -constraint.value! };
        case "angle": return constraint.of.length === 1 && isLine(sketch, constraint.of[0]!) ? { ...constraint, value: constraint.value! + 90 } : constraint;
        default: return constraint;
    }
});
