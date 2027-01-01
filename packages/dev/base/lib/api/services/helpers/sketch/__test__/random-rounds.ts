import type * as Inputs from "../../../../inputs";
import { measuredSize } from "./measured";
import { jittered, seeded } from "./sketches";

type Sketch = Inputs.Constraints.ConstrainedSketch;
type Dimension = Inputs.Constraints.SketchDimension;
type Point = Inputs.Base.Point2;
type Asked = Pick<Dimension, "type" | "of" | "far">;

const LEAST_SIZE = 6;

export const roundsDrawnRandomly = (count: number, off: number, seed: number): Sketch => {
    const next = seeded(seed);
    const upTo = (most: number): number => Math.floor(next() * most);
    const anywhere = (): Point => [next() * 200, next() * 200];
    const points: { id: string, at: Point }[] = [{ id: "p0", at: [0, 0] }, { id: "p1", at: [200, 20] }];
    const lines: Inputs.Constraints.SketchLine[] = [{ id: "l0", start: "p0", end: "p1" }];
    const circles: Inputs.Constraints.SketchCircle[] = [];
    const arcs: Inputs.Constraints.SketchArc[] = [];
    const constraints: Inputs.Constraints.SketchConstraint[] = [{ type: "fixed", of: ["p0"], at: points[0]!.at }, { type: "fixed", of: ["p1"], at: points[1]!.at }];
    const truth: Sketch = { points, lines, circles, arcs, constraints };
    const areAcross = ([first, second]: readonly string[], far: readonly string[] = []): boolean => {
        const [one, other] = [first!, second!].map(id => [...circles, ...arcs].find(round => round.id === id));
        if (one === undefined || other === undefined || far.length > 0) {
            return false;
        }
        const [radius, otherRadius] = [one, other].map(({ id }) => measuredSize(truth, { type: "radius", of: [id] })) as [number, number];
        const between = measuredSize(truth, { type: "distance", of: [one.center, other.center] });
        return between < radius + otherRadius + LEAST_SIZE && between > Math.abs(radius - otherRadius) - LEAST_SIZE;
    };
    const ask = (asked: Asked): boolean => {
        const value = measuredSize(truth, asked);
        const isKept = asked.type === "angle" && !asked.of[0]!.startsWith("a") || !(asked.type === "distance" && areAcross(asked.of, asked.far)) && value > LEAST_SIZE;
        if (isKept) {
            constraints.push({ ...asked, value });
        }
        return isKept;
    };
    const place = (part: string, own: string): void => {
        const others = [...points.map(({ id }) => id), ...lines.map(({ id }) => id), ...circles.map(({ id }) => id), ...arcs.map(({ id }) => id)].filter(id => id.slice(1) !== own && !id.slice(1).startsWith(`${own}`));
        for (let left = 2, tries = 0; left > 0 && tries < 40; tries++) {
            const other = others[upTo(others.length)]!;
            const far = [part, other].filter(id => "ca".includes(id[0]!) && next() < 0.3);
            const of = next() < 0.5 ? [part, other] : [other, part];
            const isTold = constraints.some(one => one.of.includes(part) && one.of.includes(other));
            if (!isTold && ask({ type: "distance", of, ...far.length > 0 && { far } })) {
                left--;
            }
        }
    };
    for (let at = 2; at < count + 2; at++) {
        const own = `${at}`;
        const kind = upTo(3);
        points.push({ id: `p${own}`, at: anywhere() });
        if (kind === 0) {
            circles.push({ id: `c${own}`, center: `p${own}`, radius: 8 + next() * 30 });
            ask({ type: next() < 0.5 ? "radius" : "diameter", of: [`c${own}`] });
            place(next() < 0.7 ? `c${own}` : `p${own}`, own);
        } else if (kind === 1) {
            const start = `p${upTo(at)}`;
            lines.push({ id: `l${own}`, start: points.some(({ id }) => id === start) ? start : "p0", end: `p${own}` });
            ask(next() < 0.5 ? { type: "length", of: [`l${own}`] } : { type: "angle", of: [`l${own}`] });
            const other = [...circles, ...arcs][0];
            if (other === undefined || !ask({ type: "distance", of: [`p${own}`, other.id] })) {
                ask({ type: "distance", of: [`p${own}`, "p1"] });
            }
        } else {
            const [radius, from, sweep] = [10 + next() * 30, next() * 2 * Math.PI, (0.15 + 0.7 * next()) * 2 * Math.PI];
            const isClockwise = next() < 0.5;
            const middle = points.at(-1)!.at;
            const onArc = (angle: number): Point => [middle[0] + radius * Math.cos(angle), middle[1] + radius * Math.sin(angle)];
            points.push({ id: `p${own}s`, at: onArc(from) }, { id: `p${own}e`, at: onArc(from + (isClockwise ? -sweep : sweep)) });
            arcs.push({ id: `a${own}`, center: `p${own}`, start: `p${own}s`, end: `p${own}e`, clockwise: isClockwise });
            ask(next() < 0.5 ? { type: "radius", of: [`a${own}`] } : { type: "length", of: [`a${own}`] });
            ask({ type: "angle", of: [`a${own}`] });
            place(next() < 0.7 ? `a${own}` : `p${own}`, own);
        }
    }
    const drawn = jittered(truth, off, seed + 1);
    return { ...drawn, points: drawn.points.map((point, at) => (at < 2 ? points[at]! : point)), circles: circles.map(circle => ({ ...circle, radius: circle.radius + off * (next() - 0.5) })) };
};
