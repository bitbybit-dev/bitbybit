import type * as Inputs from "../../../inputs";
import type { EdgeSide, FarReading, FlatSketch, GivenWithDrawing, HeldConstraint, LineEnds, RuleKind, SharedPoints, SketchLimit, SketchRule, TouchedPoint } from "./sketch-types";
import { radiansOf } from "../geometry/scalars";
import { distance2, length2, subtract2, turnBetween2 } from "../geometry/vectors";
import { groupsSharing } from "../solve/rule-groups";
import { innerFirst, isInside, isToFarSide, sweepBetween } from "./round-parts";
import { ruleMiss } from "./rule-kinds";
import { FAR_AWAY, FULL, FULL_DEGREES, GIVING_WEIGHT, HALF, NONE, OWN, PULLED_WEIGHT, QUARTER, TAKEN_FIRST } from "./sketch.constants";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;

export const roomOf = (numbers: readonly number[]): readonly [number, number] => {
    const [least, most] = numbers.reduce(([low, high], number) => [Math.min(low, number), Math.max(high, number)] as const, [Infinity, -Infinity]);
    return numbers.length === 0 ? [0, 0] : [(least + most) / 2, most - least];
};

export const lengthAsked = (constraint: Constraint): number | undefined =>
    (constraint.holds !== false && "value" in constraint && constraint.value !== undefined && constraint.type !== "angle" ? Math.abs(constraint.value) : undefined);

const sizesIn = ({ circles = [], constraints = [] }: Drawn): number[] => [...circles.map(({ radius }) => 2 * radius), ...constraints.flatMap(constraint => lengthAsked(constraint) ?? [])];

const partsOf = (constraint: Constraint): string[] => (constraint.type === "symmetric" ? [...constraint.of, constraint.about] : constraint.of);

const longestFirst = (rules: readonly SketchRule[], asked: number, saysNothing: (rule: SketchRule) => boolean): SketchRule[] => {
    const parts = new Map<number, number>();
    for (const rule of rules) {
        parts.set(rule.constraint, (parts.get(rule.constraint) ?? 0) + (saysNothing(rule) ? 0 : 1));
    }
    const lengthOf = ({ constraint }: SketchRule): number => (constraint === OWN || constraint >= asked ? TAKEN_FIRST : parts.get(constraint)!);
    return [...rules].sort((first, second) => lengthOf(second) - lengthOf(first));
};

const keyOf = ([first, second]: LineEnds): string => `${Math.min(first, second)} ${Math.max(first, second)}`;

class SketchFlattening {
    private readonly rules: SketchRule[] = [];
    private readonly points: ReadonlyMap<string, number>;
    private readonly radii: ReadonlyMap<string, number>;
    private readonly lines: ReadonlyMap<string, LineEnds>;
    private readonly centers: ReadonlyMap<string, number>;
    private readonly arcs: ReadonlyMap<string, Inputs.Constraints.SketchArc>;
    private readonly held: readonly HeldConstraint[];
    private readonly joined: SharedPoints[] = [];
    private readonly touched = new Map<string, TouchedPoint[]>();
    private readonly start: Float64Array;
    private readonly unit: number;
    private readonly shift: Inputs.Base.Point2;
    private readonly readings: FarReading[] = [];
    private readonly radiiAsked: ReadonlyMap<string, number>;
    private constraint = OWN;
    private pairs = 0;

    constructor(private readonly drawn: Drawn, private readonly given: GivenWithDrawing) {
        const { points, lines = [], circles = [], arcs = [], constraints = [] } = drawn;
        this.held = constraints.map((constraint, place) => ({ constraint, place })).filter(({ constraint }) => constraint.holds !== false);
        this.arcs = new Map(arcs.map(arc => [arc.id, arc]));
        this.radiiAsked = new Map(this.held.flatMap(({ constraint: { type, of, ...rest } }) => (of.length === 1 && "value" in rest && (type === "radius" || type === "diameter") ? [[of[0]!, type === "radius" ? rest.value! : rest.value! / 2] as const] : [])));
        this.points = new Map(points.map(({ id }, at) => [id, 2 * at]));
        this.radii = new Map([...circles, ...arcs].map(({ id }, at) => [id, 2 * points.length + at]));
        this.centers = new Map([...circles, ...arcs].map(({ id, center }) => [id, this.point(center)]));
        this.lines = new Map(lines.map(({ id, start, end }) => [id, [this.point(start), this.point(end)]]));
        const places = this.placesHeld();
        const [[middleX, width], [middleY, height]] = [roomOf(places.map(([x]) => x)), roomOf(places.map(([, y]) => y))];
        const size = [...sizesIn(drawn), height].reduce((most, length) => Math.max(most, length), width);
        this.unit = size > 0 ? size : 1;
        const shiftBy = (middle: number): number => (Math.abs(middle) > FAR_AWAY * this.unit ? Math.round(middle / this.unit) * this.unit : 0);
        this.shift = [shiftBy(middleX), shiftBy(middleY)];
        this.start = Float64Array.from([...points.flatMap(({ at }) => this.placed(at)), ...circles.map(({ radius }) => radius / this.unit), ...arcs.map(() => 0)]);
    }

    run(): FlatSketch {
        const { drawn: { arcs = [], constraints = [] }, held, given: { still = [], asked = constraints.length }, start, rules, points, radii, unit, shift } = this;
        for (const { id, center, start: from, end: to } of arcs) {
            const radius = radii.get(id)!;
            const ends = [this.point(from), this.point(to)];
            this.touched.set(id, ends.map(point => ({ point, given: [] })));
            start[radius] = ends.reduce((sum, end) => sum + this.lengthOf([this.point(center), end]) / 2, 0);
            for (const end of ends) {
                this.add("distance", [end, this.point(center), radius, NONE], [1, 0, 0]);
            }
        }
        for (const id of still) {
            this.holdAt(this.point(id));
        }
        for (const { constraint: { type, of }, place } of held) {
            if (type === "on") {
                this.touched.set(of[1]!, [...this.touched.get(of[1]!) ?? [], { point: this.point(of[0]!), given: [place] }]);
            }
        }
        this.joinCoincident();
        for (const { constraint, place } of held) {
            this.constraint = place;
            this.take(constraint);
        }
        return { start, rules: longestFirst(rules, asked, rule => this.isOnItsOwnLine(rule)), limits: this.limits(), readings: this.readings, points, radii, unit, shift, weights: this.weights() };
    }

    private weights(): Float64Array | undefined {
        const { drawn: { arcs = [] }, given: { pulled = [] }, start, points, radii } = this;
        if (pulled.length === 0) {
            return undefined;
        }
        const weights = new Float64Array(start.length).fill(1);
        const weigh = (id: string, weight: number): void => {
            const at = points.get(id);
            weights.fill(weight, at ?? radii.get(id)!, at === undefined ? radii.get(id)! + 1 : at + 2);
        };
        for (const { id, center } of arcs) {
            weigh(id, GIVING_WEIGHT);
            weigh(center, GIVING_WEIGHT);
        }
        for (const id of pulled) {
            weigh(id, PULLED_WEIGHT);
        }
        return weights;
    }

    private placesHeld(): Inputs.Base.Point2[] {
        const { drawn: { points, lines = [], circles = [], arcs = [] } } = this;
        const constraints = this.held.map(({ constraint }) => constraint);
        const pointsOf = new Map<string, readonly string[]>([
            ...points.map(({ id }) => [id, [id]] as const),
            ...lines.map(({ id, start, end }) => [id, [start, end]] as const),
            ...circles.map(({ id, center }) => [id, [center]] as const),
            ...arcs.map(({ id, center, start, end }) => [id, [center, start, end]] as const),
        ]);
        const held = new Set([...arcs.map(({ id }) => id), ...constraints.flatMap(partsOf)].flatMap(id => pointsOf.get(id)!));
        return [...points.filter(({ id }) => held.has(id)).map(({ at }) => at), ...constraints.flatMap(constraint => (constraint.type === "fixed" && constraint.at !== undefined ? [constraint.at] : []))];
    }

    private limits(): SketchLimit[] {
        const none = { amounts: [0, 0, 0], constraint: OWN, given: [] };
        return [
            ...[...this.lines].map(([part, ends]) => ({ part, size: "length" as const, rule: { ...none, kind: "distance" as const, at: [...ends, NONE, NONE] } })),
            ...[...this.radii].map(([part, radius]) => ({ part, size: "radius" as const, rule: { ...none, kind: "difference" as const, at: [radius, NONE] } })),
            ...this.arcsAskedLong().map(part => ({ part, size: "opening" as const, rule: { ...none, kind: "arcLength" as const, ...this.sweepLeft(part) } })),
            ...this.armsWithoutLine().map(([part, other]) => ({ part, other, size: "distance" as const, rule: { ...none, kind: "distance" as const, at: [this.point(part), this.point(other), NONE, NONE] } })),
        ].map(limit => ({ ...limit, drawn: -ruleMiss(limit.rule, this.start) }));
    }

    private arcsAskedLong(): string[] {
        const arcs = this.held.flatMap(({ constraint: { type, of } }) => (type === "length" && this.arcs.has(of[0]!) ? [of[0]!] : []));
        return [...new Set(arcs)];
    }

    private sweepLeft(id: string): Pick<SketchRule, "at" | "amounts"> {
        const { center, start, end, clockwise } = this.arcs.get(id)!;
        return { at: [this.point(center), this.point(start), this.point(end), NONE], amounts: [0, clockwise === true ? 1 : -1, FULL - this.sweepOf(id)] };
    }

    private armsWithoutLine(): (readonly [string, string])[] {
        const known = new Set([...this.lines.values()].map(keyOf));
        const arms = this.held.flatMap(({ constraint: { type, of: [from, corner, to] } }) => (type === "angle" && to !== undefined ? [[corner!, from!] as const, [corner!, to] as const] : []));
        return arms.filter(([corner, end]) => {
            const key = keyOf([this.point(corner), this.point(end)]);
            const isNew = !known.has(key);
            known.add(key);
            return isNew;
        });
    }

    private take(constraint: Constraint): void {
        switch (constraint.type) {
            case "fixed":
                this.takeFixed(constraint.of[0]!, constraint.at);
                return;
            case "symmetric":
                this.takeSymmetric(constraint.of[0]!, constraint.of[1]!, constraint.about);
                return;
            case "distance":
            case "distanceX":
            case "distanceY":
            case "length":
            case "angle":
            case "radius":
            case "diameter":
                this.takeSize(constraint);
                return;
            default:
                this.takeRelation(constraint);
        }
    }

    private takeFixed(part: string, at?: Inputs.Base.Point2): void {
        const arc = this.arcs.get(part);
        if (arc !== undefined) {
            const [center, start, end] = [this.point(arc.center), this.point(arc.start), this.point(arc.end)];
            this.holdAt(center);
            this.holdAt(start);
            this.add("turn", [center, start, center, end], [this.turnOf([center, start], [center, end]), FULL]);
            return;
        }
        for (const point of this.lines.get(part) ?? [this.centers.get(part) ?? this.point(part)]) {
            this.holdAt(point, at);
        }
        if (this.radii.has(part)) {
            const radius = this.radii.get(part)!;
            this.add("difference", [radius, NONE], [this.start[radius]!]);
        }
    }

    private takeSymmetric(first: string, second: string, about: string): void {
        const [line, otherLine] = [this.lines.get(first), this.lines.get(second)];
        if (line !== undefined && otherLine !== undefined) {
            this.mirrorEnds(line, otherLine, about);
            return;
        }
        if (!this.radii.has(first)) {
            this.mirror(this.point(first), this.point(second), about);
            return;
        }
        this.mirror(this.centers.get(first)!, this.centers.get(second)!, about);
        const [arc, other] = [this.arcs.get(first), this.arcs.get(second)];
        if (arc === undefined || other === undefined) {
            this.add("difference", [this.radii.get(first)!, this.radii.get(second)!], [0]);
            return;
        }
        const isTurned = this.lines.has(about) === ((arc.clockwise === true) === (other.clockwise === true));
        this.mirror(this.point(arc.start), this.point(isTurned ? other.end : other.start), about);
        this.mirror(this.point(arc.end), this.point(isTurned ? other.start : other.end), about);
    }

    private mirrorEnds([start, end]: LineEnds, [otherStart, otherEnd]: LineEnds, about: string): void {
        const missTo = (toStart: number, toEnd: number): number => this.missOfMirror(start, toStart, about) + this.missOfMirror(end, toEnd, about);
        const isTurned = missTo(otherEnd, otherStart) < missTo(otherStart, otherEnd);
        this.mirror(start, isTurned ? otherEnd : otherStart, about);
        this.mirror(end, isTurned ? otherStart : otherEnd, about);
    }

    private mirrorRules(first: number, second: number, about: string): Pick<SketchRule, "kind" | "at">[] {
        const line = this.lines.get(about);
        if (line !== undefined) {
            const at = [first, second, ...line];
            return [{ kind: "midwayOnLine", at }, { kind: "squareToLine", at }];
        }
        const middle = this.point(about);
        return [{ kind: "middle", at: [middle, first, second] }, { kind: "middle", at: [middle + 1, first + 1, second + 1] }];
    }

    private missOfMirror(first: number, second: number, about: string): number {
        return length2(this.mirrorRules(first, second, about).map(rule => ruleMiss({ ...rule, amounts: [], constraint: OWN, given: [] }, this.start)) as [number, number]);
    }

    private mirror(first: number, second: number, about: string): void {
        this.addPair(this.mirrorRules(first, second, about).map(({ kind, at }) => ({ kind, at, amounts: [] })));
    }

    private takeSize({ type, of: [first, second, third], value, far = [] }: Inputs.Constraints.SketchDimension): void {
        const size = value! / this.unit;
        switch (type) {
            case "distance":
                this.takeDistance(first!, second!, size, far);
                return;
            case "distanceX":
            case "distanceY": {
                const along = type === "distanceX" ? 0 : 1;
                this.add("difference", [this.point(second!) + along, this.point(first!) + along], [size]);
                return;
            }
            case "length":
                if (this.arcs.has(first!)) {
                    const { center, start, end, clockwise } = this.arcs.get(first!)!;
                    this.add("arcLength", [this.point(center), this.point(start), this.point(end), this.radii.get(first!)!], [size, clockwise === true ? -1 : 1, this.sweepOf(first!)]);
                } else {
                    this.add("distance", [...this.line(first!), NONE, NONE], [0, 0, size]);
                }
                return;
            case "angle":
                this.add("turn", this.armsOf(first!, second, third), this.turnAsked(first!, radiansOf(value! % FULL_DEGREES)));
                return;
            case "radius":
            case "diameter":
                if (second === undefined) {
                    this.add("difference", [this.radii.get(first!)!, NONE], [type === "radius" ? size : size / 2]);
                } else {
                    this.takeDistance(first!, second, size / 2, []);
                }
        }
    }

    private turnAsked(part: string, turn: number): readonly number[] {
        const arc = this.arcs.get(part);
        const way = arc?.clockwise === true ? -1 : 1;
        return arc === undefined ? [turn, FULL] : [way * turn, FULL, way * this.sweepOf(part)];
    }

    private armsOf(first: string, second: string | undefined, third: string | undefined): readonly number[] {
        if (third !== undefined) {
            return [this.point(second!), this.point(first), this.point(second!), this.point(third)];
        }
        const arc = this.arcs.get(first);
        if (arc !== undefined) {
            return [this.point(arc.center), this.point(arc.start), this.point(arc.center), this.point(arc.end)];
        }
        return second === undefined ? [NONE, NONE, ...this.line(first)] : [...this.line(first), ...this.line(second)];
    }

    private takeRelation({ type, of: [first, second] }: Inputs.Constraints.SketchRelation): void {
        switch (type) {
            case "coincident":
                this.join(this.point(first!), this.point(second!));
                return;
            case "concentric":
                this.join(this.centers.get(first!)!, this.centers.get(second!)!);
                return;
            case "horizontal":
            case "vertical": {
                const [from, to] = second === undefined ? this.line(first!) : [this.point(first!), this.point(second)];
                const across = type === "horizontal" ? 1 : 0;
                this.add("difference", [from + across, to + across], [0]);
                return;
            }
            case "parallel":
            case "perpendicular":
                if (this.radii.has(first!) || this.radii.has(second!)) {
                    const [line, round] = this.lines.has(first!) ? [first!, second!] : [second!, first!];
                    this.add("side", [this.centers.get(round)!, ...this.line(line), NONE], [0, 0]);
                    return;
                }
                this.add("turn", [...this.line(first!), ...this.line(second!)], [type === "parallel" ? 0 : QUARTER, HALF]);
                return;
            case "collinear":
                for (const end of this.line(second!)) {
                    this.add("side", [end, ...this.line(first!), NONE], [0, 0]);
                }
                return;
            case "equal":
                if (this.lines.has(first!)) {
                    this.add("equalLengths", [...this.line(first!), ...this.line(second!)]);
                } else {
                    this.add("difference", [this.radii.get(first!)!, this.radii.get(second!)!], [0]);
                }
                return;
            case "on":
                if (this.lines.has(second!)) {
                    this.add("side", [this.point(first!), ...this.line(second!), NONE], [0, 0]);
                } else {
                    this.add("distance", [this.point(first!), this.centers.get(second!)!, this.radii.get(second!)!, NONE], [1, 0, 0]);
                }
                return;
            case "midpoint": {
                const [from, to] = this.line(second!);
                this.addPair([0, 1].map(way => ({ kind: "middle", at: [this.point(first!) + way, from + way, to + way], amounts: [] })));
                return;
            }
            case "tangent":
                this.takeTangent(first!, second!);
        }
    }

    private takeDistance(first: string, second: string, size: number, far: readonly string[]): void {
        const [part, other] = this.lines.has(second) ? [first, second] : [second, first];
        const line = this.lines.get(other);
        const ownLine = this.lines.get(part);
        const edge = this.edgeOf(part, far);
        if (line === undefined) {
            this.takeGap(first, second, size, far);
            return;
        }
        this.add("side", [edge.at, ...line, edge.radius], [edge.share, size, this.sideOf(edge.at, line)]);
        if (ownLine !== undefined) {
            this.add("turn", [...ownLine, ...line], [0, HALF]);
        }
    }

    private takeGap(first: string, second: string, size: number, far: readonly string[]): void {
        const [edge, otherEdge] = [this.edgeOf(first, far), this.edgeOf(second, far)];
        const isWithin = isInside(this.lengthOf([edge.at, otherEdge.at]), edge, otherEdge);
        const [inner, outer] = innerFirst(this.asAsked(first, edge), this.asAsked(second, otherEdge));
        if (isToFarSide(edge, otherEdge)) {
            this.readings.push({ constraint: this.constraint, inner: isWithin ? inner.radius : undefined });
        }
        if (!isWithin) {
            this.add("distance", [edge.at, otherEdge.at, edge.radius, otherEdge.radius], [edge.share, otherEdge.share, size]);
            return;
        }
        this.add("distance", [inner.at, outer.at, inner.radius, outer.radius], [-inner.share, outer.share, -outer.share * size]);
    }

    private edgeOf(part: string, far: readonly string[]): EdgeSide {
        const radius = this.radii.get(part);
        const share = far.includes(part) ? -1 : 1;
        return radius === undefined ? { at: this.lines.get(part)?.[0] ?? this.point(part), radius: NONE, share, size: 0 } : { at: this.centers.get(part)!, radius, share, size: this.start[radius]! };
    }

    private asAsked(part: string, edge: EdgeSide): EdgeSide {
        const asked = this.radiiAsked.get(part);
        return asked === undefined ? edge : { ...edge, size: asked / this.unit };
    }

    private takeTangent(first: string, second: string): void {
        const [one, other] = this.lines.has(second) ? [second, first] : [first, second];
        const center = this.centers.get(other)!;
        const radius = this.radii.get(other)!;
        if (this.lines.has(one)) {
            const line = this.line(one);
            const touch = this.sharedOf([...line.map(point => ({ point, given: [] })), ...this.touched.get(one) ?? []], this.touched.get(other));
            if (touch !== undefined) {
                this.add("turn", [...line, center, touch.point], [QUARTER, HALF], touch.given);
            } else {
                this.add("side", [center, ...line, radius], [1, 0, this.sideOf(center, line)]);
            }
            return;
        }
        const ownCenter = this.centers.get(one)!;
        const ownRadius = this.radii.get(one)!;
        const touch = this.sharedOf(this.touched.get(one), this.touched.get(other));
        if (touch !== undefined) {
            this.add("turn", [ownCenter, touch.point, center, touch.point], [0, HALF], touch.given);
            return;
        }
        const isWithin = isInside(this.lengthOf([ownCenter, center]), this.edgeOf(one, []), this.edgeOf(other, []));
        this.add("distance", [ownCenter, center, ownRadius, radius], isWithin ? [1, -1, 0, 1] : [1, 1, 0]);
    }

    private holdAt(point: number, at?: Inputs.Base.Point2): void {
        const [x, y] = at === undefined ? [this.start[point]!, this.start[point + 1]!] : this.placed(at);
        this.addPair([x, y].map((place, way) => ({ kind: "difference", at: [point + way, NONE], amounts: [place] })));
    }

    private join(first: number, second: number): void {
        this.addPair([0, 1].map(way => ({ kind: "difference", at: [first + way, second + way], amounts: [0] })));
    }

    private addPair(rules: readonly Pick<SketchRule, "kind" | "at" | "amounts">[]): void {
        const pair = this.pairs++;
        this.rules.push(...rules.map(rule => ({ ...rule, constraint: this.constraint, given: [], pair })));
    }

    private add(kind: RuleKind, at: readonly number[], amounts: readonly number[] = [], given: readonly number[] = []): void {
        this.rules.push({ kind, at, amounts, constraint: this.constraint, given });
    }

    private point(id: string): number {
        return this.points.get(id)!;
    }

    private line(id: string): LineEnds {
        return this.lines.get(id)!;
    }

    private placed([x, y]: Inputs.Base.Point2): Inputs.Base.Point2 {
        return [(x - this.shift[0]) / this.unit, (y - this.shift[1]) / this.unit];
    }

    private lengthOf([from, to]: LineEnds): number {
        const { start } = this;
        return distance2([start[from]!, start[from + 1]!], [start[to]!, start[to + 1]!]);
    }

    private turnOf([from, to]: LineEnds, [otherFrom, otherTo]: LineEnds): number {
        const placeOf = (value: number): Inputs.Base.Point2 => [this.start[value]!, this.start[value + 1]!];
        return turnBetween2(subtract2(placeOf(to), placeOf(from)), subtract2(placeOf(otherTo), placeOf(otherFrom)));
    }

    private sweepOf(id: string): number {
        const { center, start, end, clockwise = false } = this.arcs.get(id)!;
        const [middle, from, to] = [center, start, end].map(name => this.drawn.points[this.point(name) / 2]!.at) as [Inputs.Base.Point2, Inputs.Base.Point2, Inputs.Base.Point2];
        return sweepBetween(middle, from, to, clockwise);
    }

    private sideOf(point: number, [from, to]: LineEnds): 1 | -1 {
        const { start } = this;
        const side = (start[to]! - start[from]!) * (start[point + 1]! - start[from + 1]!) - (start[to + 1]! - start[from + 1]!) * (start[point]! - start[from]!);
        return side < 0 ? -1 : 1;
    }

    private isOnItsOwnLine({ kind, at: [point, from, to], amounts: [share, fixed] }: SketchRule): boolean {
        const joined = this.joined.find(({ points }) => points.has(point!))?.points;
        return kind === "side" && share === 0 && fixed === 0 && [from!, to!].some(end => end === point || joined?.has(end) === true);
    }

    private joinCoincident(): void {
        const pairs = this.held.flatMap(({ constraint: { type, of }, place }) => (type === "coincident" ? [{ constraint: place, points: of.map(id => this.point(id)) }] : []));
        for (const tied of groupsSharing(pairs.map(({ points }) => points))) {
            const own = tied.map(at => pairs[at]!);
            this.joined.push({ points: new Set(own.flatMap(({ points }) => points)), given: own.map(({ constraint }) => constraint) });
        }
    }

    private sharedOf(first: readonly TouchedPoint[] = [], second: readonly TouchedPoint[] = []): TouchedPoint | undefined {
        for (const { point, given } of first) {
            const same = second.find(other => other.point === point);
            const joined = this.joined.find(({ points }) => points.has(point));
            const other = same ?? second.find(one => joined?.points.has(one.point));
            if (other !== undefined) {
                return { point, given: [...given, ...other.given, ...same === undefined ? joined!.given : []] };
            }
        }
        return undefined;
    }
}

export const flatSketch = (drawn: Drawn, given: GivenWithDrawing = {}): FlatSketch => new SketchFlattening(drawn, given).run();
