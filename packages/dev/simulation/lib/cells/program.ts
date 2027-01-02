import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { SimulationMechanisms } from "../api/services/mechanisms";
import { axesOf, base, frameOf, placeBringing, placedAxes } from "../kinematics/geometry";
import type { Axes } from "../kinematics/kinematics-types";
import { refuseInputs, say, within } from "../mechanisms/check-values";
import { turningSize } from "../mechanisms/compile";
import { fingerValue, opensUpward } from "../mechanisms/fingers";
import type { ClosedMechanism, Issues, OwnValue } from "../mechanisms/mechanism-types";
import { FIRST_ATTEMPTS } from "../motion/motion.constants";
import { mirroredFrame } from "../robots/robot-frames";
import { armInCell, carriedBy, carriedTo, heldFrom } from "./arm-in-cell";
import { checkJointValues, jointValueAsked } from "./asked-values";
import { axesAt, nameIn, ownAxes, placedPieces, startOf } from "./cell-pose";
import type { ArmInCell, CellPiece, CellPieces, Grip, LoopTiming, PointedAt, PointInCell, ProgramSettings, Station, TimedRow, ValueSet, ValuesNow } from "./cell-types";
import { programMessage } from "./cell-wording";
import { EASED_STATIONS, LEAST_SECONDS, OWN_PACES } from "./cells.constants";
import { handAt } from "./held";
import { canHold, connectorAsked, connectorIn, handOf, heldBy, isFree, pieceNamed, placeOn, pointOf, sayUnfit, standAsked, stillConnector } from "./pieces";
import { Timeline } from "./timeline";
import { easedValues, jointRows, jointSeconds, pointAlong, secondsBetween, straightStations, workingStations } from "./travel";

type Step<Type extends Simulation.CellStep["type"]> = Extract<Simulation.CellStep, Record<"type", Type>>;
type Values = readonly number[];
type Pieces = readonly CellPiece[];
type OneValue = Pick<ValueSet, "at" | "value">;

const valuesOf = (pieces: Pieces): OwnValue[] => pieces.flatMap(({ own }) => own.values);

const apart = (pieces: Pieces, together: Values): ValuesNow => {
    let from = 0;
    return new Map(pieces.map(({ name, own }) => {
        const values = together.slice(from, from + own.values.length);
        from += own.values.length;
        return [name, values];
    }));
};

const withValue = (values: Values, { at, value }: OneValue): number[] => values.map((own, index) => (index === at ? value : own));

const movedTo = (axes: Axes, origin: Base.Point3): Axes => ({ ...axes, origin });

const isLooped = ({ own: { model } }: CellPiece): boolean => model.loops.length > 0;

class ProgramRun {
    private readonly line: Timeline;
    private readonly misses: Simulation.CellMiss[] = [];
    private readonly openedBefore = new Map<string, ValueSet>();
    private readonly size: number;
    private step = 0;
    private isStopped = false;

    constructor(private readonly mechanisms: SimulationMechanisms, private readonly pieces: CellPieces, private readonly robot: CellPiece, private readonly settings: ProgramSettings) {
        const { values } = settings;
        this.line = new Timeline(startOf(pieces), new Map(values === undefined ? [] : [[robot.name, values]]));
        this.size = turningSize(robot.own);
    }

    run(): Simulation.CellProgram {
        const { steps } = this.settings;
        const starts: number[] = [];
        for (const [at, step] of steps.entries()) {
            if (this.isStopped) {
                break;
            }
            this.step = at;
            starts.push(this.line.seconds);
            this.play(step);
        }
        if (this.line.seconds === 0) {
            this.line.wait(LEAST_SECONDS);
        }
        const motion = this.line.motion();
        return { ...motion, starts, reached: this.misses.length === 0, message: programMessage(steps.length, motion.seconds, this.misses, this.isStopped), misses: this.misses };
    }

    private play(step: Simulation.CellStep): void {
        switch (step.type) {
            case "take": this.take(step); break;
            case "put": this.put(step); break;
            case "move": this.move(step); break;
            case "follow": this.follow(step); break;
            case "set": this.set(step); break;
            case "wait": this.line.wait(step.seconds); break;
        }
    }

    private take({ object, by, hand, distance = this.settings.distance }: Step<"take">): void {
        const { taken, held, point } = this.asked((issues, path) => {
            const piece = pieceNamed(issues, this.pieces, object, within(path, "object"));
            const holds = piece === undefined ? undefined : this.checkedTaking(issues, piece, path);
            const own = piece === undefined ? undefined : stillConnector(issues, piece, by, heldBy(piece), within(path, "by"));
            const taker = holds === true ? this.handAsked(issues, hand, path) : undefined;
            if (own !== undefined && taker !== undefined && own.fits !== taker.connector.fits) {
                sayUnfit(issues, within(path, "object"), taker.connector, own, taker.piece.name, piece!.name);
            }
            return piece === undefined || own === undefined || taker === undefined ? undefined : { taken: piece, held: own, point: taker };
        });
        const grip = this.gripOf(point, held);
        const at = handAt(this.axesNow(taken, held.name), point.connector, held);
        const stand = this.line.stands.get(taken.name);
        const place = stand === undefined ? undefined : { piece: this.pieces.get(stand.on)!, connector: connectorIn(this.pieces.get(stand.on)!, stand.place)! };
        const out = place?.connector.sideways === true ? pointAlong(at, this.axesNow(place.piece, place.connector.name).x, distance) : pointAlong(at, at.z, -distance);
        this.goByJoints(point, movedTo(at, pointAlong(at, at.z, -distance)), this.openedOnTheWay(grip));
        const begins = this.line.seconds;
        if (!this.goStraight(point, at)) {
            this.isStopped = true;
            return;
        }
        this.change(grip?.closed);
        if (grip !== undefined) {
            this.openedBefore.set(taken.name, grip.opened);
        }
        this.line.handOver(taken.name, { on: point.piece.name, place: point.connector.name, by: held.name }, begins, () => { this.goStraight(point, movedTo(at, out)); });
    }

    private put({ object, on, place, by, distance = this.settings.distance }: Step<"put">): void {
        const { piece, stand, holder } = this.asked((issues, path) => {
            const held = this.heldPiece(issues, object, within(path, "object"));
            const asked = held === undefined ? undefined : standAsked(issues, this.pieces, held, { on, place, by }, path);
            if (held === undefined || asked === undefined || !this.isPutElsewhere(issues, asked.on, within(path, "on")) || !isFree(issues, this.line.stands, held.name, asked, path)) {
                return undefined;
            }
            return { piece: held, stand: asked, holder: this.pieces.get(asked.on)! };
        });
        const now = this.line.stands.get(piece.name)!;
        const hand = this.pieces.get(now.on)!;
        const point = { piece: hand, connector: connectorIn(hand, now.place)! };
        const goal = this.axesNow(holder, stand.place);
        const at = handAt(placedAxes(placeBringing(ownAxes(piece, stand.by), goal), ownAxes(piece, now.by)), point.connector, connectorIn(piece, now.by)!);
        const back = pointAlong(at, at.z, -distance);
        this.goByJoints(point, movedTo(at, connectorIn(holder, stand.place)!.sideways === true ? pointAlong(at, goal.x, distance) : back));
        const begins = this.line.seconds;
        if (!this.goStraight(point, at)) {
            this.isStopped = true;
            return;
        }
        this.line.handOver(piece.name, stand, begins, () => {
            this.change(this.openedBefore.get(piece.name) ?? this.gripAround(point, connectorIn(piece, now.by)!)?.opened);
            this.openedBefore.delete(piece.name);
            this.goStraight(point, movedTo(at, back));
        });
    }

    private move(step: Step<"move">): void {
        const { frame, values, travel = "joints" } = step;
        if (values !== undefined) {
            this.asked((issues, path) => {
                checkJointValues(issues, values, this.robot, within(path, "values"));
                return true;
            });
            this.goTo([this.robot], values);
            return;
        }
        const { point, goals } = this.pointedAt(step, [frame!]);
        if (travel === "straight") {
            this.goStraight(point, goals[0]!);
        } else {
            this.goByJoints(point, goals[0]!);
        }
    }

    private follow(step: Step<"follow">): void {
        const { frames, speed = this.settings.workingSpeed, distance = this.settings.distance } = step;
        const { point, goals } = this.pointedAt(step, frames);
        const [first, last] = [goals[0]!, goals.at(-1)!];
        const { linkLength } = this.mechanisms.pose({ mechanism: this.robot.mechanism });
        const stations = workingStations(goals, { linkLength, size: this.size }, speed, `steps[${this.step}].frames`);
        this.goByJoints(point, movedTo(first, pointAlong(first, first.z, -distance)));
        this.goStraight(point, first);
        this.goAlong(point, stations);
        this.goStraight(point, movedTo(last, pointAlong(last, last.z, -distance)));
    }

    private set({ object, joint, value, seconds }: Step<"set">): void {
        const { piece, at } = this.asked((issues, path) => {
            const asked = pieceNamed(issues, this.pieces, object, within(path, "object"));
            return asked === undefined ? undefined : jointValueAsked(issues, asked, joint, value, path);
        });
        this.setValue({ piece, at, value }, seconds);
    }

    private asked<T>(read: (issues: Issues, path: string) => T | undefined): T {
        const issues: Issues = [];
        const found = read(issues, `steps[${this.step}]`);
        refuseInputs(issues);
        return found!;
    }

    private checkedTaking(issues: Issues, { name }: CellPiece, path: string): boolean {
        const at = within(path, "object");
        if (carriedTo(this.pieces, this.line.stands, this.robot.name, name) !== undefined) {
            say(issues, at, name === this.robot.name ? "names the robot itself" : `names \`${name}\`, which the robot holds already`);
            return false;
        }
        if (carriedTo(this.pieces, this.line.stands, name, this.robot.name) !== undefined) {
            say(issues, at, `names \`${name}\`, which the robot stands on`);
            return false;
        }
        return true;
    }

    private handAsked(issues: Issues, asked: string | undefined, path: string): PointInCell | undefined {
        const outermost = heldFrom(this.pieces, this.line.stands, this.robot).at(-1)!;
        const carried = asked === undefined ? [] : [...carriedBy(this.pieces, this.line.stands, this.robot)].reverse();
        const having = carried.find(own => connectorIn(own, asked) !== undefined);
        const piece = asked === undefined ? outermost : having ?? carried.find(own => own.name === asked);
        if (piece === undefined) {
            say(issues, within(path, "hand"), `names \`${asked}\`, which is no connector of the robot or of what it holds, nor something it holds`);
            return undefined;
        }
        const name = having === undefined ? handOf(piece) : asked;
        if (name === undefined) {
            say(issues, within(path, "object"), piece === this.robot
                ? `cannot be taken: \`${piece.name}\` has nothing to take it with; mount a gripper or a tool changer on it, or name its connector in \`hand\``
                : `cannot be taken: the robot holds \`${piece.name}\`, which has nothing to take it with; put that down first`);
            return undefined;
        }
        if (!canHold(issues, connectorIn(piece, name)!, piece.name, within(path, "hand"))) {
            return undefined;
        }
        const [other] = [...this.line.stands].find(([, { on, place }]) => on === piece.name && place === name) ?? [];
        if (other !== undefined) {
            say(issues, within(path, "hand"), `names \`${name}\` of \`${piece.name}\`, which holds \`${other}\``);
            return undefined;
        }
        return { piece, connector: connectorIn(piece, name)! };
    }

    private heldPiece(issues: Issues, name: string, path: string): CellPiece | undefined {
        const piece = pieceNamed(issues, this.pieces, name, path);
        if (piece === undefined || (piece !== this.robot && carriedTo(this.pieces, this.line.stands, this.robot.name, name) !== undefined)) {
            return piece;
        }
        say(issues, path, `names \`${name}\`, which the robot does not hold at this step`);
        return undefined;
    }

    private isPutElsewhere(issues: Issues, on: string, path: string): boolean {
        if (carriedTo(this.pieces, this.line.stands, this.robot.name, on) === undefined) {
            return true;
        }
        say(issues, path, `names \`${on}\`, which is the robot or something it holds`);
        return false;
    }

    private gripOf(point: PointInCell, held: Simulation.MechanismConnector): Grip | undefined {
        return this.asked((issues, path) => {
            const grip = this.gripAround(point, held);
            if (grip === undefined && point.connector.fingers !== undefined && held.width !== undefined) {
                say(issues, within(path, "object"), `is ${held.width} wide at \`${held.name}\`, which the fingers of \`${point.piece.name}\` do not close on`);
            }
            return grip;
        });
    }

    private gripAround({ piece, connector: { fingers } }: PointInCell, { width }: Simulation.MechanismConnector): Grip | undefined {
        if (fingers === undefined || width === undefined) {
            return undefined;
        }
        const at = piece.own.values.findIndex(({ joint }) => joint === fingers.joint);
        const { least, most } = piece.own.values[at]!;
        const value = fingerValue(fingers, width, { least, most });
        if (value === undefined) {
            return undefined;
        }
        const now = this.line.values.get(piece.name)![at]!;
        const isUpward = opensUpward(fingers);
        const widest = isUpward ? most : least;
        const isWider = isUpward ? now > value : now < value;
        const opened = isWider ? now : Number.isFinite(widest) ? widest : value;
        return { closed: { piece, at, value }, opened: { piece, at, value: opened } };
    }

    private pointedAt({ on, place, object, connector }: Simulation.PointedStep, frames: readonly Base.Frame[]): PointedAt {
        return this.asked((issues, path) => {
            const point = this.pointAsked(issues, object, connector, path);
            if (on === undefined) {
                if (place !== undefined) {
                    say(issues, within(path, "place"), "needs `on`, the object the frames are seen from");
                }
                return point === undefined ? undefined : { point, goals: frames.map(axesOf) };
            }
            const seenFrom = pieceNamed(issues, this.pieces, on, within(path, "on"));
            const at = seenFrom === undefined ? undefined : connectorAsked(issues, seenFrom, place, placeOn(seenFrom), within(path, "place"));
            if (point === undefined || at === undefined) {
                return undefined;
            }
            const parent = frameOf(this.axesNow(seenFrom!, at.name));
            return { point, goals: frames.map(frame => axesOf(base.frame.frameToWorld({ parent, child: this.settings.isLeftHanded ? mirroredFrame(frame) : frame }))) };
        });
    }

    private pointAsked(issues: Issues, object: string | undefined, connector: string | undefined, path: string): PointInCell | undefined {
        const held = heldFrom(this.pieces, this.line.stands, this.robot);
        const hasIt = (own: CellPiece): boolean => (connector === undefined ? pointOf(own) : connectorIn(own, connector)) !== undefined;
        const piece = object === undefined ? [...held].reverse().find(hasIt) ?? this.robot : pieceNamed(issues, this.pieces, object, within(path, "object"));
        if (piece === undefined) {
            return undefined;
        }
        if (carriedTo(this.pieces, this.line.stands, this.robot.name, piece.name) === undefined) {
            say(issues, within(path, "object"), `names \`${piece.name}\`, which the robot does not hold at this step`);
            return undefined;
        }
        const asked = connectorAsked(issues, piece, connector, pointOf(piece), within(path, "connector"));
        return asked === undefined ? undefined : { piece, connector: asked };
    }

    private placed(name: string): ClosedMechanism {
        return placedPieces(this.pieces, this.line).get(name)!;
    }

    private axesNow(piece: CellPiece, connector: string): Axes {
        return axesAt(piece, this.placed(piece.name), connector);
    }

    private valuesNow(pieces: Pieces): number[] {
        return pieces.flatMap(({ name }) => this.line.values.get(name)!);
    }

    private armTo({ piece }: PointInCell): ArmInCell {
        const { stands } = this.line;
        return armInCell(carriedTo(this.pieces, stands, this.robot.name, piece.name)!, stands, this.placed(this.robot.name));
    }

    private change(fingers: ValueSet | undefined): void {
        const { changeSeconds } = this.settings;
        if (fingers === undefined) {
            this.line.wait(changeSeconds);
        } else if (isLooped(fingers.piece)) {
            this.setInLoops(fingers, { least: changeSeconds, paces: OWN_PACES });
        } else {
            const { name, own: { values } } = fingers.piece;
            const from = this.line.values.get(name)!;
            const to = withValue(from, fingers);
            this.playRows([fingers.piece], jointRows(values, from, to, Math.max(changeSeconds, jointSeconds(values, from, to, OWN_PACES))));
        }
    }

    private openedOnTheWay(grip: Grip | undefined): ValueSet | undefined {
        if (grip === undefined || !isLooped(grip.opened.piece)) {
            return grip?.opened;
        }
        this.setInLoops(grip.opened);
        return undefined;
    }

    private setValue(asked: ValueSet, seconds?: number): void {
        if (isLooped(asked.piece)) {
            this.setInLoops(asked, { seconds });
        } else {
            this.goTo([asked.piece], withValue(this.line.values.get(asked.piece.name)!, asked), seconds);
        }
    }

    private setInLoops({ piece, at, value }: ValueSet, { seconds, least = 0, paces = this.settings }: LoopTiming = {}): void {
        const { mechanism, own: { values: own, model: { driven } } } = piece;
        const start = this.line.values.get(piece.name)!;
        if (start[at] === value) {
            return;
        }
        const targetOf = (index: number, goal: number, must: boolean): Simulation.ValueTarget => this.mechanisms.valueTarget({ joint: own[index]!.joint, kind: own[index]!.kind as Simulation.jointValueEnum, value: goal, must });
        const others = driven.includes(at) ? driven.filter(index => index !== at).map(index => targetOf(index, start[index]!, false)) : [];
        let last = [...start];
        const rows = easedValues(start[at]!, value).map(goal => {
            last = this.mechanisms.reach({ mechanism, targets: [targetOf(at, goal, true), ...others], values: last }).values;
            return last;
        });
        const needed = seconds ?? Math.max(least, EASED_STATIONS * Math.max(...rows.map((row, index) => secondsBetween(own, index === 0 ? start : rows[index - 1]!, row, paces))));
        this.playRows([piece], rows.map(values => ({ seconds: needed / EASED_STATIONS, values })));
        const { reached, message } = this.mechanisms.reach({ mechanism, targets: [targetOf(at, value, true)], values: last });
        this.tell(reached, message);
    }

    private playRows(pieces: Pieces, rows: readonly TimedRow[]): void {
        rows.forEach(({ seconds, values }) => { this.line.go(apart(pieces, values), seconds); });
    }

    private goTo(pieces: Pieces, to: Values, seconds?: number): void {
        const own = valuesOf(pieces);
        const from = this.valuesNow(pieces);
        const needed = seconds ?? jointSeconds(own, from, to, this.settings);
        if (needed > 0) {
            this.playRows(pieces, jointRows(own, from, to, needed));
        }
    }

    private goByJoints(point: PointInCell, goal: Axes, fingers?: ValueSet): void {
        const arm = this.armTo(point);
        const { values, reached, message } = this.reached(arm, point, frameOf(goal), this.valuesNow(arm.pieces), FIRST_ATTEMPTS);
        const open = fingers === undefined ? values : [...apart(arm.pieces, values)].flatMap(([name, own]) => (name === fingers.piece.name ? withValue(own, fingers) : own));
        this.goTo(arm.pieces, open);
        this.tell(reached, message);
    }

    private goStraight(point: PointInCell, goal: Axes): boolean {
        return this.goAlong(point, straightStations(this.axesNow(point.piece, point.connector.name), goal, this.size, this.settings));
    }

    private goAlong(point: PointInCell, stations: readonly Station[]): boolean {
        const arm = this.armTo(point);
        const own = valuesOf(arm.pieces);
        let isReached = true;
        stations.forEach(({ seconds, at: { origin, turn } }) => {
            const from = this.valuesNow(arm.pieces);
            const { values, reached, message } = this.reached(arm, point, base.frame.fromQuaternion({ origin, quaternion: turn! }), from, 1);
            this.line.go(apart(arm.pieces, values), Math.max(seconds, secondsBetween(own, from, values, this.settings)));
            this.tell(reached, message);
            isReached = reached;
        });
        return isReached;
    }

    private reached({ mechanism, leftOut }: ArmInCell, { piece, connector }: PointInCell, frame: Base.Frame, values: number[], attempts: number): Simulation.MechanismReach {
        const targets = [this.mechanisms.frameTarget({ connector: nameIn(piece.name, connector.name), frame })];
        const found = this.mechanisms.reach({ mechanism, targets, values: values.filter((_, at) => !leftOut.has(at)), attempts });
        let next = 0;
        return { ...found, values: values.map((value, at) => (leftOut.has(at) ? value : found.values[next++]!)) };
    }

    private tell(isReached: boolean, message: string): void {
        if (!isReached) {
            this.misses.push({ step: this.step, time: this.line.seconds, message });
        }
    }
}

export const programOf = (mechanisms: SimulationMechanisms, pieces: CellPieces, settings: ProgramSettings): Simulation.CellProgram => {
    const issues: Issues = [];
    const robot = pieceNamed(issues, pieces, settings.robot, "robot");
    if (robot !== undefined && robot.own.values.length === 0) {
        say(issues, "robot", `names \`${robot.name}\`, which has no joints that move`);
    } else if (robot !== undefined && settings.values !== undefined) {
        checkJointValues(issues, settings.values, robot, "values");
    }
    refuseInputs(issues);
    return new ProgramRun(mechanisms, pieces, robot!, settings).run();
};
