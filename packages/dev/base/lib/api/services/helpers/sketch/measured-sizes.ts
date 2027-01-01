import type * as Inputs from "../../../inputs";
import type { MeasuredRound, RoundEdge } from "./sketch-types";
import { degreesOf } from "../geometry/scalars";
import { cross2, distance2, subtract2, turnBetween2 } from "../geometry/vectors";
import { edgeGap, sweepBetween } from "./round-parts";
import { DIMENSIONS } from "./sketch.constants";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Dimension = Inputs.Constraints.SketchDimension;
type Place = Inputs.Base.Point2;
type Ends = readonly [Place, Place];

const ALONG_X: Ends = [[0, 0], [1, 0]];

const lengthOf = ([start, end]: Ends): number => distance2(start, end);

const turnBetween = ([start, end]: Ends, [otherStart, otherEnd]: Ends): number => turnBetween2(subtract2(end, start), subtract2(otherEnd, otherStart));

const besideLine = (place: Place, line: Ends): number => Math.abs(cross2(subtract2(line[1], line[0]), subtract2(place, line[0]))) / lengthOf(line);

const isDimension = (constraint: Inputs.Constraints.SketchConstraint): constraint is Dimension => DIMENSIONS.includes(constraint.type);

class SketchMeasuring {
    private readonly places: ReadonlyMap<string, Place>;
    private readonly lines: ReadonlyMap<string, Ends>;
    private readonly rounds: ReadonlyMap<string, MeasuredRound>;

    constructor({ points, lines = [], circles = [], arcs = [] }: Drawn) {
        this.places = new Map(points.map(({ id, at }) => [id, at]));
        this.lines = new Map(lines.map(({ id, start, end }) => [id, [this.place(start), this.place(end)]]));
        this.rounds = new Map([
            ...circles.map(({ id, center, radius }) => [id, { center: this.place(center), radius }] as const),
            ...arcs.map(({ id, center, start, end, clockwise = false }) => {
                const [middle, from, to] = [this.place(center), this.place(start), this.place(end)];
                return [id, { center: middle, radius: distance2(middle, from), sweep: sweepBetween(middle, from, to, clockwise) }] as const;
            }),
        ]);
    }

    sizeOf({ type, of: [first, second, third], far = [] }: Pick<Dimension, "type" | "of" | "far">): number {
        const [from, to] = [first!, second!];
        switch (type) {
            case "distance":
                return this.distance(from, to, far);
            case "distanceX":
                return this.place(to)[0] - this.place(from)[0];
            case "distanceY":
                return this.place(to)[1] - this.place(from)[1];
            case "length": {
                const line = this.lines.get(from);
                return line === undefined ? this.round(from).radius * this.round(from).sweep! : lengthOf(line);
            }
            case "angle":
                return degreesOf(third !== undefined ? turnBetween([this.place(to), this.place(from)], [this.place(to), this.place(third)])
                    : second !== undefined ? turnBetween(this.lines.get(from)!, this.lines.get(second)!)
                        : this.rounds.get(from)?.sweep ?? turnBetween(ALONG_X, this.lines.get(from)!));
            case "radius":
                return this.round(from).radius;
            case "diameter":
                return 2 * (second === undefined ? this.round(from).radius : this.distance(from, second, []));
        }
    }

    private distance(first: string, second: string, far: readonly string[]): number {
        const [part, other] = this.lines.has(second) ? [first, second] : [second, first];
        const edge = this.edge(part, far);
        const line = this.lines.get(other);
        const place = this.middle(part);
        return line === undefined ? edgeGap(distance2(place, this.middle(other)), edge, this.edge(other, far)) : besideLine(place, line) - edge.share * edge.size;
    }

    private edge(part: string, far: readonly string[]): RoundEdge {
        return { share: far.includes(part) ? -1 : 1, size: this.rounds.get(part)?.radius ?? 0 };
    }

    private middle(part: string): Place {
        return this.rounds.get(part)?.center ?? this.lines.get(part)?.[0] ?? this.place(part);
    }

    private place(id: string): Place {
        return this.places.get(id)!;
    }

    private round(id: string): MeasuredRound {
        return this.rounds.get(id)!;
    }
}

export const sizeIn = (sketch: Drawn, size: Pick<Dimension, "type" | "of" | "far">): number => new SketchMeasuring(sketch).sizeOf(size);

export const measuredSizes = (sketch: Drawn): Inputs.Constraints.MeasuredSize[] => {
    const read = (sketch.constraints ?? []).flatMap((constraint, place) => (constraint.holds === false && isDimension(constraint) ? [{ constraint, place }] : []));
    if (read.length === 0) {
        return [];
    }
    const measuring = new SketchMeasuring(sketch);
    return read.map(({ constraint, place }) => ({ constraint: constraint.id ?? `constraints[${place}]`, value: measuring.sizeOf(constraint) }));
};
