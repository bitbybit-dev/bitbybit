import type * as Inputs from "../../../../inputs";

type Sketch = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;
type Dimension = Inputs.Constraints.SketchDimension;
type Point = Inputs.Base.Point2;
type Ends = readonly [Point, Point];
type Round = Readonly<{ center: Point, radius: number, ends?: Ends, sweep?: number }>;

const HALF_TURN = 180;
const TOUCHING = 1e-6;

export const gap = (first: Point, second: Point): number => Math.hypot(second[0] - first[0], second[1] - first[1]);
export const heading = ([start, end]: Ends): number => Math.atan2(end[1] - start[1], end[0] - start[0]) * HALF_TURN / Math.PI;
const offTurn = (degrees: number, period: number): number => Math.abs(degrees - period * Math.round(degrees / period));
const fromLine = (point: Point, [start, end]: Ends): number => Math.abs((end[0] - start[0]) * (point[1] - start[1]) - (end[1] - start[1]) * (point[0] - start[0])) / gap(start, end);
const mirrored = (point: Point, [start, end]: Ends): Point => {
    const along = ((point[0] - start[0]) * (end[0] - start[0]) + (point[1] - start[1]) * (end[1] - start[1])) / gap(start, end) ** 2;
    return [2 * (start[0] + along * (end[0] - start[0])) - point[0], 2 * (start[1] + along * (end[1] - start[1])) - point[1]];
};

const besideEachOther = (first: Round, second: Round, isFar: readonly [boolean, boolean]): number => {
    const between = gap(first.center, second.center);
    const way: Point = between === 0 ? [1, 0] : [(second.center[0] - first.center[0]) / between, (second.center[1] - first.center[1]) / between];
    const side = ({ center, radius }: Round, share: number): Point => [center[0] + share * radius * way[0], center[1] + share * radius * way[1]];
    const sides = [-1, 1].flatMap(share => [-1, 1].map(other => ({ share, other, apart: gap(side(first, share), side(second, other)) })));
    const isWithin = between <= Math.abs(first.radius - second.radius) + TOUCHING;
    const near = isFar.includes(true) && !isWithin ? { share: 1, other: -1 } : sides.reduce((best, one) => (one.apart < best.apart ? one : best));
    return gap(side(first, isFar[0] ? -near.share : near.share), side(second, isFar[1] ? -near.other : near.other));
};

const partsOf = (sketch: Sketch): { point: (id: string) => Point, line: (id: string) => Ends | undefined, round: (id: string) => Round | undefined } => {
    const point = (id: string): Point => sketch.points.find(one => one.id === id)!.at;
    return {
        point,
        line: id => {
            const found = sketch.lines?.find(one => one.id === id);
            return found && [point(found.start), point(found.end)];
        },
        round: id => {
            const circle = sketch.circles?.find(one => one.id === id);
            if (circle) {
                return { center: point(circle.center), radius: circle.radius };
            }
            const arc = sketch.arcs?.find(one => one.id === id);
            if (!arc) {
                return undefined;
            }
            const [center, start, end] = [point(arc.center), point(arc.start), point(arc.end)];
            const turned = (heading([center, end]) - heading([center, start])) * (arc.clockwise === true ? -1 : 1);
            return { center, radius: gap(center, start), ends: [start, end], sweep: (turned % 360 + 360) % 360 || 360 };
        },
    };
};

export const measuredSize = (sketch: Sketch, { type, of, far = [] }: Pick<Dimension, "type" | "of" | "far">): number => {
    const { point, line, round } = partsOf(sketch);
    const [first, second, third] = of as [string, string, string?];
    const asRound = (id: string): Round => round(id) ?? { center: point(id), radius: 0 };
    switch (type) {
        case "distance": {
            const [part, other] = line(second) ? [first, second] : [second, first];
            const straight = line(other);
            if (!straight) {
                return besideEachOther(asRound(first), asRound(second), [far.includes(first), far.includes(second)]);
            }
            return Math.max(...(line(part) ?? [asRound(part).center]).map(end => fromLine(end, straight))) - (round(part)?.radius ?? 0) * (far.includes(part) ? -1 : 1);
        }
        case "distanceX": return point(second)[0] - point(first)[0];
        case "distanceY": return point(second)[1] - point(first)[1];
        case "length": return line(first) ? gap(...line(first)!) : round(first)!.radius * round(first)!.sweep! * Math.PI / HALF_TURN;
        case "angle": {
            if (third !== undefined) {
                return heading([point(second), point(third)]) - heading([point(second), point(first)]);
            }
            return second === undefined ? round(first)?.sweep ?? heading(line(first)!) : heading(line(second)!) - heading(line(first)!);
        }
        case "radius": return round(first)!.radius;
        case "diameter": return 2 * (second === undefined ? round(first)!.radius : measuredSize(sketch, { type: "distance", of }));
    }
};

export const measuredMiss = (sketch: Sketch, constraint: Constraint): number => {
    const { point, line, round } = partsOf(sketch);
    const [first, second] = constraint.of as [string, string];
    if (constraint.holds === false) {
        return 0;
    }
    const ends = (): Ends => line(first) ?? [point(first), point(second)];
    switch (constraint.type) {
        case "fixed": return constraint.at === undefined ? 0 : gap(point(first), constraint.at);
        case "symmetric": {
            const axis = line(constraint.about);
            const across = (from: Point): Point => (axis ? mirrored(from, axis) : [2 * point(constraint.about)[0] - from[0], 2 * point(constraint.about)[1] - from[1]]);
            const pairOff = ([start, end]: Ends, [otherStart, otherEnd]: Ends): number => Math.min(
                Math.max(gap(across(start), otherStart), gap(across(end), otherEnd)), Math.max(gap(across(start), otherEnd), gap(across(end), otherStart)));
            if (line(first)) {
                return pairOff(line(first)!, line(second)!);
            }
            const [one, other] = [round(first), round(second)];
            return one && other ? Math.max(gap(across(one.center), other.center), Math.abs(one.radius - other.radius), one.ends ? pairOff(one.ends, other.ends!) : 0) : gap(across(point(first)), point(second));
        }
        case "coincident": return gap(point(first), point(second));
        case "horizontal": return Math.abs(ends()[0][1] - ends()[1][1]);
        case "vertical": return Math.abs(ends()[0][0] - ends()[1][0]);
        case "parallel": return offTurn(heading(line(second)!) - heading(line(first)!), HALF_TURN);
        case "perpendicular": {
            const straight = line(first) ?? line(second)!;
            const curved = round(first) ?? round(second);
            return curved ? fromLine(curved.center, straight) : offTurn(heading(line(second)!) - heading(straight) - HALF_TURN / 2, HALF_TURN);
        }
        case "collinear": return Math.max(...line(second)!.map(end => fromLine(end, line(first)!)));
        case "equal": return line(first) ? Math.abs(gap(...line(first)!) - gap(...line(second)!)) : Math.abs(round(first)!.radius - round(second)!.radius);
        case "on": return line(second) ? fromLine(point(first), line(second)!) : Math.abs(gap(point(first), round(second)!.center) - round(second)!.radius);
        case "concentric": return gap(round(first)!.center, round(second)!.center);
        case "midpoint": return gap(point(first), [(line(second)![0][0] + line(second)![1][0]) / 2, (line(second)![0][1] + line(second)![1][1]) / 2]);
        case "tangent": {
            const straight = line(first) ?? line(second);
            const [one, other] = [round(first), round(second)];
            if (straight) {
                return Math.abs(fromLine((one ?? other)!.center, straight) - (one ?? other)!.radius);
            }
            const between = gap(one!.center, other!.center);
            return Math.min(Math.abs(between - one!.radius - other!.radius), Math.abs(between - Math.abs(one!.radius - other!.radius)));
        }
        case "angle": return offTurn(measuredSize(sketch, constraint) - constraint.value!, 2 * HALF_TURN);
        default: return Math.abs(measuredSize(sketch, constraint) - constraint.value!);
    }
};
