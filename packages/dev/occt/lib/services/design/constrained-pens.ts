import { InputError } from "@bitbybit-dev/base";
import type * as Inputs from "@bitbybit-dev/base/lib/api/inputs";
import { degreesOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add2, between2, distance2, length2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { ArcPiece, Piece, Vec2 } from "../sketch/outline";
import { arcPoint, COINCIDENT, outlineOf } from "../sketch/outline";
import { circleRadiusOf, commandOf, pairOf, startOf } from "./pen-values";
import { pointer, problemsRenamedAt } from "./problems";
import { HALF, HALF_TURN, RIGHT_ANGLE } from "./constants";
import { ALONG, CLOSED, ORIGIN, SKETCH_AXES, START_AT_ORIGIN, X_AXIS } from "./sketch-constraints.constants";
import type { CommandOf, ConstrainedPens, Constraint, CurvePiece, DrawnCommand, DrawnCurve, DrawnPen, DrawnPiece, DrawnPoint, Pair, PenCommand, PlacedLoop, PlacedPoint, Pull, PulledPlaces, SketchDrawing, Travel } from "./sketch-constraints-types";
import type { DesignValues } from "./values";

const isHeld = (written: unknown): boolean => typeof written === "string";

export const isCurve = (piece: Piece): piece is CurvePiece => piece.kind === "quadratic" || piece.kind === "cubic";

export const controlsOf = (piece: CurvePiece): readonly (readonly [string, Vec2])[] =>
    (piece.kind === "quadratic" ? [["control", piece.control]] : [["control1", piece.control1], ["control2", piece.control2]]);

export const writtenControls = (written: CommandOf<"quadratic" | "cubic">): readonly Pair[] =>
    (written.type === "quadratic" ? [written.control] : [written.control1, written.control2]);

const partsNamedBy = (constraint: Constraint): readonly string[] => ("about" in constraint ? [...constraint.of, constraint.about] : constraint.of);

const continuesOn = (command: PenCommand | undefined): boolean => command?.type === "tangentLine" || command?.type === "tangentArc";

class PenConstraining {
    private readonly points: Inputs.Constraints.SketchPoint[] = [];
    private readonly lines: Inputs.Constraints.SketchLine[] = [];
    private readonly circles: Inputs.Constraints.SketchCircle[] = [];
    private readonly arcs: Inputs.Constraints.SketchArc[] = [];
    private readonly held: Constraint[] = [];
    private readonly others = new Map<string, string>();
    private readonly names = new Set<string>();
    private readonly asked: ReadonlySet<string>;

    constructor(private readonly constraints: readonly Constraint[], private readonly parameters: DesignValues, private readonly pulled: PulledPlaces) {
        this.asked = new Set([...constraints.flatMap(partsNamedBy), ...Object.keys(pulled)]);
    }

    run({ loops, points: written }: SketchDrawing): ConstrainedPens {
        const pens = loops.map(placed => this.draw(placed));
        const places = written.map(placed => this.place(placed));
        const constraints = [...this.constraints.map(constraint => this.withOwnNames(constraint)), ...this.held];
        const still = this.addGround(new Set(constraints.flatMap(partsNamedBy)));
        const pulls = Object.entries(this.pulled).map(([part, at]) => this.pull(part, at));
        const { points, lines, circles, arcs, names } = this;
        return {
            pens, places, sketch: { points, lines, circles, arcs, constraints }, still, asked: this.constraints.length, names,
            pulled: pulls.map(({ id }) => id),
            isPulledAway: pulls.some(({ way }) => way > COINCIDENT),
        };
    }

    private pull(part: string, at: readonly [number, number]): Pull {
        if (at.length !== 2 || !at.every(Number.isFinite)) {
            throw new InputError(`The place \`${part}\` is pulled to must be two finite numbers, X and Y.`, "pulled");
        }
        const id = this.others.get(part) ?? part;
        const point = this.names.has(id) ? this.pointCalled(id) : undefined;
        const circle = this.circles.find(each => each.id === id);
        if ((point !== undefined || circle !== undefined) && this.isPartOfHeld(id)) {
            return { id, way: 0 };
        }
        if (point !== undefined) {
            const way = distance2(point.at, at);
            point.at = [...at];
            return { id, way };
        }
        if (circle !== undefined) {
            const radius = distance2(this.pointCalled(circle.center)!.at, at);
            const way = Math.abs(radius - circle.radius);
            circle.radius = radius;
            return { id, way };
        }
        throw new InputError(`\`pulled\` names \`${part}\`, which is no point or circle of the sketch.`, "pulled");
    }

    private isPartOfHeld(id: string): boolean {
        const whole = new Set(this.constraints.flatMap(({ type, of, holds }) => (type === "fixed" && holds !== false ? of : [])));
        const { lines, circles, arcs } = this;
        return [...lines, ...arcs].some(({ id: own, start, end }) => whole.has(own) && (start === id || end === id)) || [...circles, ...arcs].some(({ id: own, center }) => whole.has(own) && (own === id || center === id));
    }

    private pointCalled(name: string): Inputs.Constraints.SketchPoint | undefined {
        return this.points.find(({ id }) => id === name);
    }

    private withOwnNames(constraint: Constraint): Constraint {
        const ownName = (part: string): string => this.others.get(part) ?? part;
        const of = constraint.of.map(ownName);
        if (constraint.type === "fixed" && constraint.at === undefined) {
            const place = this.pointCalled(of[0]!)?.at;
            return { ...constraint, of, ...(place === undefined ? {} : { at: [...place] }) };
        }
        return { ...constraint, of, ...("about" in constraint ? { about: ownName(constraint.about) } : {}) };
    }

    private addGround(named: ReadonlySet<string>): string[] {
        const reach = this.points.reduce((most, { at }) => Math.max(most, length2(at)), 0) || 1;
        const still = [ORIGIN];
        this.points.push({ id: ORIGIN, at: [...START_AT_ORIGIN] });
        for (const [index, axis] of SKETCH_AXES.entries()) {
            if (named.has(axis)) {
                const end = `${axis}.end`;
                this.points.push({ id: end, at: index === 0 ? [reach, 0] : [0, reach] });
                this.lines.push({ id: axis, start: ORIGIN, end });
                still.push(end);
            }
        }
        return still;
    }

    private draw({ loop, path, name, isKeptClosed = false }: PlacedLoop): DrawnPen {
        const commands = loop.pen.map((written, index): DrawnCommand => {
            const given = commandOf(written, pointer(path, "pen", index), this.parameters);
            return { written, given: { ...given }, name: written.id === undefined || written.id === "" ? `${name}[${index}]` : written.id };
        });
        const alone = commands[0]!.written;
        if (alone.type === "circle" || alone.type === "gear" || alone.type === "rack") {
            return this.placeAlone(loop, commands[0]!, alone, pointer(path, "pen", 0));
        }
        const start = startOf(loop, path, this.parameters) ?? [...START_AT_ORIGIN];
        const { outline } = problemsRenamedAt(path, { commands: "pen" }, () => outlineOf(commands.map(({ given }) => given), start, false));
        const first = commands[outline.pieces[0]!.owner]!.name;
        const startId = this.addPoint(`${first}.start`, start);
        if (loop.start === undefined) {
            this.held.push({ id: startId, type: "fixed", of: [startId], at: [...START_AT_ORIGIN] });
        } else {
            this.holdPlace(startId, loop.start, start, startId);
        }
        const drawn: (DrawnCommand & Partial<DrawnPiece>)[] = [...commands];
        const last = commands[outline.pieces[outline.pieces.length - 1]!.owner]!;
        const isShared = outline.closed && (last.written.type === "close" || !this.isAskedOfBoth(`${last.name}.end`, `${first}.start`));
        let from = startId;
        let before: DrawnCurve | undefined;
        for (const [index, piece] of outline.pieces.entries()) {
            const command = commands[piece.owner]!;
            const isLast = index === outline.pieces.length - 1;
            const to = isLast && isShared ? this.alsoNamed(`${command.name}.end`, startId) : this.addPoint(`${command.name}.end`, piece.to);
            this.alsoNamed(`${command.name}.start`, from);
            const curve = { ...command, piece, from, to };
            const next = outline.pieces[index + 1];
            this.addCurve(curve, before, next === undefined ? undefined : commands[next.owner]!.written);
            drawn[piece.owner] = curve;
            before = curve;
            from = to;
        }
        if (isKeptClosed && !isShared) {
            this.held.push({ id: `${last.name}.${CLOSED}`, type: "coincident", of: [from, startId] });
        }
        return { loop, start, startId, isKeptClosed: isKeptClosed || isShared, commands: drawn };
    }

    private place({ point, path }: PlacedPoint): DrawnPoint {
        const at = pairOf(point.at, pointer(path, "at"), this.parameters);
        this.holdPlace(this.addPoint(point.id, at), point.at, at, `${point.id}.at`);
        return { written: point, at };
    }

    private placeAlone(loop: PlacedLoop["loop"], command: DrawnCommand, alone: CommandOf<"circle" | "gear" | "rack">, path: string): DrawnPen {
        const { name, given } = command;
        const key = alone.type === "rack" ? "start" : "centre";
        const place = given[key] as Vec2;
        const id = this.addPoint(`${name}.${key}`, place);
        this.holdPlace(id, alone.type === "rack" ? alone.start : alone.centre, place, id);
        if (alone.type === "circle") {
            const radius = circleRadiusOf(alone, path, this.parameters);
            this.circles.push({ id: name, center: id, radius });
            this.names.add(name);
            if (isHeld(alone.radius)) {
                this.held.push({ id: `${name}.radius`, type: "radius", of: [name], value: radius });
            }
        }
        return { loop, start: place, startId: id, isKeptClosed: false, commands: [command] };
    }

    private isAskedOfBoth(first: string, second: string): boolean {
        return this.constraints.some(({ of }) => of.includes(first) && of.includes(second));
    }

    private addCurve(curve: DrawnCurve, before: DrawnCurve | undefined, next: PenCommand | undefined): void {
        const { piece, name, from, to } = curve;
        if (piece.kind === "line") {
            this.lines.push({ id: name, start: from, end: to });
            this.names.add(name);
            this.holdLine(curve, before);
            return;
        }
        this.lines.push({ id: `${name}.chord`, start: from, end: to });
        if (isCurve(piece)) {
            this.holdControls(curve, piece, continuesOn(next));
        } else {
            const center = this.addPoint(`${name}.centre`, piece.center);
            this.arcs.push({ id: name, center, start: from, end: to, clockwise: piece.sweep < 0 });
            this.names.add(name);
            this.holdArc(curve, piece, before);
        }
    }

    private holdLine({ written, given, name, from, to, piece }: DrawnCurve, before: DrawnCurve | undefined): void {
        switch (written.type) {
            case "line":
                this.holdEnd({ written, given, name, from, to, piece }, written.to, written.relative);
                return;
            case "hLine":
            case "vLine": {
                const along = written.type === "hLine" ? 0 : 1;
                this.held.push({ id: `${name}.type`, type: along === 0 ? "horizontal" : "vertical", of: [name] });
                if (isHeld(written.length)) {
                    this.held.push({ id: `${name}.length`, type: ALONG[along], of: [from, to], value: given["length"] as number });
                }
                return;
            }
            case "polarLine": {
                const length = given["length"] as number;
                if (isHeld(written.length)) {
                    this.held.push({ id: `${name}.length`, type: "length", of: [name], value: Math.abs(length) });
                }
                if (isHeld(written.angle)) {
                    this.held.push({ id: `${name}.angle`, type: "angle", of: [X_AXIS, name], value: given["angle"] as number + (length < 0 ? HALF_TURN : 0) });
                }
                return;
            }
            case "tangentLine":
                this.holdTangent({ written, given, name, from, to, piece }, before!);
                if (isHeld(written.length)) {
                    this.held.push({ id: `${name}.length`, type: "length", of: [name], value: given["length"] as number });
                }
        }
    }

    private holdArc(curve: DrawnCurve, piece: ArcPiece, before: DrawnCurve | undefined): void {
        const { written, given, name } = curve;
        switch (written.type) {
            case "threePointArc":
                this.holdEnd(curve, written.to, written.relative);
                if (written.through.some(isHeld)) {
                    const place = given["through"] as Vec2;
                    const through = this.addPoint(`${name}.through`, written.relative === true ? add2(piece.from, place) : place, false);
                    this.held.push({ id: `${name}.through`, type: "on", of: [through, name] });
                    this.holdPlace(through, written.through, place, through, written.relative === true ? curve.from : undefined);
                }
                return;
            case "tangentArc":
                this.holdEnd(curve, written.to, written.relative);
                this.holdEitherTurn(curve, before!);
                return;
            case "sagittaArc":
                this.holdEnd(curve, written.to, written.relative);
                if (isHeld(written.sagitta)) {
                    this.holdRise(curve, piece, Math.abs(given["sagitta"] as number));
                }
                return;
            case "bulgeArc":
                this.holdEnd(curve, written.to, written.relative);
                if (isHeld(written.bulge)) {
                    this.holdBulge(curve, piece, degreesOf(Math.atan(given["bulge"] as number)));
                }
        }
    }

    private addMiddle({ name }: DrawnCurve, piece: ArcPiece): string {
        const middle = this.addPoint(`${name}.middle`, arcPoint(piece, HALF), false);
        this.held.push({ id: `${name}.middle`, type: "on", of: [middle, name] });
        return middle;
    }

    private holdRise(curve: DrawnCurve, piece: ArcPiece, rise: number): void {
        const { name } = curve;
        const middle = this.addMiddle(curve, piece);
        const foot = this.addPoint(`${name}.foot`, between2(piece.from, piece.to, HALF), false);
        this.lines.push({ id: `${name}.rise`, start: foot, end: middle });
        this.held.push(
            { id: `${name}.foot`, type: "midpoint", of: [foot, `${name}.chord`] },
            { id: `${name}.side`, type: "angle", of: [`${name}.chord`, `${name}.rise`], value: -Math.sign(piece.sweep) * RIGHT_ANGLE },
            { id: `${name}.sagitta`, type: "length", of: [`${name}.rise`], value: rise },
        );
    }

    private holdBulge(curve: DrawnCurve, piece: ArcPiece, turn: number): void {
        const { name, from, to } = curve;
        const middle = this.addMiddle(curve, piece);
        this.lines.push({ id: `${name}.firstHalf`, start: from, end: middle }, { id: `${name}.secondHalf`, start: middle, end: to });
        this.held.push(
            { id: `${name}.halves`, type: "equal", of: [`${name}.firstHalf`, `${name}.secondHalf`] },
            { id: `${name}.bulge`, type: "angle", of: [`${name}.firstHalf`, `${name}.chord`], value: turn },
        );
    }

    private holdControls(curve: DrawnCurve, piece: CurvePiece, isFollowed: boolean): void {
        const { written, name, from, to } = curve;
        if (written.type !== "quadratic" && written.type !== "cubic") {
            return;
        }
        this.holdEnd(curve, written.to, written.relative);
        const controls = controlsOf(piece);
        const arrival = [...controls].reverse().find(([, place]) => distance2(place, piece.to) > COINCIDENT)?.[0];
        for (const [index, [key, place]] of controls.entries()) {
            const own = writtenControls(written)[index]!;
            const id = `${name}.${key}`;
            if (this.asked.has(id) || (isFollowed && key === arrival)) {
                this.addPoint(id, place);
                this.holdPlace(id, own, curve.given[key] as Vec2, id, written.relative === true ? from : undefined);
            }
        }
        if (isFollowed) {
            this.lines.push({ id: `${name}.arrival`, start: arrival === undefined ? from : `${name}.${arrival}`, end: to });
        }
    }

    private holdTangent(curve: DrawnCurve, before: DrawnCurve): void {
        const [arriving, leaving] = [this.travelOf(before, "arrival"), this.travelOf(curve, "departure")];
        this.held.push({ id: `${curve.name}.type`, type: "angle", of: [arriving.line, leaving.line], value: arriving.turn - leaving.turn });
    }

    private holdEitherTurn(curve: DrawnCurve, before: DrawnCurve): void {
        const [arriving, leaving] = [this.travelOf(before, "arrival"), this.travelOf(curve, "departure")];
        this.held.push({ id: `${curve.name}.type`, type: arriving.turn === 0 ? "perpendicular" : "parallel", of: [arriving.line, leaving.line] });
    }

    private travelOf({ piece, name, from, to }: DrawnCurve, side: "arrival" | "departure"): Travel {
        if (piece.kind !== "arc") {
            return { line: isCurve(piece) ? `${name}.${side}` : name, turn: 0 };
        }
        const line = `${name}.${side}`;
        this.lines.push({ id: line, start: `${name}.centre`, end: side === "arrival" ? to : from });
        return { line, turn: Math.sign(piece.sweep) * RIGHT_ANGLE };
    }

    private holdEnd({ name, given, from, to }: DrawnCurve, written: Pair, relative: boolean | undefined): void {
        this.holdPlace(to, written, given["to"] as Vec2, `${name}.to`, relative === true ? from : undefined);
    }

    private holdPlace(point: string, written: Pair, [x, y]: Vec2, name: string, from = ORIGIN): void {
        for (const [axis, value] of [x, y].entries()) {
            if (isHeld(written[axis])) {
                this.held.push({ id: `${name}[${axis}]`, type: ALONG[axis]!, of: [from, point], value });
            }
        }
    }

    private addPoint(id: string, at: Vec2, isNamed = true): string {
        this.points.push({ id, at: [at[0], at[1]] });
        if (isNamed) {
            this.names.add(id);
        }
        return id;
    }

    private alsoNamed(name: string, point: string): string {
        if (name !== point) {
            this.others.set(name, point);
        }
        return point;
    }
}

export const constrainedPens = (drawing: SketchDrawing, constraints: readonly Constraint[], parameters: DesignValues, pulled: PulledPlaces = {}): ConstrainedPens =>
    new PenConstraining(constraints, parameters, pulled).run(drawing);
